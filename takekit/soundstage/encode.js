// Encode from PCM and explicit timestamps, independent of real-time playback.
(function (root) {
  'use strict';
  const RATE = 48000,
    FPS = 25,
    N = 4096;
  function plan(start, end, total) {
    if (
      ![start, end, total].every(Number.isFinite) ||
      start < 0 ||
      end > total + 0.001 ||
      end - start < 0.2 - 1e-6
    )
      throw Error('请选取音频范围内至少 0.2 秒的片段。');
    if (end - start > 300.001) throw Error('单次最多导出 5 分钟，请缩短片段。');
    const frames = Math.round((end - start) * FPS);
    return { startSample: Math.round(start * RATE), frames, samples: (frames * RATE) / FPS };
  }
  // Blackman window followed by an in-place radix-2 FFT, shared across frames.
  function analyzer() {
    const real = new Float64Array(N),
      imag = new Float64Array(N),
      mag = new Uint8Array(N / 2);
    const windowFn = Float64Array.from(
      { length: N },
      (_, i) =>
        0.42 - 0.5 * Math.cos((2 * Math.PI * i) / N) + 0.08 * Math.cos((4 * Math.PI * i) / N),
    );
    const order = new Uint16Array(N);
    for (let i = 1; i < N; i++) order[i] = (order[i >> 1] >> 1) | ((i & 1) * (N >> 1));
    return function at(left, right, center) {
      imag.fill(0);
      for (let i = 0; i < N; i++) {
        const k = i + center - N / 2;
        real[order[i]] = ((left[k] || 0) + (right[k] || 0)) * 0.5 * windowFn[i];
      }
      for (let len = 2; len <= N; len *= 2) {
        const a = Math.cos((-2 * Math.PI) / len),
          b = Math.sin((-2 * Math.PI) / len);
        for (let base = 0; base < N; base += len) {
          let u = 1,
            v = 0;
          for (let j = base; j < base + len / 2; j++) {
            const k = j + len / 2,
              r = u * real[k] - v * imag[k],
              im = u * imag[k] + v * real[k];
            real[k] = real[j] - r;
            imag[k] = imag[j] - im;
            real[j] += r;
            imag[j] += im;
            const old = u;
            u = u * a - v * b;
            v = old * b + v * a;
          }
        }
      }
      for (let i = 0; i < mag.length; i++) {
        const db = 20 * Math.log10(Math.hypot(real[i], imag[i]) / N + 1e-10);
        mag[i] = Math.min(255, Math.max(0, ((db + 94) * 255) / 79));
      }
      return mag;
    };
  }
  function receiver() {
    const result = { items: [], config: null };
    result.output = (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      result.items.push({ data, ts: chunk.timestamp, key: chunk.type === 'key' });
      const config = meta?.decoderConfig?.description;
      if (config) result.config = new Uint8Array(config).slice();
    };
    return result;
  }
  const audioConfig = {
    codec: 'mp4a.40.2',
    bitrate: 160000,
    sampleRate: RATE,
    numberOfChannels: 2,
  };
  async function configurations(width, height) {
    if (!window.AudioEncoder || !window.VideoEncoder) return null;
    if (!(await AudioEncoder.isConfigSupported(audioConfig)).supported) return null;
    for (const hardwareAcceleration of ['prefer-software', 'no-preference']) {
      const cfg = {
        codec: 'avc1.420028',
        width,
        height,
        framerate: FPS,
        bitrate: Math.min(width, height) === 1080 ? 7200000 : 4000000,
        hardwareAcceleration,
        avc: { format: 'avc' },
        latencyMode: 'quality',
      };
      if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg;
    }
    return null;
  }
  // Decode once and encode just one AAC stream for all selected sizes.
  async function renderSet({ blob, start, end, tier, options, signal, progress, aspects }) {
    if (aspects.length > 1 && end - start > 60.001)
      throw Error('三画幅打包每次最多 60 秒，请缩短片段。');
    const jobs = [];
    for (const aspect of aspects) {
      signal.throwIfAborted();
      const { width, height } = Soundstage.dimensions(aspect, tier);
      const config = await configurations(width, height);
      if (!config)
        throw Error('当前浏览器缺少 ' + aspect + ' 的 H.264 或 AAC 编码支持，请换用实时 WebM。');
      jobs.push({ aspect, width, height, config });
    }
    signal.throwIfAborted();
    const data = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(
      await blob.arrayBuffer(),
    );
    const { startSample, frames, samples } = plan(start, end, data.duration);
    if (data.numberOfChannels > 2) throw Error('逐帧导出支持单声道或双声道音频。');
    const L = data.getChannelData(0),
      R = data.getChannelData(data.numberOfChannels - 1);
    const canvas = document.createElement('canvas');
    const draw = Soundstage.scene(canvas),
      analyze = analyzer();
    const audio = receiver(),
      outputs = [];
    let failure, ve, ae;
    const error = (err) => {
      failure = err;
    };
    const check = () => {
      signal.throwIfAborted();
      if (failure) throw failure;
    };
    const yieldUI = () => new Promise((resolve) => setTimeout(resolve, 1));
    try {
      check();
      ae = new AudioEncoder({ output: audio.output, error });
      ae.configure(audioConfig);
      for (let i = 0; i < samples; i += 1024) {
        check();
        const n = Math.min(1024, samples - i),
          pcm = new Float32Array(2048);
        pcm.set(L.subarray(startSample + i, startSample + i + n));
        pcm.set(R.subarray(startSample + i, startSample + i + n), 1024);
        const chunk = new AudioData({
          format: 'f32-planar',
          sampleRate: RATE,
          numberOfFrames: 1024,
          numberOfChannels: 2,
          timestamp: Math.round((i * 1e6) / RATE),
          data: pcm,
        });
        try {
          ae.encode(chunk);
        } finally {
          chunk.close();
        }
        if (ae.encodeQueueSize > 64) await ae.flush();
        if (i % 131072 === 0) await yieldUI();
      }
      await ae.flush();
      check();
      ae.close();
      const spectra = [];
      for (let i = 0; i < frames; i++) {
        const pos = startSample + (i * RATE) / FPS;
        spectra.push(Soundstage.spectrum(analyze(L, R, pos), RATE, N));
        if (i % 64 === 0) {
          await yieldUI();
          check();
        }
      }
      for (const { width, height, aspect, config } of jobs) {
        check();
        canvas.width = width;
        canvas.height = height;
        const video = receiver();
        ve = new VideoEncoder({ output: video.output, error });
        ve.configure(config);
        for (let i = 0; i < frames; i++) {
          check();
          const pos = startSample + (i * RATE) / FPS;
          const bars = spectra[i];
          draw(options, bars, pos / RATE, data.duration);
          const frame = new VideoFrame(canvas, { timestamp: i * 40000, duration: 40000 });
          try {
            ve.encode(frame, { keyFrame: i % 50 === 0 });
          } finally {
            frame.close();
          }
          if (ve.encodeQueueSize > 12) await ve.flush();
          if (i % 5 === 0) {
            progress(outputs.length * frames + i + 1, frames * jobs.length, aspect);
            await yieldUI();
          }
        }
        await ve.flush();
        check();
        if (video.items.length !== frames) throw Error('导出帧数不符，请尝试较低分辨率。');
        ve.close();
        const movie = TakeMP4.mux({ video, audio, width, height });
        outputs.push({ aspect, name: 'Soundstage-' + width + 'x' + height + '.mp4', blob: movie });
        progress(outputs.length * frames, frames * jobs.length, aspect);
        await yieldUI();
        check();
      }
      return outputs;
    } finally {
      for (const enc of [ae, ve]) if (enc && enc.state !== 'closed') enc.close();
      canvas.width = 1;
      canvas.height = 1;
    }
  }
  async function encode(args) {
    const [single] = await renderSet({
      ...args,
      tier: args.tier ?? args.width,
      aspects: [args.options?.aspect ?? '16:9'],
    });
    return single.blob;
  }
  root.TakeEncode = { plan, analyzer, encode, configurations, renderSet };
})(globalThis);
