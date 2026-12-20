// Match by time, never by words. Cue indices refer to input order, even for unsorted files.
(function (root) {
  'use strict';
  const C = CueRuler;
  const maxCues = 50000;
  function check(track, name) {
    if (!Array.isArray(track) || !track.length || track.length > maxCues)
      throw Error(name + '需包含 1 至 50000 条字幕。');
    for (const [i, c] of track.entries()) {
      if (
        !Number.isSafeInteger(c.start) ||
        !Number.isSafeInteger(c.end) ||
        c.start < 0 ||
        c.end <= c.start ||
        c.end >= 9999 * 3600000
      )
        throw Error(name + '第 ' + (i + 1) + ' 条时长无效，请先校正。');
      C.cleanText(c.text);
    }
  }
  function read(raw, mode = 'auto') {
    if (!['lines', 'timed', 'auto'].includes(mode)) throw Error('请选择译文格式。');
    if (raw.length > 8 * 1024 * 1024 || /[\uFFFD\0]/.test(raw))
      throw Error('请选择 8 MiB 以内的 UTF-8 译文。');
    const text = raw
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      .trim();
    if (!text) throw Error('请导入第二份字幕，或粘贴每行一句的译文。');
    const timed =
      mode === 'timed' ||
      (mode === 'auto' && (/^WEBVTT(?:\s|$)/.test(text) || text.includes('-->')));
    if (timed) {
      const parsed = C.parse(text);
      check(parsed.cues, '译文');
      return { ...parsed, timed: true };
    }
    const lines = text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => C.cleanText(line));
    if (lines.length > maxCues) throw Error('译文最多 50000 条。');
    return { lines, timed: false, extras: 0 };
  }
  function firstShift(main, other) {
    check(main, '主字幕');
    if (!other.timed) throw Error('逐行译文沿用主字幕时间。');
    const first = (track) => track.reduce((n, c) => Math.min(n, c.start), Infinity);
    return first(main) - first(other.cues);
  }
  function align(main, other, { offset = 0, reverse = false, manual = new Map() } = {}) {
    check(main, '主字幕');
    const timed = other.timed;
    if (!timed && other.lines.length !== main.length)
      throw Error(
        '主字幕 ' +
          main.length +
          ' 条，译文 ' +
          other.lines.length +
          ' 行。请逐行对应，空行会跳过。',
      );
    if (!timed && (offset !== 0 || manual.size)) throw Error('逐行译文沿用主字幕时间。');
    const translated = timed
      ? C.adjust(other.cues, offset)
      : other.lines.map((text, i) => ({ ...main[i], text }));
    for (const [index, target] of manual) {
      if (
        !Number.isInteger(index) ||
        !translated[index] ||
        !Number.isInteger(target) ||
        target < -1 ||
        target >= main.length
      )
        throw Error('手动指定的字幕编号不存在。');
    }
    const byTime = C.buildIndex(main);
    const rows = main.map((c, id) => ({
      id,
      start: c.start,
      end: c.end,
      main: c.text,
      linked: [],
    }));
    let comparisons = 0;
    for (const [index, t] of translated.entries()) {
      const forced = manual.has(index);
      let target = forced ? manual.get(index) : timed ? -1 : index;
      let count = 0,
        overlap = 0,
        distance = Infinity;
      if (timed && !forced) {
        // The prefix maximum skips earlier ranges that cannot intersect this cue.
        let lo = 0,
          hi = byTime.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (byTime[mid].start < t.end) lo = mid + 1;
          else hi = mid;
        }
        for (let pos = lo - 1; pos >= 0 && byTime[pos].latest > t.start; pos--) {
          if (++comparisons > 3000000)
            throw Error('相互重叠的字幕过多，请分段处理或使用逐行译文。');
          const c = byTime[pos];
          const shared = Math.min(c.end, t.end) - Math.max(c.start, t.start);
          if (shared <= 0) continue;
          count++;
          const delta = Math.abs(c.start + c.end - t.start - t.end);
          if (
            shared > overlap ||
            (shared === overlap && (delta < distance || (delta === distance && c.i < target)))
          ) {
            target = c.i;
            overlap = shared;
            distance = delta;
          }
        }
      }
      const item = {
        ...t,
        index,
        forced,
        target,
        weak: timed && !forced && (count > 1 || overlap * 2 < t.end - t.start),
      };
      if (target >= 0) rows[target].linked.push(item);
      else rows.push({ id: null, start: t.start, end: t.end, main: '', linked: [item] });
    }
    rows.sort((a, b) => a.start - b.start);
    let paired = 0,
      separate = 0,
      missing = 0,
      review = 0;
    const cues = rows.map((r) => {
      r.linked.sort((a, b) => a.start - b.start || a.index - b.index);
      if (r.id === null) {
        separate++;
        r.note = '译文单列';
      } else if (!r.linked.length) {
        missing++;
        r.note = '缺译文';
      } else {
        paired++;
        if (r.linked.length > 1) r.note = '多句合并';
        else if (r.linked[0].weak) r.note = '核对时间';
      }
      if (r.note) review++;
      const lines = r.linked.map((c) => c.text);
      if (r.main) reverse ? lines.push(r.main) : lines.unshift(r.main);
      return { start: r.start, end: r.end, text: C.cleanText(lines.join('\n')) };
    });
    return { rows, cues, paired, separate, missing, review, translated: translated.length };
  }
  const mainExample = [
    { start: 300, end: 3000, text: '落日染红了海面。' },
    { start: 3200, end: 6000, text: '一艘小船正驶向对岸。' },
    { start: 6100, end: 9900, text: '天黑之前，我们就能到家。' },
  ];
  const example = [
    'WEBVTT',
    '',
    '00:00:00.900 --> 00:00:03.600',
    'Sunset turns the sea red.',
    '',
    '00:00:03.800 --> 00:00:06.600',
    'A small boat sails for the far shore.',
    '',
    '00:00:06.700 --> 00:00:10.500',
    "We'll be home before dark.",
  ].join('\n');
  root.CuePair = { read, check, firstShift, align, mainExample, example };
})(globalThis);
