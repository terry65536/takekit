'use strict';
const audio = new Audio(),
  art = $('art'),
  render = Soundstage.scene(art);
const options = { theme: 0, gain: 1.2, aspect: '16:9', showTime: true },
  exampleBands = Array.from(
    { length: 112 },
    (_, i) =>
      0.06 +
      0.52 * (1 - i / 144) * Math.abs(Math.sin(i * 3.45) * Math.cos(i * 0.08)) +
      0.19 * Math.abs(Math.sin(i * 0.75)),
  );
let ctx,
  source,
  analyser,
  bytes,
  bus,
  recorder,
  url,
  example,
  frame,
  recording = false;
let bands = exampleBands,
  trackBlob,
  lyricState = null;
function paint() {
  if ($('karaBox').open && window.KaraokeUI) return KaraokeUI.preview();
  if ($('beatBox').open && window.BeatUI) return BeatUI.preview();
  if ($('lyricBox').open && window.LyricsUI) return LyricsUI.preview();
  options.title = $('title').value;
  options.artist = $('artist').value;
  render(options, bands, audio.currentTime, audio.duration || 0);
  if (lyricState) {
    const hit =
      options.lyrics && SoundLyrics.active(options.lyrics, Math.round(audio.currentTime * 1000));
    const now = !lyricState.enabled
      ? '已隐藏，保留歌词与设置'
      : hit
        ? hit.entry.lines[0].text
        : '等待下一句';
    if ($('lyricNow').textContent !== now) $('lyricNow').textContent = now;
  }
  $('seek').value = audio.currentTime;
  $('clock').textContent =
    Soundstage.timecode(audio.currentTime) + ' / ' + Soundstage.timecode(audio.duration);
}
let previous = -100;
function loop(now = 0) {
  if (audio.paused) return;
  if (!now || now - previous >= 31) {
    previous = now;
    analyser.getByteFrequencyData(bytes);
    bands = Soundstage.spectrum(bytes, ctx.sampleRate, analyser.fftSize);
    paint();
  }
  frame = requestAnimationFrame(loop);
}
async function prepare() {
  if (!ctx) {
    ctx = new AudioContext();
    source = ctx.createMediaElementSource(audio);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0.77;
    analyser.minDecibels = -94;
    analyser.maxDecibels = -15;
    bytes = new Uint8Array(analyser.frequencyBinCount);
    bus = ctx.createMediaStreamDestination();
    source.connect(analyser);
    analyser.connect(ctx.destination);
    analyser.connect(bus);
  }
  if (ctx.state === 'suspended') await ctx.resume();
}
async function start() {
  await prepare();
  await audio.play();
}
audio.onplay = () => {
  $('play').textContent = 'Ⅱ';
  $('play').setAttribute('aria-label', '暂停');
  cancelAnimationFrame(frame);
  loop();
};
audio.onpause = () => {
  $('play').textContent = '▶';
  $('play').setAttribute('aria-label', '播放');
  cancelAnimationFrame(frame);
  paint();
};
audio.onloadedmetadata = () => {
  $('seek').max = audio.duration;
  paint();
};
audio.onseeked = paint;
audio.onended = () => {
  if (recording) finish();
};
audio.onerror = () => {
  if (recording) finish();
  notify('这个文件无法播放。请换用浏览器能解码的 MP3、WAV 或 OGG。');
};
function load(blob, title, sub, description) {
  if (recording || $('exportBox').open || $('lyricBox').open) return;
  trackBlob = blob;
  audio.pause();
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(blob);
  audio.src = url;
  $('track').textContent = description;
  $('title').value = title;
  $('artist').value = sub;
  bands = exampleBands;
  paint();
  if (lyricState) {
    LyricsUI.install({ ...lyricState, enabled: false });
    notify('换曲后已隐藏原歌词，可点击「显示歌词」继续使用。');
  } else notify('');
}
function sample() {
  if (!example) example = new Blob([NightFerry.wave(NightFerry.track())], { type: 'audio/wav' });
  load(example, '夜航', 'NIGHT FERRY  /  120 BPM', '夜航 · 原创示例曲');
}
function openTrack(file) {
  if (recording) return;
  if (!file.type.startsWith('audio/') && !/\.(mp3|ogg|opus|aac|flac|wav|m4a)$/i.test(file.name))
    return notify('请导入音频文件。');
  load(file, file.name.replace(/\.[^.]+$/, '').slice(0, 42), '', file.name);
}
function lock(value) {
  recording = value;
  for (const btn of $('aspects').children) btn.disabled = value;
  studioSend('busy', { value });
  $('sendArt').disabled = value;
  for (const id of [
    'import',
    'reset',
    'play',
    'seek',
    'mp4',
    'lyricOpen',
    'mixLaunch',
    'lyricEdit',
    'lyricEnabled',
  ])
    $(id).disabled = value;
  $('record').textContent = value ? '■ 结束并保存' : '● 录制 WebM';
}
function finish() {
  if (!recording) return;
  audio.pause();
  if (recorder.state !== 'inactive') recorder.stop();
  $('record').disabled = true;
}
const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((x) =>
  window.MediaRecorder?.isTypeSupported(x),
);
if (!mime || !art.captureStream) {
  $('record').disabled = true;
  $('hint').textContent = '本浏览器无法录制 WebM，请使用桌面版 Chrome 或 Edge。';
}
$('record').onclick = async () => {
  if (recording) return finish();
  if (!Number.isFinite(audio.duration)) return notify('等音频加载成功后再开始录制。');
  let video;
  try {
    if (audio.ended) audio.currentTime = 0;
    lock(true);
    $('record').disabled = true;
    await prepare();
    video = art.captureStream(30);
    const stream = new MediaStream([...video.getVideoTracks(), ...bus.stream.getAudioTracks()]);
    const chunks = [];
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4800000 });
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    let failed = false;
    recorder.onerror = () => {
      failed = true;
      notify('编码中断，请缩短片段后再试。');
    };
    recorder.onstop = () => {
      video.getTracks().forEach((t) => t.stop());
      lock(false);
      $('record').disabled = false;
      if (chunks.length && !failed) {
        saveFile(
          new Blob(chunks, { type: 'video/webm' }),
          'Soundstage-' + art.width + 'x' + art.height + '.webm',
        );
        notify('录制结束，已请求下载 WebM。');
      } else notify('没有录到可用片段，请重试。');
    };
    recorder.start(500);
    await start();
    notify('● 正在录制画面与音乐，请保持页面在前台。');
    const active = recorder;
    setTimeout(() => {
      if (active === recorder && active.state === 'recording') $('record').disabled = false;
    }, 1000);
  } catch (err) {
    if (recorder?.state === 'recording') recorder.stop();
    video?.getTracks().forEach((t) => t.stop());
    lock(false);
    $('record').disabled = false;
    notify('无法启动录制，请检查音频格式或使用桌面版 Chrome / Edge。');
  }
};
$('play').onclick = () => {
  if (audio.paused) start().catch(() => notify('播放失败，请换一种音频格式。'));
  else audio.pause();
};
$('snap').onclick = () => {
  const name = 'Soundstage-' + art.width + 'x' + art.height + '.png';
  art.toBlob((b) => b && saveFile(b, name));
};
$('seek').oninput = () => {
  if (Number.isFinite(audio.duration)) audio.currentTime = Number($('seek').value);
};
$('import').onclick = () => $('file').click();
bindFile('file', openTrack);
acceptDrop((file, files) => {
  if ($('movieReview').open || $('batchBox').open) return;
  if (files.length === 1 && /\.takekit$/i.test(file.name)) return MovieProject.review(file);
  if ($('mixBox').open) return MovieLyrics.drop(files);
  if ($('beatBox').open || $('karaBox').open) return;
  if (recording || $('exportBox').open) return;
  if (files.length !== 1) return notify('请分别导入音频和歌词。');
  if (/\.lrc$/i.test(file.name)) return LyricsUI.file(file);
  if (!$('lyricBox').open) openTrack(file);
});
$('reset').onclick = sample;
$('wav').onclick = () => saveFile(example, 'Night-Ferry.wav');
choose('themes', (i) => {
  options.theme = i;
  paint();
});
const aspectNames = ['横屏', '竖屏', '方形'];
function sizeText(aspect, tier) {
  const { width, height } = Soundstage.dimensions(aspect, tier);
  return width + ' × ' + height;
}
choose('aspects', (i) => {
  options.aspect = Soundstage.aspects[i];
  const { width, height } = Soundstage.dimensions(options.aspect);
  if (art.width !== width) art.width = width;
  if (art.height !== height) art.height = height;
  $('viewfinder').dataset.aspect = options.aspect;
  $('artSize').textContent = sizeText(options.aspect);
  $('aspectLabel').textContent = aspectNames[i];
  paint();
});
$('showTime').onchange = () => {
  options.showTime = $('showTime').checked;
  paint();
};
$('gain').oninput = () => {
  options.gain = Number($('gain').value) / 100;
  $('level').textContent = $('gain').value + '%';
  paint();
};
$('artist').oninput = $('title').oninput = paint;
$('still').onchange = () => {
  options.still = $('still').checked;
  paint();
};
let job;
let lastDownload = null;
function discardDownload() {
  lastDownload = null;
  $('transfer').hidden = $('sendMovie').hidden = true;
}
function exportAspects() {
  return $('allRatios').checked ? Soundstage.aspects : [options.aspect];
}
function rangePlan() {
  const all = $('allRatios').checked;
  for (const opt of $('resolution').options) {
    const tier = +opt.value;
    opt.textContent =
      (tier === 1920 ? '1080p' : '720p') +
      ' · ' +
      (all ? '全部画幅' : sizeText(options.aspect, tier));
  }
  $('exportSizes').textContent = exportAspects()
    .map((a) => sizeText(a, +$('resolution').value))
    .join('　/　');
  $('encode').textContent = all ? '导出三个 MP4 并打包' : '开始导出';
  try {
    const { frames } = TakeEncode.plan(
      $('from').valueAsNumber,
      $('to').valueAsNumber,
      audio.duration,
    );
    if (all && $('to').valueAsNumber - $('from').valueAsNumber > 60.001)
      throw Error('请选取 60 秒以内的片段，或取消三画幅打包。');
    $('plan').textContent =
      (frames / 25).toFixed(2) + ' 秒 · ' + (all ? '每份 ' : '') + frames + ' 帧 · H.264 + AAC';
    $('encode').disabled = !!job;
  } catch (e) {
    $('plan').textContent = e.message;
    $('encode').disabled = true;
  }
}
$('from').oninput =
  $('to').oninput =
  $('allRatios').oninput =
  $('resolution').oninput =
    () => {
      discardDownload();
      rangePlan();
    };
function selectRange(at, seconds) {
  discardDownload();
  $('from').value = at.toFixed(2);
  $('to').value = (Math.floor(Math.min(at + seconds, audio.duration) * 1000) / 1000).toString();
  rangePlan();
}
$('whole').onclick = () => selectRange(0, audio.duration);
$('clip').onclick = () => selectRange(audio.ended ? 0 : audio.currentTime, 10);
$('mp4').onclick = () => {
  if (!Number.isFinite(audio.duration)) return notify('请先加载音频。');
  if (audio.duration > 1200 || trackBlob.size > 128 * 1024 * 1024)
    return notify('逐帧导出需解码整首音频，请使用 20 分钟且 128 MiB 以内的音源，或用 WebM 录制。');
  audio.pause();
  $('message').textContent = '单画幅最长 5 分钟，打包最长 60 秒。时长按帧取整。';
  $('progress').hidden = true;
  if (audio.duration <= 300) $('whole').click();
  else $('clip').click();
  $('exportBox').showModal();
  studioSend('busy', { value: true });
};
function stopJob() {
  if (job) {
    job.abort();
    $('message').textContent = '正在取消…';
  } else $('exportBox').close();
}
$('back').onclick = stopJob;
$('exportBox').oncancel = (e) => {
  e.preventDefault();
  stopJob();
};
$('encode').onclick = async () => {
  if (job) return;
  job = new AbortController();
  discardDownload();
  studioSend('busy', { value: true });
  const controls = ['from', 'to', 'clip', 'whole', 'resolution', 'allRatios', 'encode'];
  for (const id of controls) $(id).disabled = true;
  $('back').textContent = '取消导出';
  $('progress').hidden = false;
  $('progress').value = 0;
  $('message').textContent = '正在解码并准备音轨…';
  try {
    const files = await TakeEncode.renderSet({
      blob: trackBlob,
      start: $('from').valueAsNumber,
      end: $('to').valueAsNumber,
      options: { ...options },
      tier: +$('resolution').value,
      aspects: exportAspects(),
      signal: job.signal,
      progress(n, total, aspect) {
        $('progress').value = n / total;
        $('message').textContent = aspect + ' · 已绘制 ' + n + ' / ' + total + ' 帧';
      },
    });
    job.signal.throwIfAborted();
    const batch = files.length > 1;
    if (batch) $('message').textContent = '正在打包三个画幅…';
    const result = batch ? await CoverArchive.zip(files) : files[0].blob;
    job.signal.throwIfAborted();
    if (studioPort) {
      lastDownload = files;
      $('transferRatio').replaceChildren(...files.map((f) => new Option(f.aspect, f.aspect)));
      $('transferRatio').value = options.aspect;
      $('transferRatio').hidden = !batch;
      $('transfer').hidden = $('sendMovie').hidden = false;
    }
    saveFile(result, batch ? 'Soundstage-3-formats.zip' : files[0].name);
    $('message').textContent =
      '已请求下载 ' + (batch ? 'ZIP' : 'MP4') + ' · ' + (result.size / 1048576).toFixed(1) + ' MiB';
  } catch (e) {
    $('progress').hidden = true;
    $('message').textContent = job.signal.aborted
      ? '已取消，没有保存未完成的文件。'
      : '导出失败。' + e.message;
  } finally {
    job = null;
    studioSend('busy', { value: $('exportBox').open });
    for (const id of controls) $(id).disabled = false;
    $('back').textContent = '关闭';
    rangePlan();
  }
};

paint();
sample();

$('exportBox').onclose = () => {
  discardDownload();
  studioSend('busy', { value: false });
};
$('sendArt').onclick = () => {
  audio.pause();
  offerCover(art);
};
$('sendMovie').onclick = () => {
  studioSend('busy', { value: false });
  const movie = lastDownload?.find((x) => x.aspect === $('transferRatio').value);
  if (movie) studioSend('movie', { blob: movie.blob });
  $('exportBox').close();
};
studioConnect(
  ({ kind, blob }) => {
    if (kind === 'pause' && !recording) {
      audio.pause();
      if ($('mixBox').open) MovieLyrics.pause();
    }
    if (kind === 'lyrics') LyricsUI.file(blob, true);
    if (kind === 'movieSave') MovieProject.save();
  },
  {
    collect() {
      if (recording || job || $('exportBox').open || $('lyricBox').open)
        throw Error('请先关闭声景的导出或歌词窗口，或结束录制。');
      if (audio.error || !Number.isFinite(audio.duration))
        throw Error('请等声景音频加载完成，或换一个能播放的文件。');
      const file =
        trackBlob === example
          ? new File([example], 'Night-Ferry.wav', { type: example.type })
          : trackBlob;
      return {
        file,
        state: {
          title: $('title').value,
          artist: $('artist').value,
          theme: options.theme,
          gain: +$('gain').value,
          still: $('still').checked,
          position: audio.currentTime,
          resolution: $('resolution').value,
          ...(lyricState ? { lyrics: { ...lyricState } } : {}),
          ...(options.aspect === '16:9' && options.showTime
            ? {}
            : { aspect: options.aspect, showTime: options.showTime }),
        },
      };
    },
    async restore({ file, state: s, name }) {
      if (s.movie) return MovieLyrics.restore({ file, state: s, name });
      load(file, s.title, s.artist, file.name);
      $('themes').children[s.theme].click();
      $('gain').value = s.gain;
      $('gain').oninput();
      $('still').checked = s.still;
      $('still').onchange();
      $('resolution').value = s.resolution;
      $('showTime').checked = s.showTime ?? true;
      $('showTime').onchange();
      $('aspects').children[Soundstage.aspects.indexOf(s.aspect ?? '16:9')].click();
      if (s.lyrics) LyricsUI.install(s.lyrics);
      await restorePosition(audio, s.position, '声景音频');
      paint();
    },
  },
);
