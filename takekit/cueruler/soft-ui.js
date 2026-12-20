(function () {
  'use strict';
  const S = CueSoft,
    dlg = $('softDialog'),
    movie = $('softVideo'),
    caption = $('softCaption'),
    seek = $('softSeek'),
    first = $('softFirst'),
    second = $('softSecond'),
    download = $('softDownload'),
    replay = $('softReplay'),
    srt = $('softSrt'),
    note = $('softNote');
  let source,
    current,
    product,
    url,
    tracks = [],
    selected = 0,
    split = false,
    locked = false,
    serial = 0,
    frame = 0;
  const yieldUI = () => new Promise((resolve) => setTimeout(resolve, 12));
  function say(message, warn = false) {
    note.textContent = message;
    note.classList.toggle('warn', warn);
  }
  function lock(value) {
    locked = value;
    $('softClose').textContent = value ? '取消' : '返回校对';
    for (const node of dlg.querySelectorAll('button,input,select'))
      if (node.id !== 'softClose') node.disabled = value;
    if (!value) {
      $('softSplit').disabled = !!current?.plan?.invalid;
      srt.disabled = selected < 0 || !tracks.length;
      download.disabled = !tracks.length;
    }
  }
  function disableNative() {
    for (const track of movie.textTracks) track.mode = 'disabled';
  }
  movie.textTracks.onaddtrack = disableNative;
  const name = () => mediaFile.name.replace(/\.[^.]+$/, '').slice(0, 160);
  const choice = () => ({ split, first: first.value, second: second.value });
  function render() {
    if (!current || !dlg.open) return;
    const ms = Math.round(movie.currentTime * 1000);
    seek.value = ms;
    $('softTime').textContent = C.stamp(ms, 'vtt');
    const tr = tracks[selected],
      span = tr && S.active(tr.plan, ms);
    const line = span ? S.words(tr.plan, span, tr) : '';
    if (caption.textContent !== line) caption.textContent = line;
    caption.hidden = !line;
    $('softPlay').textContent = movie.paused ? '▶' : 'Ⅱ';
    $('softPlay').setAttribute('aria-label', movie.paused ? '播放预览' : '暂停预览');
  }
  function tick() {
    render();
    if (dlg.open && !movie.paused) frame = requestAnimationFrame(tick);
  }
  movie.onplay = () => {
    cancelAnimationFrame(frame);
    tick();
  };
  movie.onpause = movie.ontimeupdate = movie.onseeked = render;
  movie.onerror = () => {
    if (dlg.open && current) say('当前浏览器无法播放这段视频，请用兼容的播放器打开。', true);
  };
  $('softPlay').onclick = () => {
    if (!movie.paused) return movie.pause();
    movie.play().catch(() => say('当前浏览器无法播放预览。', true));
  };
  seek.oninput = () => {
    movie.pause();
    movie.currentTime = seek.valueAsNumber / 1000;
    render();
  };
  function jump(direction) {
    if (!tracks.length) return;
    const { usable } = (tracks[selected] || tracks[0]).plan;
    const ms = Math.round(movie.currentTime * 1000);
    let index = usable.findLastIndex((c) => c.start <= ms);
    if (direction > 0) index++;
    else if (index >= 0 && ms - usable[index].start < 600) index--;
    const cue = usable[Math.max(0, Math.min(usable.length - 1, index))];
    movie.pause();
    movie.currentTime = (cue.start + Math.min(250, (cue.end - cue.start) / 2)) / 1000;
    render();
  }
  $('softPrev').onclick = () => jump(-1);
  $('softNext').onclick = () => jump(1);
  function select(index) {
    selected = index;
    [...$('softTracks').children].forEach((b) =>
      b.setAttribute('aria-pressed', String(+b.dataset.index === index)),
    );
    srt.disabled = locked || index < 0 || !tracks.length;
    $('softCounter').textContent =
      index < 0
        ? '预览已关字幕 · 不影响导出'
        : (tracks[index]?.label || '') + ' · ' + (tracks[index]?.plan.usable.length || 0) + ' 条';
    render();
  }
  function refresh() {
    const { plan, layout } = current,
      reading = !plan;
    const tr = $('softTracks');
    tr.replaceChildren();
    $('softTags').replaceChildren();
    $('softMake').hidden = reading;
    $('softRead').hidden = !reading;
    $('softBack').hidden = current === source;
    $('softTitle').textContent = reading ? '回看内嵌字幕' : '可切换字幕';
    $('softSettingsTitle').textContent = reading ? '从成品提取字幕' : '写入字幕轨';
    download.hidden = reading;
    replay.hidden = !product || reading;
    $('softSingle').setAttribute('aria-pressed', String(!split));
    $('softSplit').setAttribute('aria-pressed', String(split));
    $('softFirstTitle').textContent = split ? '第一行语言' : '字幕语言';
    $('softSecondBox').hidden = !split;
    $('softSplit').disabled = !!plan?.invalid;
    $('softHint').textContent = plan?.invalid
      ? '第 ' + plan.invalid + ' 条不是两行。三轨模式要求每条恰好两行。'
      : split
        ? '每条按上下两行拆分。确认语言对应后，导出双语和两条单语轨。'
        : '整份字幕放入同一轨道，保留换行。可切换到双语三轨。';
    tracks = [];
    try {
      tracks = reading
        ? layout.embedded.map((t) => ({
            lang: t.lang,
            label: t.label,
            line: -1,
            plan: S.prepare(t.cues, t.length, true),
          }))
        : S.tracks(plan, choice()).map((t) => ({ ...t, plan }));
      for (const [i, t] of [...tracks, null].entries()) {
        const b = el('button', '', t ? t.label : '关闭');
        const idx = t ? i : -1;
        b.dataset.index = idx;
        b.onclick = () => select(idx);
        tr.append(b);
      }
      $('softTags').append(
        el('span', '', 'H.264 原样保留'),
        el('span', '', current.audio ? 'AAC 原样保留' : '无音轨'),
        el('span', '', tracks.length + ' 轨 · tx3g'),
      );
      const warnings = [];
      if (plan?.skipped) warnings.push(plan.skipped + ' 条空白或在片外，已跳过');
      if (plan?.cut) warnings.push(plan.cut + ' 条截到片尾');
      if (plan?.overlap) warnings.push('重叠时段会分段并排成多行');
      say(
        reading
          ? '已读取文件中的 ' + tracks.length + ' 条字幕轨。下方切换只改变预览，不改写原文件。'
          : (warnings.length ? warnings.join('，') + '。' : '') +
              '导出全部字幕。只保留纯文本和时间，不包含压制样式。',
        !!warnings.length,
      );
      select(0);
    } catch (e) {
      tracks = [];
      caption.hidden = true;
      $('softCounter').textContent = '';
      say(e.message, true);
    }
    lock(false);
  }
  function show(info, at) {
    movie.pause();
    current = info;
    const length = info.plan?.length ?? info.layout.embedded[0].length;
    $('softBody').hidden = false;
    $('softName').textContent = $('softName').title =
      info === source ? mediaFile.name : name() + '.soft.mp4';
    $('softInfo').textContent =
      info.width +
      ' × ' +
      info.height +
      ' · ' +
      info.frames +
      ' 帧 · ' +
      (length / 1000).toFixed(2) +
      ' s';
    $('softScreen').style.setProperty('--ratio', info.width + '/' + info.height);
    $('softScreen').style.setProperty('--shape', info.width / info.height);
    seek.max = length;
    movie.onloadedmetadata = () => {
      if (!dlg.open || current !== info) return;
      disableNative();
      movie.currentTime = Math.max(0, Math.min((length - 1) / 1000, at));
      render();
    };
    movie.src = info === source ? mediaURL : url;
    refresh();
  }
  function forget() {
    if (url) URL.revokeObjectURL(url);
    url = null;
    product = null;
    replay.hidden = true;
  }
  function change(splitValue) {
    forget();
    split = splitValue;
    if (split && first.value === 'und') first.value = 'zho';
    refresh();
  }
  $('softSingle').onclick = () => change(false);
  $('softSplit').onclick = () => change(true);
  first.onchange = second.onchange = () => {
    forget();
    refresh();
  };
  for (const [tag, label] of Object.entries(S.langNames)) {
    first.add(new Option(label, tag));
    if (tag !== 'und') second.add(new Option(label, tag));
  }
  async function open() {
    if (editingSubtitles() || pendingSubtitle) return;
    if (
      !mediaFile ||
      !mediaURL ||
      (!/\.(mp4|m4v)$/i.test(mediaFile.name) && mediaFile.type !== 'video/mp4')
    )
      return notify('请先用「对照音视频」打开 MP4。如需制作字幕轨，请同时导入 SRT、VTT 或 BCC。');
    player.pause();
    const token = ++serial;
    $('softBody').hidden = download.hidden = replay.hidden = true;
    $('softTitle').textContent = '可切换字幕';
    split = false;
    first.value = 'und';
    second.value = 'eng';
    lock(true);
    say('正在检查音视频轨道和字幕时间…');
    dlg.showModal();
    studioSend('busy', { value: true });
    try {
      const info = await S.inspect(mediaFile, cues);
      if (token !== serial) return;
      source = info;
      let at = player.currentTime;
      const cue = info.plan?.usable[0] ?? info.layout.embedded[0].cues[0];
      if (!at) at = (cue.start + Math.min(250, (cue.end - cue.start) / 2)) / 1000;
      movie.muted = player.muted;
      movie.volume = player.volume;
      show(info, at);
    } catch (e) {
      if (token === serial) {
        lock(false);
        say('无法打开。' + e.message, true);
      }
    }
  }
  function close() {
    ++serial;
    movie.pause();
    cancelAnimationFrame(frame);
    movie.onloadedmetadata = null;
    current = source = null;
    tracks = [];
    caption.textContent = '';
    movie.removeAttribute('src');
    movie.load();
    forget();
    dlg.close();
    studioSend('busy', { value: false });
  }
  $('softOpen').onclick = open;
  $('softClose').onclick = close;
  dlg.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  $('softBack').onclick = () => show(source, movie.currentTime);
  $('softPack').onclick = () => {
    if (locked || !current?.layout.embedded.length) return;
    movie.pause();
    DeliveryUI.fromMovie(current.layout.embedded, $('softName').textContent);
  };
  replay.onclick = () => show(product, movie.currentTime);
  srt.onclick = () => {
    const tr = tracks[selected];
    if (!tr) return;
    try {
      const data = tr.plan.slices
        .filter((s) => s.ids.length)
        .map((s) => ({ start: s.start, end: s.end, text: S.words(tr.plan, s, tr) }));
      saveFile(
        new Blob([C.serialize(data)], { type: 'application/x-subrip;charset=utf-8' }),
        name() + '.track-' + (selected + 1) + '.' + tr.lang + '.srt',
      );
      say('已请求下载「' + tr.label + '」字幕，共 ' + data.length + ' 段。');
    } catch (e) {
      say(e.message, true);
    }
  };
  download.onclick = async () => {
    if (locked || !source?.plan || !tracks.length) return;
    const token = ++serial;
    movie.pause();
    lock(true);
    say('正在复制原始音视频并封装字幕轨…');
    try {
      await yieldUI();
      if (token !== serial) return;
      const blob = S.assemble(mediaFile, source.layout, source.plan, choice());
      say('正在回读检查轨道和时间表…');
      const result = await S.inspect(blob, []);
      if (token !== serial) return;
      S.verify(source, result, choice());
      forget();
      product = result;
      url = URL.createObjectURL(blob);
      saveFile(blob, name() + '.soft.mp4');
      replay.hidden = false;
      say(
        '已请求下载 ' +
          tracks.length +
          ' 轨软字幕 MP4 · ' +
          (blob.size / 1048576).toFixed(1) +
          ' MiB。可回看成品或提取任一轨。',
      );
    } catch (e) {
      if (token === serial) say('未导出。' + e.message, true);
    } finally {
      if (token === serial) lock(false);
    }
  };
})(globalThis);
