'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
for (const m of [
  'lrc',
  'cue-core',
  'karaoke',
  'reader',
  'compose',
  'archive',
  'movie-lyrics',
  'movie-batch',
])
  require('../soundstage/' + m + '.js');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', 'examples', name));
const { video, audio } = CueMP4.parse(read('landscape-clean.mp4'));
const meta = MovieLayer.describe(video, true);
const raw = read('Night-Ferry-tapped.lrc').toString('utf8');
function plan(trim = null, pad = 0, delta = 0, options = {}, source = raw) {
  const pack = TakeKaraoke.make(
    SoundLyrics.compile({ raw: source, enabled: true, delay: 0, color: 'gold', mode: 'sweep' }),
    options,
  );
  const timeline = MovieLayer.plan(pack, meta, delta, trim);
  return MovieBatch.plan({ ...meta, trim }, timeline, pad);
}
const spans = (rows) =>
  rows.map((x) => [x.number, x.from, x.to, x.duration, x.cue.start, x.cue.end]);
test('one distinct video per bilingual line with zero-based subtitles', () => {
  const rows = plan();
  assert.deepEqual(spans(rows), [
    [1, 8, 75, 2680, 0, 2680],
    [2, 80, 150, 2800, 0, 2800],
    [3, 153, 248, 3800, 0, 3800],
  ]);
  assert.equal(
    MovieBatch.prepare(rows)[1],
    read('Night-Ferry-trim.srt').toString('utf8').replaceAll('\r', ''),
  );
  assert.equal(rows[1].video, 'video/line-002.mp4');
  assert.equal(rows[1].subtitle, 'subtitles/line-002.srt');
});
test('each gap is allocated once, even when remaining output rows are sparse', () => {
  const rows = plan(null, 2);
  assert.deepEqual(spans(rows), [
    [1, 6, 77, 2840, 80, 2760],
    [2, 78, 151, 2920, 80, 2880],
    [3, 151, 250, 3960, 80, 3880],
  ]);
  assert.deepEqual(
    plan(null, 5).map((r) => [r.from, r.to]),
    [
      [3, 77],
      [77, 151],
      [151, 250],
    ],
  );
  assert.deepEqual(
    MovieBatch.prepare([rows[0], rows[2]]).map((s) => CueRuler.parse(s).cues[0].start),
    [80, 80],
  );
  assert.throws(() => plan(null, -1));
});
test('clipped lines, translated text and additional timing shifts are not applied twice', () => {
  assert.deepEqual(spans(plan({ from: 74, to: 82 }, 5)), [
    [1, 74, 77, 120, 0, 40],
    [2, 77, 82, 200, 120, 200],
  ]);
  assert.deepEqual(spans(plan({ from: 75, to: 80 }, 5)), []);
  const rows = plan(null, 0, 120, { first: 1, last: 1, zero: true, bilingual: false });
  assert.deepEqual(spans(rows), [[2, 3, 73, 2800, 0, 2800]]);
  assert.ok(!rows[0].cue.text.includes('\n'));
  assert.equal(rows[0].id, 'line-002');
});
test('identical text keeps independent identities and no-frame entries are skipped', () => {
  const rows = plan(
    null,
    0,
    0,
    {},
    '[00:00.001]miss\n[00:00.021]Echo\n[00:00.081]Echo\n[00:00.161]',
  );
  assert.deepEqual(
    rows.map((r) => r.number),
    [2, 3],
  );
  assert.notEqual(rows[0].video, rows[1].video);
});
test('split planner rejects overlaps, duplicate and unordered selections', () => {
  const rows = plan();
  for (const bad of [
    [],
    [rows[0], rows[0]],
    [rows[2], rows[0]],
    [
      { from: 1, to: 6 },
      { from: 5, to: 8 },
    ],
  ])
    assert.throws(() => CueCompose.split(video, audio, bad));
  const batch = CueCompose.split(video, audio, [rows[0], rows[2]]);
  assert.equal(batch.count, 162);
  assert.equal(batch.decodeCount, CueCompose.segment(video, audio, rows[2]).decodeCount);
  for (const { cut } of batch.parts) {
    assert.equal(cut.stamps[0], 0);
    assert.equal(cut.audio.scale, 48000);
  }
});
test('manifest contains only chosen clip information with correct source and relative times', async () => {
  const row = plan(null, 2)[1];
  const result = {
    frames: 73,
    duration: 2920,
    painted: 70,
    hasAudio: true,
    blob: new Blob(['movie']),
  };
  const pack = (r) => MovieBatch.collect(meta, [row], [r], MovieBatch.prepare([row]), false);
  const files = pack(result);
  assert.deepEqual(
    files.map((f) => f.name),
    [row.video, row.subtitle, 'clips.json'],
  );
  const data = JSON.parse(await files.at(-1).blob.text());
  assert.equal(data.lyricsBurned, false);
  assert.equal(data.clips.length, 1);
  const c = data.clips[0];
  assert.deepEqual(
    [c.firstFrame, c.lastFrame, c.sourceStartUs, c.sourceEndUs, c.captionStartMs, c.captionEndMs],
    [79, 151, 3120000, 6040000, 80, 2880],
  );
  assert.ok(!JSON.stringify(data).includes('落日'));
  for (const change of [
    { frames: 72 },
    { duration: 2921 },
    { painted: 69 },
    { hasAudio: false },
    { blob: new Blob() },
  ])
    assert.throws(() => pack({ ...result, ...change }));
  assert.throws(() => MovieBatch.prepare([]));
});
test('reject changed source timing before encoding, including the final frame duration', () => {
  MovieLayer.verifySource(video, meta);
  const changed = video.ticks.slice();
  changed[changed.length - 1]++;
  assert.throws(() => MovieLayer.verifySource({ ...video, ticks: changed }, meta));
});
test('decoder flush checks only submitted references beyond the last B-frame', () => {
  const ordered = [0, 40, 80, 120, 160].map((pts) => ({ pts, ts: pts * 1000 }));
  const v = {
    ordered,
    items: [0, 4, 2, 1, 3].map((i) => ordered[i]),
    scale: 1000,
    ticks: [40, 40, 40, 40, 40],
  };
  for (const trims of [
    [{ from: 1, to: 3 }],
    [
      { from: 0, to: 1 },
      { from: 2, to: 3 },
    ],
  ]) {
    const plan = CueCompose.split(v, null, trims);
    assert.equal(plan.decodeCount, 4);
    assert.deepEqual(
      plan.decodedOrder.map((x) => x.pts),
      [0, 40, 80, 160],
    );
    assert.equal(plan.count, 2);
  }
});
test('an aborted encode or archive cannot produce a download', async () => {
  const controller = new AbortController();
  controller.abort();
  const signal = controller.signal;
  await assert.rejects(MovieBatch.exportZip({ signal }), { name: 'AbortError' });
  await assert.rejects(
    CoverArchive.zip([{ name: 'test.mp4', blob: new Blob(['x']) }], { signal }),
    { name: 'AbortError' },
  );
});
