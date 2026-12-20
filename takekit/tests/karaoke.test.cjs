'use strict';
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
for (const f of ['lrc', 'cue-core', 'scene', 'archive', 'karaoke'])
  require('../soundstage/' + f + '.js');
const K = TakeKaraoke,
  L = SoundLyrics;
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const song = read('examples/Night-Ferry-tapped.lrc');
const track = (raw = song, delay = 0, color = 'gold') =>
  L.compile({ raw, delay, color, enabled: true, mode: 'sweep' });
const width = (s, size) => s.length * size;
const render = (pack, ratio = '16:9') => K.format(pack, ratio, width);
test('Soundstage uses the same subtitle parser as CueRuler', () => {
  assert.equal(read('soundstage/cue-core.js'), read('cueruler/core.js'));
});
test('Same eleven word ends, three translations, explicit rests and millisecond LRC', () => {
  const original = track(),
    snapshot = JSON.stringify(original);
  const p = K.make(original);
  assert.equal(p.lrc, song);
  assert.equal(p.rounded, 0);
  assert.equal(p.timed, 3);
  assert.equal(p.entries.map((e) => e.segments.length).join(','), '3,4,4');
  assert.deepEqual(
    p.entries.map((e) => e.segments.map((s) => s.end)),
    [
      [1080, 2100, 2880],
      [3710, 4410, 5460, 5880],
      [7280, 8120, 8950, 9720],
    ],
  );
  assert.equal(p.entries[1].body, '{\\kf51}一艘{\\kf70}小船{\\kf105}正驶向{\\kf42}对岸。');
  assert.equal(L.active(p, 3000), null);
  const cues = CueRuler.parse(p.srt).cues;
  assert.equal(cues[1].text, '一艘小船正驶向对岸。\nA small boat sails for the far shore.');
  assert.deepEqual(
    cues.map((c) => [c.start, c.end]),
    [
      [300, 3000],
      [3200, 6000],
      [6100, 9900],
    ],
  );
  assert.equal(JSON.stringify(original), snapshot);
});
test('Offset is composed once, selecting a chorus moves every boundary by the same amount', () => {
  const t = track('[offset:+135]\n' + song, 282);
  const abs = K.make(t, { first: 1, last: 1 });
  assert.equal(abs.entries[0].start, 3347);
  assert.equal(abs.entries[0].segments[0].end, 3860);
  assert.equal(abs.rounded, 1);
  assert.match(abs.lrc, /^\[00:03\.347\]一艘<00:03\.857>/);
  const clip = K.make(t, { first: 1, last: 1, zero: true });
  assert.equal(clip.origin, 3347);
  assert.equal(clip.entries[0].body, K.make(track()).entries[1].body);
  assert.match(clip.lrc, /^\[00:00\.000\]一艘<00:00\.510>/);
  assert.match(clip.srt, /00:00:00,000 --> 00:00:02,800/);
  assert.match(render(clip).text, /Dialogue: 0,0:00:00.00,0:00:02.80,Lead/);
});
test('Intro, between-word rest, unfinished last word and a post-word hold', () => {
  const raw = '[00:01]<00:01.200>a<00:01.500><00:01.600>b\n[00:02]c<00:02.700>\n[00:03]';
  const p = K.make(track(raw));
  assert.equal(p.entries[0].body, '{\\k20}{\\kf30}a{\\k10}{\\kf40}b');
  assert.equal(p.entries[1].body, '{\\kf70}c');
  const f = (i, n) => K.fraction(p.entries[i], n, 'sweep', (s) => s.length);
  assert.equal(f(0, 1100), 0);
  assert.equal(f(0, 1350), 0.25);
  assert.equal(f(0, 1550), 0.5);
  assert.equal(f(1, 2800), 1);
  assert.ok(K.make(track('[00:01]<00:01>hello')).lrc.includes('<00:01.000>'));
});
test('Rounding absolute times avoids accumulating centisecond errors', () => {
  const p = K.make(track('[00:01.003]a<00:01.017>b<00:01.031>c<00:01.045>d\n[00:01.059]'));
  assert.equal(p.entries[0].body, '{\\kf2}a{\\kf1}b{\\kf2}c{\\kf1}d');
  assert.equal(p.entries[0].segments.at(-1).end, 1060);
  assert.ok(p.srt.includes('00:00:01,003 --> 00:00:01,059'));
  assert.ok(p.lrc.includes('<00:01.031>'));
});
test('Plain lyrics, instant syllables, static lines and primary only apply independently', () => {
  const t = track('[00:01]AB\n[00:01]译文\n[00:03]');
  assert.equal(K.make(t).entries[0].body, '{\\kf200}AB');
  const p = K.make(track(), { effect: 'step', bilingual: false });
  assert.equal(p.entries[0].body, '{\\k78}落日{\\k102}染红了{\\k78}海面。');
  assert.equal(
    K.fraction(p.entries[0], 301, 'step', (s) => s.length),
    0.25,
  );
  for (const f of [p.srt, p.lrc, render(p).text]) assert.doesNotMatch(f, /Sunset/);
  const line = K.make(t, { effect: 'line' });
  assert.equal(line.entries[0].body, 'AB');
  assert.equal(
    K.fraction(line.entries[0], 1040, 'line', (s) => s.length),
    1,
  );
});
test('Time and tag checks return actionable errors instead of corrupting exports', () => {
  const t = track();
  for (const values of [
    { first: 2, last: 1 },
    { first: -1 },
    { last: 3 },
    { last: 1.4 },
    { position: 'x' },
    { effect: 'x' },
  ])
    assert.throws(() => K.make(t, values));
  for (const s of ['a{\\pos(1,2)}', 'a\\N', 'a-->b', 'a\u0007b'])
    assert.throws(() => K.make(track('[00:00]' + s)), /第 1 句/);
  assert.throws(() => K.make(track(song, -500)), /零点/);
  assert.equal(K.make(track(song, -500), { zero: true }).entries[0].start, 0);
  assert.throws(() => K.make(track('[00:00]X\n[00:00.003]')), /太短/);
  const dense = track('[00:00]A<00:00.201>B<00:00.203>\n[00:01]');
  assert.throws(() => K.make(dense), /10 毫秒/);
  assert.ok(K.make(dense, { effect: 'line' }).lrc.includes('<00:00.203>'));
  assert.throws(() => K.make(track('[600:00]A')), /10 小时/);
  assert.equal(K.stamp(3599999), '9:59:59.99');
});
test('Layout follows aspect, safe width and chosen position, while style colors are BGR', () => {
  const t = track('[00:00]' + '海'.repeat(48) + '\n[00:00]Ocean, shore\n[00:03]', 0, 'mint');
  for (const a of Soundstage.aspects) {
    let prior = 0;
    for (const position of ['top', 'middle', 'bottom']) {
      const f = render(K.make(t, { position }), a);
      const [main, sub] = f.layouts[0];
      assert.ok(main.y > prior && sub.y > main.y && sub.y + sub.size < f.height);
      assert.ok(main.scale < 100 && main.size * 48 * main.scale <= 86 * f.width);
      assert.equal(main.x, f.width / 2);
      assert.match(f.text, /&H00E1FF73/);
      assert.match(f.text, /\\fscx\d+/);
      assert.match(f.text, /Ocean, shore/);
      assert.equal(f.text.split('Dialogue: ').length, 3);
      prior = sub.y;
    }
  }
});
test('Five-file package is deterministic with ASS WordTime, LRC and SRT from the same clip', async () => {
  const p = K.make(track(), { first: 1, zero: true });
  const formats = Soundstage.aspects.map((a) => render(p, a));
  const files = K.files(p, formats);
  assert.deepEqual(
    files.map((f) => f.name),
    [
      'Lyrics-1920x1080.ass',
      'Lyrics-1080x1920.ass',
      'Lyrics-1080x1080.ass',
      'Lyrics.srt',
      'Lyrics.lrc',
    ],
  );
  const zip = async () => new Uint8Array(await (await CoverArchive.zip(files)).arrayBuffer());
  assert.deepEqual(await zip(), await zip());
  assert.throws(() => K.files(p, formats.slice(1)));
  assert.throws(() => K.files(p, [formats[0], formats[0], formats[1]]));
});
