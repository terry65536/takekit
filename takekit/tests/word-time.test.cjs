'use strict';
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
for (const part of [
  'soundstage/lrc',
  'soundstage/word-time',
  'cueruler/core',
  'coverpress/archive',
  'coverpress/series',
  'project',
])
  require('../' + part + '.js');
const L = SoundLyrics,
  { Session, group, withDelay } = WordTime;
const example = (name) => fs.readFileSync(path.join(__dirname, '../examples', name));
const ends = (s, i = 0) => s.at(i).parts.map((p) => p.end);
const plain = '[00:01]abcd\n[00:03]ef\n[00:05]';
function fresh() {
  const s = new Session(plain);
  s.regroup(0, ['a', 'b', 'c', 'd']);
  return s;
}

test('Word and character grouping retain every space, punctuation and whole grapheme', () => {
  for (const s of ['“别走！”  好吗？', '🎙️  你好，e\u0301 💡', 'Hi, world!', '…']) {
    for (const fine of [true, false]) assert.equal(group(s, fine).join(''), s);
  }
  assert.deepEqual(group('“甲，👩‍🎤 e\u0301！”', true), ['“甲，', '👩‍🎤 ', 'e\u0301！”']);
});
test('Manual newlines cannot alter a lyric or divide a single glyph', () => {
  const s = new Session('[00:00]A 👩‍🎤e\u0301');
  for (const x of [
    ['A', '👩‍🎤e\u0301'],
    ['A', ' ', '👩‍🎤e\u0301'],
    ['A 👩', '‍🎤e\u0301'],
    ['A 👩‍🎤e', '\u0301'],
  ])
    assert.throws(() => s.regroup(0, x));
  assert.equal(s.undo.length, 0);
  s.regroup(0, ['A ', '👩‍🎤', 'e\u0301']);
  s.complete(0);
  assert.deepEqual(ends(s), [2000, 4000, 6000]);
  assert.equal(L.parse(s.result()).entries[0].lines[0].text, 'A 👩‍🎤e\u0301');
});
test('Partial timing is previewable but cannot escape into the exported LRC', () => {
  const s = fresh();
  s.mark(0, 0, 500);
  s.mark(0, 3, 2000);
  assert.throws(() => s.result(), /没完成/);
  assert.deepEqual(
    s.preview(0).entries[0].lines[0].points.map((p) => p.at),
    [0, 500, 2000],
  );
  s.complete(0);
  assert.deepEqual(ends(s), [500, 1000, 1500, 2000]);
  assert.equal(
    s.result(),
    '[00:01]a<00:01.500>b<00:02.000>c<00:02.500>d<00:03.000>\n[00:03]ef\n[00:05]',
  );
});
test('Reject invalid order, duration and fractions without altering undo or the last good state', () => {
  const s = fresh();
  s.mark(0, 1, 900);
  const n = s.undo.length;
  for (const [j, x] of [
    [0, 0],
    [0, 901],
    [2, 900],
    [3, 2001],
    [0, 2.3],
    [1, NaN],
    [4, 400],
  ])
    assert.throws(() => s.mark(0, j, x));
  assert.equal(s.undo.length, n);
  assert.deepEqual(ends(s), [null, 900, null, null]);
});
test('Never invent duplicate times when there are fewer milliseconds than groups', () => {
  const s = fresh();
  s.mark(0, 2, 2);
  assert.throws(() => s.complete(0), /不够/);
  assert.deepEqual(ends(s), [null, null, 2, null]);
  s.mark(0, 2, 5);
  s.complete(0);
  assert.deepEqual(ends(s), [2, 3, 5, 2000]);
});
test('Regrouping retains matching ends, including a leading rest, and clearing is reversible', () => {
  const s = new Session('[00:01]<00:01.200>ab<00:02>cd<00:03>\n[00:04]');
  s.regroup(0, ['a', 'b', 'cd']);
  assert.deepEqual(ends(s), [null, 1000, 2000]);
  s.complete(0);
  assert.deepEqual(ends(s), [600, 1000, 2000]);
  const raw = s.result();
  assert.match(raw, /<00:01.200>a<00:01.600>/);
  s.clear(0);
  assert.equal(s.result(), '[00:01]abcd\n[00:04]');
  s.restore();
  assert.equal(s.result(), raw);
});
test('Undo follows the edited line and group across navigation, new input invalidates redo', () => {
  const s = fresh();
  s.mark(0, 2, 1300);
  s.mark(1, 0, 400);
  assert.equal(s.restore(), 1);
  assert.equal(s.restore(), 0);
  assert.equal(s.focus, 2);
  assert.equal(s.restore(true), 0);
  assert.equal(s.focus, 2);
  s.mark(0, 2, 1450);
  assert.equal(s.restore(true), null);
  for (let i = 0; i < 105; i++) s.mark(0, 2, 1500 + i);
  assert.equal(s.undo.length, 100);
});
test('Second occurrence of a repeated tag can be edited independently, preserving metadata', () => {
  const raw = '[ar:X]\r\n[00:01][00:05]ABC\r\n[00:07]';
  const s = new Session(raw);
  assert.equal(s.result(), raw);
  s.mark(1, 0, 1234);
  assert.equal(s.result(), '[ar:X]\n[00:01]ABC\n[00:05]ABC<00:06.234>\n[00:07]');
  s.restore();
  assert.equal(s.result(), raw);
});
test('Explicitly protect the fallback end of the last line when timing it or clearing it', () => {
  for (const raw of ['[00:02]abc', '[00:02]abc<00:11>']) {
    const s = new Session(raw);
    if (raw.includes('<')) s.clear(0);
    else s.complete(0);
    const saved = s.result();
    assert.ok(saved.endsWith(L.stamp(s.entry(0).end) + '\n'));
    assert.equal(L.parse(saved).entries[0].end, s.entry(0).end);
  }
});
test('Bilingual editor leaves translated word marks and instrumental breaks intact', () => {
  const s = new Session('[00:01]海\n[00:01]sea<00:02>\n[00:03]\n[00:05]天');
  s.mark(0, 0, 1100);
  const t = new Session(s.result());
  assert.deepEqual(t.entry(0).lines[1], s.entry(0).lines[1]);
  assert.equal(L.active(t.track, 3000), null);
  assert.equal(L.active(t.track, 4999), null);
  assert.equal(L.active(t.track, 5000).index, 1);
});
test('Compose UI delay with an existing file offset exactly once, rejecting out-of-range shifts', () => {
  const raw = '\uFEFF[Offset: +240 ]\r\n' + plain;
  assert.equal(withDelay(raw, 0), raw);
  for (const delay of [-100, 120, 1500]) {
    const file = withDelay(raw, delay);
    assert.equal((file.match(/offset/gi) || []).length, 1);
    assert.equal(new Session(raw, delay).track.delta, new Session(file).track.delta);
  }
  assert.equal(L.parse(withDelay(plain, -200)).offset, 200);
  for (const n of [-60000, 60001, NaN, 2.5]) assert.throws(() => withDelay(raw, n));
});
test('The shipped project contains the exported 11 word ends plus the same text and gaps as the source', async () => {
  const raw = example('Night-Ferry-tapped.lrc').toString();
  const input = example('night.bilingual.lrc').toString();
  assert.equal(raw.replace(/<\d+:\d+\.\d+>/g, ''), input);
  const s = new Session(raw);
  assert.deepEqual(
    [0, 1, 2].map((i) => ends(s, i)),
    [
      [780, 1800, 2580],
      [510, 1210, 2260, 2680],
      [1180, 2020, 2850, 3620],
    ],
  );
  const saved = await TakeProject.unpack(new Blob([example('Night-Ferry-tapped.takekit')]));
  assert.deepEqual(saved.tools[0].state.lyrics, {
    raw,
    delay: 0,
    mode: 'sweep',
    color: 'gold',
    enabled: true,
  });
  assert.equal(saved.tools[0].state.position, 4.66);
});
