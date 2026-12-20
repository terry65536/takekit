const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../soundstage/lrc.js');
require('../soundstage/archive.js');
require('../project.js');
const P = TakeProject;
const fixture = () => {
  const movie = {
    first: 1,
    last: 1,
    zero: true,
    bilingual: false,
    effect: 'step',
    position: 'top',
    aspect: '9:16',
    offset: -45,
    y: 49,
    size: 115,
    plate: true,
    frame: 36,
    stamp: 1440000,
    frames: 70,
    width: 1920,
    height: 1080,
  };
  const lyrics = {
    raw: '[00:00.01]Intro\n[00:02.34]Song\n[00:03.20]',
    delay: 72,
    color: 'gold',
    mode: 'sweep',
    enabled: true,
  };
  return [
    {
      state: { movie, lyrics },
      file: new File(['raw media'], '原片.m4v', { type: 'video/x-m4v' }),
    },
    null,
    null,
  ];
};
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f));
test('Studio, CoverPress and Soundstage share the exact document codec', () => {
  for (const folder of ['coverpress', 'soundstage'])
    assert.deepEqual(read(folder + '/project.js'), read('project.js'));
});
test('v5 stores one MP4 plus the entire LRC, even for a single line', async () => {
  const data = fixture();
  const parts = P.prepare('test', 0, data);
  assert.deepEqual(
    parts.map((p) => p.name),
    ['project.json', 'movie.mp4'],
  );
  assert.equal(JSON.parse(await parts[0].blob.text()).version, 5);
  const zip = await P.pack('test', 0, data);
  const doc = await P.unpack(zip, { movieOnly: true });
  assert.equal(doc.name, 'test');
  assert.deepEqual(doc.tools[0].state, data[0].state);
  assert.equal(doc.tools[0].file.name, '原片.m4v');
  assert.equal(await doc.tools[0].file.text(), 'raw media');
  assert.equal(doc.tools[0].file.type, 'video/mp4');
  await assert.rejects(P.unpack(zip, { coverOnly: true }), /studio.html/);
});
test('movie projects reject other tabs, hidden settings and invalid source names', () => {
  for (const mutate of [
    (t) => (t[1] = t[0]),
    (t) => (t[2] = t[0]),
    (t) => (t[0].state.unrelated = 1),
    (t) => (t[0].state.lyrics.enabled = false),
    (t) => (t[0].state.lyrics.raw = 'bad'),
    (t) => (t[0].file = null),
    (t) => (t[0].file = new File(['a'], '../a.mp4')),
    (t) => (t[0].file = new File(['a'], 'a.mp3')),
  ]) {
    const tools = fixture();
    mutate(tools);
    assert.throws(() => P.prepare('test', 0, tools));
  }
});
test('rejects invalid selection, renderer options, dimensions and playhead', () => {
  for (const [k, v] of Object.entries({
    first: 2,
    last: 0,
    effect: 'none',
    position: 0,
    aspect: '4:3',
    bilingual: 1,
    zero: 'true',
    offset: 300001,
    size: 74,
    y: 91,
    plate: 1,
    frame: 70,
    stamp: -1,
    frames: 40001,
    width: 101,
    height: 1920,
    other: true,
  })) {
    const t = fixture();
    t[0].state.movie[k] = v;
    assert.throws(() => P.prepare('test', 0, t), Error, k);
  }
});
test('rejects unexpected ZIP parts, checksum mismatch and false media labels', async () => {
  const parts = P.prepare('test', 0, fixture());
  const blob = await CoverArchive.zip(parts);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  bytes[Buffer.from(bytes).indexOf('raw media')] ^= 1;
  await assert.rejects(P.unpack(new Blob([bytes])), /校验/);
  await assert.rejects(
    P.unpack(await CoverArchive.zip([...parts, { name: 'extra.mp4', blob: parts[1].blob }])),
  );
  const doc = JSON.parse(await parts[0].blob.text());
  doc.tools[0].asset.type = 'text/html';
  parts[0].blob = new Blob([JSON.stringify(doc)]);
  await assert.rejects(P.unpack(await CoverArchive.zip(parts)));
});
test('uses the full video limit and checks size before reading media', () => {
  const t = fixture();
  t[0].file = { name: 'test.mp4', size: 256 * 1048576 };
  P.prepare('test', 0, t);
  t[0].file.size++;
  assert.throws(() => P.prepare('test', 0, t), /256/);
});
test('standalone movie picker routes v4 lyric projects to the studio', async () => {
  const blob = new Blob([read('examples/Night-Ferry-tapped.takekit')]);
  await assert.rejects(P.unpack(blob, { movieOnly: true }), /studio.html/);
  assert.ok((await P.unpack(blob)).tools[0].state.lyrics);
});
