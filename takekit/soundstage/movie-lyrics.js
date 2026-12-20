// All video decisions are made on presentation timestamps, including variable frame rate clips.
(function (root) {
  'use strict';
  const K = TakeKaraoke;
  const check = (ok, message) => {
    if (!ok) throw Error(message);
  };
  const font = (size, j) =>
    (j ? 500 : 700) + ' ' + size + 'px "Microsoft YaHei", "Segoe UI", sans-serif';
  function draw(c, e, rows, pack, ms, stroke = 1) {
    for (const [j, line] of e.lines.entries()) {
      const { x, y, scale, size } = rows[j];
      c.save();
      c.translate(x, y);
      c.scale(scale / 100, 1);
      c.font = font(size, j);
      c.textBaseline = 'middle';
      c.textAlign = 'center';
      c.lineJoin = 'round';
      c.strokeStyle = '#1d1120';
      c.lineWidth = (j ? 4 : 6) * stroke;
      c.strokeText(line.text, 0, 0);
      c.fillStyle = j ? '#ebe6ef' : '#fffaf4';
      c.fillText(line.text, 0, 0);
      if (!j) {
        const width = (s) => c.measureText(s).width;
        const fill = K.fraction(e, ms, pack.effect, width);
        if (fill > 0) {
          const w = width(line.text),
            extra = 4 * stroke;
          c.beginPath();
          c.rect(-w / 2 - extra, -size, w * fill + extra * (fill >= 1 ? 2 : 1), size * 2);
          c.clip();
          c.fillStyle = pack.color;
          c.fillText(line.text, 0, 0);
        }
      }
      c.restore();
    }
  }
  // Use original LRC millisecond boundaries here. ASS-only rounding does not affect the movie.
  function precise(entry) {
    const { text, points } = entry.lines[0];
    const segments = [];
    let from = 0,
      start = entry.start;
    function add(to, end) {
      if (to > from) segments.push({ from, to, start, end });
      from = to;
      start = end;
    }
    for (const point of points) add(point.index, entry.start + point.at);
    if (from < text.length) add(text.length, entry.end);
    return { ...entry, segments };
  }
  function lower(times, value) {
    let lo = 0,
      hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (times[mid] < value) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function frameAt(times, us) {
    return Math.max(0, lower(times, Math.floor(us) + 1) - 1);
  }
  function describe(video, hasAudio) {
    const boundaries = new Float64Array(video.ordered.length + 1);
    if (video.ticks) {
      for (let i = 0; i < video.ticks.length; i++)
        boundaries[i + 1] = boundaries[i] + video.ticks[i];
    }
    return {
      boundaries: video.ticks ? boundaries : null,
      scale: video.scale,
      width: video.width,
      height: video.height,
      duration: video.length,
      times: Float64Array.from(video.ordered, (p) => p.ts),
      hasAudio,
    };
  }
  function elapsed(meta, from, to) {
    if (meta.boundaries)
      return Math.round(((meta.boundaries[to] - meta.boundaries[from]) * 1000) / meta.scale);
    return Math.round(((meta.times[to] ?? meta.duration * 1000) - meta.times[from]) / 1000);
  }
  function lineRange(meta, track, index) {
    const { times } = meta;
    const hit = SoundLyrics.active(track, times[index] / 1000);
    if (!hit) return null;
    const { start, end } = hit.entry;
    return {
      from: lower(times, (start + track.delta) * 1000),
      to: lower(times, (end + track.delta) * 1000),
    };
  }
  function plan(pack, meta, offset, trim = null) {
    check(
      Number.isSafeInteger(offset) && Math.abs(offset) <= 300000,
      '请输入 ±300000 毫秒以内的整数偏移。',
    );
    const { times, duration } = meta;
    const left = trim?.from ?? 0,
      right = trim?.to ?? times.length;
    check(
      Number.isInteger(left) &&
        Number.isInteger(right) &&
        left >= 0 &&
        right <= times.length &&
        left < right,
      '选区超出视频范围。',
    );
    const entries = pack.entries.map(precise);
    const cues = [],
      ranges = [];
    const length = trim ? elapsed(meta, left, right) : duration;
    let skipped = 0,
      cut = 0,
      frames = 0,
      first = null;
    for (const e of entries) {
      const a = lower(times, (e.start + offset) * 1000),
        b = lower(times, (e.end + offset) * 1000);
      const from = Math.max(a, left),
        to = Math.min(b, right);
      if (from >= to) {
        skipped++;
        continue;
      }
      first ??= from;
      ranges.push({ from, to, number: e.number });
      // Match the frames actually painted, including blank handles around a line.
      cues.push({
        start: elapsed(meta, left, from),
        end: to === right ? length : elapsed(meta, left, to),
        text: e.lines.map((l) => l.text).join('\n'),
      });
      frames += to - from;
      if (a < left || b > right || e.start + offset < 0 || e.end + offset > duration) cut++;
    }
    return {
      track: { entries, delta: offset },
      ranges,
      cues,
      length,
      frames,
      first,
      skipped,
      cut,
      used: entries.length - skipped,
    };
  }
  function subtitle({ cues, length }) {
    check(
      cues.length && cues.every((c) => c.start >= 0 && c.end > c.start && c.end <= length),
      '选区内的歌词不足一毫秒，无法保存 SRT。',
    );
    const text = CueRuler.serialize(cues);
    check(
      JSON.stringify(CueRuler.parse(text).cues) === JSON.stringify(cues),
      'SRT 回读不一致，请检查歌词。',
    );
    return text;
  }
  function layout(entry, width, height, { position, size }, measure) {
    check(
      Number.isFinite(position) &&
        position >= 10 &&
        position <= 90 &&
        Number.isFinite(size) &&
        size >= 65 &&
        size <= 140,
      '请检查字号和垂直位置。',
    );
    const base = Math.min(width, height) / 1080;
    const preset = width > height ? [78, 45] : height > width ? [73, 46] : [64, 40];
    const sizes = preset.map((s) => (s * base * size) / 100);
    const second = entry.lines.length === 2;
    const lineSpan = second ? (sizes[0] + sizes[1]) * 0.61 : 0;
    const top = second ? (lineSpan * sizes[1]) / (sizes[0] + sizes[1]) : 0;
    const padding = base * 14;
    const heightAbove = top + sizes[0] * 0.65 + padding;
    const heightBelow = lineSpan - top + sizes[second ? 1 : 0] * 0.65 + padding;
    const center = Math.max(heightAbove, Math.min(height - heightBelow, (position * height) / 100));
    let longest = 0;
    const rows = entry.lines.map((line, j) => {
      const length = measure(line.text, sizes[j], j);
      check(Number.isFinite(length) && length >= 0, '无法测量字宽。');
      const scale = Math.min(1, (width * 0.86) / Math.max(1, length));
      longest = Math.max(longest, length * scale);
      return { size: sizes[j], x: width / 2, y: center - top + j * lineSpan, scale: scale * 100 };
    });
    return {
      rows,
      base,
      plate: [
        (width - longest) / 2 - padding * 1.5,
        center - heightAbove,
        longest + 3 * padding,
        heightAbove + heightBelow,
        padding,
      ],
    };
  }
  function layer(pack, meta, timing, style) {
    const cache = new Map();
    return (ctx, ms) => {
      const hit = SoundLyrics.active(timing.track, ms);
      if (!hit) return false;
      if (!cache.has(hit.index)) {
        const measure = (text, size, j) => {
          ctx.font = font(size, j);
          return ctx.measureText(text).width;
        };
        cache.set(hit.index, layout(hit.entry, meta.width, meta.height, style, measure));
      }
      const { rows, base, plate } = cache.get(hit.index);
      if (style.plate) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(...plate);
        ctx.fillStyle = 'rgba(8, 10, 20, .72)';
        ctx.fill();
        ctx.restore();
      }
      draw(ctx, hit.entry, rows, pack, ms - timing.track.delta, base);
      return true;
    };
  }
  function verifySource(v, meta) {
    if (
      v.width !== meta.width ||
      v.height !== meta.height ||
      v.ordered.length !== meta.times.length ||
      v.scale !== meta.scale ||
      v.ordered.some(
        (x, i) =>
          x.ts !== meta.times[i] || v.ticks[i] !== meta.boundaries[i + 1] - meta.boundaries[i],
      )
    )
      throw Error('原片时间表已改变，请重新选择视频。');
  }
  root.MovieLayer = {
    verifySource,
    font,
    draw,
    precise,
    frameAt,
    describe,
    plan,
    lineRange,
    layout,
    layer,
    subtitle,
    elapsed,
  };
})(globalThis);
