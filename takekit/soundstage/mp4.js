// Minimal ISO Base Media File Format writer for this app's H.264 baseline + AAC-LC.
// One chunk per track. CueRuler can also supply original sample timing and AAC metadata.
// All multibyte fields are big-endian. The limited export duration keeps offsets 32-bit.
(function (root) {
  'use strict';
  const bytes = (...values) => Uint8Array.from(values);
  const u16 = (n) => bytes(n >>> 8, n);
  const u32 = (n) => bytes(n >>> 24, n >>> 16, n >>> 8, n);
  const str = (s) => new TextEncoder().encode(s);
  const zeros = (n) => new Uint8Array(n);
  function join(...parts) {
    const data = zeros(parts.reduce((sum, b) => sum + b.length, 0));
    let at = 0;
    for (const b of parts) {
      data.set(b, at);
      at += b.length;
    }
    return data;
  }
  function box(name, ...parts) {
    const data = join(...parts);
    return join(u32(data.length + 8), str(name), data);
  }
  const full = (name, ...parts) => box(name, u32(0), ...parts);
  const matrix = join(u32(65536), zeros(12), u32(65536), zeros(12), u32(0x40000000));
  function videoEntry(w, h, config) {
    return box(
      'avc1',
      zeros(6),
      u16(1),
      zeros(16),
      u16(w),
      u16(h),
      u32(0x480000),
      u32(0x480000),
      zeros(4),
      u16(1),
      zeros(32),
      u16(24),
      u16(0xffff),
      box('avcC', config),
    );
  }
  function audioEntry(config) {
    function descriptor(type, ...fields) {
      const payload = join(...fields);
      if (payload.length > 127) throw Error('音频配置过长。');
      return join(bytes(type, payload.length), payload);
    }
    const decoder = descriptor(
      4,
      bytes(0x40, 0x15),
      zeros(3),
      u32(256000),
      u32(160000),
      descriptor(5, config),
    );
    const es = descriptor(3, u16(2), bytes(0), decoder, descriptor(6, bytes(2)));
    return box(
      'mp4a',
      zeros(6),
      u16(1),
      zeros(8),
      u16(2),
      u16(16),
      zeros(4),
      u32(48000 * 65536),
      full('esds', es),
    );
  }
  function table(nums) {
    const b = zeros(nums.length * 4),
      view = new DataView(b.buffer);
    nums.forEach((n, i) => view.setUint32(4 * i, n));
    return b;
  }
  function track({
    video,
    items,
    offset,
    duration,
    width = 0,
    height = 0,
    config,
    skip = 0,
    ticks,
    entry,
    timeScale,
  }) {
    const id = video ? 1 : 2,
      scale = timeScale || (video ? 25000 : 48000),
      tick = video ? 1000 : 1024;
    const tkhd = box(
      'tkhd',
      u32(7),
      zeros(8),
      u32(id),
      zeros(4),
      u32(duration),
      zeros(12),
      u16(video ? 0 : 256),
      u16(0),
      matrix,
      u32(width * 65536),
      u32(height * 65536),
    );
    const mdhd = full(
      'mdhd',
      zeros(8),
      u32(scale),
      u32(ticks ? ticks.reduce((a, b) => a + b, 0) : tick * items.length),
      u16(0x55c4),
      u16(0),
    );
    const hdlr = full(
      'hdlr',
      zeros(4),
      str(video ? 'vide' : 'soun'),
      zeros(12),
      str(video ? 'Video\0' : 'Audio\0'),
    );
    const stsd = full(
      'stsd',
      u32(1),
      video ? videoEntry(width, height, config) : entry || audioEntry(config),
    );
    const runs = [];
    if (ticks) {
      if (ticks.length !== items.length) throw Error('时间表与帧数不符。');
      for (const n of ticks) {
        if (runs.length && runs.at(-1) === n) runs[runs.length - 2]++;
        else runs.push(1, n);
      }
    } else runs.push(items.length, tick);
    const stts = full('stts', u32(runs.length / 2), table(runs));
    const stsc = full('stsc', u32(1), u32(1), u32(items.length), u32(1));
    const stsz = full('stsz', u32(0), u32(items.length), table(items.map((i) => i.data.length)));
    const stco = full('stco', u32(1), u32(offset));
    const keys = items.flatMap((x, i) => (x.key ? [i + 1] : []));
    const stss = video ? full('stss', u32(keys.length), table(keys)) : zeros(0);
    const stbl = box('stbl', stsd, stts, stsc, stsz, stco, stss);
    const dinf = box('dinf', full('dref', u32(1), box('url ', u32(1))));
    const mediaHeader = video ? box('vmhd', u32(1), zeros(8)) : full('smhd', zeros(4));
    const mdia = box('mdia', mdhd, hdlr, box('minf', mediaHeader, dinf, stbl));
    const edts = box('edts', full('elst', u32(1), u32(duration), u32(skip), u32(65536)));
    return box('trak', tkhd, edts, mdia);
  }
  function mux({ video, audio, width, height }) {
    if (!video.items[0]?.key || !video.config?.length || !audio.items.length)
      throw Error('缺少音视频数据。');
    const duration = video.items.length * 40;
    if (video.items.some((x, i) => x.ts !== i * 40000))
      throw Error('编码器丢失或重排了画面，请尝试 720p。');
    return assemble({ video, audio, width, height, duration });
  }
  function assemble({ video, audio, width, height, duration }) {
    const ftyp = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41'));
    const mvhd = full(
      'mvhd',
      zeros(8),
      u32(1000),
      u32(Math.max(duration, audio?.length || 0)),
      u32(65536),
      u16(256),
      zeros(10),
      matrix,
      zeros(24),
      u32(3),
    );
    const count = (t) => t.items.reduce((a, b) => a + b.data.length, 0);
    const vBytes = count(video),
      aBytes = audio ? count(audio) : 0;
    const skip = !audio ? 0 : (audio.skip ?? Math.max(0, Math.round(-audio.items[0].ts * 0.048)));
    if (audio && !audio.entry && audio.items.length * 1024 - skip < duration * 48 - 1024)
      throw Error('音频编码不完整，请重试。');
    function header(pos) {
      return box(
        'moov',
        mvhd,
        track({ ...video, video: true, offset: pos, width, height, duration }),
        audio
          ? track({
              ...audio,
              video: false,
              offset: pos + vBytes,
              duration: audio.length || duration,
              timeScale: audio.scale,
              skip,
              config: audio.config || bytes(0x11, 0x90),
            })
          : zeros(0),
      );
    }
    const moov = header(ftyp.length + header(0).length + 8);
    return new Blob(
      [
        ftyp,
        moov,
        u32(vBytes + aBytes + 8),
        str('mdat'),
        ...video.items.map((x) => x.data),
        ...(audio?.items || []).map((x) => x.data),
      ],
      { type: 'video/mp4' },
    );
  }
  root.TakeMP4 = { mux, assemble };
})(globalThis);
