(function (root) {
  'use strict';
  const L = SoundLyrics,
    dlg = $('lyricBox'),
    text = $('lyricText'),
    delay = $('lyricDelay'),
    canvas = $('songArt'),
    draw = Soundstage.scene(canvas),
    apply = $('lyricApply'),
    seek = $('lyricSeek');
  let track = null,
    color = 'gold',
    mode = 'sweep',
    savedPosition = 0,
    token = 0,
    reading = false;
  function say(message, warn = false) {
    $('lyricStatus').textContent = message;
    $('lyricStatus').classList.toggle('songWarn', warn);
  }
  function install(state) {
    const compiled = state?.enabled ? L.compile(state) : null;
    lyricState = state;
    options.lyrics = compiled;
    $('lyricStrip').hidden = !state;
    $('lyricEnabled').checked = !!compiled;
    $('showTime').disabled = !!compiled;
    $('showTime').checked = compiled ? false : options.showTime;
    $('safeHint').textContent = compiled
      ? '歌词占用底部区域，隐藏歌词后恢复时间码设置。'
      : '关闭后频谱上移，底部留给字幕。';
    $('lyricOpen').textContent = compiled ? '动态歌词 · 已开启' : '动态歌词';
    paint();
  }
  function state() {
    return { raw: text.value, delay: delay.valueAsNumber, color, mode, enabled: true };
  }
  function preview() {
    if (!dlg.open) return;
    const ms = Math.round(audio.currentTime * 1000);
    draw({ ...options, lyrics: track }, bands, audio.currentTime, audio.duration || 0);
    const ready = Number.isFinite(audio.duration) && audio.duration > 0;
    seek.disabled = $('lyricPlay').disabled = !ready;
    seek.max = ready ? Math.round(audio.duration * 1000) : 0;
    seek.value = ms;
    $('lyricClock').textContent = L.stamp(ms).slice(1, -1);
    $('lyricPlay').textContent = audio.paused ? '▶' : 'Ⅱ';
    $('lyricPlay').setAttribute('aria-label', audio.paused ? '播放预览' : '暂停预览');
    const hit = track && L.active(track, ms);
    $('lyricCounter').textContent = track
      ? (hit ? '第 ' + (hit.index + 1) + ' 句' : '间奏') + ' / ' + track.entries.length
      : '';
    $('lyricPrev').disabled = $('lyricNext').disabled = !track || !ready;
  }
  function jumpTo(ms) {
    if (!Number.isFinite(audio.duration)) return;
    audio.pause();
    audio.currentTime = Math.max(0, Math.min(audio.duration, ms / 1000));
    preview();
  }
  function jump(dir) {
    if (!track) return;
    const now = Math.round(audio.currentTime * 1000);
    const list = track.entries.filter(
      (e) => e.end + track.delta > 0 && e.start + track.delta < audio.duration * 1000,
    );
    if (!list.length) return;
    const idx =
      dir > 0
        ? list.findIndex((e) => e.start + track.delta > now)
        : list.findLastIndex((e) => e.start + track.delta < now - 5);
    const row = list[idx < 0 ? (dir > 0 ? list.length - 1 : 0) : idx];
    jumpTo(row.start + track.delta);
  }
  function refresh(seekStart = false) {
    for (const b of $('lyricColors').children)
      b.setAttribute('aria-pressed', String(b.dataset.color === color));
    [...$('lyricModes').children].forEach((b, i) =>
      b.setAttribute('aria-pressed', String((i === 0) === (mode === 'sweep'))),
    );
    track = null;
    apply.disabled = true;
    apply.textContent = '应用到画面';
    try {
      if (!text.value.trim()) {
        if (lyricState) {
          say('将从当前画面移除歌词。取消可保留原设置。', true);
          apply.textContent = '确认移除歌词';
          apply.disabled = reading;
        } else say('粘贴或导入 LRC 文件，也可以先试用双语示例。');
      } else {
        track = L.compile(state());
        const length = Number.isFinite(audio.duration) ? audio.duration * 1000 : Infinity;
        const within = track.entries.filter(
          (e) => e.end + track.delta > 0 && e.start + track.delta < length,
        );
        const count = track.entries.filter((e) => e.lines[0].points.length).length;
        const outside = track.entries.length - within.length;
        const info =
          track.entries.length +
          ' 句 · ' +
          (count ? count + ' 句含词时间' : '按句计时') +
          (track.offset ? ' · 文件偏移 ' + track.offset + ' ms' : '');
        say(
          info +
            (outside
              ? ' · ' + outside + ' 句位于音频之外。'
              : ' · 歌词将写入画面，暂时隐藏时间码。'),
          !!outside,
        );
        if (!within.length) {
          say('歌词全部在音频范围外，请调整时间。', true);
        } else {
          apply.disabled = reading;
          if (seekStart) {
            const first = within[0];
            jumpTo(first.start + track.delta + Math.min(1000, (first.end - first.start) * 0.42));
          }
        }
      }
    } catch (e) {
      say(e.message, true);
    }
    const practice = !lyricState && !text.value.trim();
    $('beatOpen').textContent = practice ? '试用逐词打点' : '逐词打点';
    $('beatOpen').disabled = reading || (!track && !practice);
    $('karaOpen').disabled = $('lyricSave').disabled = !track || reading;
    preview();
  }
  function open() {
    if (recording || $('exportBox').open || dlg.open) return;
    savedPosition = audio.currentTime;
    audio.pause();
    canvas.width = art.width;
    canvas.height = art.height;
    color = lyricState?.color ?? 'gold';
    mode = lyricState?.mode ?? 'sweep';
    text.value = lyricState?.raw ?? '';
    delay.value = lyricState?.delay ?? 0;
    dlg.showModal();
    studioSend('busy', { value: true });
    refresh();
  }
  function resume(s) {
    open();
    if (!dlg.open || reading) throw Error('请先结束当前操作。');
    text.value = s.raw;
    delay.value = s.delay;
    mode = s.mode;
    color = s.color;
    refresh();
    return track;
  }
  function close(save) {
    MovieLyrics.discard();
    ++token;
    reading = false;
    text.disabled = false;
    audio.pause();
    dlg.close();
    studioSend('busy', { value: false });
    if (save) {
      install(text.value.trim() ? state() : null);
      notify(
        lyricState ? '已应用歌词。截图、录制与三个画幅的 MP4 都将带上歌词。' : '已从画面移除歌词。',
      );
    } else if (Number.isFinite(audio.duration)) audio.currentTime = savedPosition;
    track = null;
    text.value = '';
    paint();
  }
  async function file(blob, handoff = false) {
    if (recording || $('exportBox').open) return;
    open();
    if (!dlg.open) return;
    const id = ++token;
    reading = true;
    $('karaOpen').disabled = true;
    text.disabled = apply.disabled = $('beatOpen').disabled = $('lyricSave').disabled = true;
    say('正在读取歌词…');
    try {
      if (!handoff && !/\.lrc$/i.test(blob.name)) throw Error('请选择 .lrc 文件。');
      if (blob.size > L.MAX_BYTES) throw Error('文件不能超过 512 KiB。');
      const raw = await blob.text();
      if (id !== token) return;
      L.parse(raw);
      text.value = raw;
      delay.value = 0;
      reading = text.disabled = false;
      refresh(true);
      if (handoff)
        studioSend('notice', { text: '已收到字幕尺时间轴。请确认声景使用的是同一首音频。' });
    } catch (e) {
      if (id !== token) return;
      reading = text.disabled = false;
      refresh();
      say('未替换草稿。' + e.message, true);
    }
  }
  $('lyricOpen').onclick = $('lyricEdit').onclick = open;
  $('lyricEnabled').onchange = () => install({ ...lyricState, enabled: $('lyricEnabled').checked });
  $('lyricLoad').onclick = () => $('lyricFile').click();
  bindFile('lyricFile', file);
  $('lyricDemo').onclick = () => {
    ++token;
    reading = text.disabled = false;
    text.value = L.demo;
    delay.value = 0;
    refresh(true);
  };
  text.oninput = delay.oninput = () => refresh();
  for (const [id, amount] of [
    ['lyricEarly', -100],
    ['lyricLate', 100],
  ]) {
    $(id).onclick = () => {
      delay.value = Math.max(-60000, Math.min(60000, (delay.valueAsNumber || 0) + amount));
      refresh();
    };
  }
  for (const b of $('lyricColors').children)
    b.onclick = () => {
      color = b.dataset.color;
      refresh();
    };
  choose('lyricModes', (i) => {
    mode = i ? 'line' : 'sweep';
    refresh();
  });
  $('lyricPrev').onclick = () => jump(-1);
  $('lyricNext').onclick = () => jump(1);
  seek.oninput = () => jumpTo(seek.valueAsNumber);
  $('lyricPlay').onclick = () => {
    if (audio.paused) start().catch(() => say('无法播放音频，请检查素材。', true));
    else audio.pause();
  };
  apply.onclick = () => {
    if (!reading && !apply.disabled) close(true);
  };
  $('lyricCancel').onclick = () => close(false);
  dlg.oncancel = (e) => {
    e.preventDefault();
    close(false);
  };
  $('lyricSave').onclick = () => {
    try {
      const data = WordTime.withDelay(text.value, delay.valueAsNumber);
      saveFile(new Blob([data], { type: 'text/plain;charset=utf-8' }), 'Soundstage.lrc');
      say('已请求下载 LRC，文件已计入整体偏移。');
    } catch (e) {
      say(e.message, true);
    }
  };
  $('karaOpen').onclick = () => {
    if (track && !reading) KaraokeUI.open(track);
  };
  $('beatOpen').onclick = () => {
    if (reading || $('beatOpen').disabled) return;
    const draft = state();
    if (!track) {
      draft.raw = L.demo.replace(/<\d+:\d{2}\.\d+>/g, '');
      draft.delay = 0;
    }
    try {
      BeatUI.open(draft, (raw) => {
        text.value = raw;
        delay.value = draft.delay;
        mode = 'sweep';
        refresh();
        say('已写入歌词草稿，点「应用到画面」确认。');
      });
    } catch (e) {
      say(e.message, true);
    }
  };
  root.LyricsUI = { file, install, preview, resume, state };
})(globalThis);
