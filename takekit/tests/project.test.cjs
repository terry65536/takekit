const test = require('node:test'),
  assert = require('node:assert/strict');
require('../coverpress/archive.js');
require('../cueruler/core.js');
require('../project.js');
const P = TakeProject;
const file = (name, type, data = 'asset') => new File([data], name, { type });
const demo = () => [
  {
    file: file('曲目.wav', 'audio/wav'),
    state: {
      title: '夜航',
      artist: 'hello',
      theme: 1,
      gain: 85,
      still: true,
      position: 1.23,
      resolution: '1280',
    },
  },
  {
    file: file('ferry.mp4', 'video/mp4'),
    state: {
      filename: '夜航.srt',
      cues: [
        { start: 3, end: 2, text: '未完成\n♪' },
        { start: 0, end: 9, text: '🌙' },
      ],
      rate: 12,
      position: 0.5,
      theme: 2,
      size: 5.75,
      y: 55,
      search: '月',
      only: true,
      page: 0,
    },
  },
  {
    file: file('配图.png', 'image/png'),
    state: {
      title: '长夜\n航行',
      sub: '副题',
      tag: 'TakeKit',
      theme: 0,
      ratio: 3,
      guides: true,
      crops: Array.from({ length: 5 }, (_, i) => ({
        zoom: 120 + i,
        x: 10 * i,
        y: 8 - 8 * i,
        contain: !i,
      })),
    },
  },
];
test('portable project preserves Unicode, pending timing errors, 5 crops and binary assets', async () => {
  const data = demo();
  data[0].file = file('新歌.wav', 'audio/wav', new Uint8Array([0, 255, 93, 28, 41, 139]));
  const zip = await P.pack('夜航 🎶', 2, data);
  const restored = await P.unpack(zip);
  assert.equal(restored.name, '夜航 🎶');
  assert.equal(restored.active, 2);
  for (const [i, tool] of restored.tools.entries()) {
    assert.deepEqual(tool.state, data[i].state);
    assert.equal(tool.file.name, data[i].file.name);
    assert.equal(tool.file.type, data[i].file.type);
    assert.deepEqual(await tool.file.arrayBuffer(), await data[i].file.arrayBuffer());
  }
  const clone = await P.pack(restored.name, restored.active, restored.tools);
  assert.deepEqual(await clone.arrayBuffer(), await zip.arrayBuffer());
});
test('unopened tools and an empty image slot stay empty', async () => {
  const data = demo();
  data[1] = null;
  data[2].file = null;
  const doc = await P.unpack(await P.pack('draft', 0, data));
  assert.equal(doc.tools[1], null);
  assert.equal(doc.tools[2].file, null);
  await assert.rejects(P.pack('bad', 1, data));
});
test('refuses incomplete, oversized and altered archives, including a corrupted audio payload', async () => {
  const b = Buffer.from(await (await P.pack('draft', 2, demo())).arrayBuffer());
  const where = b.indexOf(Buffer.from('asset'), b.indexOf(Buffer.from('sound.wav')));
  assert.ok(where > 0);
  for (const at of [0, 6, 30, 46, where, b.length - 22, b.length - 12]) {
    const changed = Buffer.from(b);
    changed[at] ^= 1;
    await assert.rejects(P.unpack(new Blob([changed])));
  }
  await assert.rejects(P.unpack(new Blob([b.subarray(0, -1)])));
  await assert.rejects(P.unpack(new Blob([b, 'more'])));
  await assert.rejects(P.unpack({ size: 1e9 }));
});
test('valid ZIP cannot bypass version, state, type, size or member validation', async () => {
  for (const change of [
    (d) => (d.version = 2),
    (d) => (d.tools[2].state.crops[4].zoom = 302),
    (d) => (d.tools[0].asset.name = '../secret'),
    (d) => (d.tools[0].asset.type = 'text/html'),
    (d) => (d.tools[1].state.cues[0].start = -1),
    (d) => (d.tools[1].state.cues[1].text = ' '),
    (d) => (d.tools[1].state.size = '4'),
    (d) => (d.tools[1].state.y = 101),
    (d) => (d.tools[2].state.guide = false),
    (d) => d.tools[2].state.crops.pop(),
    (d) => (d.tools[0].state.title = {}),
    (d) => (d.tools[2].state.title = '字'.repeat(65)),
    (d) => (d.tools[1].state.cues[0].extra = 'surprise'),
  ]) {
    const parts = P.prepare('draft', 0, demo());
    const doc = JSON.parse(await parts[0].blob.text());
    change(doc);
    parts[0].blob = new Blob([JSON.stringify(doc)]);
    await assert.rejects(P.unpack(await CoverArchive.zip(parts)));
  }
  const parts = P.prepare('draft', 0, demo());
  parts.push({ name: '../file', blob: new Blob(['other']) });
  await assert.rejects(P.unpack(await CoverArchive.zip(parts)));
  const data = demo();
  data[1].file = { name: 'huge.mp4', type: 'video/mp4', size: 256 * 1048576 + 1 };
  await assert.rejects(P.pack('draft', 0, data), /256 MiB/);
});
test('original subtitle name and unknown audio MIME fallback remain local', async () => {
  const data = demo();
  data[0].file = file('song.ogg', '');
  data[1].file = null;
  data[1].state.position = 0;
  const doc = await P.unpack(await P.pack('draft', 1, data));
  assert.equal(doc.tools[0].file.name, 'song.ogg');
  assert.equal(doc.tools[1].state.filename, '夜航.srt');
  assert.equal(doc.tools[1].file, null);
});
test('shared UI helpers are identical in standalone copies', () => {
  const read = (path) =>
    require('node:fs').readFileSync(require('node:path').join(__dirname, '..', path), 'utf8');
  for (const filename of ['ui.js', 'ui.css'])
    for (const tool of ['cueruler', 'coverpress'])
      assert.equal(read(tool + '/' + filename), read('soundstage/' + filename));
});
