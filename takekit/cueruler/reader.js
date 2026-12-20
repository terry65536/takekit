// Local MP4 reader for one unfragmented AVC track and optional AAC.
// Never guess a sample boundary. Validate offsets before accessing the payload.
(function (root) {
  'use strict';
  const MAX = 40000;
  function need(ok, msg = 'MP4 结构不完整或超出支持范围。') {
    if (!ok) throw Error(msg);
  }
  function parse(input, { forRemux = false } = {}) {
    const data = new Uint8Array(input),
      view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const u16 = (p) => view.getUint16(p),
      u32 = (p) => view.getUint32(p),
      i32 = (p) => view.getInt32(p);
    function u64(p) {
      const n = Number(view.getBigUint64(p));
      need(Number.isSafeInteger(n));
      return n;
    }
    const tag = (p) => String.fromCharCode(...data.subarray(p, p + 4));
    function list(start, end) {
      const result = [];
      while (start < end) {
        need(end - start >= 8 && result.length < MAX);
        let size = u32(start),
          head = 8;
        if (size === 1) {
          need(end - start >= 16);
          size = u64(start + 8);
          head = 16;
        }
        if (size === 0) size = end - start;
        need(size >= head && size <= end - start);
        result.push({ type: tag(start + 4), start, p: start + head, end: start + size });
        start += size;
      }
      return result;
    }
    function get(box, name, min = 0, required = true, skip = 0) {
      const match = list(box.p + skip, box.end).find((b) => b.type === name);
      if (!match) {
        need(!required, '缺少 MP4 数据表 ' + name + '。');
        return null;
      }
      need(match.end - match.p >= min);
      return match;
    }
    const top = { p: 0, end: data.length },
      atoms = list(0, data.length);
    need(!atoms.some((a) => a.type === 'moof'), '暂不支持分片 MP4，请先导出普通 MP4。');
    const body = atoms.filter((a) => a.type === 'mdat');
    need(body.length > 0 && body.length <= 64);
    const moov = get(top, 'moov'),
      header = get(moov, 'mvhd', 20);
    function times(box) {
      const p = box.p,
        large = data[p] === 1;
      need(data[p] <= 1 && box.end >= p + (large ? 32 : 20));
      const scale = u32(p + (large ? 20 : 12)),
        ticks = large ? u64(p + 24) : u32(p + 16);
      need(scale > 0 && scale <= 1000000000 && ticks > 0);
      return { scale, ticks };
    }
    const movie = times(header);
    const layout = forRemux
      ? { movie, header: data.slice(header.start, header.end), tracks: [], embedded: [] }
      : null;
    if (forRemux) {
      need(
        atoms.filter((a) => a.type === 'moov').length === 1 && !get(moov, 'mvex', 0, false),
        '请使用未分片的普通 MP4。',
      );
      need(
        header.end - header.p >= (data[header.p] === 1 ? 112 : 100),
        '影片头不完整，无法添加字幕轨。',
      );
    }
    const tracks = list(moov.p, moov.end).filter((x) => x.type === 'trak');
    need(tracks.length > 0 && tracks.length <= 16);
    // Read the plain UTF-8, one-chunk tx3g layout written by CueSoft.
    // Do not guess at edit lists, style records, or other subtitle formats.
    let textBytes = 0;
    function readTextTrack(tr, media) {
      const supported = (ok) =>
        need(ok, '此字幕轨布局暂不支持回读。请使用字幕尺导出的软字幕 MP4。');
      const mdhd = get(media, 'mdhd', 24);
      const { scale, ticks } = times(mdhd);
      supported(
        data[mdhd.p] === 0 && scale === 1000 && ticks <= 300001 && !get(tr, 'edts', 0, false),
      );
      const langBits = u16(mdhd.p + 20);
      const lang = String.fromCharCode(
        ...[10, 5, 0].map((shift) => 96 + ((langBits >>> shift) & 31)),
      );
      supported(/^[a-z]{3}$/.test(lang));
      const decoder = new TextDecoder('utf-8', { fatal: true });
      const h = get(media, 'hdlr', 25);
      supported(h.end - h.p <= 152 && data[h.end - 1] === 0);
      const label = decoder.decode(data.subarray(h.p + 24, h.end - 1));
      supported(label.trim() && !/[\u0000-\u001f]/.test(label));
      const table = get(get(media, 'minf'), 'stbl');
      const sd = get(table, 'stsd', 16);
      const entries = list(sd.p + 8, sd.end);
      supported(u32(sd.p + 4) === 1 && entries.length === 1 && entries[0].type === 'tx3g');
      const sz = get(table, 'stsz', 12),
        count = u32(sz.p + 8);
      supported(count > 0 && count <= MAX && !u32(sz.p + 4) && sz.end - sz.p === 12 + 4 * count);
      const chunk = get(table, 'stco', 12),
        sc = get(table, 'stsc', 20);
      supported(
        u32(chunk.p + 4) === 1 &&
          u32(sc.p + 4) === 1 &&
          u32(sc.p + 8) === 1 &&
          u32(sc.p + 12) === count &&
          u32(sc.p + 16) === 1 &&
          !get(table, 'ctts', 0, false),
      );
      let at = u32(chunk.p + 8),
        index = 0,
        ms = 0;
      const mdat = body.find((b) => b.p <= at && at < b.end);
      supported(mdat);
      const stts = get(table, 'stts', 8),
        runs = u32(stts.p + 4);
      supported(runs > 0 && runs <= count && stts.end - stts.p === 8 + 8 * runs);
      const cues = [];
      for (let i = 0; i < runs; i++) {
        const p = stts.p + 8 + 8 * i,
          n = u32(p),
          duration = u32(p + 4);
        supported(n > 0 && n <= count - index && duration > 0 && duration * n <= ticks - ms);
        for (let j = 0; j < n; j++) {
          const len = u32(sz.p + 12 + 4 * index++);
          textBytes += len;
          supported(
            len >= 2 && at + len <= mdat.end && u16(at) === len - 2 && textBytes <= 24 * 1048576,
          );
          if (len > 2) {
            const text = decoder.decode(data.subarray(at + 2, at + len));
            supported(text.trim() && !text.includes('\0'));
            cues.push({ start: ms, end: ms + duration, text });
          }
          at += len;
          ms += duration;
        }
      }
      supported(ms === ticks && index === count && cues.length);
      return { label, lang, cues, length: ticks };
    }
    let video = null,
      audio = null;
    for (const tr of tracks) {
      const media = get(tr, 'mdia'),
        handler = tag(get(media, 'hdlr', 12).p + 8);
      if (forRemux && handler === 'sbtl') {
        need(layout.embedded.length < 3, '最多回读三条内嵌字幕轨。');
        layout.embedded.push(readTextTrack(tr, media));
        continue;
      }
      if (forRemux)
        need(
          ['vide', 'soun'].includes(handler),
          '原片含其他附加轨道，请选择只有画面和可选音轨的源文件。',
        );
      if (!['vide', 'soun'].includes(handler)) continue;
      const visual = handler === 'vide';
      need(visual ? !video : !audio, '请使用单视频轨、最多一条音轨的 MP4。');
      const { scale } = times(get(media, 'mdhd', 20));
      const table = get(get(media, 'minf'), 'stbl');
      const sd = get(table, 'stsd', 16);
      need(u32(sd.p + 4) === 1, '暂不支持中途切换编码的素材。');
      const entries = list(sd.p + 8, sd.end);
      need(entries.length === 1);
      const entry = entries[0];
      need(
        entry.type === (visual ? 'avc1' : 'mp4a'),
        visual ? '请使用 H.264（avc1）编码的普通 MP4。' : '暂只支持 AAC 音轨或无声视频。',
      );
      let editStart = 0,
        editDuration = 0;
      const edts = get(tr, 'edts', 0, false);
      if (edts) {
        const e = get(edts, 'elst', 20),
          p = e.p,
          big = data[p] === 1;
        need(
          data[p] <= 1 && u32(p + 4) === 1 && e.end - p >= (big ? 28 : 20),
          '暂不支持多段剪辑时间表。',
        );
        editDuration = big ? u64(p + 8) : u32(p + 8);
        editStart = big ? Number(view.getBigInt64(p + 16)) : i32(p + 12);
        need(
          editStart >= 0 && Number.isSafeInteger(editStart) && u32(p + (big ? 24 : 16)) === 65536,
          '暂不支持轨道延迟或变速时间表。',
        );
      }
      const sz = get(table, 'stsz', 12),
        constant = u32(sz.p + 4),
        count = u32(sz.p + 8);
      need(
        count > 0 && count <= MAX && (constant || sz.end >= sz.p + 12 + 4 * count),
        '样本数量无效或片段过长。',
      );
      function rows(box, width) {
        const n = u32(box.p + 4);
        need(n > 0 && n <= count && box.end - box.p >= 8 + n * width);
        return Array.from({ length: n }, (_, i) => box.p + 8 + i * width);
      }
      function series(box, signed = false) {
        const result = [];
        for (const p of rows(box, 8)) {
          const n = u32(p),
            value = signed ? i32(p + 4) : u32(p + 4);
          need(n > 0 && n <= count - result.length);
          for (let i = 0; i < n; i++) result.push(value);
        }
        need(result.length === count);
        return result;
      }
      const durations = series(get(table, 'stts', 8));
      const composition = get(table, 'ctts', 8, false);
      const offsets = composition ? series(composition, data[composition.p] === 1) : null;
      need(visual || !offsets, '音频时间表暂不支持。');
      const sync = get(table, 'stss', 8, false);
      const keyframes = sync ? new Set(rows(sync, 4).map((p) => u32(p))) : null;
      const stsc = rows(get(table, 'stsc', 8), 12);
      const chunks = get(table, 'stco', 8, false) || get(table, 'co64', 8);
      const large = chunks.type === 'co64';
      const chunkPositions = rows(chunks, large ? 8 : 4);
      let original;
      if (forRemux) {
        const tk = get(tr, 'tkhd', 84);
        const id = u32(tk.p + (data[tk.p] === 1 ? 20 : 12));
        need(
          id > 0 && id < 0xfffffffb && !layout.tracks.some((t) => t.id === id),
          '原片轨道编号无效。',
        );
        need(
          list(table.p, table.end).filter((b) => ['stco', 'co64'].includes(b.type)).length === 1,
          '原片分块位置表重复。',
        );
        need(
          !get(table, 'senc', 0, false) && !get(table, 'saio', 0, false),
          '不支持包含辅助数据位置表的视频。',
        );
        const refs = get(get(get(media, 'minf'), 'dinf'), 'dref', 8);
        const sources = list(refs.p + 8, refs.end);
        need(
          u32(refs.p + 4) === 1 &&
            sources.length === 1 &&
            sources[0].type === 'url ' &&
            sources[0].end - sources[0].p >= 4 &&
            u32(sources[0].p) === 1 &&
            u16(entry.p + 6) === 1,
          '请使用所有音视频数据都在文件内的 MP4。',
        );
        original = { id, box: data.slice(tr.start, tr.end), chunks: [] };
        layout.tracks.push(original);
      }
      need(u32(stsc[0]) === 1);
      let map = 0,
        clock = 0;
      const items = [];
      for (const [j, pos] of chunkPositions.entries()) {
        let start = large ? u64(pos) : u32(pos);
        const begin = start;
        if (map + 1 < stsc.length && u32(stsc[map + 1]) === j + 1) map++;
        const n = u32(stsc[map] + 4);
        need(n > 0 && n <= count - items.length && u32(stsc[map] + 8) === 1);
        for (let k = 0; k < n; k++) {
          const i = items.length,
            len = constant || u32(sz.p + 12 + i * 4);
          need(
            durations[i] > 0 && len > 0 && body.some((b) => b.p <= start && start + len <= b.end),
            'MP4 数据段损坏。',
          );
          items.push({
            data: data.subarray(start, start + len),
            pts: clock + (offsets?.[i] || 0),
            key: !keyframes || keyframes.has(i + 1),
          });
          start += len;
          clock += durations[i];
        }
        if (forRemux)
          original.chunks.push({ start: begin, end: start, pos: pos - tr.start, large });
      }
      need(items.length === count && map === stsc.length - 1);
      const length = editDuration
        ? Math.round((editDuration * 1000) / movie.scale)
        : Math.round(((clock - editStart) * 1000) / scale);
      need(length > 0 && length <= 300001, '支持 5 分钟以内的短片。');
      if (visual) {
        const tkhd = get(tr, 'tkhd', 84);
        const matrix = tkhd.p + (data[tkhd.p] === 1 ? 52 : 40);
        need(
          tkhd.end >= matrix + 44 &&
            u32(matrix) === 65536 &&
            !u32(matrix + 4) &&
            !u32(matrix + 12) &&
            u32(matrix + 16) === 65536,
          '请先将旋转或镜像信息应用到视频画面。',
        );
        const width = u16(entry.p + 24),
          height = u16(entry.p + 26);
        need(
          width >= 16 &&
            height >= 16 &&
            Math.max(width, height) <= 1920 &&
            width * height <= 2073600 &&
            !(width % 2 || height % 2),
          '请使用 1080p 范围内、宽高为偶数的视频。',
        );
        const pasp = get(entry, 'pasp', 8, false, 78);
        need(!pasp || u32(pasp.p) === u32(pasp.p + 4), '请使用方形像素的视频。');
        const avc = get(entry, 'avcC', 7, true, 78);
        const description = data.slice(avc.p, avc.end);
        const codec =
          'avc1.' +
          Array.from(description.slice(1, 4), (x) => x.toString(16).padStart(2, '0')).join('');
        const ordered = items.slice().sort((a, b) => a.pts - b.pts);
        const base = ordered[0].pts;
        need(
          items[0].key &&
            (!edts || Math.abs(base - editStart) <= 1) &&
            Math.abs((clock * 1000) / scale - length) < 2,
          '素材包含裁切或轨道偏移，请先导出完整片段。',
        );
        const ticks = ordered.map((a, i) => {
          a.ts = Math.round(((a.pts - base) * 1e6) / scale);
          return i + 1 < count ? ordered[i + 1].pts - a.pts : clock + base - a.pts;
        });
        need(
          ticks.every((x) => x > 0) && ordered.every((a, i) => i === 0 || a.ts > ordered[i - 1].ts),
          '视频画面时间戳异常。',
        );
        const rate = (count * scale) / clock;
        need(rate >= 1 && rate <= 60.1, '支持每秒 1 到 60 帧。');
        video = {
          items,
          ordered,
          ticks,
          scale,
          length,
          width,
          height,
          rate,
          decoder: { codec, description, codedWidth: width, codedHeight: height },
        };
      } else {
        need(entry.end - entry.p >= 28 && u16(entry.p + 8) === 0 && scale <= 192000);
        const esds = get(entry, 'esds', 6, true, 28);
        // MPEG-4 Audio stream descriptor (AAC) with a standard mp4a sample entry.
        const bytes = data.subarray(esds.p + 4, esds.end);
        let codecOK = false;
        for (let i = 0; i < bytes.length - 2; i++) {
          if (bytes[i] !== 4) continue;
          let j = i + 1;
          while (j < i + 5 && bytes[j] & 128) j++;
          if (bytes[j + 1] === 0x40 && bytes[j + 2] >> 2 === 5) codecOK = true;
        }
        need(codecOK && editStart < clock, '无法确认 AAC 音轨，已停止以免丢失声音。');
        audio = {
          items,
          ticks: durations,
          scale,
          length,
          skip: editStart,
          entry: data.slice(entry.start, entry.end),
        };
      }
    }
    need(video, '未找到可用视频轨。');
    if (forRemux)
      need(
        layout.embedded.every((t) => t.length === video.length),
        '字幕时间表与原片不一致。',
      );
    return forRemux ? { video, audio, layout } : { video, audio };
  }
  root.CueMP4 = { parse };
})(globalThis);
