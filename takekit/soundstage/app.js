'use strict';
const audio = new Audio(),
  art = $('art'),
  render = Soundstage.scene(art);
const options = { theme: 0, gain: 1.2 },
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
let bands = exampleBands;
function paint() {
  options.title = $('title').value;
  options.artist = $('artist').value;
  render(options, bands, audio.currentTime, audio.duration || 0);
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
  if (recording) return;
  audio.pause();
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(blob);
  audio.src = url;
  $('track').textContent = description;
  $('title').value = title;
  $('artist').value = sub;
  bands = exampleBands;
  paint();
  notify('');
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
  for (const id of ['import', 'reset', 'play', 'seek']) $(id).disabled = value;
  $('record').textContent = value ? '■ 结束并保存' : '● 录制视频';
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
        saveFile(new Blob(chunks, { type: 'video/webm' }), 'soundstage.webm');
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
$('snap').onclick = () => art.toBlob((b) => b && saveFile(b, 'soundstage.png'));
$('seek').oninput = () => {
  if (Number.isFinite(audio.duration)) audio.currentTime = Number($('seek').value);
};
$('import').onclick = () => $('file').click();
bindFile('file', openTrack);
acceptDrop(openTrack);
$('reset').onclick = sample;
$('wav').onclick = () => saveFile(example, 'Night-Ferry.wav');
choose('themes', (i) => {
  options.theme = i;
  paint();
});
$('gain').oninput = () => {
  options.gain = Number($('gain').value) / 100;
  $('level').textContent = $('gain').value + '%';
  paint();
};
$('artist').oninput = $('title').oninput = paint;
paint();
sample();
