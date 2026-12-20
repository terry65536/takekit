'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
require('../coverpress/archive.js');
require('../coverpress/series.js');
require('../cueruler/core.js');
require('../project.js');
const P = TakeProject,
  S = CoverSeries;
function picture(name, content = name) {
  return new File([content], name, { type: 'image/png' });
}
function example() {
  const state = {
    title: '单张\n封面',
    tag: '夜航',
    sub: '预告',
    guides: true,
    ratio: 4,
    theme: 1,
    crops: Array.from({ length: 5 }, (_, i) => ({
      zoom: 111 + i,
      x: i - 1,
      y: i + 2,
      contain: false,
    })),
  };
  const pool = S.addFiles(new Map(), [picture('unused.png'), picture('B.png'), picture('A.PNG')]);
  const series = S.snapshot(
    '主标题,配图\n"海,\n风",a.png\n山,B.png\n重逢,A.PNG',
    'csv',
    3,
    [0, 3, 4],
    pool,
  );
  return [null, null, { state, file: null, series }];
}
test('v3 series round trip preserves the exact table, selection, base art and crop state', async () => {
  const tools = example();
  tools[2].file = picture('原图.png');
  const blob = await P.pack('夜航', 2, tools);
  const restored = await P.unpack(blob, { coverOnly: true });
  assert.equal(restored.active, 2);
  assert.deepEqual(restored.tools[2].state, tools[2].state);
  assert.equal(restored.tools[2].series.text, tools[2].series.text);
  assert.deepEqual(restored.tools[2].series.ratios, [0, 3, 4]);
  assert.equal(restored.tools[2].series.preview, 3);
  const second = await P.pack('夜航', 2, restored.tools);
  assert.deepEqual(await blob.arrayBuffer(), await second.arrayBuffer());
});
test('selection excludes unused originals and keeps just one copy per referenced image', async () => {
  const tools = example();
  const parts = P.prepare('一季', 2, tools);
  assert.deepEqual(
    parts.map((p) => p.name),
    ['project.json', 'series-01.png', 'series-02.png'],
  );
  assert.deepEqual(await Promise.all(parts.slice(1).map((p) => p.blob.text())), ['A.PNG', 'B.png']);
  const manifest = await parts[0].blob.text();
  assert.ok(!manifest.includes('unused'));
  assert.equal(JSON.parse(manifest).version, 3);
});
test('text-only drafts with missing art and empty output selection survive in one entry', async () => {
  const tools = example();
  tools[2].series = S.snapshot(
    '主标题,配图\n待办,need.png\n待办二,NEED.PNG',
    'auto',
    1,
    [],
    new Map(),
  );
  assert.equal(P.prepare('待办', 2, tools).length, 1);
  const doc = await P.unpack(await P.pack('待办', 2, tools));
  assert.deepEqual(doc.tools, tools);
  assert.equal(P.describeSeries(doc.tools[2].series).missing, 1);
});
test('Studio keeps default and custom Soundstage state, and a cover-only reader rejects mixed files', async () => {
  const tools = example();
  tools[0] = {
    file: new File(['WAV'], '乐曲.wav', { type: 'audio/wav' }),
    state: {
      title: 'song',
      artist: 'AA',
      theme: 0,
      gain: 100,
      still: false,
      position: 3.25,
      resolution: '1280',
    },
  };
  let zip = await P.pack('联动', 0, tools);
  assert.equal((await P.unpack(zip)).tools[0].state.aspect, '16:9');
  assert.ok(!Object.hasOwn(tools[0].state, 'aspect'));
  await assert.rejects(P.unpack(zip, { coverOnly: true }), /studio.html/);
  Object.assign(tools[0].state, { aspect: '9:16', showTime: false });
  zip = await P.pack('联动', 2, tools);
  assert.deepEqual((await P.unpack(zip)).tools[0].state, tools[0].state);
  delete tools[2].series;
  assert.equal(JSON.parse(await P.prepare('普通', 2, tools)[0].blob.text()).version, 2);
  delete tools[0].state.aspect;
  delete tools[0].state.showTime;
  assert.equal(JSON.parse(await P.prepare('普通', 2, tools)[0].blob.text()).version, 1);
});
test('invalid table, unexpected file reference, wrong media type or inconsistent choices cannot be loaded', async () => {
  for (const mutate of [
    (s) => (s.images[0].name = 'private.png'),
    (s) => (s.images[1].name = 'a.PNG'),
    (s) => (s.images[0].name = '../A.PNG'),
    (s) => (s.images[0].type = 'text/html'),
    (s) => (s.images[0].extra = 'x'),
    (s) => (s.preview = 5),
    (s) => (s.ratios = [1, 1]),
    (s) => (s.ratios = [3, 1]),
    (s) => (s.ratios = [-1]),
    (s) => (s.format = 'bad'),
    (s) => (s.text = 'title,title\none,two'),
    (s) => (s.text = '\0'),
    (s) => (s.text = 'x'.repeat(262145)),
    (s) => (s.extra = true),
  ]) {
    const parts = P.prepare('工程', 2, example());
    const meta = JSON.parse(await parts[0].blob.text());
    mutate(meta.series);
    parts[0].blob = new Blob([JSON.stringify(meta)]);
    await assert.rejects(P.unpack(await CoverArchive.zip(parts)));
  }
});
test('CRC failures and unexpected ZIP members cannot silently replace images', async () => {
  const parts = P.prepare('文件', 2, example());
  const b = Buffer.from(await (await CoverArchive.zip(parts)).arrayBuffer());
  const where = b.indexOf('B.png', b.indexOf('series-02.png'));
  assert.ok(where > 0);
  b[where] ^= 1;
  await assert.rejects(P.unpack(new Blob([b])), /损坏/);
  const extra = { name: 'series-03.png', blob: picture('extra.png') };
  await assert.rejects(P.unpack(await CoverArchive.zip([...parts, extra])));
  await assert.rejects(P.unpack(await CoverArchive.zip(parts.slice(0, 2))));
  await assert.rejects(P.unpack(await CoverArchive.zip([parts[0], parts[2], parts[1]])));
});
test('project limits apply to the selected images combined', () => {
  const files = Array.from({ length: 9 }, (_, i) => ({
    name: i + '.png',
    type: 'image/png',
    size: 30 * 1048576,
  }));
  const text = ['title,image', ...files.map((f) => 'test,' + f.name)].join('\n');
  assert.throws(
    () => P.describeSeries({ text, format: 'csv', preview: 2, ratios: [0], files }),
    /256 MiB/,
  );
});
test('standalone and Studio project readers are identical', () => {
  const read = (f) => fs.readFileSync(path.resolve(__dirname, '..', f));
  assert.deepEqual(read('coverpress/project.js'), read('project.js'));
});
