const test = require('node:test');
const assert = require('node:assert/strict');
require('../cueruler/core.js');
require('../coverpress/layout.js');
require('../soundstage/music.js');
require('../soundstage/scene.js');
const C = globalThis.CueRuler,
  P = globalThis.CoverPress;
const cue = (start, end, text = '船') => ({ start, end, text });
const original = [cue(1200, 3140, '日落\nSunset'), cue(4530, 5890)];
test('SRT and WebVTT keep text and millisecond times', () => {
  for (const format of ['srt', 'vtt']) {
    const file = C.serialize(original, format);
    assert.deepEqual(C.parse('\uFEFF' + file.replace(/\n/g, '\r\n')).cues, original);
  }
});
test('WebVTT notes, identifiers, settings and short times', () => {
  const raw = 'WEBVTT\n\nNOTE example\n\nintro\n00:01.2 --> 00:03.140 align:end\n日落\nSunset';
  const out = C.parse(raw);
  assert.equal(out.extras, 2);
  assert.deepEqual(out.cues, [original[0]]);
});
test('strict time ranges and long videos', () => {
  for (const n of [0, 1, 1001, 11009, 86400001, 360000009])
    assert.equal(C.parseTime(C.stamp(n)), n);
  for (const invalid of ['00:60.000', '00:62:00,000', '-1:23.100', 'a:00.000'])
    assert.throws(() => C.parseTime(invalid));
});
test('broken input cannot silently lose cues', () => {
  const good = C.serialize(original);
  assert.throws(() => C.parse(good + '\nmalformed cue'));
  assert.throws(() => C.parse(good.replace('\n\n', '\n')));
  assert.throws(() => C.parse('\uFFFD'));
  assert.throws(() => C.parse('WEBVTT\n'));
  assert.throws(() => C.parse('00:01.000 --> 00:02.000\n'));
  assert.throws(() => C.serialize([cue(500, 0)]));
});
test('shift and drift preserve first anchor and apply full end correction', () => {
  const a = C.adjust(original, -300, 120);
  assert.equal(a[0].start, 900);
  assert.equal(a.at(-1).end, 5710);
  assert.equal(original[0].start, 1200);
  assert.throws(() => C.adjust(original, -1300));
  assert.throws(() => C.adjust(original, 0, -5000));
  assert.throws(() => C.adjust(original, 0, 1.5));
});
test('repairs sort and shorten overlaps, preserving input', () => {
  const x = [cue(2400, 2400, '海'), cue(300, 2600)];
  assert.deepEqual(C.repair(x), [cue(300, 2400), cue(2400, 3900, '海')]);
  assert.equal(x[0].end, 2400);
  assert.throws(() => C.repair([cue(5, 8), cue(5, 10)]));
});
test('nested overlap and reading speed warnings', () => {
  const f = C.inspect([cue(0, 5000), cue(1000, 1800), cue(2300, 2650, '小船开得太快了')]);
  assert.deepEqual(f[1], ['重叠']);
  assert.deepEqual(f[2], ['重叠', '过短', '语速快']);
});
test('automatic title fit keeps the intended two lines for 4:3', () => {
  const result = P.fit('我做了3个\n开源工具', 698, 518, (s, k) => [...s].length * k, 244);
  assert.deepEqual(result.rows, ['我做了3个', '开源工具']);
  assert.ok(result.size * 2 * 1.12 <= 518);
});
test('Unicode and narrow boxes do not split surrogate pairs', () => {
  assert.deepEqual(
    P.lines('日🛶船', 2, (s) => [...s].length),
    ['日🛶', '船'],
  );
  assert.equal(P.sizes.length, 5);
});
test('cover pan and zoom always fill the crop', () => {
  for (const [width, height] of [
    [10, 500],
    [2000, 500],
    [500, 500],
  ]) {
    for (const x of [-1, 0, 1])
      for (const y of [-1, 0, 1]) {
        const r = P.imageRect({ width, height }, 620, 300, 1.5, x, y);
        assert.ok(r.left <= 0 && r.top <= 0 && r.left + r.w >= 620 && r.top + r.h >= 300);
      }
  }
});
test('audio time labels and normalized spectrum', () => {
  assert.equal(Soundstage.timecode(64.9), '01:04');
  const a = new Uint8Array(2048);
  assert.ok(Soundstage.spectrum(a, 48000, 4096).every((v) => v === 0));
  a.fill(255);
  const b = Soundstage.spectrum(a, 44100, 4096);
  assert.equal(b.length, 112);
  assert.ok(b.every((v) => v === 1));
});
test('reproducible non-silent PCM with valid WAV header', () => {
  const data = NightFerry.track(16000, 2);
  assert.deepEqual(data, NightFerry.track(16000, 2));
  assert.ok(data.some((x) => Math.abs(x) > 0.1));
  assert.ok(data.every((x) => Number.isFinite(x) && Math.abs(x) <= 1));
  const bytes = Buffer.from(NightFerry.wave(data, 16000));
  assert.equal(bytes.subarray(0, 4).toString(), 'RIFF');
  assert.equal(bytes.readUInt32LE(24), 16000);
  assert.equal(bytes.readUInt32LE(40), data.length * 2);
});
