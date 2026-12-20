// Plain-text MP4 subtitle tracks (tx3g). Compressed pictures, audio and timing
// tables travel together. No decoder or encoder is involved in this export.
(function (root) {
  'use strict';
  const langNames = {
    und: '未指定',
    zho: '中文',
    eng: 'English',
    jpn: '日本語',
    kor: '한국어',
    fra: 'Français',
    deu: 'Deutsch',
    spa: 'Español',
    ita: 'Italiano',
    por: 'Português',
    rus: 'Русский',
    ara: 'العربية',
  };
  const utf8 = new TextEncoder();
  const bytes = (...values) => Uint8Array.from(values);
  const zeros = (n) => new Uint8Array(n);
  const str = (s) => utf8.encode(s);
  const u16 = (n) => bytes(n >>> 8, n);
  const u32 = (n) => bytes(n >>> 24, n >>> 16, n >>> 8, n);
  function join(parts) {
    const result = zeros(parts.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const p of parts) {
      result.set(p, offset);
      offset += p.length;
    }
    return result;
  }
  function box(name, ...parts) {
    return join([u32(8 + parts.reduce((n, p) => n + p.length, 0)), str(name), ...parts]);
  }
  const full = (name, ...parts) => box(name, u32(0), ...parts);
  const matrix = join([u32(65536), zeros(12), u32(65536), zeros(12), u32(0x40000000)]);
  function requireThat(ok, msg) {
    if (!ok) throw Error(msg);
  }
  function prepare(cues, length, alreadyPlain = false) {
    requireThat(
      Number.isInteger(length) && length > 0 && length <= 300001,
      '请选择 5 分钟以内的 MP4。',
    );
    requireThat(cues.length <= 100000, '字幕过多，请拆成短片处理。');
    const usable = [];
    let cut = 0,
      skipped = 0;
    for (const [i, c] of cues.entries()) {
      requireThat(
        Number.isSafeInteger(c.start) &&
          Number.isSafeInteger(c.end) &&
          c.start >= 0 &&
          c.end > c.start,
        '第 ' + (i + 1) + ' 条时间无效，请先校时。',
      );
      const text = (alreadyPlain ? c.text : CueRuler.plain(c.text)).replace(/\r\n?/g, '\n').trim();
      requireThat(!text.includes('\0'), '第 ' + (i + 1) + ' 条含空字符，请先清理。');
      if (!text || c.start >= length) {
        skipped++;
        continue;
      }
      if (c.end > length) cut++;
      const lines = text
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      usable.push({
        start: c.start,
        end: Math.min(c.end, length),
        text: lines.join('\n'),
        lines,
        id: i + 1,
      });
    }
    requireThat(usable.length, '视频时间范围内没有可用的字幕。');
    usable.sort((a, b) => a.start - b.start || a.id - b.id);
    // Group equal boundaries. End and start events at the same millisecond
    // describe one transition, not a zero-duration sample.
    const events = usable.flatMap((c, i) => [
      { at: c.start, i, enter: true },
      { at: c.end, i, enter: false },
    ]);
    events.sort((a, b) => a.at - b.at);
    const live = new Set(),
      slices = [];
    let last = 0,
      overlap = false;
    function push(end) {
      if (end === last) return;
      requireThat(
        live.size <= 64 && slices.length < 40000,
        '字幕重叠过密或切换次数过多，请先拆分。',
      );
      if (live.size > 1) overlap = true;
      slices.push({ start: last, end, ids: Array.from(live) });
      last = end;
    }
    for (const e of events) {
      push(e.at);
      if (e.enter) live.add(e.i);
      else live.delete(e.i);
    }
    push(length);
    const invalid = usable.find((c) => c.lines.length !== 2);
    const plan = { usable, length, slices, cut, skipped, overlap, invalid: invalid?.id || 0 };
    let size = 0;
    for (const c of usable) c.byteCount = str(c.text).length;
    for (const span of slices) {
      const len = span.ids.reduce(
        (n, i) => n + usable[i].byteCount,
        Math.max(0, span.ids.length - 1),
      );
      requireThat(len <= 65535, '某个时段超过 65535 字节，请缩短字幕。');
      size += len + 2;
      requireThat(size <= 8 * 1048576, '每条字幕轨最多 8 MiB，请减少字幕长度或重叠。');
    }
    return plan;
  }
  function tracks(plan, { split = false, first = 'und', second = 'eng' } = {}) {
    requireThat(Object.hasOwn(langNames, first), '请选择字幕语言。');
    if (split) {
      requireThat(!plan.invalid, '第 ' + plan.invalid + ' 条不是两行，请改用单轨或先校对换行。');
      requireThat(
        Object.hasOwn(langNames, second) && first !== 'und' && second !== 'und' && first !== second,
        '请为两行选择不同的语言。',
      );
    }
    const names = split
      ? [
          ['mul', '双语'],
          [first, langNames[first]],
          [second, langNames[second]],
        ]
      : [[first, first === 'und' ? '完整字幕' : langNames[first]]];
    return names.map(([lang, label], n) => ({ lang, label, line: n - 1 }));
  }
  function words(plan, s, track) {
    const parts = [];
    let length = 0;
    for (const i of s.ids) {
      const c = plan.usable[i],
        v = track.line === -1 ? c.text : c.lines[track.line];
      length += v.length;
      requireThat(length <= 65535, '单个时段的字幕过长，请拆分字幕。');
      parts.push(v);
    }
    return parts.join('\n');
  }
  function active(plan, ms) {
    let lo = 0,
      hi = plan.slices.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (plan.slices[mid].end <= ms) lo = mid + 1;
      else hi = mid;
    }
    return ms >= 0 ? plan.slices[lo] : undefined;
  }
  function samples(plan, track) {
    const parts = [],
      durations = [],
      lengths = [];
    let bytesTotal = 0;
    for (const span of plan.slices) {
      const text = str(words(plan, span, track));
      requireThat(text.length <= 65535, '某个时段超过 65535 字节，请缩短字幕。');
      bytesTotal += text.length + 2;
      requireThat(bytesTotal <= 8 * 1048576, '每条字幕轨最多 8 MiB，请减少字幕长度或重叠。');
      parts.push(u16(text.length), text);
      lengths.push(text.length + 2);
      const duration = span.end - span.start;
      if (durations.length && durations.at(-1) === duration) durations[durations.length - 2]++;
      else durations.push(1, duration);
    }
    return { track, body: join(parts), lengths, durations };
  }
  function table(nums) {
    const buf = zeros(nums.length * 4),
      view = new DataView(buf.buffer);
    nums.forEach((n, i) => view.setUint32(i * 4, n));
    return buf;
  }
  function language(code) {
    return [...code].reduce((v, c) => (v << 5) | (c.charCodeAt(0) - 96), 0);
  }
  function subtitleTrack(data, id, offset, length, scale, enabled) {
    const { track, lengths, durations } = data;
    const duration = Math.max(1, Math.round((length * scale) / 1000));
    requireThat(duration <= 0xffffffff, '影片时间基准过大，暂不支持。');
    const tkhd = box(
      'tkhd',
      u32(enabled ? 3 : 2),
      zeros(8),
      u32(id),
      zeros(4),
      u32(duration),
      zeros(8),
      u16(0),
      u16(2),
      zeros(4),
      matrix,
      zeros(8),
    );
    const mdhd = full('mdhd', zeros(8), u32(1000), u32(length), u16(language(track.lang)), u16(0));
    const hdlr = full('hdlr', u32(0), str('sbtl'), zeros(12), str(track.label + '\0'));
    const entry = box(
      'tx3g',
      zeros(6),
      u16(1),
      u32(0),
      bytes(1, 255),
      zeros(4),
      zeros(8),
      zeros(4),
      u16(1),
      bytes(0, 16),
      u32(0xffffffff),
      box('ftab', u16(1), u16(1), bytes(5), str('Arial')),
    );
    const stbl = box(
      'stbl',
      full('stsd', u32(1), entry),
      full('stts', u32(durations.length / 2), table(durations)),
      full('stsc', u32(1), u32(1), u32(lengths.length), u32(1)),
      full('stsz', u32(0), u32(lengths.length), table(lengths)),
      full('stco', u32(1), u32(offset)),
    );
    const dinf = box('dinf', full('dref', u32(1), box('url ', u32(1))));
    return box('trak', tkhd, box('mdia', mdhd, hdlr, box('minf', full('nmhd'), dinf, stbl)));
  }
  function assemble(file, layout, plan, choice) {
    requireThat(!layout.embedded.length, '原片已有字幕轨，请改用无字幕的原片制作。');
    const captions = tracks(plan, choice).map((track) => samples(plan, track));
    const { header, movie } = layout;
    const firstId = Math.max(...layout.tracks.map((t) => t.id)) + 1;
    const head = header.slice();
    const headView = new DataView(head.buffer);
    const p = headView.getUint32(0) === 1 ? 16 : 8;
    headView.setUint32(p + (head[p] === 1 ? 108 : 96), firstId + captions.length);
    const ftyp = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41'));
    const originals = layout.tracks.map((t) => t.box.slice());
    const chunks = layout.tracks
      .flatMap((tr, i) => {
        const view = new DataView(originals[i].buffer);
        return tr.chunks.map((chunk) => ({ ...chunk, view }));
      })
      .sort((a, b) => a.start - b.start);
    const makeSub = (s, i, at) =>
      subtitleTrack(s, firstId + i, at, plan.length, movie.scale, i === 0);
    const headerBytes =
      8 +
      head.length +
      originals.reduce((n, x) => n + x.length, 0) +
      captions.reduce((n, t, i) => n + makeSub(t, i, 0).length, 0);
    const base = ftyp.length + headerBytes + 8;
    let pos = base;
    const subs = captions.map((s, i) => {
      const track = makeSub(s, i, pos);
      pos += s.body.length;
      return track;
    });
    // Rebase chunk offsets, preserving decode / composition times, keyframes,
    // AAC priming and the exact byte sequence of each original compressed sample.
    const ranges = [];
    for (const c of chunks) {
      const prev = ranges.at(-1);
      requireThat(!prev || prev.end <= c.start, '音视频分块位置重叠，无法安全复制。');
      if (prev && prev.end === c.start) prev.end = c.end;
      else ranges.push({ start: c.start, end: c.end });
      if (c.large) c.view.setBigUint64(c.pos, BigInt(pos));
      else c.view.setUint32(c.pos, pos);
      pos += c.end - c.start;
    }
    const moov = box('moov', head, ...originals, ...subs);
    requireThat(pos < 0xffffffff && moov.length === headerBytes, '无法计算字幕轨的文件位置。');
    return new Blob(
      [
        ftyp,
        moov,
        u32(pos - base + 8),
        str('mdat'),
        ...captions.map((c) => c.body),
        ...ranges.map((r) => file.slice(r.start, r.end)),
      ],
      { type: 'video/mp4' },
    );
  }
  async function inspect(file, cues) {
    requireThat(file && file.size <= 256 * 1048576, '请选择 256 MiB 以内的 MP4。');
    const { layout, video, audio } = CueMP4.parse(await file.arrayBuffer(), { forRemux: true });
    const plan = layout.embedded.length ? null : prepare(cues, video.length);
    return {
      layout,
      plan,
      width: video.width,
      height: video.height,
      frames: video.items.length,
      audio: !!audio,
    };
  }
  function verify(original, result, choice) {
    const plan = original.plan;
    const actual = result.layout.embedded;
    const intended = tracks(plan, choice);
    requireThat(
      result.frames === original.frames &&
        result.audio === original.audio &&
        result.width === original.width &&
        result.height === original.height &&
        actual.length === intended.length,
      '封装后的轨道与原片不符。',
    );
    const intervals = plan.slices.filter((s) => s.ids.length);
    intended.forEach((t, i) => {
      const a = actual[i];
      requireThat(
        a.lang === t.lang &&
          a.label === t.label &&
          a.length === plan.length &&
          a.cues.length === intervals.length &&
          intervals.every(
            (s, n) =>
              s.start === a.cues[n].start &&
              s.end === a.cues[n].end &&
              words(plan, s, t) === a.cues[n].text,
          ),
        '字幕时间或内容未通过回读校验。',
      );
    });
  }
  root.CueSoft = { prepare, tracks, words, active, samples, assemble, inspect, verify, langNames };
})(globalThis);
