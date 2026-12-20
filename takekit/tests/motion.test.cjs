'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
for (const name of ['lrc', 'archive', 'project', 'reader', 'cue-core', 'karaoke',
  'movie-lyrics', 'movie-batch', 'movie-reframe'])
  require('../soundstage/' + name + '.js');
const R = MovieReframe;
const fixture = fs.readFileSync(path.join(__dirname, '..', 'examples', 'Night-Ferry-motion.takekit'));
const open = () => TakeProject.unpack(new Blob([fixture]), { movieOnly: true });
const keys = [
  { frame: 4, stamp: 100, pan: 0 },
  { frame: 5, stamp: 200, pan: 100 },
  { frame: 7, stamp: 1000, pan: 20 },
];
test('Interpolate in presentation time, hold both ends and reverse direction', () => {
  const line = { curve: 'linear', keys };
  assert.deepEqual([0,100,125,200,400,600,1000,2400].map(t => R.positionAt(line,t)),
    [0,0,25,100,80,60,20,20]);
  assert.equal(R.positionAt(null, 130, 12), 12);
  assert.equal(R.positionAt({ keys: keys.slice(1,2) }, 0), 100);
  assert.equal(R.positionAt({ keys: keys.slice(1,2) }, 2500), 100);
});
test('Smoothstep keeps sub-percent detail in both crop axes', () => {
  const line = { curve: 'smooth', keys };
  const pan = R.positionAt(line, 125);
  assert.equal(pan, 15.625);
  const wide = { width: 1600, height: 900 }, square = { width: 900, height: 900 };
  assert.equal(R.windowAt(wide, square, pan).crop[0], 109.375);
  assert.equal(R.windowAt({ width: 900, height: 1600 }, square, pan).crop[1], 109.375);
  for (const bad of [NaN, Infinity, -1, 101]) assert.throws(() => R.windowAt(wide, square, bad));
});
test('Editing a point replaces its value and preserves undo snapshots even at capacity', () => {
  let line = null;
  for (let frame = 23; frame >= 0; frame--)
    line = R.putKey(line, { frame, stamp: frame * 10, pan: frame });
  assert.equal(line.keys.length, 24);
  assert.throws(() => R.putKey(line, { frame: 24, stamp: 240, pan: 50 }));
  const next = R.putKey(line, { frame: 10, stamp: 100, pan: 55 });
  assert.equal(line.keys[10].pan, 10);
  assert.equal(next.keys[10].pan, 55);
  assert.equal(next.keys.length, 24);
});
test('The v9 example round trips with curves, cursor, covers and unselected row', async () => {
  const { name, tools } = await open();
  const b = tools[0].state.batch;
  assert.deepEqual(b.rows.map(r => r.motion?.curve ?? null), ['smooth', 'linear', null]);
  assert.equal(R.positionAt(b.rows[0].motion, b.stamp), 37.5);
  assert.equal(b.rows[0].frame, 22);
  assert.equal(b.rows[2].selected, false);
  const saved = await TakeProject.pack(name, 0, tools);
  assert.deepEqual(Buffer.from(await saved.arrayBuffer()), fixture);
});
test('Reject malformed keyframes before accepting a project', async () => {
  const { name, tools } = await open();
  const row = tools[0].state.batch.rows[0], valid = row.motion;
  const [a,b] = valid.keys;
  for (const patch of [
    { curve: 'auto' }, { keys: [] }, { keys: [b,a] }, { keys: [a,a] },
    { keys: [{ ...a, frame: row.from-1 }] }, { keys: [{ ...b, frame: row.to }] },
    { keys: [{ ...a, stamp: -1 }] }, { keys: [a, { ...b, stamp: a.stamp }] },
    { keys: [{ ...a, pan: 100.2 }] }, { keys: [{ ...a, extra: 1 }] },
    { keys: Array.from({ length:25 }, (_,i) => ({ frame: i+10, stamp: i+10, pan: 0 })) },
  ]) {
    row.motion = { ...valid, ...patch };
    assert.throws(() => TakeProject.prepare(name, 0, tools));
  }
});
test('Reject moved source timestamps even for unselected clips', async () => {
  const { tools } = await open();
  const s = tools[0].state;
  const meta = MovieLayer.describe(CueMP4.parse(await tools[0].file.arrayBuffer()).video, true);
  const pack = TakeKaraoke.make(SoundLyrics.compile(s.lyrics), s.movie);
  const timing = MovieLayer.plan(pack, meta, s.movie.offset);
  assert.equal(MovieBatch.resume(meta, timing, s.batch).length, 3);
  s.batch.rows[1].selected = false;
  s.batch.rows[1].motion.keys[0].stamp++;
  assert.throws(() => MovieBatch.resume(meta, timing, s.batch), /帧时间/);
});
test('Inactive paths survive a switch to the original frame, plain crops still use v8', async () => {
  const { name, tools } = await open();
  const b = tools[0].state.batch;
  b.output.aspect = 'source';
  b.output.showCover = true;
  b.cursor = b.rows[0].frame;
  b.stamp = b.rows[0].stamp;
  const version = async () => JSON.parse(await TakeProject.prepare(name,0,tools)[0].blob.text()).version;
  assert.equal(await version(), 9);
  for (const row of b.rows) delete row.motion;
  assert.throws(() => TakeProject.prepare(name,0,tools));
  b.output.aspect = '9:16';
  assert.equal(await version(), 8);
});
