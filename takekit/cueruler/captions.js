// Shared by the live preview, still export, and every encoded frame.
(function (root) {
  'use strict';
  const seg =
    typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('zh', { granularity: 'grapheme' })
      : null;
  const split = (s) => (seg ? Array.from(seg.segment(s), (v) => v.segment) : Array.from(s));
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  function wrap(raw, width, measure) {
    const result = [];
    for (const line of raw.split('\n')) {
      let row = '';
      for (const word of line.trim().split(/([A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*)/)) {
        const units = /^[a-z0-9]/i.test(word) && measure(word) <= width ? [word] : split(word);
        for (const piece of units) {
          if (row && measure(row + piece) > width) {
            if (row.trim()) result.push(row.trim());
            row = '';
          }
          row += piece;
        }
      }
      if (row.trim()) result.push(row.trim());
    }
    return result;
  }
  function layout(ctx, text, w, h, style) {
    const unit = Math.min(w, h);
    let size = Math.max(8, Math.round((unit * style.size) / 100));
    const min = Math.max(8, Math.round(unit * 0.024));
    for (; size >= min; size -= 1) {
      ctx.font = '700 ' + size + 'px "Microsoft YaHei", "PingFang SC", sans-serif';
      const measure = (s) => ctx.measureText(s).width;
      const rows = wrap(text, w * 0.86, measure);
      const line = size * 1.32;
      const height = rows.length * line + size * 0.28;
      if (height > h * 0.55) continue;
      const y = clamp((h * style.y) / 100, h * 0.035 + height * 0.5, h * 0.965 - height * 0.5);
      const width = Math.max(0, ...rows.map(measure)) + size * 0.92;
      return { rows, line, height, width, y, size, font: ctx.font };
    }
    throw Error('同时显示的字幕太多，请拆分长句或减少重叠。');
  }
  function create(cues, style) {
    const texts = cues.map((c) => CueRuler.plain(c.text).trim());
    const index = CueRuler.buildIndex(cues);
    let cache = null,
      lastKey = '';
    return function draw(ctx, ms) {
      const { width: w, height: h } = ctx.canvas;
      const active = CueRuler.activeIndices(index, ms);
      if (!active.length) return false;
      const key = w + 'x' + h + '/' + active.join(',');
      ctx.save();
      try {
        if (!cache || key !== lastKey) {
          const text = active
            .map((i) => texts[i])
            .filter(Boolean)
            .join('\n');
          if (!text) return false;
          if (text.length > 2400) throw Error('字幕过长，请拆成短句。');
          cache = layout(ctx, text, w, h, style);
          lastKey = key;
        }
        const { rows, line, height, width, y, size, font } = cache;
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        if (style.theme === 'box') {
          ctx.fillStyle = 'rgba(12,14,19,.79)';
          ctx.beginPath();
          ctx.roundRect((w - width) / 2, y - height / 2, width, height, size * 0.23);
          ctx.fill();
        }
        ctx.lineWidth = Math.max(2, size * 0.115);
        ctx.strokeStyle = 'rgba(6,8,16,.95)';
        ctx.fillStyle = style.theme === 'gold' ? '#ffdf65' : '#fffcf7';
        for (const [i, row] of rows.entries()) {
          const top = y + (i - (rows.length - 1) / 2) * line - size * 0.035;
          if (style.theme !== 'box') ctx.strokeText(row, w / 2, top);
          ctx.fillText(row, w / 2, top);
        }
        return true;
      } finally {
        ctx.restore();
      }
    };
  }
  function inspect(cues, length) {
    const errors = cues.findIndex((c) => c.start < 0 || c.end <= c.start);
    if (errors !== -1) throw Error('第 ' + (errors + 1) + ' 条时长无效，请先修改或修复时间冲突。');
    const usable = cues.filter((c) => c.start < length && CueRuler.plain(c.text).trim());
    if (!usable.length) throw Error('没有落在视频时长内的字幕，请先校对时间。');
    return {
      usable,
      skipped: cues.length - usable.length,
      cut: usable.filter((c) => c.end > length).length,
    };
  }
  root.CueCaption = { create, wrap, layout, inspect };
})(globalThis);
