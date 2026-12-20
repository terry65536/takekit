(function (root) {
  'use strict';
  const M = MovieLayer,
    dlg = $('mixBox'),
    canvas = $('mixArt'),
    ctx = canvas.getContext('2d', { alpha: false }),
    seek = $('mixSeek'),
    offset = $('mixOffset'),
    y = $('mixY'),
    size = $('mixSize'),
    plate = $('mixPlate'),
    progress = $('mixProgress');
  let pack,
    initial,
    clip,
    pending,
    job,
    timing,
    draw,
    compare,
    savedSelection,
    index = 0,
    revision = 0;
  const clock = (ms) => CueRuler.stamp(Math.round(ms)).replace(',', '.').replace(/^00:/, '');
  const blocked = () => !!(pending || job || $('batchBox').open);
  function status(text, warn = false) {
    $('mixStatus').textContent = text;
    $('mixStatus').classList.toggle('songWarn', warn);
  }
  function release(video) {
    if (!video) return;
    const url = video.src;
    video.pause();
    video.removeAttribute('src');
    video.load();
    if (url) URL.revokeObjectURL(url);
  }
  function pause() {
    clip?.video.pause();
  }
  function style() {
    return { position: y.valueAsNumber, size: size.valueAsNumber, plate: plate.checked };
  }
  function preset() {
    return pack.position === 'middle'
      ? 50
      : pack.position === 'top'
        ? 14
        : clip?.height > clip?.width
          ? 83
          : 86;
  }
  function trimControls() {
    if (!clip) return;
    const { trim, times, video } = clip;
    const pendingFrame = blocked() || video.seeking || video.readyState < 2;
    $('trimLine').disabled = pendingFrame || !timing || !M.lineRange(clip, timing.track, index);
    $('trimIn').disabled = pendingFrame || index >= (trim?.to ?? times.length);
    $('trimOut').disabled = pendingFrame || index < (trim?.from ?? 0);
    $('trimPin').style.left = ((index + 0.5) / times.length) * 100 + '%';
  }
  function trimInfo() {
    const { trim, times, duration } = clip;
    const { from, to } = trim ?? { from: 0, to: times.length };
    const start = times[from] / 1000,
      length = trim ? M.elapsed(clip, from, to) : duration;
    $('trimPanel').classList.toggle('active', !!trim);
    $('trimSummary').textContent =
      (trim ? '第 ' + (from + 1) + '–' + to + ' 帧' : '整片') +
      ' · ' +
      (to - from) +
      ' 帧 · ' +
      (length / 1000).toFixed(3) +
      ' 秒';
    $('trimSpan').style.left = (from / times.length) * 100 + '%';
    $('trimSpan').style.width = ((to - from) / times.length) * 100 + '%';
    $('trimStart').title = '跳到第 ' + (from + 1) + ' 帧 · ' + clock(start);
    $('trimEnd').title = '跳到第 ' + to + ' 帧 · ' + clock(times[to - 1] / 1000);
  }
  function setTrim(range) {
    if (!clip || blocked()) return;
    pause();
    clip.trim = range && (range.from !== 0 || range.to !== clip.times.length) ? range : null;
    update();
  }
  function sync() {
    const valid = !!clip && !blocked(),
      ready = valid && !!timing?.frames;
    for (const n of dlg.querySelectorAll('button,input')) {
      if (n.id !== 'mixClose')
        n.disabled =
          blocked() || (!clip && !['mixPick', 'mixFile', 'mixBrowse', 'mixOpen'].includes(n.id));
    }
    $('mixClose').textContent = job ? '取消导出' : pending ? '取消读取' : '返回剪辑包';
    $('mixPick').textContent = clip ? '更换视频' : '选择 MP4';
    $('trimPanel').hidden = !clip;
    $('trimClear').disabled = !valid || !clip.trim;
    $('mixSave').textContent = clip?.trim ? '导出片段 MP4' : '导出歌词 MP4';
    trimControls();
    $('mixSave').disabled = !ready || compare;
    $('mixBatch').disabled = !ready || compare;
    $('trimSrt').disabled = !ready || compare;
    $('mixSaveProject').disabled =
      !valid || !timing || clip.video.seeking || clip.video.readyState < 2;
    $('mixPng').disabled = !ready || compare || clip.video.seeking || clip.video.readyState < 2;
    $('mixPrev').disabled = !valid || index <= 0;
    $('mixNext').disabled = !valid || index >= clip.times.length - 1;
    $('mixCompare').textContent = compare ? '查看歌词' : '对比原片';
    $('mixCompare').setAttribute('aria-pressed', String(compare));
    $('mixPlay').textContent =
      clip && !clip.video.paused ? '暂停' : clip?.trim ? '播放选区' : '播放';
    $('mixArt').hidden = !clip;
    $('mixEmpty').hidden = !!clip;
  }
  function showFrame(i = index) {
    if (!clip || !dlg.open || clip.video.seeking || clip.video.readyState < 2) return;
    const { video, times } = clip;
    index = i;
    const ms = times[index] / 1000;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    if (draw && !compare) draw(ctx, ms);
    seek.value = index;
    $('mixClock').textContent = clock(ms);
    $('mixFrame').textContent = index + 1 + ' / ' + times.length + ' 帧';
    const hit = timing && SoundLyrics.active(timing.track, ms);
    trimControls();
    $('mixCaption').textContent = compare
      ? '原片对照中 · 切回歌词后可导出'
      : hit
        ? '第 ' + hit.entry.number + ' 句　' + hit.entry.lines[0].text
        : '此帧无歌词';
    $('mixPrev').disabled = blocked() || index === 0;
    $('mixNext').disabled = blocked() || index === times.length - 1;
  }
  function sampleTime(meta, i) {
    const from = meta.times[i],
      to = meta.times[i + 1] ?? meta.duration * 1000;
    return (from + Math.max(0, to - from) * 0.25) / 1e6;
  }
  function jump(i) {
    if (!clip || blocked()) return;
    pause();
    index = Math.min(clip.times.length - 1, Math.max(0, i));
    // Seek inside the intended sample to avoid browser rounding to the preceding picture.
    clip.video.currentTime = sampleTime(clip, index);
    seek.value = index;
    sync();
    if (!clip.video.seeking) showFrame();
  }
  function update() {
    if (!clip) return;
    trimInfo();
    const s = style();
    $('mixSizeRead').textContent = s.size + '%';
    $('mixYRead').textContent = s.position + '%';
    [...$('mixPositions').children].forEach((b, i) =>
      b.setAttribute(
        'aria-pressed',
        String(s.position === [14, 50, clip.height > clip.width ? 83 : 86][i]),
      ),
    );
    timing = draw = null;
    try {
      timing = M.plan(pack, clip, offset.valueAsNumber, clip.trim);
      draw = M.layer(pack, clip, timing, s);
      $('mixStats').textContent =
        timing.used + ' / ' + pack.entries.length + ' 句 · ' + timing.frames + ' 帧含歌词';
      const detail = [];
      if (timing.skipped && !clip.trim) detail.push(timing.skipped + ' 句没有对应画面');
      if (timing.cut) detail.push(timing.cut + ' 句在片头或片尾截短');
      if (!timing.frames)
        detail.push(
          clip.trim ? '选区没有歌词，请调整起止帧或恢复整片' : '请调整偏移或返回剪辑包勾选首句归零',
        );
      status(
        detail.length
          ? detail.join('，') + '。'
          : clip.trim
            ? '仅导出选区。调整歌词偏移不会移动起止帧。'
            : '停在有歌词的画面，点「截取这句」即可单独导出。',
        !!detail.length,
      );
    } catch (e) {
      $('mixStats').textContent = '请检查时间';
      status(e.message, true);
    }
    progress.hidden = true;
    showFrame();
    sync();
  }
  function defaults() {
    if (clip) clip.trim = null;
    offset.value = 0;
    size.value = 100;
    plate.checked = false;
    y.value = preset();
    compare = false;
    update();
  }
  function attach(current) {
    const { video, times } = current;
    let request;
    const active = () => clip === current && dlg.open;
    const repaint = (_, meta) => {
      if (!active() || video.paused) return;
      const frame = M.frameAt(times, Math.round((meta?.mediaTime ?? video.currentTime) * 1e6));
      if (current.trim && frame >= current.trim.to) {
        jump(current.trim.to - 1);
        return;
      }
      showFrame(frame);
      schedule();
    };
    const schedule = () => {
      request = video.requestVideoFrameCallback
        ? video.requestVideoFrameCallback(repaint)
        : requestAnimationFrame(repaint);
    };
    video.onplay = () => {
      if (active()) {
        sync();
        schedule();
      }
    };
    video.onpause = () => {
      if (!active()) return;
      if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(request);
      else cancelAnimationFrame(request);
      sync();
      if (!video.seeking) showFrame(M.frameAt(times, Math.round(video.currentTime * 1e6)));
    };
    video.onseeked = () => {
      if (active()) {
        showFrame();
        sync();
      }
    };
    video.onended = () => {
      if (active()) {
        showFrame(times.length - 1);
        sync();
      }
    };
    video.onerror = () => {
      if (active()) status('当前视频解码失败，请更换视频。', true);
    };
  }
  function playable(video, file, signal) {
    return new Promise((resolve, reject) => {
      const done = (error) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        video.onerror = video.onloadeddata = null;
        if (error) reject(error);
        else resolve();
      };
      const cancel = () => done(signal.reason);
      const timer = setTimeout(() => done(Error('读取视频超时，请换用短片。')), 30000);
      signal.addEventListener('abort', cancel, { once: true });
      video.onloadeddata = () => done();
      video.onerror = () => done(Error('当前浏览器不能播放这段视频。'));
      video.preload = 'auto';
      video.playsInline = true;
      video.src = URL.createObjectURL(file);
    });
  }
  async function inspect(file, signal) {
    if (!/\.(mp4|m4v)$/i.test(file.name) || file.size > 256 * 1024 * 1024)
      throw Error('请选择 256 MiB 以内的 H.264 MP4。');
    const data = await file.arrayBuffer();
    signal.throwIfAborted();
    const { video, audio } = CueMP4.parse(data);
    await CueCompose.settings(video);
    signal.throwIfAborted();
    return M.describe(video, !!audio);
  }
  function describeClip() {
    const { width, height, times, duration, file, hasAudio } = clip;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    seek.max = times.length - 1;
    $('mixInfo').textContent = width + ' × ' + height + ' · ' + clock(duration);
    $('mixName').textContent = file.name;
    $('mixTrack').textContent = hasAudio ? '保留原片 AAC 音轨' : '原片无声，导出也无声';
  }
  async function stage(file, signal, m) {
    const video = document.createElement('video');
    try {
      const meta = await inspect(file, signal);
      if (
        m &&
        (meta.width !== m.width ||
          meta.height !== m.height ||
          meta.times.length !== m.frames ||
          meta.times[m.frame] !== m.stamp)
      )
        throw Error('工程记录的尺寸、帧数或时间与原片不符。');
      await playable(video, file, signal);
      signal.throwIfAborted();
      if (video.videoWidth !== meta.width || video.videoHeight !== meta.height)
        throw Error('视频显示尺寸与编码尺寸不符，请先应用旋转或裁切。');
      if (m) {
        video.currentTime = sampleTime(meta, m.frame);
        if (video.seeking)
          await new Promise((resolve, reject) => {
            const fail = () => finish(Error('无法定位到保存的画面。'));
            const timer = setTimeout(fail, 15000);
            function finish(error) {
              clearTimeout(timer);
              video.onseeked = video.onerror = null;
              if (error) reject(error);
              else resolve();
            }
            video.onseeked = () => finish();
            video.onerror = fail;
          });
        if (video.readyState < 2) throw Error('无法读取保存的画面。');
      }
      return { file, video, ...meta };
    } catch (e) {
      release(video);
      throw e;
    }
  }
  function snapshot() {
    if (!dlg.open || pending || job || !clip || !timing || clip.video.seeking)
      throw Error('请先载入视频，确认时间设置后再保存。');
    pause();
    const { width, height, times, file } = clip;
    const movie = {
      ...KaraokeUI.selection(),
      ...(clip.trim ? { trim: { ...clip.trim } } : {}),
      width,
      height,
      frames: times.length,
      frame: index,
      stamp: times[index],
      offset: offset.valueAsNumber,
      y: y.valueAsNumber,
      size: size.valueAsNumber,
      plate: plate.checked,
    };
    const state = { lyrics: LyricsUI.state(), movie };
    if ($('batchBox').open) {
      movie.trim ??= null;
      state.batch = MovieBatchUI.snapshot();
      const title =
        clip.batchName ?? (clip.name || file.name.replace(/\.[^.]*$/, '')).slice(0, 55) + ' · 批量';
      return { file, state, name: title };
    }
    return { file, state, name: clip.name };
  }
  async function restore({ file, state, name }) {
    if (blocked() || recording || $('exportBox').open || ($('lyricBox').open && !dlg.open))
      throw Error('请先结束当前编辑或导出。');
    const { lyrics, movie: m } = state;
    const bundle = TakeKaraoke.make(SoundLyrics.compile(lyrics), m);
    const staged = await stage(file, new AbortController().signal, m);
    try {
      // Complete the timeline and media checks before touching any current draft.
      staged.trim = m.trim ?? null;
      const plan = M.plan(bundle, staged, m.offset, staged.trim);
      const draft = state.batch
        ? { batch: state.batch, rows: MovieBatch.resume(staged, plan, state.batch) }
        : null;
      const ms = m.stamp / 1000;
      const next = KaraokeUI.open(LyricsUI.resume(lyrics), m, ms - m.offset);
      if (!next) throw Error('无法恢复该歌词选段。');
      const old = clip;
      clip = staged;
      if (draft) clip.batchName = name;
      else clip.name = name;
      attach(clip);
      index = m.frame;
      offset.value = m.offset;
      y.value = m.y;
      size.value = m.size;
      plate.checked = m.plate;
      open(next, ms, true);
      if (draft) openBatch(draft);
      release(old?.video);
    } catch (e) {
      if (clip !== staged) release(staged.video);
      throw e;
    }
  }
  async function load(file) {
    if (!dlg.open || blocked()) return;
    pause();
    const task = (pending = new AbortController()),
      signal = task.signal;
    status('正在检查本地视频与音轨…');
    sync();
    try {
      const meta = await stage(file, signal);
      if (signal.aborted) return release(meta.video);
      const old = clip;
      clip = meta;
      pending = null;
      revision++;
      release(old?.video);
      describeClip();
      index = 0;
      attach(clip);
      defaults();
      const pos = M.frameAt(meta.times, initial * 1000);
      jump(SoundLyrics.active(timing.track, meta.times[pos] / 1000) ? pos : (timing.first ?? 0));
    } catch (e) {
      if (pending !== task) return;
      pending = null;
      status((clip ? '已保留上一个视频。' : '') + e.message, true);
      sync();
    }
  }
  function drop(files) {
    if (blocked()) return;
    if (files.length !== 1) return status('请一次选择一个 MP4 文件。', true);
    load(files[0]);
  }
  function open(data, ms, restoring = false) {
    const moved = !restoring && pack && pack.position !== data.position;
    pack = data;
    initial = ms;
    compare = false;
    revision++;
    const e = pack.entries[0];
    $('mixSource').textContent =
      '第 ' + e.number + ' 句从 ' + clock(e.start) + ' 开始 · 共 ' + pack.entries.length + ' 句';
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    studioSend('movieEditor', { value: true });
    if (clip) {
      describeClip();
      if (moved) y.value = preset();
      update();
      return;
    }
    index = 0;
    $('mixCaption').textContent = e.lines[0].text;
    $('mixName').textContent = '本地视频';
    $('mixStats').textContent = '等待载入';
    $('mixTrack').textContent = '保留视频原声。无声片不会自动配乐。';
    $('mixClock').textContent = '00:00.000';
    $('mixInfo').textContent =
      $('mixFrame').textContent =
      $('mixYRead').textContent =
      $('mixSizeRead').textContent =
        '';
    progress.hidden = true;
    seek.value = 0;
    defaults();
    sync();
    status('只在此设备处理，不会修改原文件。');
  }
  function close() {
    if (job) {
      job.abort();
      status('正在取消导出…');
      return;
    }
    if (pending) {
      pending.abort();
      pending = null;
      status('已取消读取。');
      sync();
      return;
    }
    pause();
    revision++;
    dlg.close();
    studioSend('movieEditor', { value: false });
    KaraokeUI.preview();
  }
  function discard() {
    const old = clip;
    revision++;
    clip = timing = draw = pack = savedSelection = null;
    release(old?.video);
    canvas.width = canvas.height = 1;
    $('mixCaption').textContent = $('mixName').textContent = '';
  }
  const filename = () => clip.file.name.replace(/\.[^.]*$/, '') + '.lyrics';
  function exportName() {
    const cut = clip.trim;
    return filename() + (cut ? '.' + (cut.from + 1) + '-' + cut.to : '');
  }
  $('trimSrt').onclick = () => {
    if (blocked() || compare || !timing?.frames) return;
    pause();
    try {
      const text = M.subtitle(timing);
      saveFile(new Blob([text], { type: 'text/plain;charset=utf-8' }), exportName() + '.srt');
      status('已请求下载 ' + timing.cues.length + ' 条字幕，时间与导出范围同步。');
    } catch (e) {
      status(e.message, true);
    }
  };
  async function exportMovie() {
    if (blocked() || compare || !timing?.frames) return;
    pause();
    const current = clip,
      s = style(),
      plan = timing,
      task = (job = new AbortController());
    progress.hidden = false;
    progress.value = 0;
    sync();
    status('正在准备视频…');
    try {
      const result = await CueCompose.render({
        file: current.file,
        trim: current.trim,
        signal: task.signal,
        layer(v) {
          M.verifySource(v, current);
          return M.layer(pack, current, plan, s);
        },
        progress(n, total) {
          progress.value = n / total;
          status('正在写入歌词　' + n + ' / ' + total + ' 帧');
        },
      });
      task.signal.throwIfAborted();
      const cut = current.trim;
      if (
        result.frames !== (cut ? cut.to - cut.from : current.times.length) ||
        result.duration !== plan.length ||
        result.painted !== plan.frames ||
        result.hasAudio !== current.hasAudio
      )
        throw Error('导出帧数或音轨与预览不符，已停止保存。');
      saveFile(result.blob, exportName() + '.mp4');
      progress.value = 1;
      status(
        '已请求下载 · ' +
          result.frames +
          ' 帧，其中 ' +
          result.painted +
          ' 帧含歌词 · ' +
          (result.hasAudio ? '保留原声' : '无声'),
      );
    } catch (e) {
      progress.hidden = true;
      status(
        task.signal.aborted ? '已取消导出，未保存残缺文件。' : '导出失败。' + e.message,
        !task.signal.aborted,
      );
    } finally {
      job = null;
      sync();
    }
  }
  $('mixPng').onclick = () => {
    if (blocked() || compare || !clip || clip.video.seeking) return;
    pause();
    showFrame();
    const current = revision,
      name = filename() + '.png';
    canvas.toBlob((blob) => {
      if (current === revision && blob) saveFile(blob, name);
    });
  };
  $('mixSave').onclick = exportMovie;
  function openBatch(draft) {
    if (blocked() || compare || !timing?.frames) return;
    pause();
    MovieBatchUI.open(
      {
        meta: clip,
        timing,
        draw,
        resizedLayer: (target, position) =>
          M.layer(pack, target, timing, { ...style(), position: position || style().position }),
        index,
        sampleTime,
        onClose: () => {
          showFrame();
          sync();
        },
      },
      draft,
    );
  }
  $('mixBatch').onclick = () => openBatch();
  $('mixClose').onclick = close;
  dlg.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  $('mixPick').onclick = $('mixBrowse').onclick = () => $('mixFile').click();
  bindFile('mixFile', load);
  $('mixPlay').onclick = () => {
    if (!clip.video.paused) return pause();
    const current = clip;
    if (current.trim) {
      index = current.trim.from;
      current.video.currentTime = (current.times[index] + 1) / 1e6;
    }
    current.video.play().catch(() => {
      if (clip === current) status('无法播放该视频。', true);
    });
  };
  seek.oninput = () => jump(seek.valueAsNumber);
  $('mixPrev').onclick = () => jump(index - 1);
  $('mixNext').onclick = () => jump(index + 1);
  $('trimLine').onclick = () => {
    const range = M.lineRange(clip, timing.track, index);
    if (range) setTrim(range);
  };
  $('trimIn').onclick = () => setTrim({ from: index, to: clip.trim?.to ?? clip.times.length });
  $('trimOut').onclick = () => setTrim({ from: clip.trim?.from ?? 0, to: index + 1 });
  $('trimClear').onclick = () => setTrim(null);
  $('trimStart').onclick = () => jump(clip.trim?.from ?? 0);
  $('trimEnd').onclick = () => jump((clip.trim?.to ?? clip.times.length) - 1);
  $('mixCompare').onclick = () => {
    compare = !compare;
    showFrame();
    sync();
  };
  $('mixAlign').onclick = () => {
    pause();
    // The first active frame must include the selected timestamp, even between whole milliseconds.
    offset.value = Math.floor(clip.times[index] / 1000) - pack.entries[0].start;
    update();
  };
  for (const [id, step] of [
    ['mixEarly', -100],
    ['mixLate', 100],
  ]) {
    $(id).onclick = () => {
      offset.value = (offset.valueAsNumber || 0) + step;
      update();
    };
  }
  $('mixReset').onclick = defaults;
  offset.oninput = y.oninput = size.oninput = plate.onchange = update;
  choose('mixPositions', (i) => {
    y.value = [14, 50, clip.height > clip.width ? 83 : 86][i];
    update();
  });
  root.MovieLyrics = {
    open,
    drop,
    pause,
    blocked,
    restore,
    snapshot,
    rename(name) {
      if (clip) {
        if ($('batchBox').open) clip.batchName = name;
        else clip.name = name;
      }
    },
    discard,
    remember(s) {
      if (clip && s.first <= s.last) savedSelection = s;
    },
    selection: () => savedSelection,
  };
})(globalThis);
