'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
require('../cueruler/core.js');
require('../cueruler/pair.js');
const P = CuePair,
  C = CueRuler;
const cue = (start, end, text) => ({ start, end, text });
const timed = (...cues) => P.read(C.serialize(cues));
const base = [cue(0, 1000, '甲'), cue(1200, 2000, '乙'), cue(2100, 3500, '丙')];
test('Night Ferry demo matches shipped files, flags crossings, then aligns without altering sources', () => {
  const read = (name) => fs.readFileSync(path.join(__dirname, '../examples', name), 'utf8');
  const a = C.parse(read('night.srt')).cues,
    b = P.read(read('night.en.vtt'));
  assert.deepEqual(P.mainExample, a);
  assert.deepEqual(P.read(P.example), b);
  const original = JSON.stringify([a, b]);
  assert.equal(P.align(a, b).review, 2);
  const offset = P.firstShift(a, b);
  assert.equal(offset, -600);
  const r = P.align(a, b, { offset });
  assert.equal(r.review, 0);
  assert.equal(r.paired, 3);
  assert.deepEqual(
    r.cues,
    a.map((c, i) => ({ ...c, text: c.text + '\n' + b.cues[i].text })),
  );
  for (const fmt of ['srt', 'vtt'])
    assert.deepEqual(C.parse(C.serialize(r.cues, fmt)).cues, r.cues);
  assert.equal(original, JSON.stringify([a, b]));
});
test('Half-open intervals do not pair across gaps, unmatched cues survive with corrected timing', () => {
  const result = P.align(base, timed(cue(900, 1100, 'between'), cue(3000, 3100, 'aligned')), {
    offset: 100,
  });
  assert.equal(result.missing, 2);
  assert.equal(result.separate, 1);
  assert.equal(result.review, 3);
  assert.deepEqual(result.cues, [
    base[0],
    cue(1000, 1200, 'between'),
    base[1],
    cue(2100, 3500, '丙\naligned'),
  ]);
});
test('The strongest overlap wins even with nested and unsorted subtitles', () => {
  const a = [cue(1000, 1200, 'short'), cue(500, 2900, 'long'), cue(1900, 2000, 'tiny')];
  const r = P.align(a, timed(cue(900, 1950, 'one')));
  assert.equal(r.rows[0].id, 1);
  assert.equal(r.rows[0].note, '核对时间');
  assert.equal(r.cues[0].text, 'long\none');
  assert.equal(r.rows.flatMap((r) => r.linked).length, 1);
});
test('Equal overlaps use nearest center then original index, with manual overrides', () => {
  const a = [cue(0, 1000, 'first'), cue(0, 500, 'nearest'), cue(0, 500, 'tied')];
  const b = timed(cue(100, 400, 'B'));
  assert.equal(P.align(a, b).rows[1].linked[0].target, 1);
  const moved = P.align(a, b, { manual: new Map([[0, 2]]) });
  assert.equal(moved.cues[2].text, 'tied\nB');
  assert.equal(moved.rows[2].note, undefined);
  const single = P.align(a, b, { manual: new Map([[0, -1]]) });
  assert.equal(single.separate, 1);
  assert.equal(single.missing, 3);
  assert.throws(() => P.align(a, b, { manual: new Map([[0, 3]]) }), /编号/);
});
test('Multiple lines matched to one original stay chronological in either order', () => {
  const b = timed(cue(600, 910, 'two'), cue(180, 490, 'one\ncontinued'));
  const normal = P.align(base, b),
    swapped = P.align(base, b, { reverse: true });
  assert.equal(normal.cues[0].text, '甲\none\ncontinued\ntwo');
  assert.equal(swapped.cues[0].text, 'one\ncontinued\ntwo\n甲');
  assert.equal(normal.rows[0].note, '多句合并');
  assert.deepEqual(swapped.cues.slice(1), base.slice(1));
});
test('TXT pairs by input row, strips BOM and blank lines and rejects mismatched counts', () => {
  const a = [base[1], base[0], base[2]];
  const b = P.read('\uFEFFone\r\n\r\ntwo \r\nthree');
  assert.equal(b.timed, false);
  assert.equal(P.align(a, b).cues[0].text, '甲\ntwo');
  assert.throws(() => P.align(base, P.read('only one')), /主字幕 3 条/);
  assert.throws(() => P.align(base, b, { offset: 30 }), /沿用/);
});
test('Bad timing, negative starts, malformed input and extreme density fail explicitly', () => {
  const b = timed(cue(0, 500, 'B'));
  assert.throws(() => P.align([cue(5, 5, 'A')], b), /主字幕第 1 条/);
  assert.throws(() => P.read('00:00:01,000 --> 00:00:00,000\nbad'), /译文第 1 条/);
  assert.throws(() => P.align(base, b, { offset: -1 }), /早于/);
  assert.throws(() => P.align(base, b, { offset: 0.3 }), /整数/);
  assert.throws(() => P.read('\0'), /UTF-8/);
  assert.throws(() => P.read('not a cue', 'timed'), /时间/);
  assert.throws(() => P.read(' \n'), /请导入/);
  assert.throws(() => P.read('one\n'.repeat(50001)), /50000/);
  const dense = Array(1750).fill(base[0]);
  assert.throws(() => P.align(dense, { cues: dense, timed: true }), /过多/);
});
test('Time index agrees with exhaustive matching and every source is emitted exactly once', () => {
  let seed = 16;
  const rand = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const track = (n) =>
    Array.from({ length: n }, (_, i) => {
      const s = rand(14000);
      return cue(s, s + 1 + rand(600), 'line ' + i);
    });
  const a = track(350),
    b = track(500);
  const r = P.align(a, timed(...b));
  const links = r.rows.flatMap((row) => row.linked);
  assert.equal(links.length, b.length);
  assert.equal(new Set(links.map((x) => x.index)).size, b.length);
  assert.deepEqual(
    r.rows
      .filter((r) => r.id !== null)
      .map((r) => r.id)
      .sort((x, y) => x - y),
    a.map((_, i) => i),
  );
  for (const t of links) {
    const candidates = a
      .map((c, i) => ({
        i,
        ms: Math.min(c.end, t.end) - Math.max(c.start, t.start),
        d: Math.abs(c.start + c.end - t.start - t.end),
      }))
      .filter((x) => x.ms > 0);
    candidates.sort((a, b) => b.ms - a.ms || a.d - b.d || a.i - b.i);
    assert.equal(t.target, candidates.length ? candidates[0].i : -1);
  }
});
test('Large disjoint timelines avoid a quadratic scan and retain markup', () => {
  const entries = Array.from({ length: 10000 }, (_, i) =>
    cue(i * 100, i * 100 + 90, '<i>hello</i>'),
  );
  const r = P.align(entries, { timed: true, cues: entries });
  assert.equal(r.paired, 10000);
  assert.equal(r.review, 0);
  assert.equal(r.cues.at(-1).text, '<i>hello</i>\n<i>hello</i>');
});
