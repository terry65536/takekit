'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../cueruler/core.js');
require('../cueruler/reader.js');
require('../cueruler/soft.js');
const S = CueSoft;
const cue = (start, end, text) => ({ start, end, text });
const choice = { split: true, first: 'zho', second: 'eng' };
const example = (name) => fs.readFileSync(path.join(__dirname, '../examples', name));
const fixture = () => example('Night-Ferry-soft.mp4');
const original = () => CueRuler.parse(example('night.bilingual.srt').toString()).cues;
test('Intervals sort by time, include gaps and use half-open boundaries', () => {
  const inputs = [cue(650, 900, 'C'), cue(100, 350, 'A'), cue(350, 500, 'B')];
  const plan = S.prepare(inputs, 1000);
  assert.deepEqual(
    inputs.map((c) => c.text),
    ['C', 'A', 'B'],
  );
  const track = S.tracks(plan)[0];
  assert.deepEqual(
    plan.slices.map((s) => [s.start, s.end, S.words(plan, s, track)]),
    [
      [0, 100, ''],
      [100, 350, 'A'],
      [350, 500, 'B'],
      [500, 650, ''],
      [650, 900, 'C'],
      [900, 1000, ''],
    ],
  );
  assert.equal(S.active(plan, -1), undefined);
  assert.equal(S.active(plan, 1000), undefined);
  assert.equal(S.active(plan, 350).start, 350);
  assert.deepEqual(S.active(plan, 500).ids, []);
});
test('Overlapping pairs preserve both translations and simultaneous starts', () => {
  const p = S.prepare([cue(0, 50, '甲\nA'), cue(30, 70, '乙\nB'), cue(30, 50, '丙\nC')], 70);
  assert.equal(p.overlap, true);
  const tracks = S.tracks(p, choice);
  assert.deepEqual(
    tracks.map((t) => S.words(p, S.active(p, 37), t)),
    ['甲\nA\n乙\nB\n丙\nC', '甲\n乙\n丙', 'A\nB\nC'],
  );
  assert.equal(S.words(p, S.active(p, 50), tracks[2]), 'B');
});
test('Single track strips subtitle markup once and reports clipping and skipped cues', () => {
  const p = S.prepare(
    [cue(20, 80, '<i>甲</i>\r\n \r\n B &amp; C'), cue(1, 2, ' '), cue(60, 90, 'outside')],
    60,
  );
  assert.deepEqual([p.skipped, p.cut, p.invalid, p.usable[0].end], [2, 1, 0, 60]);
  assert.equal(p.usable[0].text, '甲\nB & C');
  assert.equal(S.prepare([cue(0, 10, '<i> &amp;')], 10, true).usable[0].text, '<i> &amp;');
  assert.equal(S.tracks(p)[0].lang, 'und');
});
test('Split requires exactly two nonempty lines in every usable cue and distinct languages', () => {
  const a = S.prepare([cue(60, 70, 'a'), cue(10, 15, 'a\nb\nc')], 60);
  assert.throws(() => S.tracks(a, choice), /第 2 条/);
  const p = S.prepare([cue(0, 10, 'Hello\nこんにちは')], 20);
  for (const first of ['eng', 'und', 'constructor'])
    assert.throws(() => S.tracks(p, { ...choice, first }), /语言/);
  assert.deepEqual(
    S.tracks(p, { split: true, first: 'eng', second: 'jpn' }).map((t) => t.lang),
    ['mul', 'eng', 'jpn'],
  );
});
test('tx3g counts UTF-8 bytes, carries blank samples and compresses equal durations', () => {
  const p = S.prepare([cue(10, 20, '船🌙')], 30);
  const { body, lengths, durations } = S.samples(p, S.tracks(p)[0]);
  assert.deepEqual(lengths, [2, 9, 2]);
  assert.deepEqual(durations, [3, 10]);
  assert.equal(new DataView(body.buffer).getUint16(2), 7);
  assert.equal(new TextDecoder().decode(body.slice(4, -2)), '船🌙');
});
test('Invalid inputs fail before authoring, including excessive overlap and multi-byte payloads', () => {
  for (const start of [-1, 0.25, NaN, 1])
    assert.throws(() => S.prepare([cue(start, 1, 'x')], 1), /时间无效/);
  assert.throws(() => S.prepare([cue(0, 5, 'x\0')], 5), /空字符/);
  assert.throws(() => S.prepare([], 5), /没有可用/);
  assert.throws(() => S.prepare([cue(0, 1, '汉'.repeat(21846))], 1), /65535/);
  assert.throws(() => S.prepare(Array(65).fill(cue(0, 1, 'x')), 1), /重叠/);
  assert.throws(() => S.prepare([cue(0, 1, 'x')], 310000), /5 分钟/);
});
test('Sample has three separate tracks with original text and exact cue boundaries', async () => {
  const file = new Blob([fixture()]);
  const result = await S.inspect(file, []);
  const plan = S.prepare(original(), 10000);
  assert.deepEqual(
    [result.frames, result.width, result.height, result.audio, result.plan],
    [250, 1920, 1080, true, null],
  );
  S.verify({ ...result, plan }, result, choice);
  const tracks = result.layout.embedded;
  assert.deepEqual(
    tracks.map((t) => [t.label, t.lang]),
    [
      ['双语', 'mul'],
      ['中文', 'zho'],
      ['English', 'eng'],
    ],
  );
  assert.equal(
    CueRuler.serialize(tracks[1].cues).trim(),
    example('night.srt').toString().replace(/\r/g, '').trim(),
  );
  assert.throws(() => S.assemble(file, result.layout, plan, choice), /已有字幕轨/);
  tracks[2].cues[0].end--;
  assert.throws(() => S.verify({ ...result, plan }, result, choice), /回读校验/);
});
test('Reader rejects damaged subtitle entries, invalid language tags and broken sample sizes', () => {
  const data = fixture();
  const type = data.indexOf('tx3g'),
    language = data.lastIndexOf('mdhd', type) + 24;
  const sample = data.indexOf('mdat') + 4;
  assert.ok(type > 0 && sample > type && language > 24);
  for (const pos of [type, language, sample]) {
    const altered = Buffer.from(data);
    altered.writeUInt16BE(pos === sample ? 1 : 0, pos);
    assert.throws(() => CueMP4.parse(altered, { forRemux: true }), /字幕轨布局/);
  }
});
test('Default MP4 reader still exposes original media without subtitle state', () => {
  const { video, audio, layout } = CueMP4.parse(fixture());
  assert.equal(video.items.length, 250);
  assert.equal(audio.items.length, 469);
  assert.equal(layout, undefined);
});
