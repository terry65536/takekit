// Each end is relative to the line start. Only the leading language is retimed.
(function (root) {
  'use strict';
  const L = SoundLyrics;
  const check = (ok, message) => {
    if (!ok) throw Error(message);
  };
  const glyphs = new Intl.Segmenter('zh', { granularity: 'grapheme' });
  const words = new Intl.Segmenter('zh', { granularity: 'word' });
  const parts = (s, seg) => Array.from(seg.segment(s), (x) => x.segment);
  function group(text, byChar = false) {
    const chunks = [];
    let prefix = '';
    for (const s of parts(text, byChar ? glyphs : words)) {
      if (/^[\s\p{P}]+$/u.test(s)) {
        if (chunks.length) chunks[chunks.length - 1] += s;
        else prefix += s;
      } else {
        chunks.push(prefix + s);
        prefix = '';
      }
    }
    return chunks.length ? chunks : [text];
  }
  function validateText(text, labels) {
    check(
      labels.length && labels.every((s) => s.trim()) && labels.join('') === text,
      '只能调整分隔位置，请保留原句的文字、空格和标点。',
    );
    const allowed = new Set(Array.from(glyphs.segment(text), (s) => s.index + s.segment.length));
    let n = 0;
    for (const label of labels) {
      n += label.length;
      check(allowed.has(n), '请勿拆开一个完整字符或表情。');
    }
  }
  const blank = (labels, lead = 0) => ({
    lead,
    parts: labels.map((text) => ({ text, end: null })),
  });
  const copy = (line) => ({ lead: line.lead, parts: line.parts.map((p) => ({ ...p })) });
  function original(entry) {
    const { text, points } = entry.lines[0];
    if (!points.length) return blank(group(text));
    const result = { lead: points[0].at, parts: [] };
    let index = 0;
    for (const point of points.slice(1)) {
      result.parts.push({ text: text.slice(index, point.index), end: point.at });
      index = point.index;
    }
    if (index < text.length) result.parts.push({ text: text.slice(index), end: null });
    return result;
  }
  function validate(line, duration) {
    let last = line.lead;
    check(
      Number.isInteger(last) && last >= 0 && last < duration,
      '首词起点超出本句，请先清除词时间。',
    );
    for (const [i, p] of line.parts.entries()) {
      if (p.end === null) continue;
      check(
        Number.isInteger(p.end) && p.end > last && p.end <= duration,
        '第 ' + (i + 1) + ' 个词尾需晚于前一个时间点，且不超过本句末尾。',
      );
      last = p.end;
    }
  }
  function distribute(line, duration) {
    const out = copy(line);
    validate(out, duration);
    let from = 0,
      left = line.lead;
    for (let i = 0; i < out.parts.length; i++) {
      const end = out.parts[i].end;
      if (end === null && i !== out.parts.length - 1) continue;
      const right = end ?? duration,
        n = i - from + 1;
      check(right - left >= n, '剩余时间不够分配，请合并词组或调整已有时间。');
      for (let j = from; j <= i; j++)
        out.parts[j].end = left + Math.round(((j - from + 1) * (right - left)) / n);
      from = i + 1;
      left = right;
    }
    validate(out, duration);
    return out;
  }
  function pointsFor(line) {
    const points = [{ at: line.lead, index: 0 }];
    let index = 0;
    for (const p of line.parts) {
      index += p.text.length;
      if (p.end !== null) points.push({ index, at: p.end });
    }
    return points.length === 1 && !line.lead ? [] : points;
  }
  function marker(ms) {
    check(Number.isSafeInteger(ms) && ms >= 0 && ms < 600000000, '超出 LRC 时间范围。');
    return '<' + L.stamp(ms).slice(1, -1) + '>';
  }
  function body(entry, line) {
    validate(line, entry.end - entry.start);
    if (line.parts.some((p) => p.end !== null)) {
      check(
        line.parts.every((p) => p.end !== null),
        '第 ' + entry.row + ' 行还没完成，请打完或补齐时间。',
      );
    }
    return (
      (line.lead ? marker(entry.start + line.lead) : '') +
      line.parts.map((p) => p.text + (p.end === null ? '' : marker(entry.start + p.end))).join('')
    );
  }
  function withDelay(raw, delay) {
    const before = L.parse(raw);
    if (delay === 0) return raw;
    check(Number.isSafeInteger(delay) && Math.abs(delay) <= 60000, '歌词偏移无效。');
    const net = before.offset - delay;
    check(
      Number.isSafeInteger(net) && Math.abs(net) <= 60000,
      '文件偏移与界面偏移合计超过 60 秒，请先减小偏移。',
    );
    const tag = '[offset:' + net + ']';
    const rx = /^[ \t]*\[offset:[^\]\r\n]*\][ \t]*$/im;
    const cleaned = raw.replace(/^\uFEFF/, '');
    const result = rx.test(cleaned) ? cleaned.replace(rx, tag) : tag + '\n' + cleaned;
    check(L.parse(result).offset === net, '无法合并偏移。');
    return result;
  }
  function rewrite(raw, track, edits) {
    if (!edits.size) return raw;
    const changes = new Map();
    const add = (row, ordinal, value) => {
      if (!changes.has(row)) changes.set(row, new Map());
      changes.get(row).set(ordinal, value);
    };
    for (const [i, line] of edits) {
      const entry = track.entries[i],
        source = entry.lines[0];
      check(line.parts.map((p) => p.text).join('') === source.text, '原歌词已经改变。');
      add(source.row, source.ordinal, body(entry, line));
    }
    const out = [];
    for (const [i, line] of raw.split(/\r\n?|\n/).entries()) {
      const updates = changes.get(i + 1);
      if (!updates) {
        out.push(line);
        continue;
      }
      const tags = [];
      let rest = line.trim(),
        m;
      while ((m = /^\[\d{1,4}:\d{2}(?:\.\d{1,3})?\]/.exec(rest))) {
        tags.push(m[0]);
        rest = rest.slice(m[0].length).trimStart();
      }
      check(tags.length, '无法读取原始行。');
      for (const [j, tag] of tags.entries()) out.push(tag + (updates.get(j) ?? rest));
    }
    let text = out.join('\n');
    let after = L.parse(text);
    const last = track.entries.at(-1);
    // The fallback duration of a final open line depends on its last word.
    // Add an explicit end only if authoring would otherwise change that duration.
    if (after.entries.at(-1).end !== last.end) {
      text = text.replace(/\n*$/, '\n') + L.stamp(last.end) + '\n';
      after = L.parse(text);
    }
    check(
      after.entries.length === track.entries.length &&
        after.entries.every((e, i) => {
          const src = track.entries[i];
          const timing = edits.has(i) ? pointsFor(edits.get(i)) : src.lines[0].points;
          return (
            e.start === src.start &&
            e.end === src.end &&
            e.lines.length === src.lines.length &&
            e.lines.every((l, j) => {
              const expected = j ? src.lines[j].points : timing;
              return (
                l.text === src.lines[j].text &&
                l.points.length === expected.length &&
                l.points.every((p, k) => p.index === expected[k].index && p.at === expected[k].at)
              );
            })
          );
        }),
      '回读结果与歌词不符，请检查时间和分词。',
    );
    return text;
  }
  class Session {
    constructor(raw, delay = 0) {
      this.raw = raw;
      this.track = L.compile({ raw, delay, mode: 'sweep', color: 'gold', enabled: true });
      this.edits = new Map();
      this.undo = [];
      this.redo = [];
      this.initial = new Map();
    }
    entry(i) {
      return this.track.entries[i];
    }
    at(i) {
      if (this.edits.has(i)) return this.edits.get(i);
      if (!this.initial.has(i)) this.initial.set(i, original(this.entry(i)));
      return this.initial.get(i);
    }
    duration(i) {
      return this.entry(i).end - this.entry(i).start;
    }
    put(i, next, focus) {
      validate(next, this.duration(i));
      const before = this.edits.get(i);
      if (before && JSON.stringify(before) === JSON.stringify(next)) return;
      this.undo.push({ i, before, next, focus });
      if (this.undo.length > 100) this.undo.shift();
      this.edits.set(i, next);
      this.redo.length = 0;
    }
    restore(forward = false) {
      const from = forward ? this.redo : this.undo;
      const change = from.pop();
      if (!change) return null;
      (forward ? this.undo : this.redo).push(change);
      const { i } = change,
        data = forward ? change.next : change.before;
      if (data) this.edits.set(i, data);
      else this.edits.delete(i);
      this.focus = change.focus;
      return i;
    }
    regroup(i, labels) {
      validateText(this.entry(i).lines[0].text, labels);
      const current = this.at(i),
        next = blank(labels, current.lead);
      let k = 0;
      const times = new Map(current.parts.map((p) => [(k += p.text.length), p.end]));
      k = 0;
      for (const p of next.parts) p.end = times.get((k += p.text.length)) ?? null;
      this.put(i, next);
    }
    clear(i) {
      const items = this.at(i)
        .parts.map((p) => p.text)
        .filter(Boolean);
      this.put(i, blank(items));
    }
    mark(i, j, end) {
      const next = copy(this.at(i));
      check(next.parts[j] && Number.isInteger(end), '请选择有效的词和时间。');
      next.parts[j].end = end;
      this.put(i, next, j);
    }
    complete(i) {
      this.put(i, distribute(this.at(i), this.duration(i)));
    }
    result() {
      return rewrite(this.raw, this.track, this.edits);
    }
    preview(i) {
      const e = this.entry(i);
      const line = { ...e.lines[0], points: pointsFor(this.at(i)) };
      return { ...this.track, entries: [{ ...e, lines: [line, ...e.lines.slice(1)] }] };
    }
  }
  root.WordTime = { Session, group, withDelay, distribute, pointsFor };
})(globalThis);
