// Decode in file order; WebCodecs delivers pictures in presentation order.
// Keep one timestamp per source frame and preserve original AAC bytes and edits.
(function (root) {
  'use strict';
  async function settings(v) {
    if (!globalThis.VideoDecoder || !globalThis.VideoEncoder)
      throw Error('当前浏览器缺少 WebCodecs，请改用桌面 Chrome。');
    if (!(await VideoDecoder.isConfigSupported(v.decoder)).supported)
      throw Error('当前浏览器不能解码此 H.264 素材。');
    for (const hardwareAcceleration of ['prefer-software', 'no-preference']) {
      const cfg = {
        codec: v.rate > 30 ? 'avc1.42002a' : 'avc1.420028',
        width: v.width,
        height: v.height,
        bitrate: Math.min(
          16000000,
          Math.max(1200000, Math.round(v.width * v.height * v.rate * 0.15)),
        ),
        framerate: v.rate,
        latencyMode: 'quality',
        hardwareAcceleration,
        avc: { format: 'avc' },
      };
      if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg;
    }
    throw Error('当前浏览器不能编码此尺寸的 H.264 视频。');
  }
  // Layer creation is shared by plain captions and timed karaoke overlays.
  function burn({ file, cues, style, signal, progress }) {
    return render({
      file,
      signal,
      progress,
      layer(v) {
        const { usable } = CueCaption.inspect(cues, v.length);
        return CueCaption.create(usable, style);
      },
    });
  }
  // Keep the AAC access units overlapping the cut and one preceding packet for
  // decoder overlap. The edit list hides preroll and the tail of the final unit.
  function audioSlice(audio, start, end, scale, duration) {
    if (!audio) return null;
    const { ticks, items, skip } = audio;
    const first = skip + Math.round((start / scale) * audio.scale);
    const limit =
      skip +
      Math.min(
        Math.round((end / scale) * audio.scale),
        Math.round((audio.length * audio.scale) / 1000),
      );
    // AAC has no composition offsets. Locate the start in the parsed timeline
    // instead of walking from packet zero again for every lyric.
    let i = 0,
      hi = ticks.length;
    while (i < hi) {
      const mid = (i + hi) >>> 1;
      if (items[mid].pts + ticks[mid] <= first) i = mid + 1;
      else hi = mid;
    }
    if (i === ticks.length || first >= limit)
      throw Error('所选片段超出音轨范围，请重新选择起止帧。');
    let at = items[i].pts;
    const begin = Math.max(0, i - 1);
    const preroll = first - at + (i > 0 ? ticks[begin] : 0);
    while (i < ticks.length && at < limit) at += ticks[i++];
    const length = Math.min(
      duration,
      Math.round(((Math.min(at, limit) - first) * 1000) / audio.scale),
    );
    if (length <= 0) throw Error('所选音轨过短，请扩大选区。');
    return {
      ...audio,
      items: items.slice(begin, i),
      ticks: ticks.slice(begin, i),
      skip: preroll,
      length,
    };
  }
  // The UI and movie projects use half-open presentation-frame ranges.
  // Keep source ticks, rounding each output timestamp only after rebasing.
  function segment(v, audio, trim, lastPart = true) {
    if (!trim)
      return {
        from: 0,
        to: v.ticks.length,
        ticks: v.ticks,
        stamps: v.ordered.map((s) => s.ts),
        duration: v.length,
        audio,
        decodeCount: v.items.length,
      };
    const { from, to } = trim;
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 0 ||
      to > v.ticks.length ||
      from >= to
    )
      throw Error('选区超出视频范围。');
    const ticks = v.ticks.slice(from, to);
    const start = Number.isFinite(v.ordered[from].pts)
      ? v.ordered[from].pts - v.ordered[0].pts
      : v.ticks.slice(0, from).reduce((sum, x) => sum + x, 0);
    let total = 0;
    const stamps = ticks.map((n) => {
      const t = Math.round((total * 1e6) / v.scale);
      total += n;
      return t;
    });
    const duration = Math.round((total * 1000) / v.scale);
    if (duration < 1) throw Error('片段不足一毫秒，请扩大选区。');
    const last = v.ordered[to - 1].ts;
    // Include future reference pictures that precede the last selected B-frame
    // in decoding order, even if their presentation times are outside the cut.
    const decodeCount = lastPart ? v.items.findLastIndex((x) => x.ts <= last) + 1 : null;
    return {
      from,
      to,
      ticks,
      stamps,
      duration,
      decodeCount,
      audio: audioSlice(audio, start, start + total, v.scale, duration),
    };
  }
  async function render({ trim = null, ...options }) {
    return (await renderCuts({ ...options, trims: [trim] }))[0];
  }
  // A single decode pass for ordered, disjoint clips. Force a key frame at
  // every boundary so each MP4 is independently decodable, even after a gap.
  function split(v, audio, trims) {
    if (!Array.isArray(trims) || !trims.length) throw Error('请先选择要导出的片段。');
    let count = 0,
      end = 0;
    const parts = trims.map((trim, i) => {
      const cut = segment(v, audio, trim, i === trims.length - 1);
      if (cut.from < end) throw Error('视频片段须按时间排列，且不能重叠。');
      end = cut.to;
      count += cut.ticks.length;
      return { cut, painted: 0, items: [] };
    });
    const decodeCount = parts.at(-1).cut.decodeCount;
    // The last B-frame can depend on a later reference picture. Flushing this
    // decode prefix can yield that picture but omit intervening, unneeded frames.
    const decodedOrder =
      decodeCount === v.items.length
        ? v.ordered
        : v.items.slice(0, decodeCount).sort((a, b) => a.ts - b.ts);
    return { parts, count, decodeCount, decodedOrder };
  }
  async function renderCuts({ file, layer, signal, progress, trims, target }) {
    if (file.size > 256 * 1024 * 1024) throw Error('请选择不超过 256 MiB 的短片。');
    const { video: v, audio } = CueMP4.parse(await file.arrayBuffer());
    signal.throwIfAborted();
    const draw = layer(v);
    const { parts, count, decodeCount, decodedOrder } = split(v, audio, trims);
    const { width, height } = target ?? v;
    const config = await settings({ ...v, width, height });
    const canvas = document.createElement('canvas');
    canvas.width = v.width;
    canvas.height = v.height;
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    const output = target ? document.createElement('canvas') : canvas;
    if (target) {
      output.width = width;
      output.height = height;
    }
    const dest = target ? output.getContext('2d', { alpha: false, willReadFrequently: true }) : ctx;
    // Decoder and encoder callbacks are asynchronous and advance separately.
    let readPart = 0,
      writePart = 0,
      encoded = 0,
      description = null;
    const stamp = (cut, local) =>
      parts.length === 1 ? cut.stamps[local] : v.ordered[cut.from + local].ts;
    let encoder,
      decoder,
      error = null,
      decoded = 0;
    const failed = (e) => {
      error ??= e;
    };
    const check = () => {
      signal.throwIfAborted();
      if (error) throw error;
    };
    const breathe = () => new Promise((r) => setTimeout(r, 4));
    try {
      check();
      encoder = new VideoEncoder({
        error: failed,
        output(chunk, meta) {
          if (error || signal.aborted) return;
          try {
            const data = new Uint8Array(chunk.byteLength);
            chunk.copyTo(data);
            const part = parts[writePart];
            if (!part || stamp(part.cut, part.items.length) !== chunk.timestamp)
              throw Error('编码结果出现丢帧或时间错位，已停止保存。');
            const { items, cut } = part;
            if (!items.length && chunk.type !== 'key')
              throw Error('片段起点缺少关键帧，已停止保存。');
            items.push({ data, key: chunk.type === 'key', ts: cut.stamps[items.length] });
            const descr = meta?.decoderConfig?.description;
            if (descr) {
              const next = new Uint8Array(descr).slice();
              if (
                description &&
                (next.length !== description.length || next.some((b, i) => b !== description[i]))
              )
                throw Error('编码参数发生变化，请换用固定分辨率的素材。');
              description = next;
            }
            encoded++;
            if (encoded % 5 === 0 || items.length === cut.ticks.length)
              progress(encoded, count, writePart + 1);
            if (items.length === cut.ticks.length) writePart++;
          } catch (e) {
            failed(e);
          }
        },
      });
      encoder.configure(config);
      decoder = new VideoDecoder({
        error: failed,
        output(frame) {
          try {
            if (error || signal.aborted) return;
            const i = decoded++,
              source = decodedOrder[i];
            if (!source || source.ts !== frame.timestamp)
              throw Error('解码时间戳不一致，已停止保存。');
            while (readPart < parts.length && i >= parts[readPart].cut.to) readPart++;
            const part = parts[readPart];
            if (!part || i < part.cut.from) return;
            const { cut } = part;
            const local = i - cut.from;
            ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
            if (target) target.paint(dest, ctx, readPart, source.ts / 1000);
            if (draw(dest, source.ts / 1000)) part.painted++;
            const picture = new VideoFrame(output, {
              timestamp: stamp(cut, local),
              duration: Math.round((v.ticks[i] * 1e6) / v.scale),
            });
            try {
              encoder.encode(picture, {
                keyFrame: local % Math.max(1, Math.round(v.rate * 2)) === 0,
              });
            } finally {
              picture.close();
            }
          } catch (e) {
            failed(e);
          } finally {
            frame.close();
          }
        },
      });
      const preferred = { ...v.decoder, hardwareAcceleration: 'prefer-software' };
      decoder.configure(
        (await VideoDecoder.isConfigSupported(preferred)).supported ? preferred : v.decoder,
      );
      for (const [i, sample] of v.items.entries()) {
        if (i >= decodeCount) break;
        check();
        decoder.decode(
          new EncodedVideoChunk({
            type: sample.key ? 'key' : 'delta',
            timestamp: sample.ts,
            data: sample.data,
          }),
        );
        // Bound live buffers on slow machines and yield for progress and cancellation.
        if (i % 8 === 7 || decoder.decodeQueueSize > 8 || encoder.encodeQueueSize > 10) {
          const until = performance.now() + 30000;
          do {
            if (encoder.encodeQueueSize > 10) await encoder.flush();
            await breathe();
            check();
            if (performance.now() > until) throw Error('解码器未响应，请更换素材。');
          } while (decoder.decodeQueueSize > 8);
        }
      }
      await decoder.flush();
      check();
      await encoder.flush();
      check();
      if (parts.some((p) => !p.painted)) throw Error('字幕未覆盖任何实际视频帧，请延长字幕时长。');
      if (
        !description ||
        decoded !== decodeCount ||
        encoded !== count ||
        writePart !== parts.length
      )
        throw Error('帧数不符或缺少编码信息，未生成残缺文件。');
      return parts.map(({ items, cut, painted }) => {
        const blob = TakeMP4.assemble({
          video: { items, config: description, timeScale: v.scale, ticks: cut.ticks },
          audio: cut.audio,
          width,
          height,
          duration: cut.duration,
        });
        return {
          blob,
          frames: items.length,
          painted,
          hasAudio: !!cut.audio,
          duration: cut.duration,
        };
      });
    } finally {
      for (const codec of [decoder, encoder]) if (codec && codec.state !== 'closed') codec.close();
      canvas.width = 1;
      if (target) output.width = 1;
    }
  }
  root.CueCompose = { burn, render, settings, segment, split, renderCuts };
})(globalThis);
