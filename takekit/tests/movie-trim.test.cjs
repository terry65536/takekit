'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
for (const f of [
  'lrc',
  'cue-core',
  'karaoke',
  'movie-lyrics',
  'compose',
  'archive',
  'project',
  'reader',
])
  require('../soundstage/' + f + '.js');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', 'examples', name));
const project = new Blob([read('Night-Ferry-video.takekit')]);
const { video: v, audio: a } = CueMP4.parse(read('landscape-clean.mp4'));
const meta = MovieLayer.describe(v, true);
const lyrics = {
  enabled: true,
  raw: read('Night-Ferry-tapped.lrc').toString('utf8'),
  color: 'gold',
  delay: 0,
  mode: 'sweep',
};
const pack = TakeKaraoke.make(SoundLyrics.compile(lyrics));
const trim = { from: 80, to: 150 };
test('current sentence uses real frame starts, excluding the next sample', () => {
  const t = MovieLayer.plan(pack, meta, 0);
  for (const i of [80, 116, 149]) assert.deepEqual(MovieLayer.lineRange(meta, t.track, i), trim);
  for (const i of [0, 79, 150, 249]) assert.equal(MovieLayer.lineRange(meta, t.track, i), null);
  const p = MovieLayer.plan(pack, meta, 0, trim);
  assert.deepEqual([p.used, p.frames, p.first, p.cut], [1, 70, 80, 0]);
  assert.equal(p.track.entries[1].segments[0].end, 3710);
});
test('shifted selection obeys per-sample timing and supports sub-frame offsets', () => {
  const m = { duration: 6100, times: [0, 3200123, 3201244, 3280200, 5999987, 6000000, 6002222] };
  const plan = MovieLayer.plan(pack, m, 1);
  assert.deepEqual(MovieLayer.lineRange(m, plan.track, 4), { from: 2, to: 6 });
  assert.equal(MovieLayer.lineRange(m, plan.track, 1), null);
  const full = MovieLayer.plan(pack, meta, 0, { from: 78, to: 151 });
  assert.deepEqual([full.used, full.frames, full.cut], [1, 70, 0]);
  const crop = MovieLayer.plan(pack, meta, 0, { from: 81, to: 149 });
  assert.deepEqual([crop.used, crop.frames, crop.cut], [1, 68, 1]);
  assert.equal(MovieLayer.plan(pack, meta, 0, { from: 75, to: 80 }).frames, 0);
});
test('SRT follows the painted frames, preserves handles, translations and gaps', () => {
  const cues = (from, to, offset = 0) =>
    CueRuler.parse(MovieLayer.subtitle(MovieLayer.plan(pack, meta, offset, { from, to }))).cues;
  const text = '一艘小船正驶向对岸。\nA small boat sails for the far shore.';
  assert.deepEqual(cues(80, 150), [{ start: 0, end: 2800, text }]);
  assert.deepEqual(cues(78, 151), [{ start: 80, end: 2880, text }]);
  assert.deepEqual(cues(80, 150, 100), [{ start: 120, end: 2800, text }]);
  assert.deepEqual(
    cues(72, 84).map((c) => [c.start, c.end]),
    [
      [0, 120],
      [320, 480],
    ],
  );
  assert.throws(() => cues(75, 80));
});
test('one selected frame is a complete sample and includes audio preroll', () => {
  const s = CueCompose.segment(v, a, { from: 116, to: 117 });
  assert.deepEqual(s.stamps, [0]);
  assert.equal(s.duration, 40);
  assert.equal(s.audio.length, 40);
  assert.ok(s.audio.skip > 0);
  assert.equal(s.audio.items.length, s.audio.ticks.length);
  assert.ok(s.audio.items.length < a.items.length);
});
test('copy only the required AAC units and retain one packet for decoder overlap', () => {
  const s = CueCompose.segment(v, a, trim);
  const start = a.items.indexOf(s.audio.items[0]);
  const end = start + s.audio.items.length;
  assert.ok(start > 0 && end < a.items.length);
  assert.deepEqual(s.audio.items, a.items.slice(start, end));
  const sum = (n) => a.ticks.slice(0, n).reduce((x, y) => x + y, 0);
  assert.equal(sum(start) + s.audio.skip, a.skip + Math.round(3.2 * a.scale));
  assert.ok(sum(start + 1) <= sum(start) + s.audio.skip);
  assert.ok(sum(start + 2) > sum(start) + s.audio.skip);
  assert.ok(sum(end - 1) < a.skip + 6 * a.scale && sum(end) >= a.skip + 6 * a.scale);
  assert.equal(s.audio.length, 2800);
  assert.equal(s.duration, 2800);
  assert.equal(s.stamps.at(-1), 2760000);
  assert.equal(s.stamps.length, 70);
  assert.equal(CueCompose.segment(v, a).audio, a);
  assert.throws(() => CueCompose.segment(v, { ...a, length: 3000 }, trim), /音轨范围/);
});
test('B-frames use decode order for reading and original ticks for output', () => {
  const times = [0, 33367, 66733, 100100, 166833];
  const ordered = times.map((ts) => ({ ts }));
  const video = {
    ordered,
    items: [0, 3, 1, 2, 4].map((i) => ordered[i]),
    scale: 30000,
    ticks: [1001, 1001, 1001, 2002, 1001],
  };
  const s = CueCompose.segment(video, null, { from: 1, to: 3 });
  assert.deepEqual(s.stamps, [0, 33367]);
  assert.deepEqual(s.ticks, [1001, 1001]);
  assert.equal(s.decodeCount, 4);
  assert.equal(s.audio, null);
  assert.equal(s.duration, 67);
});
test('v6 range persists without changing the v5 source or losing other lines', async () => {
  const doc = await TakeProject.unpack(project, { movieOnly: true });
  const m = doc.tools[0].state.movie;
  assert.equal(m.trim, undefined);
  m.trim = trim;
  const parts = TakeProject.prepare('剪辑', 0, doc.tools);
  assert.equal(JSON.parse(await parts[0].blob.text()).version, 6);
  const restored = await TakeProject.unpack(await TakeProject.pack('剪辑', 0, doc.tools), {
    movieOnly: true,
  });
  assert.deepEqual(restored.tools[0].state, doc.tools[0].state);
  assert.equal(restored.tools[0].state.lyrics.raw, lyrics.raw);
  assert.equal(restored.tools[0].file.size, read('landscape-clean.mp4').length);
  delete m.trim;
  assert.equal(
    JSON.parse(await TakeProject.prepare('全片', 0, doc.tools)[0].blob.text()).version,
    5,
  );
});
test('invalid frame ranges fail closed in the codec and the document reader', async () => {
  const doc = await TakeProject.unpack(project);
  for (const [from, to] of [
    [-1, 70],
    [0, 251],
    [2, 2],
    [2, 1],
    [1, 2.2],
    ['0', 5],
    [false, null],
  ]) {
    const r = { from, to };
    assert.throws(() => CueCompose.segment(v, a, r));
    doc.tools[0].state.movie.trim = r;
    assert.throws(() => TakeProject.prepare('bad', 0, doc.tools));
  }
  doc.tools[0].state.movie.trim = { from: 2, to: 100, other: true };
  assert.throws(() => TakeProject.prepare('bad', 0, doc.tools));
});
