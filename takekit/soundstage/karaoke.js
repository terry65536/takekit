// All input times are milliseconds. Round absolute boundaries once, never individual durations.
(function (root) {
  'use strict';
  const L = SoundLyrics,
    C = CueRuler;
  const check = (ok, msg) => {
    if (!ok) throw Error(msg);
  };
  const cs = (ms) => Math.round(ms / 10);
  function stamp(t) {
    check(
      Number.isSafeInteger(t) && t >= 0 && t < 3600000,
      'ASS 时间需在 0 至 10 小时内，请缩短选段并将首句归零。',
    );
    const two = (n) => String(n).padStart(2, '0');
    return (
      Math.floor(t / 360000) +
      ':' +
      two(Math.floor(t / 6000) % 60) +
      ':' +
      two(Math.floor(t / 100) % 60) +
      '.' +
      two(t % 100)
    );
  }
  function timedText(start, line) {
    let pos = 0,
      value = '';
    for (const p of line.points) {
      value += line.text.slice(pos, p.index);
      if (p.at || p.index || line.points.length === 1)
        value += '<' + L.stamp(start + p.at).slice(1, -1) + '>';
      pos = p.index;
    }
    return value + line.text.slice(pos);
  }
  function toLrc(entries) {
    const out = [];
    for (const [i, e] of entries.entries()) {
      for (const line of e.lines) out.push(L.stamp(e.start) + timedText(e.start, line));
      if (entries[i + 1]?.start !== e.end) out.push(L.stamp(e.end));
    }
    const raw = out.join('\n') + '\n';
    const comparable = (rows) =>
      JSON.stringify(
        rows.map((e) => [
          e.start,
          e.end,
          e.lines.map((l) => [l.text, l.points.map((p) => [p.at, p.index])]),
        ]),
      );
    check(
      comparable(L.parse(raw).entries) === comparable(entries),
      '重新计时后 LRC 回读不一致，请检查首词时间或空格。',
    );
    return raw;
  }
  function karaoke(entry, effect) {
    const { text, points } = entry.lines[0];
    if (effect === 'line') return { body: text, segments: [] };
    let last = cs(entry.start),
      pos = 0,
      body = '';
    const segments = [];
    const emit = (time, index) => {
      const boundary = cs(time),
        ticks = boundary - last,
        chunk = text.slice(pos, index);
      if (chunk) {
        check(
          ticks > 0,
          '第 ' + entry.number + ' 句有词尾舍入到同一时间，请拉开至 10 毫秒以上或选整句。',
        );
        segments.push({ from: pos, to: index, start: last * 10, end: boundary * 10 });
      }
      if (ticks > 0)
        body += '{\\' + (chunk && effect === 'sweep' ? 'kf' : 'k') + ticks + '}' + chunk;
      last = boundary;
      pos = index;
    };
    for (const p of points) emit(entry.start + p.at, p.index);
    if (pos < text.length) emit(entry.end, text.length);
    return { body, segments };
  }
  function make(
    track,
    {
      first = 0,
      last = track.entries.length - 1,
      zero = false,
      bilingual = true,
      position = 'bottom',
      effect = track.mode,
    } = {},
  ) {
    check(
      ['sweep', 'step', 'line'].includes(effect) && ['bottom', 'middle', 'top'].includes(position),
      '请选择有效的效果和位置。',
    );
    check(
      Number.isInteger(first) &&
        Number.isInteger(last) &&
        first >= 0 &&
        last < track.entries.length &&
        first <= last,
      '末句不能早于首句。',
    );
    check(Object.values(L.colors).includes(track.color), '请选择有效的歌词颜色。');
    const origin = zero ? track.entries[first].start + track.delta : 0;
    const shift = track.delta - origin;
    let rounded = 0,
      timed = 0;
    const entries = track.entries.slice(first, last + 1).map((e, i) => {
      const start = e.start + shift,
        end = e.end + shift,
        number = first + i + 1;
      const lines = e.lines.slice(0, bilingual ? 2 : 1);
      check(start >= 0, '第 ' + number + ' 句早于零点。请调整偏移、改选首句或勾选首句归零。');
      check(cs(end) > cs(start), '第 ' + number + ' 句太短，ASS 时间精度为 10 毫秒。');
      stamp(cs(end));
      for (const l of lines) {
        check(
          !/[{}\\\u0000-\u001f\u007f\u2028\u2029]|-->/.test(l.text),
          '第 ' + number + ' 句含大括号、反斜杠、控制符或时间箭头，请先替换这些字符。',
        );
      }
      if (lines[0].points.length) timed++;
      if (start % 10 || end % 10 || lines[0].points.some((p) => (start + p.at) % 10)) rounded++;
      const row = { start, end, number, lines };
      return { ...row, ...karaoke(row, effect) };
    });
    const cues = entries.map((e) => ({
      start: e.start,
      end: e.end,
      text: e.lines.map((l) => l.text).join('\n'),
    }));
    const srt = C.serialize(cues);
    check(
      JSON.stringify(C.parse(srt).cues) === JSON.stringify(cues),
      'SRT 回读不一致，请检查分行。',
    );
    return {
      origin,
      entries,
      delta: 0,
      color: track.color,
      effect,
      position,
      rounded,
      timed,
      lrc: toLrc(entries),
      srt,
    };
  }
  function bgr(hex) {
    return '&H00' + (hex.slice(5) + hex.slice(3, 5) + hex.slice(1, 3)).toUpperCase();
  }
  function format(pack, aspect, measure) {
    const { width, height } = Soundstage.dimensions(aspect);
    const wide = width > height,
      tall = height > width;
    const sizes = wide ? [78, 45] : tall ? [73, 46] : [64, 40];
    const center = Math.round(
      height *
        (pack.position === 'middle' ? 0.5 : pack.position === 'top' ? 0.14 : tall ? 0.83 : 0.86),
    );
    const style = (name, size, color, bold) =>
      'Style: ' +
      [
        name,
        'Microsoft YaHei',
        size,
        bgr(color),
        bgr('#fffaf4'),
        '&H001D1120',
        '&H700D0711',
        bold ? -1 : 0,
        0,
        0,
        0,
        100,
        100,
        0,
        0,
        1,
        bold ? 3 : 2,
        1,
        5,
        0,
        0,
        0,
        1,
      ].join(',');
    const out = [
      '[Script Info]',
      'Title: TakeKit / Soundstage',
      'ScriptType: v4.00+',
      'PlayResX: ' + width,
      'PlayResY: ' + height,
      'WrapStyle: 2',
      'ScaledBorderAndShadow: yes',
      'YCbCr Matrix: TV.709',
      '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      style('Lead', sizes[0], pack.color, true),
      style('Translation', sizes[1], '#ebe6ef', false),
      '',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ];
    let minScale = 100;
    const layouts = pack.entries.map((e) =>
      e.lines.map((l, j) => {
        const size = sizes[j],
          name = j ? 'Translation' : 'Lead',
          x = width / 2;
        const y =
          center +
          (e.lines.length === 1
            ? 0
            : j
              ? Math.round(sizes[0] * 0.58)
              : -Math.round(sizes[1] * 0.6));
        const length = measure(l.text, size, j);
        check(Number.isFinite(length) && length >= 0, '无法测量字宽。');
        const scale = Math.max(1, Math.min(100, Math.floor((width * 86) / Math.max(1, length))));
        minScale = Math.min(minScale, scale);
        const tags = '{\\pos(' + x + ',' + y + ')' + (scale < 100 ? '\\fscx' + scale : '') + '}';
        const body = j ? l.text : e.body;
        out.push(
          'Dialogue: 0,' +
            stamp(cs(e.start)) +
            ',' +
            stamp(cs(e.end)) +
            ',' +
            name +
            ',,0,0,0,,' +
            tags +
            body,
        );
        return { x, y, size, scale };
      }),
    );
    return {
      name: 'Lyrics-' + width + 'x' + height + '.ass',
      text: out.join('\r\n') + '\r\n',
      width,
      height,
      layouts,
      minScale,
    };
  }
  function fraction(entry, ms, effect, measure) {
    if (effect === 'line') return 1;
    const text = entry.lines[0].text,
      width = measure(text) || 1;
    for (const p of entry.segments) {
      if (ms >= p.end) continue;
      const left = measure(text.slice(0, p.from)),
        right = measure(text.slice(0, p.to));
      const k = ms < p.start ? 0 : effect === 'step' ? 1 : (ms - p.start) / (p.end - p.start);
      return Math.max(0, Math.min(1, (left + k * (right - left)) / width));
    }
    return 1;
  }
  function files(pack, formats) {
    check(formats.length === 3 && new Set(formats.map((f) => f.name)).size === 3, '缺少画幅。');
    return [
      ...formats,
      { name: 'Lyrics.srt', text: pack.srt },
      { name: 'Lyrics.lrc', text: pack.lrc },
    ].map((f) => ({
      name: f.name,
      blob: new Blob([f.text], { type: 'text/plain;charset=utf-8' }),
    }));
  }
  root.TakeKaraoke = { make, format, files, fraction, stamp };
})(globalThis);
