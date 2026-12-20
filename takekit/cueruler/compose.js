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
  async function render({ file, layer, signal, progress }) {
    if (file.size > 256 * 1024 * 1024) throw Error('请选择不超过 256 MiB 的短片。');
    const { video: v, audio } = CueMP4.parse(await file.arrayBuffer());
    signal.throwIfAborted();
    const draw = layer(v);
    const config = await settings(v);
    const canvas = document.createElement('canvas');
    canvas.width = v.width;
    canvas.height = v.height;
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    const output = { items: [], config: null, timeScale: v.scale, ticks: v.ticks };
    let encoder,
      decoder,
      error = null,
      decoded = 0,
      painted = 0;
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
            if (v.ordered[output.items.length]?.ts !== chunk.timestamp)
              throw Error('编码结果出现丢帧或时间错位，已停止保存。');
            output.items.push({ data, key: chunk.type === 'key', ts: chunk.timestamp });
            const descr = meta?.decoderConfig?.description;
            if (descr) {
              const next = new Uint8Array(descr).slice();
              if (
                output.config &&
                (next.length !== output.config.length ||
                  next.some((b, i) => b !== output.config[i]))
              )
                throw Error('编码参数发生变化，请换用固定分辨率的素材。');
              output.config = next;
            }
            if (output.items.length % 5 === 0) progress(output.items.length, v.items.length);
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
              source = v.ordered[i];
            if (!source || source.ts !== frame.timestamp)
              throw Error('解码时间戳不一致，已停止保存。');
            ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
            if (draw(ctx, source.ts / 1000)) painted++;
            const picture = new VideoFrame(canvas, {
              timestamp: source.ts,
              duration: Math.round((v.ticks[i] * 1e6) / v.scale),
            });
            try {
              encoder.encode(picture, { keyFrame: i % Math.max(1, Math.round(v.rate * 2)) === 0 });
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
      if (!painted) throw Error('字幕未覆盖任何实际视频帧，请延长字幕时长。');
      if (
        !output.items[0]?.key ||
        !output.config ||
        decoded !== v.items.length ||
        output.items.length !== decoded
      )
        throw Error('帧数不符或缺少编码信息，未生成残缺文件。');
      const blob = TakeMP4.assemble({
        video: output,
        audio,
        width: v.width,
        height: v.height,
        duration: v.length,
      });
      return { blob, frames: decoded, painted, hasAudio: !!audio };
    } finally {
      for (const codec of [decoder, encoder]) if (codec && codec.state !== 'closed') codec.close();
      canvas.width = 1;
    }
  }
  root.CueCompose = { burn, render, settings };
})(globalThis);
