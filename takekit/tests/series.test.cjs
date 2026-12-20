'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../coverpress/series.js');
const S = globalThis.CoverSeries;
const image = (name) => ({ name, type: 'image/png', size: 120 });
test('Pasted titles preserve commas, quotes, blank-line offsets and explicit line breaks', () => {
  assert.deepEqual(S.parse('\uFEFF  淡入, fade\r\n\r\n“夏天”\\n来了 \n'), [
    { title: '淡入, fade', line: 1 },
    { title: '“夏天”\n来了', line: 3 },
  ]);
  assert.equal(S.parse('标题,配图', 'lines')[0].title, '标题,配图');
});
test('CSV handles reordered headers, escaped quotes, CRLF and multiline titles', () => {
  assert.deepEqual(
    S.parse(
      '\uFEFF配色,主标题,配图,副标题\r\n柠黄,"你好, ""海""\r\n月亮",a.png,\r\n薄荷,下一期,,日出',
    ),
    [
      { theme: 0, title: '你好, "海"\n月亮', image: 'a.png', sub: '', line: 2 },
      { theme: 1, title: '下一期', image: '', sub: '日出', line: 4 },
    ],
  );
  assert.throws(() => S.parse('主标题,配色\n"a\nb",\nc,绿色'), /第 4 行.*配色/);
});
test('Tab-separated spreadsheet cells and positional CSV work with omitted fields', () => {
  assert.deepEqual(S.parse('TAG\tTitle\tImage\nX\t新作\t背景.webp'), [
    { tag: 'X', title: '新作', image: '背景.webp', line: 2 },
  ]);
  assert.deepEqual(S.parse('风铃,,春天,夜紫\n星空', 'csv'), [
    { title: '风铃', line: 1, tag: '', sub: '春天', theme: 2 },
    { title: '星空', line: 2 },
  ]);
});
test('Malformed and ambiguous tables fail before rendering', () => {
  for (const [s, err] of [
    ['标题,错字', /表头/],
    ['title,标题', /重复/],
    ['配色,配图', /缺少主标题/],
    ['标题,上标\n只有一列', /第 2 行.*2 列/],
    ['title,tag\n', /表头之后/],
    ['标题,配色\n,夜紫', /缺少主标题/],
    ['a,b,c,d,e,f', /最多五列/],
    ['"abc', /没有闭合/],
    ['"a"x', /多余文字/],
    ['a"b', /双引号/],
    ['a,"b\nc"', /不能换行/],
    ['\uFFFD', /UTF-8/],
    ['    ', /粘贴/],
  ])
    assert.throws(() => S.parse(s, 'csv'), err);
});
test('Title and document limits agree with the editor', () => {
  for (const [col, max] of [
    ['title', 64],
    ['tag', 40],
    ['sub', 48],
  ]) {
    const value = '字'.repeat(max),
      raw = col === 'title' ? value : 'title,' + col + '\n歌,' + value;
    assert.equal(S.parse(raw, 'csv')[0][col], value);
    assert.throws(() => S.parse(raw + '字', 'csv'), /超过/);
  }
  assert.throws(() => S.parse('a'.repeat(262145)), /清单过大/);
  assert.throws(() => S.parse('标题\n'.repeat(31)), /最多制作/);
});
test('Local image matching is case-insensitive and NFC-normalized, with atomic additions', () => {
  const rows = S.parse('title,image\n第一期,é.PNG\n第二期,A.jpg\n第三期,');
  const pool = S.addFiles(new Map(), [image('e\u0301.png')]);
  assert.deepEqual(S.missing(rows, pool), [rows[1]]);
  assert.throws(() => S.addFiles(pool, [image('other.png'), image('É.png')]), /重名/);
  assert.equal(pool.size, 1);
  for (const bad of [
    image('x.gif'),
    { ...image('x.png'), size: 0 },
    { ...image('x.png'), size: 31457281 },
    { ...image('a.jpg'), type: 'text/html' },
  ])
    assert.throws(() => S.addFiles(pool, [bad]), /30 MiB/);
  assert.throws(
    () =>
      S.addFiles(
        pool,
        Array.from({ length: 30 }, (_, i) => image(i + '.png')),
      ),
    /最多同时/,
  );
  for (const name of ['../a.png', 'C:\\fake.png', 'https://example.org/img.png', 'x.svg'])
    assert.throws(() => S.parse('title,image\n海,' + name), /文件名/);
});
test('Each export inherits selected framing without mutating the original or exporting guides', () => {
  const base = Object.freeze({
    tag: 'X',
    sub: 'Y',
    title: 'Z',
    theme: 2,
    ratio: 0,
    zoom: 1,
    image: 'default',
    guides: true,
  });
  const crops = [{ zoom: 1 }, { zoom: 2, x: -0.5, contain: false }];
  const settings = S.options(base, crops, { title: '标题', sub: '', theme: 0 }, 1, 'new');
  assert.deepEqual(settings, {
    tag: 'X',
    sub: '',
    title: '标题',
    theme: 0,
    ratio: 1,
    zoom: 2,
    x: -0.5,
    contain: false,
    image: 'new',
    guides: false,
  });
  assert.equal(S.options(base, crops, { title: '标题' }, 0, 'default').theme, 2);
  assert.equal(base.guides, true);
});
test('ZIP folder names cannot form paths and duplicates get distinct episode prefixes', () => {
  const row = { title: '../夏:夜\n海 *?\\\u202E...' };
  assert.equal(S.folder(row, 0), '01-夏-夜-海');
  assert.equal(S.folder(row, 1), '02-夏-夜-海');
  assert.equal(S.folder({ title: '..' }, 29), '30-cover');
  assert.equal(Array.from(S.folder({ title: '🌊'.repeat(50) }, 2)).length, 43);
});
test('Plans require unique valid formats and fit at most 30 episodes', () => {
  const rows = S.parse('海\n'.repeat(30));
  assert.equal(S.checkPlan(rows, [0, 1, 2, 3, 4]), 150);
  for (const list of [[], [1, 1], [5], [-1], [1.5], ['2']])
    assert.throws(() => S.checkPlan(rows, list), /画幅/);
  assert.throws(() => S.checkPlan([], [0]), /数量/);
});
test('Shipped examples resolve all pictures and have six distinct episode titles', () => {
  const dir = path.resolve(__dirname, '../examples/series');
  const demo = S.parse(fs.readFileSync(path.join(dir, 'season.csv'), 'utf8'));
  const files = S.addFiles(
    new Map(),
    fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.png'))
      .map(image),
  );
  assert.deepEqual(S.missing(demo, files), []);
  for (const rows of [demo, S.parse(S.sample)]) {
    assert.equal(new Set(rows.map((row) => row.title)).size, 6);
    assert.equal(S.checkPlan(rows, [0, 3, 4]), 18);
  }
});
