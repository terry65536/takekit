// Original demo track “Night Ferry”. Pure PCM synthesis, no samples or assets.
(function (root) {
  'use strict';
  function track(rate = 32000, bars = 32) {
    const beat = 0.5,
      size = Math.round(bars * beat * 4 * rate);
    const out = new Float32Array(size),
      echo = new Float32Array(size);
    const tau = 2 * Math.PI;
    let seed = 7821;
    const noise = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2147483648 - 1;
    function tone(at, note, len, vol, kind) {
      const start = Math.round(at * beat * rate),
        end = Math.min(size, start + Math.round(len * beat * rate));
      const omega = tau * 440 * 2 ** ((note - 69) / 12);
      let last = 0;
      for (let i = start; i < end; i++) {
        const t = (i - start) / rate,
          a = t * omega,
          tail = Math.min(1, (end - i) / rate / (kind === 'pad' ? 0.23 : 0.035));
        let x;
        if (kind === 'kick')
          x = Math.sin(tau * (48 * t + 2.9 * (1 - Math.exp(-38 * t)))) * Math.exp(-10 * t);
        if (kind === 'snare') x = (noise() * 0.72 + Math.sin(1180 * t) * 0.35) * Math.exp(-19 * t);
        if (kind === 'hat') {
          const r = noise();
          x = (r - last) * Math.exp(-46 * t);
          last = r;
        }
        if (kind === 'bass')
          x =
            (Math.sin(a) + 0.23 * Math.sin(2 * a) + 0.1 * Math.sin(3 * a)) *
            Math.min(1, t * 90) *
            Math.exp(-1.8 * t);
        if (kind === 'pad')
          x =
            (Math.sin(a) + 0.6 * Math.sin(a * 1.003) + 0.2 * Math.sin(a * 2)) *
            Math.min(1, t * 4) *
            (0.7 - 0.22 * Math.cos(4 * Math.PI * t));
        if (kind === 'keys')
          x =
            (Math.sin(a + 0.8 * Math.sin(2 * a) * Math.exp(-6 * t)) + 0.26 * Math.sin(2.004 * a)) *
            Math.min(1, t * 140) *
            Math.exp(-3.5 * t);
        out[i] += vol * x * tail;
        if (kind === 'keys') echo[i] += vol * x * tail;
      }
    }
    const chords = [
      [50, 57, 61, 66],
      [52, 59, 62, 68],
      [49, 56, 59, 64],
      [42, 49, 57, 61],
      [50, 57, 61, 64],
      [52, 59, 64, 68],
      [45, 52, 59, 61],
      [47, 54, 57, 62],
    ];
    const motif = [
      [76, 73, 69, 73, 76],
      [71, 68, 64, 71, 73],
      [73, 71, 68, 64, 68],
      [69, 73, 76, 73, 68],
      [66, 69, 73, 76, 78],
      [76, 71, 68, 71, 76],
      [73, 69, 64, 68, 71],
      [69, 66, 62, 66, 71],
    ];
    for (let i = 0; i < bars; i++) {
      const at = i * 4,
        c = chords[i % 8],
        last = i === bars - 1,
        bridge = i >= 16 && i < 20;
      for (const n of c) tone(at, n, 4.25, 0.041, 'pad');
      for (const j of last ? [0] : [0, 1.5, 2.5, 3.5])
        tone(at + j, c[0] - 12, j === 0 ? 1.45 : 0.48, 0.235, 'bass');
      if (!bridge || i === 19) {
        for (const j of last ? [0] : [0, 2, 2.75]) tone(at + j, 0, 0.65, 0.52, 'kick');
        if (!last) for (const j of [1, 3]) tone(at + j, 0, 0.44, 0.19, 'snare');
        if (!last)
          for (let j = 0; j < 8; j++)
            tone(at + j / 2 + (j % 2 ? 0.014 : 0), 0, 0.23, j % 2 ? 0.064 : 0.023, 'hat');
      }
      const notes = motif[i % 8];
      [0, 0.75, 1.5, 2.5, 3.25].forEach((j, k) => {
        if ((last && k > 0) || (i % 4 === 3 && k === 4) || (bridge && k % 2)) return;
        tone(at + j, last ? 69 : notes[k] + (bridge ? -12 : 0), 1.9, 0.14, 'keys');
      });
      if (i % 8 > 3 && !last)
        for (let j = 0; j < 4; j++) tone(at + 0.5 + j, c[3 - j] + 12, 0.77, 0.045, 'keys');
    }
    const delay = Math.round(rate * 0.375);
    for (let i = 0; i < size; i++) {
      if (i >= delay) {
        out[i] += echo[i - delay] * 0.28;
        echo[i] += echo[i - delay] * 0.28;
      }
      out[i] = Math.tanh(out[i] * 1.52) * Math.min(1, (size - i) / rate / 1.25);
    }
    return out;
  }
  function wave(samples, rate = 32000) {
    const bytes = new ArrayBuffer(44 + samples.length * 2),
      v = new DataView(bytes);
    const put = (i, t) => [...t].forEach((c, j) => v.setUint8(i + j, c.charCodeAt(0)));
    put(0, 'RIFF');
    v.setUint32(4, bytes.byteLength - 8, true);
    put(8, 'WAVEfmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    put(36, 'data');
    v.setUint32(40, samples.length * 2, true);
    samples.forEach((x, i) =>
      v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, x)) * 32767), true),
    );
    return bytes;
  }
  root.NightFerry = { track, wave };
})(globalThis);
