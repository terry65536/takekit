const test = require('node:test'),
  assert = require('node:assert/strict');
require('../cueruler/core.js');
require('../cueruler/timing.js');
const { parse, distribute, Marks, peaks } = CueTiming;
test('script accepts Unicode and CRLF, trims blank lines and rejects malformed text', () => {
  assert.deepEqual(parse('\uFEFF  第一行\r\n   \r\nHi!🎵\rOh'), ['第一行', 'Hi!🎵', 'Oh']);
  for (const s of [
    '\n\t',
    'bad\0file',
    '\uFFFD',
    '1 --> 2',
    '<i></i>',
    'x\n'.repeat(10001),
    '大'.repeat(500001),
  ])
    assert.throws(() => parse(s));
});
test('estimate accounts for spoken text, Unicode and markup with exact endpoints', () => {
  const out = distribute(['<i>字</i>', '🌅', '字 字 字 字'], 312, 10103);
  assert.equal(out[0].start, 312);
  assert.equal(out.at(-1).end, 10103);
  const durations = out.map((c) => c.end - c.start);
  assert.ok(Math.abs(durations[0] - durations[1]) <= 1);
  assert.ok(durations[2] > durations[1] * 2);
  assert.deepEqual(CueRuler.parse(CueRuler.serialize(out)).cues, out);
});
test('thousands of uneven lines stay continuous to the final millisecond', () => {
  const lines = Array.from({ length: 10000 }, (_, i) => 'x'.repeat((i % 29) + 1));
  const out = distribute(lines, 1245, 1710123);
  for (const [i, c] of out.entries()) {
    assert.equal(c.start, i ? out[i - 1].end : 1245);
    assert.ok(c.end > c.start);
  }
  assert.equal(out.at(-1).end, 1710123);
});
test('unusable times never yield an invalid file', () => {
  for (const [a, b] of [
    [1, 0],
    [0, 199],
    [-1, 1],
    [0, Infinity],
    [NaN, 1000],
    [1.5, 2000],
    [0, 9999 * 3600000],
  ])
    assert.throws(() => distribute(['A', 'B'], a, b));
});
test('connected lines, deliberate silence and last tap cover the intended moments', () => {
  const m = new Marks(['a', 'b', 'c'], 10000);
  m.tap(300);
  m.tap(3000, true);
  m.tap(3200);
  m.tap(6100);
  m.tap(10000);
  assert.ok(m.done);
  assert.deepEqual(m.cues, [
    { start: 300, end: 3000, text: 'a' },
    { start: 3200, end: 6100, text: 'b' },
    { start: 6100, end: 10000, text: 'c' },
  ]);
  assert.throws(() => m.tap(10000));
});
test('undo of a boundary restores both sides including final and first tap', () => {
  const m = new Marks(['a', 'b'], 8000);
  m.tap(0);
  m.tap(500);
  m.tap(2000);
  assert.equal(m.undo(), 2000);
  assert.equal(m.start, 500);
  assert.equal(m.undo(), 500);
  assert.equal(m.start, 0);
  assert.equal(m.cues.length, 0);
  assert.equal(m.undo(), 0);
  assert.equal(m.undo(), undefined);
  assert.equal(m.active, false);
  m.tap(15);
  m.tap(2570, true);
  m.undo();
  m.tap(2560);
  m.tap(4100);
  assert.equal(m.cues[1].start, 2560);
});
test('invalid taps leave state and history intact across seeks and media end', () => {
  const m = new Marks(['a', 'b'], 4000);
  assert.throws(() => m.tap(0, true));
  m.tap(5);
  for (const n of [0, 5, 5.5, 4000, 6000, NaN]) assert.throws(() => m.tap(n));
  assert.equal(m.history.length, 1);
  m.tap(120, true);
  assert.throws(() => m.tap(119));
  assert.throws(() => m.tap(4000));
  m.tap(120);
  m.tap(4000);
  assert.equal(m.done, true);
});
test('waveform captures negative peaks and the final sample of either channel', () => {
  assert.deepEqual(
    [
      ...peaks(
        [
          [0, -1, 0, 0, 0],
          [0, 0, 0, 0, 0.5],
        ],
        2,
      ),
    ],
    [1, 0.5],
  );
  assert.deepEqual([...peaks([[0, 0, 0]], 3)], [0, 0, 0]);
  assert.throws(() => peaks([], 0));
});
