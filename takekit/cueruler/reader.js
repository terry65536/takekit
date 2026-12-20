// Local MP4 reader for one unfragmented AVC track and optional AAC.
// Never guess a sample boundary. Validate offsets before accessing the payload.
(function (root) {
  'use strict';
  const MAX = 40000;
  function need(ok, msg = 'MP4 结构不完整或超出支持范围。') {
    if (!ok) throw Error(msg);
  }
  function parse(input) {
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
    const tracks = list(moov.p, moov.end).filter((x) => x.type === 'trak');
    need(tracks.length > 0 && tracks.length <= 16);
    let video = null,
      audio = null;
    for (const tr of tracks) {
      const media = get(tr, 'mdia'),
        handler = tag(get(media, 'hdlr', 12).p + 8);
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
      need(u32(stsc[0]) === 1);
      let map = 0,
        clock = 0;
      const items = [];
      for (const [j, pos] of chunkPositions.entries()) {
        let start = large ? u64(pos) : u32(pos);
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
    return { video, audio };
  }
  root.CueMP4 = { parse };
})(globalThis);
