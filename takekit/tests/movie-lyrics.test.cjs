'use strict';
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  path = require('node:path'),
  fs = require('node:fs');
for (const f of ['lrc', 'cue-core', 'scene', 'karaoke', 'movie-lyrics'])
  require('../soundstage/' + f + '.js');
const M = MovieLayer,
  K = TakeKaraoke,
  L = SoundLyrics;
const file = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const lyric = file('examples/Night-Ferry-tapped.lrc');
function pack(raw = lyric, options = {}, delay = 0) {
  return K.make(L.compile({ enabled: true, mode: 'sweep', color: 'gold', raw, delay }), options);
}
const film = {
  width: 1920,
  height: 1080,
  duration: 10000,
  times: Float64Array.from({ length: 250 }, (_, i) => i * 40000),
};
test('The standalone apps use identical MP4 parsing and compositing code', () => {
  for (const name of ['reader.js', 'compose.js', 'mp4.js'])
    assert.equal(file('cueruler/' + name), file('soundstage/' + name));
});
test('Use sorted sample timestamps, never an assumed FPS', () => {
  const ts = [0, 16667, 59000, 92000, 125500];
  const m = M.describe(
    { width: 320, height: 180, length: 166, ordered: ts.map((ts) => ({ ts })) },
    false,
  );
  assert.equal(m.hasAudio, false);
  assert.deepEqual(
    [0, 16666.99, 16667, 58999, 59000, 92000, 170000].map((x) => M.frameAt(m.times, x)),
    [0, 0, 1, 1, 2, 3, 4],
  );
  const p = pack('[00:00.017]A\n[00:00.092]B\n[00:00.110]');
  const plan = M.plan(p, m, 0);
  assert.equal(plan.first, 2);
  assert.equal(plan.frames, 2);
  assert.equal(plan.used, 2);
  assert.equal(L.active(plan.track, 92).entry.lines[0].text, 'B');
  assert.equal(L.active(plan.track, 110), null);
});
test('Every marked frame and instrumental break survives a full-length export', () => {
  const s = pack(),
    t = M.plan(s, film, 0);
  assert.equal(t.frames, 232);
  assert.equal(t.first, 8);
  assert.equal(t.used, 3);
  assert.deepEqual([t.skipped, t.cut], [0, 0]);
  assert.equal(
    t.track.entries.reduce((n, e) => n + e.segments.length, 0),
    11,
  );
  for (const us of film.times)
    assert.equal(L.active(t.track, us / 1000)?.index, L.active(s, us / 1000)?.index);
});
test('A rebased selection and an additional manual shift compose exactly once', () => {
  const s = pack('[offset:125]\n' + lyric, { zero: true, first: 1, last: 1 }, 345);
  const m = { ...film, duration: 2800, times: film.times.slice(0, 70) };
  assert.equal(s.origin, 3420);
  const t = M.plan(s, m, 0);
  assert.deepEqual([t.frames, t.skipped, t.cut], [70, 0, 0]);
  const shifted = M.plan(s, m, 200);
  assert.deepEqual([shifted.frames, shifted.first, shifted.cut], [65, 5, 1]);
  assert.equal(L.active(shifted.track, 200).elapsed, 0);
  assert.equal(t.track.entries[0].segments[0].end, 510);
  assert.equal(M.plan(s, m, -400).frames, 60);
});
test('Counts include clipped lines and skip sub-frame cues with no sample, without altering the input', () => {
  const p = pack('[00:00]A\n[00:00.010]B\n[00:00.023]\n[00:09.900]C\n[00:10.500]\n[00:12]D');
  const before = JSON.stringify(p);
  const t = M.plan(p, film, 0);
  assert.deepEqual([t.frames, t.skipped, t.cut, t.used], [3, 2, 1, 2]);
  const empty = M.plan(p, film, 300000);
  assert.equal(empty.frames, 0);
  assert.equal(empty.first, null);
  assert.equal(JSON.stringify(p), before);
  for (const bad of [NaN, 1.1, -300001, 300001, '3']) assert.throws(() => M.plan(p, film, bad));
});
test('Exact word times in a movie are independent of ASS centisecond rounding', () => {
  const p = pack('[00:00.003]<00:00.107>A<00:00.302><00:00.419>BC\n[00:00.833]');
  const exact = M.plan(p, film, 0).track.entries[0];
  assert.equal(p.entries[0].segments[0].start, 110);
  assert.deepEqual(exact.segments, [
    { from: 0, to: 1, start: 107, end: 302 },
    { from: 1, to: 3, start: 419, end: 833 },
  ]);
  const width = (s) => s.length;
  assert.equal(K.fraction(exact, 106, 'step', width), 0);
  assert.equal(K.fraction(exact, 107, 'step', width), 1 / 3);
  assert.equal(K.fraction(exact, 410, 'sweep', width), 1 / 3);
  assert.equal(K.fraction(exact, 419, 'step', width), 1);
});
test('Safe layout keeps long bilingual lines and backplates inside the frame on all sides', () => {
  const p = pack('[00:00]' + '字'.repeat(155) + '\n[00:00]A short translation');
  for (const [w, h] of [
    [1920, 1080],
    [1080, 1920],
    [1080, 1080],
    [720, 576],
    [480, 120],
  ]) {
    for (const position of [10, 50, 90]) {
      const l = M.layout(p.entries[0], w, h, { position, size: 140 }, (s, n) => s.length * n);
      const [x, y, width, height] = l.plate;
      assert.ok(x >= 0 && x + width <= w + 0.01 && y >= -0.01 && y + height <= h + 0.01);
      assert.ok(l.rows[0].scale < 100 && l.rows[0].y < l.rows[1].y);
      assert.equal(l.rows[1].x, w / 2);
    }
  }
  assert.throws(() => M.layout(p.entries[0], 720, 576, { position: 120, size: 50 }, () => 1));
});
test('Coverage agrees with actual lookup at all sample times for positive and negative shifts', () => {
  const p = pack();
  for (const offset of [-6789, -300, -1, 0, 1, 13, 145, 3421, 10000]) {
    const t = M.plan(p, film, offset);
    const hits = Array.from(film.times, (us) => L.active(t.track, us / 1000)).filter(Boolean);
    assert.equal(t.frames, hits.length);
    assert.equal(t.used, new Set(hits.map((h) => h.index)).size);
  }
});
