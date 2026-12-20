'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
for (const m of [
  'lrc',
  'archive',
  'project',
  'reader',
  'cue-core',
  'karaoke',
  'movie-lyrics',
  'movie-batch',
])
  require('../soundstage/' + m + '.js');
const read = (n) => fs.readFileSync(path.join(__dirname, '..', 'examples', n));
const original = new Blob([read('Night-Ferry-batch.takekit')]);
async function load() {
  return TakeProject.unpack(original, { movieOnly: true });
}
async function fixture() {
  const { tools } = await load();
  return { tools, state: tools[0].state, b: tools[0].state.batch };
}
function timeline(s) {
  const { video } = CueMP4.parse(read('landscape-clean.mp4'));
  const meta = MovieLayer.describe(video, true);
  const m = s.movie;
  meta.trim = m.trim;
  const pack = TakeKaraoke.make(SoundLyrics.compile(s.lyrics), m);
  const timing = MovieLayer.plan(pack, meta, m.offset, m.trim);
  return { meta, timing };
}
test('v7 demo restores both playheads and packages the source exactly once', async () => {
  const { tools, name } = await load();
  const parts = TakeProject.prepare(name, 0, tools);
  assert.deepEqual(
    parts.map((p) => p.name),
    ['project.json', 'movie.mp4'],
  );
  assert.equal(JSON.parse(await parts[0].blob.text()).version, 7);
  assert.ok(Buffer.from(await parts[1].blob.arrayBuffer()).equals(read('landscape-clean.mp4')));
  const { movie: m, batch: b } = tools[0].state;
  assert.equal(m.frame, 116);
  assert.equal(m.trim, null);
  assert.deepEqual(
    [b.pad, b.burn, b.covers, b.focus, b.cursor, b.stamp],
    [2, true, true, 2, 131, 5240000],
  );
  assert.deepEqual(
    b.rows.map((r) => r.selected),
    [true, true, false],
  );
  assert.equal(b.rows[2].copy.title, '夜色渐深\\n我们回家');
  const copy = await TakeProject.pack(name, 0, tools);
  assert.ok(
    Buffer.from(await copy.arrayBuffer()).equals(Buffer.from(await original.arrayBuffer())),
  );
});
test('Rebuild row boundaries from actual decoded order and the complete LRC', async () => {
  const { state, b } = await fixture();
  const { meta, timing } = timeline(state);
  const rows = MovieBatch.resume(meta, timing, b);
  assert.deepEqual(
    rows.map((r) => [r.from, r.to]),
    [
      [6, 77],
      [78, 151],
      [151, 250],
    ],
  );
  assert.equal(rows[1].cue.text.split('\n')[0], '一艘小船正驶向对岸。');
  assert.equal(b.rows[1].copy.title, '一艘小船\\n驶向月光');
});
test('A zero-selection draft can contain disabled cover settings, a different playhead and a trim', async () => {
  const { tools, state, b } = await fixture();
  state.movie.trim = { from: 78, to: 151 };
  b.rows = b.rows.slice(1, 2);
  b.rows[0].selected = false;
  Object.assign(b, { burn: false, covers: false, ratio: 4, theme: 2, cursor: 90, stamp: 3600000 });
  const copy = await TakeProject.unpack(await TakeProject.pack('trim', 0, tools));
  assert.deepEqual(copy.tools[0].state, state);
  const { meta, timing } = timeline(state);
  assert.equal(MovieBatch.resume(meta, timing, b).length, 1);
});
test('Reject invalid flags, padding, captions, unknown properties, duplicate or unordered lines', async () => {
  const { tools, b } = await fixture();
  for (const patch of [
    { pad: 1 },
    { burn: 1 },
    { covers: 'yes' },
    { ratio: 5 },
    { theme: -2 },
    { focus: 4 },
    { focus: 0 },
    { cursor: 151 },
    { stamp: 0 },
    { rows: [] },
    { search: 'extra' },
    { rows: b.rows.slice().reverse() },
    { rows: [b.rows[0], ...b.rows] },
  ]) {
    tools[0].state.batch = { ...b, ...patch };
    assert.throws(() => TakeProject.prepare('draft', 0, tools));
  }
  for (const patch of [
    { number: 0 },
    { from: -1 },
    { from: 7.1 },
    { to: 79 },
    { to: 6 },
    { selected: 'no' },
    { frame: 77 },
    { stamp: null },
    { copy: { title: 'a'.repeat(65), sub: '' } },
    { copy: { title: 'test', sub: 'a\nb' } },
    { copy: { title: '', sub: 'x'.repeat(49) } },
    { copy: { title: 'x', sub: '', other: 1 } },
  ]) {
    tools[0].state.batch = { ...b, rows: [{ ...b.rows[0], ...patch }, ...b.rows.slice(1)] };
    assert.throws(() => TakeProject.prepare('draft', 0, tools));
  }
});
test('A well-formed archive still needs to match timestamps, ranges and active line', async () => {
  const { state, b } = await fixture();
  const { meta, timing } = timeline(state);
  for (const mutate of [
    (x) => x.rows[0].stamp++,
    (x) => x.rows[0].from++,
    (x) => x.rows[0].to--,
    (x) => x.rows.pop(),
    (x) => (x.pad = 0),
    (x) => {
      x.rows[1].frame = null;
      x.rows[1].stamp = null;
    },
    (x) => x.stamp++,
  ]) {
    const copy = structuredClone(b);
    mutate(copy);
    assert.throws(() => MovieBatch.resume(meta, timing, copy), /不符/);
  }
});
test('Preserve the older video and selection formats when saving outside batch mode', async () => {
  for (const [name, version] of [
    ['video', 5],
    ['trim', 6],
  ]) {
    const { tools } = await TakeProject.unpack(
      new Blob([read('Night-Ferry-' + name + '.takekit')]),
      { movieOnly: true },
    );
    const [manifest] = TakeProject.prepare(name, 0, tools);
    assert.equal(JSON.parse(await manifest.blob.text()).version, version);
    assert.ok(!Object.hasOwn(tools[0].state, 'batch'));
  }
});
test('v7 cannot masquerade as a cover series or carry extra assets', async () => {
  const { tools } = await load();
  await assert.rejects(TakeProject.unpack(original, { coverOnly: true }));
  const parts = TakeProject.prepare('demo', 0, tools);
  const data = JSON.parse(await parts[0].blob.text());
  data.version = 6;
  await assert.rejects(
    TakeProject.unpack(
      await CoverArchive.zip([
        { name: 'project.json', blob: new Blob([JSON.stringify(data)]) },
        parts[1],
      ]),
    ),
  );
  await assert.rejects(
    TakeProject.unpack(
      await CoverArchive.zip([...parts, { name: 'extra.jpg', blob: new Blob(['x']) }]),
    ),
  );
});
