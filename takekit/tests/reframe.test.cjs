'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
for (const name of [
  'lrc',
  'archive',
  'project',
  'reader',
  'cue-core',
  'karaoke',
  'movie-lyrics',
  'movie-batch',
  'movie-reframe',
])
  require('../soundstage/' + name + '.js');
const R = MovieReframe;
const h = { width: 1920, height: 1080 },
  v = { width: 1080, height: 1920 };
const load = (name) =>
  new Blob([
    fs.readFileSync(path.join(__dirname, '..', 'examples', 'Night-Ferry-' + name + '.takekit')),
  ]);
const open = () => TakeProject.unpack(load('reframe'), { movieOnly: true });
test('Reframing uses exact ratios with even dimensions and a 1080p ceiling', () => {
  assert.deepEqual(R.dimensions(h, '9:16'), v);
  assert.deepEqual(R.dimensions(v, '16:9'), h);
  assert.deepEqual(R.dimensions(h, '1:1'), { width: 1080, height: 1080 });
  for (const [w, height] of [
    [16, 16],
    [318, 180],
    [360, 640],
    [998, 598],
    [1280, 720],
    [1080, 1920],
  ]) {
    for (const aspect of ['9:16', '16:9', '1:1']) {
      const size = R.dimensions({ width: w, height }, aspect);
      const [a, b] = aspect.split(':').map(Number);
      assert.equal(size.width * b, size.height * a);
      assert.ok(
        size.width % 2 === 0 && size.height % 2 === 0 && size.width * size.height <= 2073600,
      );
    }
  }
  assert.throws(() => R.dimensions(h, '5:4'));
});
test('Full frame never stretches. Crop at either extreme reaches the correct edge', () => {
  assert.deepEqual(R.geometry(h, v, 0), {
    axis: 'x',
    crop: [0, 0, 607.5, 1080],
    fit: [0, 656.25, 1080, 607.5],
  });
  assert.deepEqual(R.geometry(h, v, 100).crop, [1312.5, 0, 607.5, 1080]);
  assert.deepEqual(R.geometry(v, h, 75).crop, [0, 984.375, 1080, 607.5]);
  assert.deepEqual(R.geometry(v, v, 99), {
    axis: null,
    crop: [0, 0, 1080, 1920],
    fit: [0, 0, 1080, 1920],
  });
});
test('Guide coordinates and drag limits work on both axes', () => {
  for (const [source, target] of [
    [v, h],
    [h, v],
    [h, { width: 1080, height: 1080 }],
  ]) {
    assert.equal(R.focus(source, target, -1), 0);
    assert.equal(R.focus(source, target, 2), 100);
    for (const pan of [0, 12, 50, 84, 100]) {
      const { crop, axis } = R.geometry(source, target, pan);
      const middle =
        axis === 'x'
          ? (crop[0] + crop[2] / 2) / source.width
          : (crop[1] + crop[3] / 2) / source.height;
      assert.equal(R.focus(source, target, middle), pan);
    }
  }
  assert.equal(R.focus(h, h, 0.83), 50);
  assert.throws(() => R.create(h, { aspect: '1:1', mode: 'stretch' }));
  for (const n of [NaN, 101, -1, 1.5]) assert.throws(() => R.geometry(h, v, n));
});
test('v8 stores the crop for each line and keeps the cover and video cursors distinct', async () => {
  const { tools, name } = await open();
  const b = tools[0].state.batch;
  assert.deepEqual(b.output, { aspect: '9:16', mode: 'crop', position: 84, showCover: false });
  assert.deepEqual([b.cursor, b.rows[1].frame], [135, 131]);
  assert.deepEqual(
    b.rows.map((r) => r.pan),
    [0, 75, 50],
  );
  const parts = TakeProject.prepare(name, 0, tools);
  assert.equal(JSON.parse(await parts[0].blob.text()).version, 8);
  const copy = await TakeProject.pack(name, 0, tools);
  assert.ok(
    Buffer.from(await copy.arrayBuffer()).equals(Buffer.from(await load('reframe').arrayBuffer())),
  );
  const { video } = CueMP4.parse(await tools[0].file.arrayBuffer());
  const meta = MovieLayer.describe(video, true),
    s = tools[0].state;
  const pack = TakeKaraoke.make(SoundLyrics.compile(s.lyrics), s.movie);
  const timing = MovieLayer.plan(pack, meta, s.movie.offset);
  assert.equal(MovieBatch.resume(meta, timing, b).length, 3);
});
test('Malformed output or pan settings never reach the render path', async () => {
  const { tools, name } = await open();
  const b = tools[0].state.batch;
  for (const patch of [
    { aspect: '2:3' },
    { position: 1 },
    { mode: 'bad' },
    { showCover: true },
    { extra: 0 },
    { showCover: 0 },
  ]) {
    tools[0].state.batch = { ...b, output: { ...b.output, ...patch } };
    assert.throws(() => TakeProject.prepare(name, 0, tools));
  }
  for (const pan of [-1, 101, 6.9, '15', null]) {
    tools[0].state.batch = { ...b, rows: [{ ...b.rows[0], pan }, ...b.rows.slice(1)] };
    assert.throws(() => TakeProject.prepare(name, 0, tools));
  }
});
test('Original framing still packs as version 7 and older readers reject unknown fields', async () => {
  const { tools, name } = await TakeProject.unpack(load('batch'));
  const [part] = TakeProject.prepare(name, 0, tools);
  assert.equal(JSON.parse(await part.blob.text()).version, 7);
  tools[0].state.batch.rows[0].pan = 32;
  assert.throws(() => TakeProject.prepare(name, 0, tools));
});
