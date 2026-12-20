'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
for (const m of ['cover-layout', 'cover-series', 'archive', 'project', 'movie-covers'])
  require('../soundstage/' + m + '.js');
const C = MovieCovers;
const row = {
  number: 3,
  id: 'line-003',
  from: 6,
  center: 9,
  to: 14,
  cue: { text: '天黑之前，我们就能到家。\nHome, "soon"!' },
};
const settings = { ratio: 3, theme: -1, frames: new Map() };
const item = C.design(row, settings);
test('Manual title, line breaks and hidden translation survive project editing without modifying the lyrics', () => {
  const copy = new Map([[3, { title: '夜色\\n正好', sub: '' }]]);
  const custom = C.design(row, { ...settings, copy });
  assert.equal(custom.art.title, '夜色\n正好');
  assert.equal(custom.art.sub, '');
  assert.equal(item.art.title, C.design(row, settings).art.title);
  const { series } = C.seriesData([custom], [])[2];
  assert.equal(series.text.split('\n').length, 2);
  const [loaded] = CoverSeries.parse(series.text, 'csv');
  assert.equal(loaded.title, custom.art.title);
  assert.equal(loaded.sub, '');
  assert.equal(
    C.design({ ...row, cue: { text: '落日染红了海面。' } }, settings).art.title,
    '落日\n染红了海面',
  );
});
test('Standalone layout and series validation match CoverPress', () => {
  for (const m of ['layout', 'series']) {
    const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    assert.equal(read('soundstage/cover-' + m + '.js'), read('coverpress/' + m + '.js'));
  }
});
test('Center, balanced headline, original number and fixed palette', () => {
  assert.equal(item.index, 9);
  assert.equal(item.art.title, '天黑之前\n我们就能到家');
  assert.equal(item.art.tag, 'TRACK   /   03');
  assert.equal(item.art.theme, 2);
  assert.equal(C.design(row, { ...settings, theme: 1 }).art.theme, 1);
  assert.equal(C.design({ ...row, number: 4 }, settings).art.theme, 0);
  assert.equal(C.design(row, { ...settings, frames: new Map([[3, 13]]) }).index, 13);
});
test('Invalid selections cannot spill into adjacent frames', () => {
  for (const i of [5, 14, NaN, 10.1])
    assert.throws(() => C.design(row, { ...settings, frames: new Map([[3, i]]) }), /超出/);
  for (const v of [{ theme: 3 }, { theme: -2 }, { ratio: 5 }, { ratio: -1 }])
    assert.throws(() => C.design(row, { ...settings, ...v }), /画幅/);
});
test('Grapheme shortening leaves cue text intact and round-trips quotes and commas', () => {
  const text = 'x'.repeat(60) + '👨‍👩‍👧‍👦' + '\n' + 'y'.repeat(46) + '🇨🇳🇨🇳';
  const source = { ...row, cue: { text } };
  const long = C.design(source, settings);
  assert.equal(long.art.title, 'x'.repeat(60) + '…');
  assert.equal(long.art.sub, 'y'.repeat(46) + '…');
  assert.equal(source.cue.text, text);
  for (const d of [
    item,
    long,
    C.design({ ...row, cue: { text: '"Hi", again!\n“再会”' } }, settings),
  ]) {
    const { series } = C.seriesData([d], [])[2];
    const [{ line, ...copy }] = CoverSeries.parse(series.text, 'csv');
    assert.deepEqual(copy, d.art);
  }
});
test('Batch project count respects the CoverPress 30-row limit', () => {
  assert.deepEqual([0, 1, 30, 31, 60, 61].map(C.count), [0, 1, 1, 2, 2, 3]);
});
test('Version 3 series restores with the selected image and no original video', async () => {
  const file = new File([new Uint8Array([1, 2, 3])], item.art.image, { type: 'image/jpeg' });
  const data = await TakeProject.pack('Demo', 2, C.seriesData([item], [file]));
  const { tools } = await TakeProject.unpack(data, { coverOnly: true });
  assert.deepEqual(tools.slice(0, 2), [null, null]);
  assert.deepEqual(tools[2].series.ratios, [3]);
  assert.equal(tools[2].series.files[0].name, 'line-003.jpg');
  assert.equal(tools[2].series.files.length, 1);
});
test('Missing pictures or cancelled exports cannot produce partial archives', async () => {
  const job = C.prepare(
    { times: Array.from({ length: 15 }, (_, i) => i * 40123) },
    [row],
    settings,
  );
  await assert.rejects(job.finish(new AbortController().signal), /缺少/);
  await assert.rejects(job.finish(AbortSignal.abort()), { name: 'AbortError' });
});
