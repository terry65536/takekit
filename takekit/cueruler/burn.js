// Use the same player that the editor is displaying. No additional video URL is needed.
(function () {
  'use strict';
  const dialog = $('burnDialog'),
    canvas = $('burnFrame'),
    ctx = canvas.getContext('2d', { alpha: false });
  const themes = ['box', 'white', 'gold'];
  const baseNote = '字幕会永久写入新视频。所有有效字幕都会导出，原文件不变。';
  let style,
    draw,
    job,
    lines = [],
    theme = 0,
    animation = 0,
    previewError = '';
  function note(s, error = false) {
    $('burnNote').textContent = s;
    $('burnNote').classList.toggle('warn', error);
  }
  function renderPreview() {
    if (!dialog.open || player.readyState < 2 || player.seeking) return;
    ctx.drawImage(player, 0, 0, canvas.width, canvas.height);
    try {
      draw(ctx, Math.round(player.currentTime * 1000000) / 1000);
      if (previewError) note(baseNote);
      previewError = '';
    } catch (err) {
      previewError = err.message;
      note(previewError, true);
    }
    $('burnStart').disabled = !!job || !!previewError;
    $('burnStill').disabled = !!job || !!previewError;
    $('burnCover').disabled = !!job || !!previewError;
    $('burnSeek').value = player.currentTime;
    $('burnTime').textContent = C.stamp(Math.round(player.currentTime * 1000)).replace(',', '.');
    $('burnPlay').textContent = player.paused ? '▶' : 'Ⅱ';
    $('burnPlay').setAttribute('aria-label', player.paused ? '播放预览' : '暂停预览');
  }
  function update() {
    style = {
      theme: themes[theme],
      size: Number($('fontScale').value),
      y: Number($('lineY').value),
    };
    $('fontRead').textContent =
      Math.round((Math.min(canvas.width, canvas.height) * style.size) / 100) + ' px';
    $('posRead').textContent = style.y + '%';
    Array.from($('burnPositions').children).forEach((btn, i) =>
      btn.setAttribute('aria-pressed', String(style.y === [14, 50, 86][i])),
    );
    draw = CueCaption.create(lines, style);
    renderPreview();
  }
  function open() {
    if (!mediaFile || !player.videoWidth || !Number.isFinite(player.duration))
      return notify('先用「对照音视频」加载一段 H.264 MP4，再打开字幕压制。');
    if (!/\.(mp4|m4v)$/i.test(mediaFile.name) && mediaFile.type !== 'video/mp4')
      return notify('字幕压制需要普通 H.264 MP4。其他格式仍可对照校时。');
    if (mediaFile.size > 256 * 1024 * 1024 || player.duration > 300.001)
      return notify('支持 5 分钟且 256 MiB 以内的 MP4，请先裁短素材。');
    if (
      Math.max(player.videoWidth, player.videoHeight) > 1920 ||
      player.videoWidth * player.videoHeight > 2073600
    )
      return notify('视频大于 1080p，请先缩小尺寸。');
    let stats;
    try {
      stats = CueCaption.inspect(cues, Math.round(player.duration * 1000));
    } catch (err) {
      return notify(err.message);
    }
    player.pause();
    lines = stats.usable.slice().sort((a, b) => a.start - b.start);
    canvas.width = player.videoWidth;
    canvas.height = player.videoHeight;
    $('burnSeek').max = player.duration;
    $('burnProgress').hidden = true;
    const details = [
      canvas.width + ' × ' + canvas.height,
      C.stamp(Math.round(player.duration * 1000)).split(',')[0],
      lines.length + ' 条字幕',
    ];
    if (stats.skipped) details.push(stats.skipped + ' 条超出片长或为空，跳过');
    if (stats.cut) details.push(stats.cut + ' 条在片尾截断');
    $('burnInfo').textContent = details.join(' · ');
    note(baseNote);
    dialog.showModal();
    studioSend('busy', { value: true });
    update();
    if (
      !lines.some((c) => c.start <= player.currentTime * 1000 && c.end > player.currentTime * 1000)
    )
      jump(lines[0]);
  }
  function jump(cue) {
    player.pause();
    player.currentTime = Math.min(
      player.duration - 0.001,
      (cue.start +
        Math.min(300, (cue.end - cue.start) / 2, (player.duration * 1000 - cue.start) / 2)) /
        1000,
    );
  }
  function step(direction) {
    const now = player.currentTime * 1000;
    let i = lines.findLastIndex((c) => c.start <= now + 0.001);
    if (direction > 0) i = Math.min(i + 1, lines.length - 1);
    else if (i > 0 && now < lines[i].end) i--;
    jump(lines[Math.max(0, i)]);
  }
  function tick() {
    renderPreview();
    if (dialog.open && !player.paused) animation = requestAnimationFrame(tick);
  }
  player.addEventListener('play', () => {
    if (dialog.open) {
      cancelAnimationFrame(animation);
      tick();
    }
  });
  for (const type of ['seeked', 'loadeddata', 'pause', 'ended'])
    player.addEventListener(type, renderPreview);
  $('burnPlay').onclick = () =>
    player.paused ? player.play().catch(() => note('无法播放预览。', true)) : player.pause();
  $('burnSeek').oninput = () => {
    player.pause();
    player.currentTime = +$('burnSeek').value;
  };
  $('burnPrev').onclick = () => step(-1);
  $('burnNext').onclick = () => step(1);
  $('burnOpen').onclick = open;
  $('fontScale').oninput = $('lineY').oninput = update;
  choose('burnThemes', (i) => {
    theme = i;
    update();
  });
  choose('burnPositions', (i) => {
    $('lineY').value = [14, 50, 86][i];
    update();
  });
  $('burnReset').onclick = () => {
    $('fontScale').value = 5.25;
    $('lineY').value = 86;
    $('burnThemes').firstElementChild.click();
  };
  function close() {
    if (job) {
      job.abort();
      note('正在取消…');
      return;
    }
    player.pause();
    cancelAnimationFrame(animation);
    dialog.close();
    canvas.width = 1;
    lines = [];
    draw = null;
    studioSend('busy', { value: false });
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  $('burnClose').onclick = close;
  const name = () => mediaFile.name.replace(/\.[^.]*$/, '') + '.captioned';
  $('burnStill').onclick = () => {
    player.pause();
    if (player.seeking || player.readyState < 2) return note('请等画面加载后再保存。', true);
    renderPreview();
    const filename = name() + '.png';
    if (!previewError)
      canvas.toBlob((b) => {
        if (b) saveFile(b, filename);
      });
  };
  function lock(value) {
    for (const b of dialog.querySelectorAll('button,input'))
      if (b.id !== 'burnClose') b.disabled = value;
    $('burnClose').textContent = value ? '取消导出' : '返回校对';
  }
  $('burnCover').onclick = () => {
    player.pause();
    if (player.seeking || player.readyState < 2) return note('请等画面加载后再保存。', true);
    renderPreview();
    if (previewError) return;
    canvas.toBlob((blob) => {
      if (!blob || job || !dialog.open) return;
      close();
      studioSend('cover', { blob });
    });
  };
  $('burnStart').onclick = async () => {
    if (job || previewError) return;
    player.pause();
    job = new AbortController();
    lock(true);
    const progress = $('burnProgress');
    progress.hidden = false;
    progress.value = 0;
    note('正在读取本地视频…');
    try {
      const r = await CueCompose.burn({
        file: mediaFile,
        cues: lines,
        style,
        signal: job.signal,
        progress(n, total) {
          progress.value = n / total;
          note('正在压制字幕　' + n + ' / ' + total + ' 帧');
        },
      });
      job.signal.throwIfAborted();
      saveFile(r.blob, name() + '.mp4');
      progress.value = 1;
      note(
        '已请求下载 · 共 ' +
          r.frames +
          ' 帧 · 含字幕 ' +
          r.painted +
          ' 帧 · ' +
          (r.hasAudio ? '保留原音轨' : '原视频无音轨'),
      );
    } catch (err) {
      progress.hidden = true;
      note(
        job.signal.aborted ? '已取消，未下载残缺文件。' : '导出失败。' + err.message,
        !job.signal.aborted,
      );
    } finally {
      job = null;
      lock(false);
    }
  };
})();
