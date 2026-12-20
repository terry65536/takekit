// Cue times are integer milliseconds. No DOM dependency.
(function (root) {
  'use strict';
  const z = (n, k = 2) => String(n).padStart(k, '0');
  const limit = 9999 * 3600000;
  function parseTime(str) {
    const m = /^(?:(\d{1,4}):)?(\d{1,2}):(\d\d)[.,](\d{1,3})$/.exec(str.trim());
    if (!m || +m[2] > 59 || +m[3] > 59) throw Error('时间码无效 “' + str.slice(0, 32) + '”');
    return ((+(m[1] || 0) * 60 + +m[2]) * 60 + +m[3]) * 1000 + +m[4].padEnd(3, '0');
  }
  function stamp(ms, format = 'srt') {
    if (!Number.isSafeInteger(ms) || ms < 0 || ms >= limit) throw Error('时间超出可用范围');
    const seconds = Math.floor(ms / 1000);
    return (
      z(Math.floor(seconds / 3600)) +
      ':' +
      z(Math.floor(seconds / 60) % 60) +
      ':' +
      z(seconds % 60) +
      (format === 'vtt' ? '.' : ',') +
      z(ms % 1000, 3)
    );
  }
  function cleanText(s) {
    const text = s.replace(/\r\n?/g, '\n').trim();
    if (!text || /\n[ \t]*\n/.test(text) || text.includes('-->'))
      throw Error('每条字幕都需要正文，正文里不能有空段或时间箭头。');
    return text;
  }
  function parse(raw) {
    if (raw.includes('\uFFFD') || raw.includes('\0')) throw Error('请先将字幕另存为 UTF-8。');
    const source = raw
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      .trim();
    const blocks = source.split(/\n(?:[ \t]*\n)+/);
    const vtt = /^WEBVTT(?:\s|$)/.test(source);
    if (vtt) {
      if (blocks[0].includes('-->')) throw Error('WEBVTT 文件头后需要空一行。');
      blocks.shift();
    }
    const cues = [];
    let extras = 0;
    blocks.forEach((block, j) => {
      if (vtt && /^(NOTE|STYLE|REGION)(\s|$)/.test(block) && !block.includes('-->')) {
        extras++;
        return;
      }
      const lines = block.split('\n');
      const i = lines[0].includes('-->') ? 0 : 1;
      const m = /^\s*(\S+)\s*-->\s*(\S+)(.*)$/.exec(lines[i] || '');
      try {
        if (!m) throw Error('找不到时间行，请检查段落之间是否有空行。');
        if (m[3].includes('-->')) throw Error('一行只能有一组起止时间。');
        if (m[3].trim() || (i && !/^\d+$/.test(lines[0].trim()))) extras++;
        cues.push({
          start: parseTime(m[1]),
          end: parseTime(m[2]),
          text: cleanText(lines.slice(i + 1).join('\n')),
        });
      } catch (e) {
        throw Error('第 ' + (j + 1) + ' 段出错，' + e.message);
      }
    });
    if (!cues.length) throw Error('没有找到字幕。');
    return { cues, extras };
  }
  function serialize(cues, format = 'srt') {
    if (!['srt', 'vtt'].includes(format)) throw Error('未知格式');
    return (
      (format === 'vtt' ? 'WEBVTT\n\n' : '') +
      cues
        .map((c, i) => {
          if (c.end <= c.start) throw Error('第 ' + (i + 1) + ' 条结束时间必须晚于开始时间。');
          return (
            (format === 'srt' ? i + 1 + '\n' : '') +
            stamp(c.start, format) +
            ' --> ' +
            stamp(c.end, format) +
            '\n' +
            cleanText(c.text)
          );
        })
        .join('\n\n') +
      '\n'
    );
  }
  function adjust(cues, offset = 0, drift = 0) {
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(drift))
      throw Error('请输入整数毫秒。');
    const min = cues.reduce((a, c) => Math.min(a, c.start), Infinity);
    const span = cues.reduce((a, c) => Math.max(a, c.end), 0) - min;
    if (drift !== 0 && (span <= 0 || span + drift <= 0))
      throw Error('片尾修正过大，会让时间倒流。');
    const apply = (t) => t + offset + (drift ? Math.round(((t - min) * drift) / span) : 0);
    return cues.map((c, i) => {
      const start = apply(c.start),
        end = apply(c.end);
      if (start < 0 || end < 0) throw Error('第 ' + (i + 1) + ' 条会早于 0 秒，请减小提前量。');
      if (end <= start && c.end > c.start) throw Error('调整后有字幕不足 1 毫秒。');
      stamp(start);
      stamp(end);
      return { ...c, start, end };
    });
  }
  function inspect(cues, maxRate = 10) {
    let activeEnd = -1;
    const overlap = new Set();
    for (const { start, end, i } of buildIndex(cues)) {
      if (end <= start) continue;
      if (start < activeEnd) overlap.add(i);
      activeEnd = Math.max(activeEnd, end);
    }
    return cues.map((c, i) => {
      const flags = [],
        ms = c.end - c.start;
      if (i && c.start < cues[i - 1].start) flags.push('乱序');
      if (overlap.has(i)) flags.push('重叠');
      if (ms <= 0) flags.push('时长无效');
      else {
        if (ms < 600) flags.push('过短');
        const length = Array.from(plain(c.text).replace(/\s/g, '')).length;
        if ((length * 1000) / ms > maxRate) flags.push('语速快');
      }

      return flags;
    });
  }
  function repair(cues) {
    const list = cues.map((c) => ({ ...c })).sort((a, b) => a.start - b.start);
    for (let i = 0; i < list.length; i++) {
      const cur = list[i],
        next = list[i + 1];
      if (cur.end <= cur.start) cur.end = cur.start + 1500;
      if (next && next.start === cur.start) throw Error('有多条字幕同时开始，请先手动修改起点。');
      if (next && cur.end > next.start) cur.end = next.start;
      stamp(cur.end);
    }
    return list;
  }

  function plain(text) {
    // Keep actual comparison operators, remove only recognized subtitle markup.
    const entities = { lt: '<', gt: '>', amp: '&', nbsp: ' ', quot: '"', apos: "'" };
    return text
      .replace(
        /<\/?(?:(?:i|b|u|ruby|rt|font|lang|v|c)(?=[ .>])[^>]*|(?:\d+:)?\d\d:\d\d\.\d{3})>/gi,
        '',
      )
      .replace(/\{\\[^}\n]*\}/g, '')
      .replace(/&(amp|lt|gt|nbsp|quot|apos);/g, (_, name) => entities[name]);
  }
  // Time index for seeking in either direction, including overlapping cues.
  function buildIndex(cues) {
    const sorted = cues
      .map(({ start, end }, i) => ({ start, end, i }))
      .sort((a, b) => a.start - b.start);
    let latest = -1;
    for (const c of sorted) {
      latest = Math.max(latest, c.end);
      c.latest = latest;
    }
    return sorted;
  }
  function activeIndices(index, ms) {
    let lo = 0,
      hi = index.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (index[mid].start <= ms) lo = mid + 1;
      else hi = mid;
    }
    const active = [];
    for (let i = lo - 1; i >= 0 && index[i].latest > ms; i--)
      if (index[i].end > ms) active.push(index[i].i);
    return active.reverse();
  }
  root.CueRuler = {
    plain,
    buildIndex,
    activeIndices,
    parseTime,
    stamp,
    cleanText,
    parse,
    serialize,
    inspect,
    adjust,
    repair,
  };
})(globalThis);
