// The scratch player and its URL belong to this dialog only. Cancellation
// leaves the editor's media, playhead and captions intact.
(function (root) {
  'use strict';
  const dlg = $('draftDialog'),
    video = $('draftPlayer'),
    list = $('draftList'),
    text = $('draftText');
  const wave = $('draftWave'),
    g = wave.getContext('2d'),
    T = CueTiming;
  let selected = null,
    url = '',
    duration = 0,
    peaks = null,
    frame = 0,
    generation = 0,
    readId = 0,
    reading = false;
  let lines = [],
    planned = null,
    marks = null,
    lit = -1,
    next = -1,
    base = '文稿';
  const now = () => Math.min(duration, Math.max(0, Math.round(video.currentTime * 1000) || 0));
  const stamp = (n) => C.stamp(n).replace(',', '.');
  const ready = () => duration > 0;
  const inReview = () => !!(marks || planned);
  const result = () => marks?.cues || planned || [];
  function message(value, warn = false) {
    $('draftMsg').textContent = value;
    $('draftMsg').classList.toggle('warn', warn);
  }
  function advice() {
    if (!inReview()) return message('可拖入 UTF-8 文稿和本地音视频。打轴过程中请保持此窗口打开。');
    if (marks && !marks.done)
      return message('点击播放或按 K，听到一句开始时按空格。最后再按一次收尾。');
    message(
      '写入会替换当前字幕，支持撤销。' +
        (selected && selected !== mediaFile ? '对照素材将切换为所选文件，撤销只恢复字幕。' : ''),
    );
  }
  function count() {
    $('draftCount').textContent =
      '共 ' + text.value.split(/\r\n?|\n/).filter((s) => s.trim()).length + ' 句';
  }
  function controls() {
    for (const key of ['draftPlay', 'draftBack', 'draftSeek', 'draftSpeed'])
      $(key).disabled = !ready();
    $('draftChoose').disabled = inReview();
    $('draftChoose').textContent = inReview() ? (ready() ? '对照素材' : '纯文稿') : '选择音视频';
    $('draftTap').disabled = !ready() || reading;
    $('draftAuto').disabled = reading || (!!selected && !ready());
    $('draftSeek').max = duration || 1000;
    $('draftDuration').textContent = ready() ? stamp(duration) : '—';
  }
  function paint() {
    const { width: w, height: h } = wave;
    g.clearRect(0, 0, w, h);
    const span = duration || planned?.at(-1)?.end || 1;
    const x = (ms) => (ms * w) / span;
    let i = 0;
    for (const c of result()) {
      g.fillStyle = ++i % 2 ? '#82e6c224' : '#82e6c239';
      g.fillRect(x(c.start), 0, x(c.end - c.start), h);
      g.fillStyle = '#82e6c2';
      g.fillRect(x(c.start), 0, 2, h);
    }
    if (marks?.active) {
      g.fillStyle = '#ffda54';
      g.fillRect(x(marks.start), 0, 3, h);
    }
    g.fillStyle = peaks ? '#96bcb5' : '#4a5058';
    if (peaks) {
      const max = Math.max(0.001, ...peaks);
      peaks.forEach((v, n) => {
        const bar = Math.max(2, (v / max) * (h - 14));
        g.fillRect(n * 4, (h - bar) / 2, 2.5, bar);
      });
    } else {
      g.fillRect(0, h / 2, w, 2);
      for (let p = 0; p < w; p += 31) g.fillRect(p, 0, 2, p % 155 ? 8 : 18);
    }
  }
  async function waveform(file, token) {
    if (file.size > 48 * 1048576 || duration > 600000 || !window.OfflineAudioContext) {
      $('draftWaveNote').textContent = '时间轴 · 点击跳转';
      return;
    }
    $('draftWaveNote').textContent = '正在读取波形…';
    try {
      const data = await file.arrayBuffer();
      if (token !== generation) return;
      const ctx = new OfflineAudioContext(1, 1, 8000);
      const pcm = await ctx.decodeAudioData(data);
      if (token !== generation) return;
      peaks = T.peaks(
        Array.from({ length: pcm.numberOfChannels }, (_, i) => pcm.getChannelData(i)),
        310,
      );
      $('draftWaveNote').textContent = '波形 · 点击跳转';
      paint();
    } catch {
      if (token === generation) $('draftWaveNote').textContent = '时间轴 · 点击跳转';
    }
  }
  function clearMedia() {
    generation++;
    video.pause();
    cancelAnimationFrame(frame);
    video.onloadedmetadata = video.onerror = null;
    video.removeAttribute('src');
    video.load();
    if (url) URL.revokeObjectURL(url);
    url = '';
    selected = null;
    duration = 0;
    peaks = null;
    $('draftFilename').textContent = '未选择音视频';
    $('draftWaveNote').textContent = '时间轴';
    $('draftPlaceholder').hidden = false;
    $('draftEmpty').textContent = '可加载本地音视频，或仅用文稿预排时间';
    video.hidden = true;
    controls();
    paint();
    sync();
  }
  function loadMedia(file) {
    clearMedia();
    if (!file) return;
    const token = generation;
    selected = file;
    controls();
    $('draftFilename').textContent = file.name;
    $('draftEmpty').textContent = '正在加载素材…';
    function fail() {
      if (token !== generation) return;
      clearMedia();
      message('无法播放此素材，请重新选择本机支持的音视频。', true);
    }
    video.onerror = fail;
    video.onloadedmetadata = () => {
      if (token !== generation) return;
      const ms = Math.round(video.duration * 1000);
      if (!Number.isSafeInteger(ms) || ms <= 0 || ms >= 9999 * 3600000) return fail();
      duration = ms;
      $('draftTo').value = duration / 1000;
      $('draftFrom').value = 0;
      video.hidden = !video.videoWidth;
      $('draftPlaceholder').hidden = !!video.videoWidth;
      $('draftEmpty').textContent = '音频 · ' + file.name;
      video.playbackRate = +$('draftSpeed').value;
      controls();
      paint();
      sync();
      waveform(file, token);
    };
    url = URL.createObjectURL(file);
    video.src = url;
  }
  function showRow(i) {
    const row = list.children[i];
    if (!row) return;
    const a = row.getBoundingClientRect(),
      b = list.getBoundingClientRect();
    if (a.top < b.top + 4 || a.bottom > b.bottom - 4)
      list.scrollTop += a.top - b.top - list.clientHeight / 3;
  }
  function markRow(i, type, on) {
    list.children[i]?.classList.toggle(type, on);
  }
  function activeAt(ms) {
    if (marks?.active && ms >= marks.start) return marks.cues.length;
    const arr = result();
    let a = 0,
      b = arr.length;
    while (a < b) {
      const mid = (a + b) >> 1;
      if (arr[mid].start <= ms) a = mid + 1;
      else b = mid;
    }
    return a > 0 && ms < arr[a - 1].end ? a - 1 : -1;
  }
  function sync() {
    const ms = now();
    $('draftTime').textContent = stamp(ms);
    $('draftSeek').value = ms;
    $('draftNeedle').style.left = (duration ? (100 * ms) / duration : 0) + '%';
    $('draftPlay').textContent = video.paused ? '▶ 播放' : 'Ⅱ 暂停';
    const j = inReview() ? activeAt(ms) : -1;
    if (j !== lit) {
      markRow(lit, 'live', false);
      lit = j;
      markRow(j, 'live', true);
      $('draftCaption').hidden = j < 0;
      $('draftCaption').textContent = j >= 0 ? C.plain(lines[j]) : '';
      if (j >= 0) showRow(j);
    }
  }
  function tick() {
    sync();
    if (!video.paused) frame = requestAnimationFrame(tick);
  }
  function seekTo(ms) {
    if (!ready()) return;
    video.currentTime = Math.min(duration, Math.max(0, ms)) / 1000;
    sync();
  }
  function play() {
    if (!ready()) return;
    if (video.paused)
      video.play().catch((e) => {
        if (e.name !== 'AbortError' && dlg.open) message('播放失败，请检查音视频格式。', true);
      });
    else video.pause();
  }
  function lineInfo(i) {
    const row = list.children[i];
    if (!row) return;
    const cue = result()[i];
    const start = cue?.start ?? (marks && i === marks.cues.length ? marks.start : null);
    row.disabled = !ready() || start === null;
    row.lastElementChild.textContent =
      start === null ? '' : stamp(start) + (cue ? ' – ' + stamp(cue.end) : ' · 记录中');
    row.onclick = () => {
      video.pause();
      seekTo(start);
    };
  }
  function progress() {
    const n = result().length;
    $('draftProgress').textContent = n + ' / ' + lines.length + ' 句';
    $('draftApply').disabled = n !== lines.length;
    $('draftApply').textContent = '写入 ' + lines.length + ' 条字幕';
    if (marks) {
      $('draftMark').disabled = marks.done;
      $('draftMark').textContent = marks.done
        ? '全部标记完成'
        : marks.active
          ? (n === lines.length - 1 ? '结束最后一句' : '换到第 ' + (n + 2) + ' 句') + '　空格'
          : '开始第 ' + (n + 1) + ' 句　空格';
      $('draftStop').disabled = !marks.active;
      $('draftUndo').disabled = !marks.history.length;
      markRow(next, 'next', false);
      next = marks.done ? -1 : n;
      markRow(next, 'next', true);
      for (const i of [n - 1, n, n + 1]) lineInfo(i);
      showRow(next >= 0 ? next : lines.length - 1);
    }
    advice();
    paint();
    sync();
  }
  function tap(stop = false) {
    if (!marks || marks.done || !ready()) return;
    try {
      marks.tap(now(), stop);
      if (marks.done) video.pause();
      progress();
    } catch (e) {
      message(e.message, true);
    }
  }
  function undo() {
    if (!marks) return;
    const ms = marks.undo();
    if (ms === undefined) return;
    video.pause();
    seekTo(ms);
    progress();
  }
  function timeField(key) {
    const field = $(key);
    if (!field.validity.valid || !Number.isFinite(field.valueAsNumber))
      throw Error('预排起止点请填写秒数，最多三位小数。');
    return Math.round(field.valueAsNumber * 1000);
  }
  function review(manual) {
    try {
      const data = T.parse(text.value);
      if (manual) {
        marks = new T.Marks(data, duration);
      } else {
        const from = timeField('draftFrom'),
          to = timeField('draftTo');
        if (duration && to > duration) throw Error('预排终点超出素材时长，请缩短选区。');
        planned = T.distribute(data, from, to);
        video.pause();
      }
      lines = data;
      $('draftSetup').hidden = true;
      $('draftCommit').hidden = $('draftReview').hidden = false;
      $('draftKeys').hidden = !manual;
      $('draftAutoHelp').hidden = manual;
      $('draftMode').textContent = manual ? '跟播打点' : '预排结果';
      const rows = document.createDocumentFragment();
      lines.forEach((s, i) => {
        const row = el('button', '');
        row.disabled = true;
        row.append(
          el('span', '', String(i + 1).padStart(2, '0')),
          el('strong', '', s),
          el('small', ''),
        );
        rows.append(row);
      });
      list.replaceChildren(rows);
      list.scrollTop = 0;
      if (!manual) {
        lines.forEach((_, i) => lineInfo(i));
        seekTo(planned[0].start);
      }
      controls();
      progress();
      (manual ? $('draftMark') : $('draftApply')).focus({ preventScroll: true });
    } catch (e) {
      message(e.message, true);
    }
  }
  function reset() {
    video.pause();
    planned = marks = null;
    lines = [];
    next = -1;
    list.replaceChildren();
    $('draftSetup').hidden = false;
    $('draftCommit').hidden = $('draftReview').hidden = true;
    controls();
    advice();
    paint();
    sync();
  }
  function setText(s, name) {
    if (text.value.trim() && text.value !== s && !confirm('用新文稿替换输入框中的文字？')) return;
    text.value = s;
    base = name;
    count();
    advice();
  }
  async function readText(file) {
    const token = ++readId;
    reading = true;
    controls();
    try {
      if (file.size > 2 * 1048576) throw Error('请选择 2 MiB 以内的 UTF-8 TXT。');
      const raw = await file.text();
      if (token !== readId) return;
      T.parse(raw);
      setText(raw, file.name.replace(/\.[^.]*$/, '') || '文稿');
    } catch (e) {
      if (token === readId) message(e.message, true);
    } finally {
      if (token === readId) {
        reading = false;
        controls();
      }
    }
  }
  function open(file, pairedMedia) {
    if (dlg.open || $('dialog').open || $('burnDialog').open) return;
    request++;
    player.pause();
    text.value = '';
    base = '文稿';
    count();
    $('draftFrom').value = 0;
    $('draftTo').value = 10;
    $('draftSpeed').value = '1';
    reset();
    dlg.showModal();
    studioSend('busy', { value: true });
    loadMedia(pairedMedia || mediaFile);
    if (file) readText(file);
    text.focus({ preventScroll: true });
  }
  function close() {
    readId++;
    reading = false;
    reset();
    clearMedia();
    text.value = '';
    dlg.close();
    studioSend('busy', { value: false });
  }
  function cancel() {
    if (
      (marks?.history.length || text.value.trim()) &&
      !confirm('放弃未写入的文稿和打点？原字幕会保留。')
    )
      return;
    close();
  }
  function apply() {
    if (!inReview() || !result().length || (marks && !marks.done)) return;
    const data = result().slice(),
      file = selected,
      at = now(),
      name = base + '.srt';
    close();
    if (file && file !== mediaFile) {
      preview(file);
      player.addEventListener(
        'loadedmetadata',
        () => {
          if (file === mediaFile) seek(at);
        },
        { once: true },
      );
    } else if (file) seek(at);
    $('search').value = '';
    $('only').checked = false;
    page = 0;
    $('shift').value = $('drift').value = 0;
    commit(data, '已写入 ' + data.length + ' 条字幕。可逐句校对，或撤销整次写入。', name);
  }
  function drop(files) {
    if (inReview()) return message('请返回文稿步骤后再导入文件。', true);
    const txt = files.find((f) => /\.txt$/i.test(f.name));
    const media = files.find(
      (f) =>
        /^(audio|video)\//.test(f.type) || /\.(mp4|webm|m4v|wav|mp3|ogg|m4a|mov)$/i.test(f.name),
    );
    if (files.length !== Number(!!txt) + Number(!!media))
      return message('请拖入一份 TXT 或一个音视频，也可一起拖入。', true);
    if (media) loadMedia(media);
    if (txt) readText(txt);
  }
  video.onplay = () => {
    cancelAnimationFrame(frame);
    tick();
  };
  video.onpause = () => {
    cancelAnimationFrame(frame);
    sync();
  };
  video.onseeked = video.ontimeupdate = sync;
  video.onended = () => {
    if (marks?.active && marks.cues.length === lines.length - 1) tap(true);
    else if (marks && !marks.done)
      message('已到片尾，还有未标记的句子。请回退或撤回上一次打点。', true);
  };
  $('draftOpen').onclick = () => open();
  $('draftChoose').onclick = () => $('draftMediaFile').click();
  bindFile('draftMediaFile', loadMedia);
  $('draftRead').onclick = () => $('draftFile').click();
  bindFile('draftFile', readText);
  $('draftExample').onclick = () =>
    setText('落日染红了海面。\n一艘小船正驶向对岸。\n天黑之前，我们就能到家。', '夜航');
  $('draftCurrent').onclick = () =>
    setText(
      cues.map((c) => c.text.replace(/\n/g, ' ')).join('\n'),
      filename.replace(/\.[^.]*$/, ''),
    );
  text.oninput = () => {
    count();
    advice();
  };
  $('draftPlay').onclick = play;
  $('draftBack').onclick = () => seekTo(now() - 2000);
  $('draftSpeed').onchange = () => {
    video.playbackRate = +$('draftSpeed').value;
    if (inReview()) $('draftPlay').focus({ preventScroll: true });
  };
  $('draftSeek').oninput = () => seekTo(+$('draftSeek').value);
  $('draftAuto').onclick = () => review(false);
  $('draftTap').onclick = () => review(true);
  $('draftMark').onclick = () => tap();
  $('draftStop').onclick = () => tap(true);
  $('draftUndo').onclick = undo;
  $('draftApply').onclick = apply;
  $('draftReset').onclick = () => {
    if (marks?.history.length && !confirm('返回后将清除这次打点，保留文稿。继续吗？')) return;
    reset();
  };
  $('draftClose').onclick = cancel;
  dlg.oncancel = (e) => {
    e.preventDefault();
    cancel();
  };
  document.addEventListener('keydown', (e) => {
    if (
      !dlg.open ||
      !inReview() ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.isComposing ||
      e.target.matches('select,textarea,[contenteditable]')
    )
      return;
    const k = e.key.toLowerCase();
    if (e.target.matches('input') && e.target.id !== 'draftSeek') return;
    const action =
      k === 'k'
        ? play
        : k === 'arrowleft'
          ? () => seekTo(now() - (e.shiftKey ? 1000 : 100))
          : k === 'arrowright'
            ? () => seekTo(now() + (e.shiftKey ? 1000 : 100))
            : !marks
              ? null
              : k === ' '
                ? () => tap()
                : k === 'g'
                  ? () => tap(true)
                  : k === 'backspace'
                    ? undo
                    : null;
    if (!action) return;
    e.preventDefault();
    if (!e.repeat || k.startsWith('arrow')) action();
  });
  root.CueDraft = { open, drop };
})(globalThis);
