const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../cueruler/core.js');
require('../cueruler/mp4.js');
require('../cueruler/reader.js');
require('../cueruler/captions.js');
const F = CueCaption;
const lines = CueRuler.parse(
  fs.readFileSync(path.join(__dirname, '../examples/night.srt'), 'utf8'),
).cues;
function mock() {
  const words = [];
  return {
    canvas: { width: 1920, height: 1080 },
    words,
    save() {},
    restore() {},
    measureText(t) {
      return { width: Array.from(t).length * 30 };
    },
    fillText(t) {
      words.push(t);
    },
    strokeText() {},
  };
}
const style = { theme: 'white', size: 5, y: 80 };
test('night fixture covers the expected 232 out of 250 frames', () => {
  const ctx = mock(),
    paint = F.create(lines, style);
  const on = Array.from({ length: 250 }, (_, i) => paint(ctx, i * 40));
  assert.equal(on.filter(Boolean).length, 232);
  for (const [a, b] of [
    [8, 75],
    [80, 150],
    [153, 248],
  ]) {
    assert.ok(!on[a - 1] && on[a] && on[b - 1] && !on[b]);
  }
});
test('multilingual lines and graphemes keep boundaries', () => {
  const measure = (s) => s.length;
  assert.deepEqual(F.wrap('Hello world\n海风', 7, measure), ['Hello', 'world', '海风']);
  const icon = '👩‍💻';
  assert.deepEqual(F.wrap(icon + icon, icon.length, measure), [icon, icon]);
});
test('overlapping dialogue, markup and half-open end time', () => {
  const ctx = mock(),
    paint = F.create(
      [
        { start: 0, end: 50, text: '<b>A</b>' },
        { start: 30, end: 100, text: 'B' },
      ],
      style,
    );
  paint(ctx, 30);
  paint(ctx, 50);
  assert.deepEqual(ctx.words, ['A', 'B', 'B']);
  assert.equal(paint(ctx, 100), false);
});
test('empty, invalid and late subtitles are handled explicitly', () => {
  assert.throws(() => F.inspect([], 2000));
  assert.throws(() => F.inspect([{ start: 2, end: 2, text: 'x' }], 1000));
  const info = F.inspect(lines, 4000);
  assert.equal(info.skipped, 1);
  assert.equal(info.cut, 1);
  assert.equal(info.usable[1].end, 6000);
});
test('multi-line captions stay inside the safe area at either extreme', () => {
  for (const y of [0, 100]) {
    const layout = F.layout(mock(), 'a\nb\nc', 1920, 1080, { size: 9, y });
    assert.ok(layout.y - layout.height / 2 >= 37 && layout.y + layout.height / 2 <= 1043);
  }
});
test('bad boxes and fragmented streams fail before decoding', () => {
  assert.throws(() => CueMP4.parse(Uint8Array.of(1, 2, 3)));
  assert.throws(() => CueMP4.parse(Buffer.from('000000086d6f6f66', 'hex')), /分片/);
  assert.throws(() => CueMP4.parse(Buffer.from('000000096d646174', 'hex')));
});
test('writer and reader round-trip a variable frame timing table with no audio', async () => {
  const ticks = [1000, 2000, 1000];
  const video = {
    items: ticks.map((_, i) => ({ key: i === 0, data: Uint8Array.of(i, 3) })),
    config: Uint8Array.of(1, 66, 0, 40, 255, 225, 0),
    ticks,
    timeScale: 25000,
  };
  const blob = TakeMP4.assemble({ video, audio: null, width: 640, height: 360, duration: 160 });
  const back = CueMP4.parse(await blob.arrayBuffer());
  assert.deepEqual(back.video.ticks, ticks);
  assert.deepEqual(
    back.video.ordered.map((s) => s.ts),
    [0, 40000, 120000],
  );
  assert.equal(back.audio, null);
});
test('the two independently distributable tools use the same MP4 writer', () => {
  const text = (name) => fs.readFileSync(path.join(__dirname, '..', name, 'mp4.js'), 'utf8');
  assert.equal(text('soundstage'), text('cueruler'));
});
