// Local timed-text interchange. BCC values are seconds, the editor uses integer ms.
(function (root) {
  'use strict';
  const C = CueRuler,
    max = 8 * 1024 * 1024,
    encoder = new TextEncoder();
  const check = (ok, message) => {
    if (!ok) throw Error(message);
  };
  function plainText(value) {
    check(
      typeof value === 'string' && !/[\u0000\uFFFD\uD800-\uDFFF]/u.test(value),
      '正文必须是有效的 UTF-8 文本。',
    );
    return C.cleanText(value);
  }
  // Represent BCC literals in the existing SRT/VTT editor without interpreting
  // a literal tag (or a second entity) as formatting on a subsequent export.
  function escaped(text) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function time(value) {
    check(typeof value === 'number' && Number.isFinite(value) && value >= 0, '时间需为非负秒数。');
    const ms = Math.round(value * 1000);
    C.stamp(ms);
    return ms;
  }
  function read(raw) {
    check(
      typeof raw === 'string' && encoder.encode(raw).length <= max && !raw.includes('\uFFFD'),
      '请选择 8 MiB 以内的 UTF-8 BCC。',
    );
    let data;
    try {
      data = JSON.parse(raw.replace(/^\uFEFF/, '').trim());
    } catch {
      throw Error('BCC 文件不是有效的 JSON。');
    }
    check(
      Array.isArray(data?.body) && data.body.length && data.body.length <= 100000,
      'BCC 的 body 需包含 1 至 100000 条字幕。',
    );
    const cues = data.body.map((row, i) => {
      try {
        const start = time(row?.from),
          end = time(row?.to);
        check(end > start, '按毫秒取整后，结束时间需晚于开始时间。');
        const literal = plainText(row.content),
          text = escaped(literal);
        check(C.plain(text) === literal, '正文中含不兼容的样式控制符。');
        return { start, end, text };
      } catch (e) {
        throw Error('BCC 第 ' + (i + 1) + ' 条，' + e.message);
      }
    });
    return { cues, extras: 1 };
  }
  function analyze(cues, { plain = false, length = 0 } = {}) {
    check(
      Array.isArray(cues) && cues.length > 0 && cues.length <= 100000,
      '每轨需包含 1 至 100000 条。',
    );
    let invalid = 0,
      blocks = 0,
      warnings = 0,
      previous = -1,
      farthest = 0,
      tail = 0;
    const rows = cues.map(({ start, end, text }, i) => {
      const errors = [],
        notes = [];
      let clean = '',
        lines = [];
      try {
        clean = plainText(plain ? text : C.plain(text));
        lines = clean.split('\n').map((s) => s.trim());
        check(lines.every(Boolean), '含空行');
      } catch {
        errors.push('正文无效');
      }
      if (lines.length !== 2 && !invalid) invalid = i + 1;
      let valid = true;
      try {
        C.stamp(start);
        C.stamp(end);
        valid = end > start;
      } catch {
        valid = false;
      }
      if (!valid) errors.push('时长无效');
      else {
        if (start < previous) errors.push('顺序颠倒');
        else if (start < farthest) errors.push('时间重叠');
        if (end - start < 600) notes.push('不足 0.6 秒');
        if (length > 0 && end > length) notes.push('超出片尾');
        previous = start;
        farthest = Math.max(farthest, end);
        tail = Math.max(tail, end);
      }
      if (errors.length) blocks++;
      if (notes.length) warnings++;
      return { start, end, text: clean, lines, errors, notes };
    });
    return { rows, invalid, blocks, warnings, tail };
  }
  function splitTracks(report, options) {
    return CueSoft.tracks(report, options).map((t) => ({ ...t, report }));
  }
  function embedded(input, length) {
    check(input.length >= 1 && input.length <= 3, '请选择一至三条内嵌字幕。');
    return input.map(({ lang, label, cues }) => {
      check(/^[a-z]{3}$/.test(lang), '字幕轨的语言标记无效。');
      return { lang, label, line: -1, report: analyze(cues, { plain: true, length }) };
    });
  }
  const textFor = (row, track) => (track.line < 0 ? row.text : row.lines[track.line]);
  function content(track, format) {
    const report = track.report;
    check(!report.blocks, '请先修正标记的问题。');
    if (format === 'bcc') {
      const body = report.rows.map((r) => ({
        from: r.start / 1000,
        to: r.end / 1000,
        location: 2,
        content: textFor(r, track),
      }));
      return (
        JSON.stringify({
          font_size: 0.4,
          font_color: '#FFFFFF',
          background_alpha: 0.5,
          background_color: '#000000',
          Stroke: 'none',
          body,
        }) + '\n'
      );
    }
    check(['srt', 'vtt'].includes(format), '未知字幕格式。');
    return C.serialize(
      report.rows.map((r) => ({ start: r.start, end: r.end, text: escaped(textFor(r, track)) })),
      format,
    );
  }
  function make(track, format, index) {
    check(
      Number.isInteger(index) && index >= 0 && index < 3 && /^[a-z]{3}$/.test(track.lang),
      '文件编号或语言无效。',
    );
    const name = '0' + (index + 1) + '-' + track.lang + '.' + format;
    const raw = content(track, format);
    const blob = new Blob([raw], {
      type:
        format === 'bcc'
          ? 'application/json;charset=utf-8'
          : format === 'vtt'
            ? 'text/vtt;charset=utf-8'
            : 'application/x-subrip;charset=utf-8',
    });
    check(blob.size <= max, name + ' 超出 8 MiB，请先分成短片。');
    const decoded = (format === 'bcc' ? read(raw) : C.parse(raw)).cues;
    check(
      decoded.length === track.report.rows.length &&
        decoded.every((cue, i) => {
          const row = track.report.rows[i];
          return (
            cue.start === row.start &&
            cue.end === row.end &&
            C.plain(cue.text) === textFor(row, track)
          );
        }),
      name + ' 回读失败，请检查正文。',
    );
    return { name, blob };
  }
  async function pack(tracks, onStep = () => {}) {
    check(tracks.length > 0 && tracks.length <= 3, '请选择一至三条字幕。');
    const files = [],
      manifest = { version: 1, timeUnit: 'ms', tracks: [] };
    for (const [i, t] of tracks.entries()) {
      const list = [];
      for (const fmt of ['bcc', 'srt', 'vtt']) {
        await onStep(files.length, tracks.length * 3);
        const item = make(t, fmt, i);
        files.push(item);
        list.push(item.name);
      }
      const { rows, tail } = t.report;
      manifest.tracks.push({
        language: t.lang,
        count: rows.length,
        start: rows[0].start,
        end: tail,
        files: list,
        review: rows.flatMap((r, j) => (r.notes.length ? [{ cue: j + 1, notes: r.notes }] : [])),
      });
    }
    files.push({
      name: 'manifest.json',
      blob: new Blob([JSON.stringify(manifest, null, 2) + '\n'], { type: 'application/json' }),
    });
    check(
      files.reduce((sum, f) => sum + f.blob.size, 0) <= 48 * 1024 * 1024,
      '字幕包超过 48 MiB，请先拆分。',
    );
    return CoverArchive.zip(files);
  }
  root.CueDelivery = { read, analyze, splitTracks, embedded, textFor, make, pack };
})(globalThis);
