// Shared by Soundstage and CueRuler. Internal times are integer milliseconds.
(function (root) {
  'use strict';
  const MAX_BYTES = 512 * 1024,
    MAX_ROWS = 4000;
  const check = (ok, message) => {
    if (!ok) throw Error(message);
  };
  const colors = { gold: '#ffdc62', mint: '#73ffe1', rose: '#ff9bce' };
  const demo =
    [
      '[ti:夜航]',
      '[00:00.300]落日<00:01.080>染红了<00:02.040>海面。<00:02.880>',
      '[00:00.300]Sunset turns the sea red.',
      '[00:03.000]',
      '[00:03.200]一艘小船<00:04.460>正驶向<00:05.300>对岸。<00:05.920>',
      '[00:03.200]A small boat sails for the far shore.',
      '[00:06.000]',
      '[00:06.100]天黑之前，<00:07.380>我们就能<00:08.800>到家。<00:09.660>',
      "[00:06.100]We'll be home before dark.",
      '[00:09.900]',
    ].join('\n') + '\n';
  const stamp = (ms) =>
    '[' +
    String(Math.floor(ms / 60000)).padStart(2, '0') +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0') +
    ']';
  const parseStamp = ([, min, sec, frac = '']) => {
    check(+sec <= 59, '秒数不能超过 59。');
    return (+min * 60 + +sec) * 1000 + +frac.padEnd(3, '0');
  };
  const timeTag = /^\[(\d{1,4}):(\d{2})(?:\.(\d{1,3}))?\]/;
  function words(raw, start) {
    let cursor = 0,
      text = '',
      previous = -1;
    const points = [];
    for (const match of raw.matchAll(/<(\d{1,4}):(\d{2})(?:\.(\d{1,3}))?>/g)) {
      text += raw.slice(cursor, match.index);
      const ms = parseStamp(match);
      check(ms >= start && ms > previous, '词时间必须从本句开始依次递增。');
      if (!points.length && text.trim()) points.push({ at: 0, index: 0 });
      if (!text.trim()) text = '';
      check(!points.length || ms - start > points.at(-1).at, '两个词不能挤在同一时间。');
      points.push({ at: ms - start, index: text.length });
      cursor = match.index + match[0].length;
      previous = ms;
    }
    text = (text + raw.slice(cursor)).trimEnd();
    check(!/<\d+:/.test(text), '词时间标签无效。');
    check(text.length <= 160, '每行最多 160 个字符，请拆成短句。');
    check(!points.length || text.length, '词时间后缺少正文。');
    for (const point of points) point.index = Math.min(point.index, text.length);
    return { text, points };
  }
  function parse(raw) {
    check(
      typeof raw === 'string' &&
        raw.length <= MAX_BYTES &&
        new TextEncoder().encode(raw).length <= MAX_BYTES,
      'LRC 文件不能超过 512 KiB。',
    );
    check(!/[\u0000\uFFFD\uD800-\uDFFF]/u.test(raw), '请使用 UTF-8 编码的歌词。');
    const byTime = new Map();
    let count = 0,
      offset = null;
    for (const [i, v] of raw
      .replace(/^\uFEFF/, '')
      .split(/\r\n?|\n/)
      .entries()) {
      let line = v.trim();
      if (!line) continue;
      try {
        if (/^\[offset:/i.test(line)) {
          const m = /^\[offset:\s*([+-]?\d+)\s*\]$/i.exec(line);
          check(
            m && offset === null && Math.abs(+m[1]) <= 60000,
            '只允许一个 ±60000 毫秒以内的 offset。',
          );
          offset = +m[1];
          continue;
        }
        if (/^\[[a-z][a-z0-9_-]*:[^\]]*\]$/i.test(line)) continue;
        const starts = [];
        let match;
        while ((match = timeTag.exec(line))) {
          check(++count <= MAX_ROWS, '最多 4000 个行时间标签。');
          starts.push(parseStamp(match));
          line = line.slice(match[0].length).trimStart();
        }
        check(starts.length && !/^\[\d+:/.test(line), '每句开头需要 [分:秒.毫秒]。');
        const item = words(line, starts[0]);
        check(starts.length === 1 || !item.points.length, '逐词歌词请分行写时间。');
        for (const [ordinal, ms] of starts.entries()) {
          const entry = byTime.get(ms) || { start: ms, lines: [], row: i + 1 };
          check(entry.lines.length < 2, '同一时间最多显示两行。');
          if (item.text) entry.lines.push({ ...item, row: i + 1, ordinal });
          byTime.set(ms, entry);
        }
      } catch (e) {
        throw Error('第 ' + (i + 1) + ' 行，' + e.message);
      }
    }
    const all = [...byTime.values()].sort((a, b) => a.start - b.start);
    const entries = [];
    for (const [i, item] of all.entries()) {
      if (!item.lines.length) continue;
      const last = Math.max(...item.lines.map((l) => l.points.at(-1)?.at || 0));
      const end = all[i + 1]?.start ?? item.start + Math.max(6000, last + 1000);
      check(item.start + last <= end, '第 ' + item.row + ' 行的词时间超出下一句。');
      entries.push({ ...item, end });
    }
    check(entries.length, '没有带时间的歌词。');
    return { entries, offset: offset ?? 0 };
  }
  function compile(state) {
    check(
      state &&
        typeof state.enabled === 'boolean' &&
        ['sweep', 'line'].includes(state.mode) &&
        Object.hasOwn(colors, state.color) &&
        typeof state.color === 'string' &&
        Number.isSafeInteger(state.delay) &&
        Math.abs(state.delay) <= 60000,
      '歌词设置无效。',
    );
    const timeline = parse(state.raw);
    return {
      ...timeline,
      delta: state.delay - timeline.offset,
      mode: state.mode,
      color: colors[state.color],
    };
  }
  function active(track, ms) {
    const t = ms - track.delta;
    let lo = 0,
      hi = track.entries.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (track.entries[mid].start <= t) lo = mid + 1;
      else hi = mid;
    }
    const entry = track.entries[lo - 1];
    return entry && t < entry.end ? { entry, index: lo - 1, elapsed: t - entry.start } : null;
  }
  // Interpolate the width of the current word using measured prefixes, not code-unit counts.
  function fill(line, elapsed, duration, measure) {
    const pts = line.points;
    if (!pts.length) return Math.max(0, Math.min(1, elapsed / duration));
    let i = 0;
    while (i < pts.length && pts[i].at <= elapsed) i++;
    if (i === 0) return 0;
    const a = pts[i - 1],
      b = pts[i] || { at: duration, index: line.text.length };
    const width = measure(line.text) || 1,
      from = measure(line.text.slice(0, a.index)),
      to = measure(line.text.slice(0, b.index));
    const ratio = b.at === a.at ? 1 : Math.min(1, (elapsed - a.at) / (b.at - a.at));
    return Math.max(0, Math.min(1, (from + (to - from) * ratio) / width));
  }
  function serialize(cues) {
    check(
      Array.isArray(cues) && cues.length && cues.length <= MAX_ROWS,
      '请选择 1 至 4000 条字幕。',
    );
    const result = [];
    for (const [i, c] of cues.entries()) {
      const error = '第 ' + (i + 1) + ' 条';
      check(
        Number.isSafeInteger(c.start) &&
          Number.isSafeInteger(c.end) &&
          c.start >= 0 &&
          c.end > c.start &&
          c.end < 600000000,
        error + '时间无效，请先校对。',
      );
      check(!i || c.start >= cues[i - 1].end, error + '乱序或重叠，请先整理时间轴。');
      const lines = c.text.split(/\r\n?|\n/).map((s) => s.trim());
      check(
        lines.length <= 2 && lines.every((s) => s && !/^\[\d+:|<\d+:/.test(s)),
        error + '请保留一到两行纯文本，避免嵌入时间标签。',
      );
      for (const line of lines) result.push(stamp(c.start) + line);
      if (cues[i + 1]?.start !== c.end) result.push(stamp(c.end));
    }
    const raw = result.join('\n') + '\n';
    parse(raw);
    return raw;
  }
  root.SoundLyrics = { parse, compile, active, fill, serialize, stamp, colors, demo, MAX_BYTES };
})(globalThis);
