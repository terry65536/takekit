'use strict';
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
for (const part of [
  'soundstage/lrc',
  'cueruler/core',
  'coverpress/archive',
  'coverpress/series',
  'project',
])
  require('../' + part + '.js');
const L = SoundLyrics,
  P = TakeProject;
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p));
const style = (raw = L.demo, change = {}) => ({
  enabled: true,
  mode: 'sweep',
  color: 'gold',
  delay: 0,
  raw,
  ...change,
});
const make = (raw, opts) => L.compile(style(raw, opts));
const cue = (start, end, text) => ({ start, end, text });
const width = (t) => t.length;
test('Synchronized module copies and sample LRC shipped with both editors', () => {
  assert.deepEqual(read('soundstage/lrc.js'), read('cueruler/lrc.js'));
  assert.equal(read('examples/Night-Ferry.lrc').toString(), L.demo);
  const plain = CueRuler.parse(read('examples/night.bilingual.srt').toString()).cues;
  assert.equal(L.serialize(plain), read('examples/night.bilingual.lrc').toString());
  for (const raw of [L.demo, L.serialize(plain)]) {
    const data = L.parse(raw).entries.map((e) =>
      cue(e.start, e.end, e.lines.map((l) => l.text).join('\n')),
    );
    assert.deepEqual(data, plain);
  }
});
test('BOM, centiseconds, repeated tags, metadata, unsorted lines and empty boundaries', () => {
  const { entries } = L.parse(
    '\uFEFF[ar: Demo]\r\n[00:04.09][00:01.1] One\r\n[00:01.100] 译文\r\n[00:02.029]\n[01:02]End',
  );
  assert.deepEqual(
    entries.map((e) => [e.start, e.end, e.lines.length]),
    [
      [1100, 2029, 2],
      [4090, 62000, 1],
      [62000, 68000, 1],
    ],
  );
});
test('Half-open boundaries, gaps and backward seeks are exact', () => {
  const t = make(L.demo);
  for (const ms of [0, 299, 3000, 3199, 6000, 6099, 9900, 999999])
    assert.equal(L.active(t, ms), null);
  for (const [ms, i] of [
    [300, 0],
    [3200, 1],
    [9899, 2],
    [3333, 1],
    [2999, 0],
  ])
    assert.equal(L.active(t, ms).index, i);
});
test('File offset and user delay use explicit independent signs', () => {
  const raw = '[offset:+250]\n[00:01.000]start\n[00:02.000]';
  const t = make(raw, { delay: 50 });
  assert.equal(L.active(t, 799), null);
  assert.equal(L.active(t, 800).elapsed, 0);
  assert.equal(L.active(t, 1800), null);
  assert.equal(L.active(make(raw, { delay: -50 }), 700).elapsed, 0);
});
test('Word boundaries use measured text widths, hold before the first mark and after the last', () => {
  const t = make('[00:01]<00:01.1>A<00:01.2>BCD<00:02.0>\n[00:03]');
  const line = t.entries[0].lines[0],
    value = (n) => L.fill(line, n, 2000, width);
  assert.deepEqual(
    [0, 100, 150, 200, 600, 1000, 1800].map(value),
    [0, 0, 0.125, 0.25, 0.625, 1, 1],
  );
  const measure = (s) => s.replace('A', 'aaaa').length;
  assert.equal(L.fill(line, 200, 2000, measure), 4 / 7);
});
test('Line-only and implicit opening word timing are both supported', () => {
  const t = make('[00:00]ab<00:01>c\n[00:03]test\n[00:04]');
  assert.equal(L.fill(t.entries[0].lines[0], 500, 3000, width), 1 / 3);
  assert.equal(L.fill(t.entries[1].lines[0], 500, 1000, width), 0.5);
});
test('Rejects invalid time tags, ambiguous languages, excessive lengths and malformed words', () => {
  for (const x of [
    '',
    '[ti:empty]',
    '[00:60]abc',
    '[00:00]a\n[00:00]b\n[00:00]c',
    '[00:01]<00:00.05>wrong',
    '[00:01]hi<00:04>there\n[00:03]next',
    '[00:01]a<00:02>c<00:01.5>b',
    '[offset:1]\n[offset:2]\n[00:00]a',
    'bad text',
    '[00:00]' + '文'.repeat(161),
    '[00:00]x\n'.repeat(4001),
    '[00:00]' + '音'.repeat(180000),
    '[00:01][00:02]<00:01>hey',
    '[00:00]bad\u0000',
  ])
    assert.throws(() => L.parse(x));
});
test('Cue export preserves adjacent text, same-time bilingual lines and intentional pauses', () => {
  const c = [cue(0, 1060, 'a\n一'), cue(1060, 2000, 'b'), cue(3010, 4000, 'c')];
  assert.equal(
    L.serialize(c),
    '[00:00.000]a\n[00:00.000]一\n[00:01.060]b\n[00:02.000]\n[00:03.010]c\n[00:04.000]\n',
  );
  for (const invalid of [
    cue(0, 0, 'a'),
    cue(0, 1, 'a\nb\nc'),
    cue(0, 1, '[00:00]x'),
    cue(0, 1, '<00:01>x'),
  ])
    assert.throws(() => L.serialize([invalid]));
  assert.throws(() => L.serialize([cue(0, 5, 'a'), cue(4, 7, 'b')]), /重叠/);
});
test('Supports long timelines and thousands of random-access positions', () => {
  const entries = Array.from({ length: 4000 }, (_, i) => L.stamp(i * 1000) + 'line ' + i);
  const t = make(entries.join('\n'));
  for (let i = 3999; i >= 0; i -= 7) assert.equal(L.active(t, i * 1000).index, i);
  assert.throws(() => L.parse(entries.join('\n') + '\n[90:00]last'), /4000/);
});
test('Project v4 validates lyrics, restores hidden tracks and downgrades cleanly when removed', async () => {
  const makeTools = (lyrics) => [
    {
      file: new File(['audio'], 'night.wav', { type: 'audio/wav' }),
      state: {
        title: '夜航',
        artist: '',
        resolution: '1920',
        theme: 1,
        gain: 80,
        still: false,
        position: 1.1,
        ...(lyrics ? { lyrics } : {}),
      },
    },
    null,
    null,
  ];
  const lyrics = style(L.demo, { enabled: false, color: 'mint', delay: -350 });
  const tools = makeTools(lyrics),
    parts = P.prepare('夜航', 0, tools);
  const doc = JSON.parse(await parts[0].blob.text());
  assert.equal(doc.version, 4);
  assert.equal(doc.series, null);
  const saved = await P.unpack(await P.pack('夜航', 0, tools));
  assert.deepEqual(saved.tools[0].state.lyrics, lyrics);
  assert.equal(JSON.parse(await P.prepare('无歌词', 0, makeTools())[0].blob.text()).version, 1);
  for (const x of [
    { delay: 60001 },
    { delay: 1.1 },
    { enabled: 0 },
    { color: 'constructor' },
    { mode: 'fast' },
    { raw: 'oops' },
    { other: true },
  ]) {
    assert.throws(() => P.prepare('bad', 0, makeTools({ ...lyrics, ...x })));
  }
});
test('The editable demo restores timed lyrics and the original audio', async () => {
  const saved = await P.unpack(new Blob([read('examples/Night-Ferry-lyrics.takekit')]));
  assert.deepEqual(saved.tools[0].state.lyrics, style());
  assert.ok(saved.tools[0].file.size > 4000000);
});
