'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
for (const file of ['core', 'archive', 'soft', 'reader', 'delivery'])
  require('../cueruler/' + file + '.js');
const D = CueDelivery,
  C = CueRuler;
const read = (name) => fs.readFileSync(path.join(__dirname, '../examples', name));
const body = (rows) => JSON.stringify({ body: rows });
const cue = (start, end, text) => ({ start, end, text });
const split = { split: true, first: 'zho', second: 'eng' };
test('BCC seconds become nearest ms, including BOM, quotes, emoji and multiline text', () => {
  const text = '海面 🐳\r\n"Hello"';
  const raw = '\uFEFF' + body([{ from: 1.4326, to: 2.1232, location: 9, content: text }]);
  assert.deepEqual(D.read(raw).cues, [cue(1433, 2123, '海面 🐳\n"Hello"')]);
});
test('Invalid BCC bodies and non-numeric or collapsed times fail atomically', () => {
  for (const s of ['', '[]', '{}', '{', 'null', '{"body":[]}', body([null])])
    assert.throws(() => D.read(s));
  const valid = { from: 0, to: 1, content: 'a' };
  for (const bad of [
    { from: '1' },
    { from: -0.01 },
    { to: null },
    { to: 0.0002 },
    { to: 1e15 },
    { content: 2 },
    { content: '\0' },
    { content: '\ud800' },
    { content: 'a\n\nb' },
    { content: ' ' },
    { content: 'a --> b' },
  ]) {
    assert.throws(() => D.read(body([valid, { ...valid, ...bad }])), /第 2 条/);
  }
  assert.throws(() => D.read('海'.repeat(2800000)), /8 MiB/);
});
test('BCC literal tags, entities and mathematical comparisons survive export without formatting', async () => {
  const text = '1 < 2 &amp; <i>我是文字</i> & 8 > 4';
  const report = D.analyze(D.read(body([{ from: 1, to: 3, content: text }])).cues);
  const t = D.splitTracks(report, {})[0];
  for (const ext of ['bcc', 'srt', 'vtt']) {
    const data = await D.make(t, ext, 0).blob.text();
    const decoded = ext === 'bcc' ? D.read(data) : C.parse(data);
    assert.equal(C.plain(decoded.cues[0].text), text);
  }
});
test('Preflight points out unsorted cues, nested overlaps, empty markup and invalid ranges', () => {
  const input = [
    cue(0, 1000, 'A'),
    cue(100, 900, 'B'),
    cue(110, 500, 'C'),
    cue(80, 250, 'D'),
    cue(1300, 1200, 'E'),
    cue(2000, 3000, '<b></b>'),
  ];
  const before = JSON.stringify(input);
  const r = D.analyze(input);
  assert.equal(r.blocks, 5);
  assert.deepEqual(
    r.rows.map((x) => x.errors[0]),
    [undefined, '时间重叠', '时间重叠', '顺序颠倒', '时长无效', '正文无效'],
  );
  assert.throws(() => D.make(D.splitTracks(r, {})[0], 'bcc', 0), /修正/);
  assert.equal(JSON.stringify(input), before);
});
test('Touching boundaries and duration warnings keep the complete original timing', async () => {
  const r = D.analyze([cue(0, 600, 'a'), cue(600, 1000, 'b')], { length: 820 });
  assert.deepEqual([r.blocks, r.warnings, r.tail], [0, 1, 1000]);
  assert.deepEqual(r.rows[1].notes, ['不足 0.6 秒', '超出片尾']);
  const file = D.make(D.splitTracks(r, { first: 'eng' })[0], 'bcc', 0);
  assert.equal(file.name, '01-eng.bcc');
  const data = JSON.parse(await file.blob.text());
  assert.deepEqual(data.body[1], { from: 0.6, to: 1, location: 2, content: 'b' });
});
test('Split is explicit, honors language order and refuses ambiguous rows', () => {
  const r = D.analyze([cue(0, 800, '<i>boat</i>\n船')]);
  const tracks = D.splitTracks(r, { split: true, first: 'eng', second: 'zho' });
  assert.deepEqual(
    tracks.map((t) => D.textFor(r.rows[0], t)),
    ['boat\n船', 'boat', '船'],
  );
  assert.throws(() => D.splitTracks(r, { ...split, second: 'zho' }), /不同/);
  assert.throws(() => D.splitTracks(D.analyze([cue(0, 800, 'a\nb\nc')]), split), /第 1 条/);
});
test('Media track labels do not name files or inject paths, repeated languages retain distinct indexes', () => {
  const input = { lang: 'eng', label: '../../word', cues: [cue(0, 2000, '<i>')] };
  const tracks = D.embedded([input, input], 2000);
  assert.deepEqual(
    tracks.map((t, i) => D.make(t, 'bcc', i).name),
    ['01-eng.bcc', '02-eng.bcc'],
  );
  assert.throws(() => D.embedded([{ ...input, lang: '../' }], 2000));
  assert.throws(() => D.make(tracks[0], 'zip', 0));
});
test('Long lists use end times beyond the MP4 authoring limit', () => {
  const r = D.analyze(Array.from({ length: 50000 }, (_, i) => cue(i * 1000, i * 1000 + 850, '海')));
  assert.equal(r.blocks, 0);
  assert.equal(r.tail, 49999850);
  assert.equal(r.rows[49999].text, '海');
});
test('Published examples reproduce all three BCCs and a deterministic ZIP from either source', async () => {
  const r = D.analyze(C.parse(read('night.bilingual.srt').toString()).cues);
  const tracks = D.splitTracks(r, split);
  const { layout } = CueMP4.parse(read('Night-Ferry-soft.mp4'), { forRemux: true });
  const embedded = D.embedded(layout.embedded, 10000);
  for (const [i, t] of tracks.entries()) {
    assert.equal(
      await D.make(t, 'bcc', i).blob.text(),
      read('night.' + t.lang + '.bcc').toString(),
    );
  }
  const a = await D.pack(tracks),
    b = await D.pack(embedded);
  assert.deepEqual(new Uint8Array(await a.arrayBuffer()), new Uint8Array(await b.arrayBuffer()));
});
test('Cancellation at a file boundary stops a bundle before producing a partial ZIP', async () => {
  const tracks = D.splitTracks(D.analyze([cue(0, 1000, '海\nsea')]), split);
  const steps = [];
  await assert.rejects(
    D.pack(tracks, (done, total) => {
      steps.push([done, total]);
      if (done === 2) throw Error('cancel');
    }),
    /cancel/,
  );
  assert.deepEqual(steps, [
    [0, 9],
    [1, 9],
    [2, 9],
  ]);
});
test('CueRuler standalone carries the same STORE writer as the other two apps', () => {
  assert.deepEqual(read('../cueruler/archive.js'), read('../soundstage/archive.js'));
  assert.deepEqual(read('../cueruler/archive.js'), read('../coverpress/archive.js'));
});
