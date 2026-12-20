const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
require('../soundstage/scene.js');
require('../soundstage/archive.js');
require('../soundstage/encode.js');
require('../project.js');
const S = Soundstage;
test('the two quality tiers give six distinct native canvases with square pixels', () => {
  const dims = [];
  for (const tier of [1920, 1280])
    for (const key of S.aspects) {
      const { width, height } = S.dimensions(key, tier);
      const [a, b] = key.split(':').map(Number);
      assert.equal(width * b, height * a);
      assert.equal((width % 2) + (height % 2), 0);
      assert.ok(width * height <= 2073600);
      dims.push([width, height]);
    }
  assert.deepEqual(dims, [
    [1920, 1080],
    [1080, 1920],
    [1080, 1080],
    [1280, 720],
    [720, 1280],
    [720, 720],
  ]);
  assert.throws(() => S.dimensions('2:3', 1920));
  assert.throws(() => S.dimensions('16:9', 720));
  assert.throws(() => S.geometry(1080, 1400));
});
test('all spectrum layouts leave the caption area clear when time is hidden', () => {
  for (const aspect of S.aspects) {
    const { width, height } = S.dimensions(aspect);
    const orig = S.geometry(width, height);
    const clean = S.geometry(width, height, false);
    assert.ok(clean.barY < orig.barY);
    assert.ok(clean.barY / clean.H < 0.76);
    assert.ok(orig.timeY > orig.barY && orig.timeY < orig.H);
    assert.ok(2 * orig.edge < orig.W);
    assert.equal(orig.W * height, orig.H * width);
  }
});
test('long titles wrap without cutting joined emoji or splitting a surrogate pair', () => {
  const measure = (s) => Array.from(s).length;
  for (const s of ['海岸🌅夜航', '月光👩‍🚀海岸', 'a\u0308夜航音符🎵', '🎵🎵🎵🎵🎵']) {
    const rows = S.titleLines(s, measure, 2);
    assert.equal(rows.length, 2);
    assert.equal(rows.join(''), s);
    assert.ok(!rows[1].startsWith('\u0308'));
    assert.ok(!rows.some((x) => x.endsWith('\u200d') || x.startsWith('\u200d')));
    if (s.includes('👩‍🚀')) assert.ok(rows.some((x) => x.includes('👩‍🚀')));
  }
  assert.deepEqual(S.titleLines('夜航', measure, 10), ['夜航']);
});
function state() {
  return {
    title: '夜航',
    artist: 'Night Ferry',
    gain: 100,
    theme: 1,
    position: 1.2,
    still: false,
    resolution: '1920',
  };
}
async function serialize(s) {
  const saved = await TakeProject.pack('曲目', 0, [
    { file: new File(['track'], 'music.wav', { type: 'audio/wav' }), state: s },
    null,
    null,
  ]);
  const doc = await TakeProject.unpack(saved);
  assert.deepEqual(doc.tools[0].state, s);
  return JSON.parse(await TakeProject.prepare(doc.name, 0, doc.tools)[0].blob.text()).version;
}
test('legacy settings remain v1, new aspect and timeline settings round-trip as v2', async () => {
  assert.equal(await serialize(state()), 1);
  for (const aspect of S.aspects)
    for (const showTime of [false, true])
      assert.equal(await serialize({ ...state(), aspect, showTime }), 2);
});
test('rejects incomplete or invalid format settings before packing', async () => {
  for (const extra of [
    { showTime: false },
    { aspect: '9:16' },
    { aspect: '4:5', showTime: true },
    { aspect: '9:16', showTime: 0 },
  ])
    await assert.rejects(serialize({ ...state(), ...extra }));
});
test('batch duration limit and cancellation are checked before decoding', async () => {
  const ctrl = new AbortController();
  const args = { start: 0, end: 60.01, signal: ctrl.signal, aspects: S.aspects };
  await assert.rejects(TakeEncode.renderSet(args), /60/);
  ctrl.abort();
  await assert.rejects(TakeEncode.renderSet({ ...args, end: 60 }), (e) => e.name === 'AbortError');
});
test('both standalone copies use the same streaming ZIP writer', () => {
  const read = (folder) =>
    fs.readFileSync(path.join(__dirname, '..', folder, 'archive.js'), 'utf8');
  assert.equal(read('soundstage'), read('coverpress'));
});
