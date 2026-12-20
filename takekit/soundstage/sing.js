// Paint lyrics in the safe area below the raised spectrum in all three formats.
(function (root) {
  'use strict';
  const breaker =
    typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      : null;
  function split(text) {
    const glyphs = breaker ? Array.from(breaker.segment(text), (g) => g.segment) : Array.from(text);
    const mid = Math.ceil(glyphs.length / 2);
    let at = mid;
    for (let d = 0; d < Math.min(9, mid / 3); d++) {
      const found = [mid - d, mid + d].find((i) => /\s|[，。！？、]/.test(glyphs[i - 1]));
      if (found) {
        at = found;
        break;
      }
    }
    return [glyphs.slice(0, at).join(''), glyphs.slice(at).join('')];
  }
  function draw(c, g, track, ms) {
    const hit = SoundLyrics.active(track, ms);
    if (!hit) return;
    c.save();
    const { entry, elapsed } = hit,
      area = g.W - 2 * g.edge;
    const rows = [];
    for (const [i, line] of entry.lines.entries()) {
      const size = i ? (g.tall ? 38 : 32) : g.tall ? 60 : g.wide ? 56 : 48;
      c.font = (i ? 550 : 750) + ' ' + size + 'px "Microsoft YaHei","Segoe UI",sans-serif';
      const measure = (s) => c.measureText(s).width;
      const parts = measure(line.text) > area * 1.42 ? split(line.text) : [line.text];
      const widths = parts.map(measure);
      const total = widths.reduce((a, b) => a + b, 0);
      const progress =
        track.mode === 'line'
          ? 1
          : SoundLyrics.fill(line, elapsed, entry.end - entry.start, measure);
      let drawn = 0;
      for (const [j, text] of parts.entries()) {
        const width = widths[j],
          scale = Math.min(1, area / Math.max(1, width));
        rows.push({
          text,
          font: c.font,
          size,
          scale,
          width,
          secondary: !!i,
          amount: Math.min(width, Math.max(0, progress * total - drawn)),
        });
        drawn += width;
      }
    }
    const height = rows.reduce((n, r) => n + 1.34 * r.size, 0);
    const available = g.tall ? 300 : 164;
    const factor = Math.min(1, available / height);
    c.translate(g.W / 2, g.tall ? 1328 : 782);
    c.scale(factor, factor);
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.lineJoin = 'round';
    let pos = -height / 2;
    for (const r of rows) {
      c.save();
      c.translate(0, pos + r.size * 0.67);
      c.scale(r.scale, 1);
      c.font = r.font;
      c.shadowColor = '#080516';
      c.shadowBlur = 7;
      c.strokeStyle = '#110d20cc';
      c.lineWidth = r.secondary ? 3 : 5;
      c.strokeText(r.text, 0, 0);
      c.shadowBlur = 0;
      c.fillStyle = r.secondary ? '#ebe6ef' : '#fffaf4';
      c.fillText(r.text, 0, 0);
      if (!r.secondary && r.amount > 0) {
        c.beginPath();
        c.rect(-r.width / 2 - 4, -r.size, r.amount + 4 + (r.amount >= r.width ? 4 : 0), 2 * r.size);
        c.clip();
        c.fillStyle = track.color;
        c.fillText(r.text, 0, 0);
      }
      c.restore();
      pos += 1.34 * r.size;
    }
    c.restore();
  }
  root.SingLayer = { draw };
})(globalThis);
