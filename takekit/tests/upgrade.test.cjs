const test = require('node:test'),
  assert = require('node:assert/strict');
require('../soundstage/mp4.js');
require('../soundstage/encode.js');
require('../cueruler/core.js');
require('../coverpress/layout.js');
require('../coverpress/archive.js');
const C = CueRuler;
test('the clip plan counts video frames and audio samples together', () => {
  assert.deepEqual(TakeEncode.plan(6, 16, 64), {
    frames: 250,
    startSample: 288000,
    samples: 480000,
  });
  assert.equal(TakeEncode.plan(0.125, 0.427, 1).frames, 8);
  for (const bad of [
    [0, 0, 10],
    [-1, 3, 4],
    [5, 3, 12],
    [0, 12, 11],
    [0, 301, 400],
    [NaN, 5, 20],
  ])
    assert.throws(() => TakeEncode.plan(...bad));
});
test('offline FFT finds a 375 Hz sine at bin 32, and reports silence at rest', () => {
  const spectrum = TakeEncode.analyzer(),
    z = new Float32Array(4096);
  assert.ok(spectrum(z, z, 2048).every((x) => x === 0));
  const wave = Float32Array.from(z, (_, i) => 0.1 * Math.sin((i * 2 * Math.PI * 375) / 48000));
  const bins = spectrum(wave, wave, 2048);
  assert.equal(bins.indexOf(Math.max(...bins)), 32);
});
test('muxer refuses absent keyframe and timestamp gaps', () => {
  const item = { key: false, data: new Uint8Array(4), ts: 0 };
  const video = { items: [item], config: new Uint8Array(4) },
    audio = { items: [item, item] };
  assert.throws(() => TakeMP4.mux({ video, audio }), /缺少/);
  assert.throws(
    () => TakeMP4.mux({ video: { ...video, items: [{ ...item, key: true, ts: 40000 }] }, audio }),
    /丢失/,
  );
});
test('plain text keeps comparisons, line breaks and non-tag content', () => {
  assert.equal(C.plain('<v 陈>海面</v>\n<i>Water &amp; light</i>'), '海面\nWater & light');
  assert.equal(C.plain('2 < 3 > 1 <未知>'), '2 < 3 > 1 <未知>');
  assert.equal(C.plain('<00:02.500><c.green>hello</c>'), 'hello');
});
test('subtitle index handles overlapping, unsorted and adjacent cues', () => {
  const list = [
    { start: 20, end: 40 },
    { start: 0, end: 30 },
    { start: 40, end: 50 },
  ];
  const index = C.buildIndex(list);
  assert.deepEqual(C.activeIndices(index, 25), [1, 0]);
  assert.deepEqual(C.activeIndices(index, 40), [2]);
  assert.deepEqual(C.activeIndices(index, 50), []);
  assert.deepEqual(C.activeIndices(index, 9), [1]);
});
test('out-of-order disjoint intervals are not overlaps', () => {
  const cues = [
    { start: 2100, end: 2500, text: 'A' },
    { start: 0, end: 1500, text: 'B' },
  ];
  assert.deepEqual(C.inspect(cues)[1], ['乱序']);
});
test('headlines wrap by grapheme and respect narrow boxes', () => {
  const single = '👩‍💻';
  assert.deepEqual(
    CoverPress.lines(single + single, 1, (s) => (s === single ? 1 : 2)),
    [single, single],
  );
  const fit = CoverPress.fit(Array(31).fill('夜').join('\n'), 200, 290, (s) => s.length * 10, 80);
  assert.equal(fit.rows.length, 31);
  assert.ok(fit.size * 1.12 * 31 <= 290);
});
test('all five crops have nonnegative drag travel', () => {
  for (let ratio = 0; ratio < 5; ratio++) {
    const { dx, dy } = CoverPress.cropRange({
      ratio,
      image: { width: 1920, height: 1080 },
      zoom: 1.25,
    });
    assert.ok(dx > 0 && dy > 0);
  }
});
test('ZIP store record contains standard CRC and central directory', async () => {
  const archive = await CoverArchive.zip([{ name: 'a.txt', blob: new Blob(['123456789']) }]);
  const buf = Buffer.from(await archive.arrayBuffer());
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  assert.equal(buf.readUInt32LE(14), 0xcbf43926);
  assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054b50);
  const offset = buf.readUInt32LE(buf.length - 6);
  assert.equal(buf.readUInt32LE(offset), 0x02014b50);
});
