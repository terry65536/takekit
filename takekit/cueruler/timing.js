// All positions are integer milliseconds. No media or DOM dependency.
(function (root) {
  'use strict';
  const limit = 9999 * 3600000;
  function time(n) {
    if (!Number.isSafeInteger(n) || n < 0 || n >= limit)
      throw Error('请输入有效时间，精确到毫秒。');
  }
  function parse(raw) {
    if (raw.includes('\uFFFD') || raw.includes('\0')) throw Error('请使用 UTF-8 编码的 TXT。');
    if (raw.length > 500000) throw Error('文稿超过 50 万字符，请分段制作。');
    const lines = raw
      .replace(/^\uFEFF/, '')
      .split(/\r\n?|\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!lines.length) throw Error('请先输入文稿，每行一句。');
    if (lines.length > 10000) throw Error('每次最多导入一万句，请拆分文稿。');
    return lines.map((s, i) => {
      if (s.includes('-->'))
        throw Error('第 ' + (i + 1) + ' 行含时间箭头。已有时间码请直接导入 SRT 或 VTT。');
      if (!CueRuler.plain(s).trim()) throw Error('第 ' + (i + 1) + ' 行缺少可显示的文字。');
      return CueRuler.cleanText(s);
    });
  }
  // Allocate a small base duration per line, then split the rest by visible
  // characters. Round cumulative boundaries, never the individual durations.
  function distribute(lines, start, end) {
    time(start);
    time(end);
    if (!lines.length || end <= start) throw Error('结束时间必须晚于开始时间。');
    const span = end - start;
    if (span < lines.length * 100) throw Error('选区太短，每句至少需要 0.1 秒。');
    const base = Math.min(600, Math.floor(span / (2 * lines.length)));
    const weights = lines.map((s) =>
      Math.max(1, Array.from(CueRuler.plain(s).replace(/\s/g, '')).length),
    );
    const total = weights.reduce((n, w) => n + w, 0);
    let count = 0,
      at = start;
    return lines.map((text, i) => {
      const from = at;
      count += weights[i];
      at = start + base * (i + 1) + Math.round((span - base * lines.length) * (count / total));
      return { start: from, end: at, text };
    });
  }
  // A tap may close a line AND start the next. A single undo reverses both.
  class Marks {
    constructor(lines, duration) {
      time(duration);
      if (!duration || !lines.length) throw Error('请载入音视频和文稿。');
      this.lines = lines;
      this.duration = duration;
      this.cues = [];
      this.start = null;
      this.history = [];
    }
    get done() {
      return this.cues.length === this.lines.length;
    }
    get active() {
      return this.start !== null;
    }
    get last() {
      return this.cues.at(-1)?.end ?? 0;
    }
    tap(ms, stop = false) {
      time(ms);
      if (this.done) throw Error('全部标记完成，可回放检查。');
      if (stop && !this.active) throw Error('请先标记这一句的开始。');
      if (
        ms > this.duration ||
        (ms === this.duration && (!this.active || this.cues.length + 1 < this.lines.length))
      )
        throw Error('已到片尾，请回退后再标记。');
      if (this.active && ms <= this.start)
        throw Error('结束时间必须晚于本句开始。可撤回上一个点。');
      if (ms < this.last) throw Error('不能早于上一句结束时间，请先撤回。');
      this.history.push({ length: this.cues.length, start: this.start, at: ms });
      if (this.active)
        this.cues.push({ start: this.start, end: ms, text: this.lines[this.cues.length] });
      this.start = stop || this.done ? null : ms;
    }
    undo() {
      const old = this.history.pop();
      if (!old) return;
      this.cues.length = old.length;
      this.start = old.start;
      return old.at;
    }
  }
  // Return absolute peaks across all audio channels, one column per bin.
  function peaks(channels, bins) {
    if (!Number.isInteger(bins) || bins < 1 || bins > 8192) throw Error('无效的波形宽度。');
    const out = new Float32Array(bins);
    for (const channel of channels) {
      for (let i = 0; i < bins; i++) {
        let peak = out[i];
        const end = Math.floor(((i + 1) * channel.length) / bins);
        for (let n = Math.floor((i * channel.length) / bins); n < end; n++)
          peak = Math.max(peak, Math.abs(channel[n]));
        out[i] = peak;
      }
    }
    return out;
  }
  root.CueTiming = { parse, distribute, Marks, peaks };
})(globalThis);
