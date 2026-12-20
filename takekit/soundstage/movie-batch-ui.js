(function (root) {
  'use strict';
  const box = $('batchBox'),
    seek = $('batchSeek'),
    art = $('batchArt'),
    label = $('batchWaiting'),
    ctx = art.getContext('2d', { alpha: false }),
    burn = $('batchBurn'),
    covers = $('batchCover'),
    shape = $('batchShape'),
    mode = $('batchMode'),
    position = $('batchPosition'),
    pan = $('batchPan'),
    view = $('batchView'),
    aspect = $('batchAspect'),
    theme = $('batchTheme'),
    pad = $('batchPad'),
    save = $('batchSave'),
    search = $('batchSearch'),
    list = $('batchRows'),
    progress = $('batchProgress');
  const seconds = (ms) => (ms / 1000).toFixed(3) + ' 秒';
  let model, rows, selected, preview, video, job;
  let layout, overlay, showCover;
  const pans = new Map();
  const play = $('batchPlay');
  let playing = false, resumable = false, request, shortCursor;
  const motion = MovieMotion.create({
    current: () => ({
      row: preview,
      frame: seek.valueAsNumber,
      meta: model.meta,
      active: !!layout?.axis && !showCover && mode.value === 'crop',
      busy: !!job,
    }),
    pans,
    status,
    changed: () => { review.reload(); handoff.sync(); syncRecheck(); },
    go(i) {
      const changed = i !== seek.valueAsNumber;
      seek.value = i;
      if (changed) locate();
      else {
        motion.sync();
        paint();
      }
    },
  });
  const review = MovieReviewUI.create({
    current: () => ({
      rows, selected, row: preview, frame: seek.valueAsNumber,
      times: model.meta.times, paths: motion.paths, aspect: shape.value,
      enabled: !!layout?.axis && mode.value === 'crop' && !showCover,
    }),
    focus(row, frame) {
      focusRow(row, frame);
      if (matchMedia('(max-width: 800px)').matches)
        $('batchScreen').scrollIntoView({ block: 'nearest' });
    },
    mark: path => motion.apply(path),
    preview: span => playLine(null, span),
  });
  const rechecks=MovieRecheck.session();
  let retain=false;
  const baseline=MovieBaselineUI.create({
    pause, status,
    current:()=>!model || job || !box.open || showCover || !layout?.axis || mode.value!=='crop'
      ? null : {...reviewState(),row:preview,layout,preferred:seek.valueAsNumber+1,sampleTime:model.sampleTime},
    attach(result){
      rechecks.attach(result);
      syncRecheck();
      focusRow(result.row,result.ref.anchor-1);
      $('recheckCard').scrollIntoView({block:'nearest'});
      status('旧取景仅用于对照，当前取景和核对进度不变。保存时可勾选保留。');
    }
  });
  function reviewState(){
    return {meta:model.meta,rows,selected,paths:motion.paths,aspect:shape.value,burn:burn.checked};
  }
  function recheck(){
    if(!model || !layout?.axis || mode.value!=='crop' || showCover) return null;
    return rechecks.find(reviewState(),preview);
  }
  function syncRecheck(){
    const page=recheck();
    $('recheckCard').hidden=!page;
    if(page) $('baseStatus').textContent='第 '+preview.number+' 句 · 可对照 '+page.items.length+' 处待核取景';
  }
  let annotation=null;
  function clearPin() {
    annotation=null;
    $('batchPin').hidden=true;
    $('batchPinText').textContent='';
  }
  $('batchPinHide').onclick=()=>{clearPin();paint();};
  $('batchPinAdjust').onclick=()=>{
    if(!model || job || !annotation) return;
    pause();
    validatePin();
    if(!annotation) return;
    const source=annotation;
    try {
      MovieComposeUI.open({
        ...source, meta:model.meta, layout, overlay:burn.checked?overlay:null,
        sampleTime:model.sampleTime,
        commit(result) {
          validatePin();
          if(job || annotation!==source) throw Error('取景已变化，请重新导入回执。');
          clearPin();
          rechecks.remember(source,result,model.meta);
          motion.apply(result.path);
          status('已调整第 '+preview.number+' 句的取景，可点「撤销」恢复。请重新复核受影响的区间。');
        }
      });
    } catch(e) { status(e.message,true); }
  };
  const handoff = MovieHandoffUI.create({
    current: reviewState, recheck,
    pause, motion, status, download,
    focus(row, frame, detail) {
      clearPin();
      if(detail) {
        annotation={...detail,row,path:motion.paths.get(row.number),aspect:shape.value};
        $('batchPinText').textContent=detail.label+(detail.note?' · '+detail.note:'');
        $('batchPin').hidden=false;
      }
      focusRow(row, frame);
      $('batchScreen').scrollIntoView({ block:'nearest' });
    },
  });
  const guide = $('batchGuide'),
    screenBox = $('batchScreen');
  const guideCtx = guide.getContext('2d', { alpha: false });
  function drawGuide() {
    const { width: w, height: h } = model.meta;
    const scale = Math.min(1, 720 / Math.max(w, h));
    const W = Math.round(w * scale),
      H = Math.round(h * scale);
    if (guide.width !== W || guide.height !== H) {
      guide.width = W;
      guide.height = H;
    }
    const [sx, sy, sw, sh] = MovieReframe.windowAt(model.meta, layout, motion.position()).crop;
    const x = (sx * W) / w,
      y = (sy * H) / h,
      cw = (sw * W) / w,
      ch = (sh * H) / h;
    const c = guideCtx;
    c.drawImage(video, 0, 0, W, H);
    c.fillStyle = 'rgba(4,8,13,.62)';
    c.beginPath();
    c.rect(0, 0, W, H);
    c.rect(x, y, cw, ch);
    c.fill('evenodd');
    const edge = Math.min(Math.max(1, Math.max(W, H) / 150), cw / 3, ch / 3);
    c.lineWidth = edge;
    c.strokeStyle = '#8de6ce';
    c.strokeRect(x + edge / 2, y + edge / 2, cw - edge, ch - edge);
    if(annotation) {
      const [px,py]=MoviePins.project(annotation.pin,[x,y,cw,ch]);
      MoviePins.draw(c,px,py,Math.max(W,H)*.036);
    }
  }
  $('batchFollow').onclick = () => {
    if (!model || job || showCover || !layout?.axis || mode.value !== 'crop') return;
    pause();
    MovieFollowUI.open({
      meta: model.meta, row: preview, seed: seek.valueAsNumber, layout,
      sampleTime: model.sampleTime,
      replace: motion.paths.has(preview.number),
      apply(path) {
        motion.apply(path);
        status('已应用 ' + path.keys.length + ' 个取景关键帧。可试看、微调或撤销。');
      },
    });
  };
  function guideMove(e) {
    if (!layout?.axis || !model || job || showCover || mode.value !== 'crop') return;
    const r = guide.getBoundingClientRect();
    const xAxis = layout.axis === 'x';
    const fraction = xAxis ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
    pan.value = MovieReframe.focus(model.meta, layout, fraction);
    pan.oninput();
  }
  guide.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || job) return;
    guide.setPointerCapture(e.pointerId);
    guideMove(e);
  };
  guide.onpointermove = (e) => {
    if (guide.hasPointerCapture(e.pointerId)) guideMove(e);
  };
  function output() {
    return shape.value === 'source'
      ? null
      : { aspect: shape.value, mode: mode.value, position: +position.value, showCover };
  }
  function configure() {
    const options = output();
    layout = options ? MovieReframe.create(model.meta, options) : null;
    overlay = layout ? model.resizedLayer(layout, options.position) : model.draw;
    $('batchFraming').hidden = !layout;
    $('batchCrop').hidden = !(layout?.axis && mode.value === 'crop');
    $('batchAxis').textContent = layout?.axis === 'y' ? '本句上下取景' : '本句左右取景';
  }
  const frames = new Map();
  const copy = new Map(),
    headline = $('batchHeadline'),
    sub = $('batchSub');
  CoverSeries.labels.forEach((s, i) => aspect.add(new Option(s, i)));
  theme.add(new Option('轮换配色', -1));
  CoverSeries.themes.forEach((s, i) => theme.add(new Option(s, i)));
  function settings() {
    return covers.checked ? { ratio: +aspect.value, theme: +theme.value, frames, copy } : null;
  }
  function status(message, warn = false) {
    $('batchStatus').textContent = message;
    $('batchStatus').classList.toggle('songWarn', warn);
  }
  function paint() {
    if (!model || video.seeking || video.readyState < 2) return;
    const i = seek.valueAsNumber;
    validatePin();
    const guided = !!layout?.axis && mode.value === 'crop' && !showCover;
    screenBox.classList.toggle('hasGuide', guided);
    screenBox.classList.toggle('wideResult', guided && layout.width >= layout.height);
    $('batchSource').hidden = !guided;
    if (guided) drawGuide();
    if (showCover) {
      MovieCovers.draw(art, MovieCovers.design(preview, settings()), video);
    } else {
      const { width, height } = layout ?? model.meta;
      if (art.width !== width || art.height !== height) {
        art.width = width;
        art.height = height;
      }
      if (layout) layout.paint(ctx, video, motion.position());
      else ctx.drawImage(video, 0, 0, art.width, art.height);
      if (burn.checked) overlay(ctx, model.meta.times[i] / 1000);
      if(annotation) {
        const [x,y]=MoviePins.project(annotation.pin,[0,0,width,height]);
        MoviePins.draw(ctx,x,y,Math.max(width,height)*.045);
      }
    }
    label.hidden = true;
    art.hidden = false;
  }
  function validatePin() {
    if(annotation && (showCover || playing || mode.value!=='crop' || !layout?.axis ||
      shape.value!==annotation.aspect || annotation.row!==preview ||
      motion.paths.get(preview.number)!==annotation.path ||
      annotation.pin.frame!==seek.valueAsNumber+1)) clearPin();
  }
  function syncTime() {
    validatePin();
    if (!showCover) shortCursor = seek.valueAsNumber;
    $('batchCrop').hidden = showCover || !layout?.axis || mode.value !== 'crop';
    play.hidden = showCover || !layout;
    motion.sync();
    review.sync();
    $('batchFrames').textContent = showCover
      ? '封面 · 原片第 ' + (seek.valueAsNumber + 1) + ' 帧'
      : layout
        ? layout.width + ' × ' + layout.height + ' · 第 ' + (seek.valueAsNumber + 1) + ' 帧'
        : '原片第 ' + (preview.from + 1) + '–' + preview.to + ' 帧';
    $('batchClock').textContent =
      seconds(MovieLayer.elapsed(model.meta, preview.from, seek.valueAsNumber)) +
      ' / ' +
      seconds(preview.duration);
  }
  function pause() {
    if (!playing) return;
    playing = false;
    if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(request);
    else cancelAnimationFrame(request);
    video.pause();
    play.textContent = '▶ 试看';
    play.setAttribute('aria-pressed', 'false');
  }
  let reviewing = null;
  function finish() {
    if (!playing) return;
    pause();
    seek.value = reviewing?.middle ?? (preview.to - 1);
    locate();
  }
  function playLine(event, span) {
    if (playing) {
      pause();
      locate();
      resumable = true;
      play.textContent = '▶ 继续';
      return;
    }
    if (!model || job || showCover) return;
    const target = video;
    const row = preview;
    const active = () => playing && video === target && preview === row;
    function tick(_, metadata) {
      if (!active()) return;
      if (!video.seeking) {
        const us = Math.round((metadata?.mediaTime ?? video.currentTime) * 1e6);
        const frame = MovieLayer.frameAt(model.meta.times, us);
        if (frame >= (span?.end ?? row.to - 1)) return finish();
        if (frame >= row.from) {
          seek.value = frame;
          syncTime();
          paint();
        }
      }
      schedule();
    }
    function schedule() {
      request = target.requestVideoFrameCallback
        ? target.requestVideoFrameCallback(tick)
        : requestAnimationFrame(tick);
    }
    const resume = !span && resumable;
    if (resume) span = reviewing;
    reviewing = span ?? null;
    resumable = false;
    playing = true;
    play.textContent = 'Ⅱ 暂停';
    play.setAttribute('aria-pressed', 'true');
    if (!resume) seek.value = span?.start ?? preview.from;
    syncTime();
    target.currentTime = model.sampleTime(model.meta, seek.valueAsNumber);
    schedule();
    target.play().catch(() => {
      if (!active()) return;
      pause();
      status('无法播放，请拖动时间条逐帧检查。', true);
    });
  }
  play.onclick = playLine;
  // Freeze preview before applying an edit; never change the main player.
  for (const event of ['pointerdown', 'input', 'change', 'click', 'keydown'])
    box.addEventListener(event, (e) => {
      if (e.target !== play && playing) pause();
    }, true);
  function locate() {
    syncRecheck();
    if (!model) return;
    pause();
    resumable = false;
    play.textContent = '▶ 试看';
    syncTime();
    if (video.readyState < 2 && !video.seeking) return;
    video.currentTime = model.sampleTime(model.meta, seek.valueAsNumber);
    if (!video.seeking) paint();
  }
  function updateCopy() {
    if (!covers.checked) return;
    const { art } = MovieCovers.design(preview, settings());
    const draft = copy.get(preview.number);
    headline.value = draft?.title ?? art.title.replace(/\n/g, '\\n');
    sub.value = draft?.sub ?? art.sub;
    $('batchCopyLine').textContent = '第 ' + preview.number + ' 句 · 封面文案';
  }
  function focusRow(row, cursor) {
    preview = row;
    const cur = list.querySelector('[aria-pressed="true"]');
    cur?.setAttribute('aria-pressed', 'false');
    $(row.id)?.setAttribute('aria-pressed', 'true');
    $('batchCurrent').textContent = '第 ' + row.number + ' 句';
    seek.min = row.from;
    seek.max = row.to - 1;
    seek.value = cursor ?? (showCover ? (frames.get(row.number) ?? row.center) : row.center);
    if (showCover) shortCursor = row.center;
    updateCopy();
    locate();
  }
  function matching() {
    const query = search.value.trim().toLowerCase();
    return query ? rows.filter((r) => r.cue.text.toLowerCase().includes(query)) : rows;
  }
  function summary() {
    syncRecheck();
    review.reload();
    const picked = rows.filter((r) => selected.has(r.number));
    const duration = picked.reduce((total, r) => total + r.duration, 0);
    const projects = covers.checked ? MovieCovers.count(picked.length) : 0;
    $('batchTotal').textContent =
      '已选 ' +
      picked.length +
      ' / ' +
      rows.length +
      ' 句 · ' +
      seconds(duration) +
      ' · ' +
      (picked.length ? picked.length * (covers.checked ? 3 : 2) + 1 + projects : 0) +
      ' 个文件';
    save.disabled = !picked.length || !!job;
    view.hidden = !(layout && covers.checked);
    view.textContent = showCover ? '看短片' : '看封面';
    art.setAttribute('aria-label', showCover ? '封面预览' : '单句视频画面');
    $('batchDesign').hidden = !covers.checked;
    $('batchCopy').hidden = !covers.checked;
    $('batchHelp').textContent = showCover
      ? '拖动滑块为当前句选封面帧。默认取句中帧，长文案会缩短。'
      : layout
        ? (mode.value === 'crop' && layout.axis
            ? '取景按句保存，画幅应用到所有短片。'
            : '画幅应用到所有短片，保留完整画面。') + (covers.checked ? '封面使用原片取图。' : '')
        : (burn.checked ? '沿用当前歌词样式。' : '保留原片画面，歌词单独放在 SRT 中。') +
          (pad.value === '0'
            ? '每句只保留显示歌词的帧。'
            : '两句间的空白帧由相邻片段分配，不会重复。');
    if (motion.paths.size && (!layout?.axis || mode.value !== 'crop'))
      $('batchHelp').textContent += '工程保留关键帧，此画幅或模式下不移动。';
    status(
      picked.length
        ? projects
          ? '每句含 MP4、SRT 和 PNG，另附清单和 ' + projects + ' 份封面台工程。'
          : '每句一份 MP4 和 SRT，另附片段清单 clips.json。'
        : '请勾选要导出的句子。',
    );
  }
  function showList() {
    const fragment = document.createDocumentFragment();
    const shown = matching();
    for (const r of shown) {
      const item = document.createElement('div'),
        input = document.createElement('input'),
        btn = document.createElement('button'),
        num = document.createElement('span'),
        words = document.createElement('span'),
        duration = document.createElement('span');
      item.className = 'batchItem';
      input.type = 'checkbox';
      input.checked = selected.has(r.number);
      input.setAttribute('aria-label', '导出第 ' + r.number + ' 句');
      input.onchange = () => {
        if (input.checked) selected.add(r.number);
        else selected.delete(r.number);
        summary();
      };
      btn.id = r.id;
      btn.title = r.cue.text;
      btn.setAttribute('aria-pressed', String(r.number === preview.number));
      btn.onclick = () => focusRow(r);
      num.className = 'num';
      num.textContent = String(r.number).padStart(2, '0');
      words.className = 'batchWords';
      r.cue.text.split('\n').forEach((line, i) => {
        const span = document.createElement(i ? 'small' : 'span');
        span.textContent = line;
        words.append(span);
      });
      duration.className = 'num';
      duration.textContent = (r.duration / 1000).toFixed(3) + ' s';
      btn.append(num, words, duration);
      item.append(input, btn);
      fragment.append(item);
    }
    list.replaceChildren(fragment);
    const filtered = !!search.value.trim();
    $('batchAll').textContent = filtered ? '全选结果' : '全选';
    $('batchNone').textContent = filtered ? '清空结果' : '清空';
    $('batchAll').disabled = $('batchNone').disabled = !shown.length;
    $('batchMatch').textContent = filtered
      ? '找到 ' + shown.length + ' 句 · 其他句子的勾选状态保持不变'
      : '点句子预览，勾选框决定导出范围。';
  }
  function chooseAll(yes) {
    for (const r of matching()) {
      if (yes) selected.add(r.number);
      else selected.delete(r.number);
    }
    showList();
    summary();
  }
  function refresh() {
    const current = preview.number;
    const next = MovieBatch.plan(model.meta, model.timing, +pad.value);
    const conflict = next.find(r => {
      const path = motion.paths.get(r.number);
      return path?.keys.some(k => k.frame < r.from || k.frame >= r.to) ||
        path?.estimates?.some(e => e.from <= r.from || e.to >= r.to);
    });
    if (conflict) {
      pad.value = pad.dataset.applied;
      status('第 ' + conflict.number +
        (motion.paths.get(conflict.number)?.estimates?.some(e => e.from <= conflict.from || e.to >= conflict.to)
          ? ' 句的估算区间需要两侧的留白，请保留当前范围或重新跟随。'
          : ' 句的留白内有关键帧。请先移除该点，再缩短留白。'), true);
      return;
    }
    pad.dataset.applied = pad.value;
    rows = next;
    for (const row of rows) {
      const i = frames.get(row.number);
      if (i < row.from || i >= row.to) frames.delete(row.number);
    }
    focusRow(rows.find((r) => r.number === current));
    showList();
    summary();
  }
  function snapshot() {
    if ($('handoffBox').open) throw Error('请先关闭复核窗口。');
    if ($('followBox').open) throw Error('请先完成目标跟随或返回。');
    if (!box.open || !model || job) throw Error('请先结束当前导出。');
    pause();
    const { times } = model.meta;
    const cursor = seek.valueAsNumber;
    return {
      pad: +pad.value,
      ...((layout || motion.paths.size) && {
        output: output() ?? {
          aspect: 'source', mode: mode.value, position: +position.value, showCover,
        },
      }),
      burn: burn.checked,
      covers: covers.checked,
      ratio: +aspect.value,
      theme: +theme.value,
      focus: preview.number,
      cursor,
      stamp: times[cursor],
      rows: rows.map(({ number, from, to }) => {
        const frame = frames.get(number) ?? null;
        return {
          number,
          from,
          to,
          selected: selected.has(number),
          ...((layout || motion.paths.size) && { pan: pans.get(number) ?? 50 }),
          ...(motion.paths.size > 0 && { motion: motion.paths.get(number) ?? null }),
          frame,
          stamp: frame === null ? null : times[frame],
          copy: copy.has(number) ? { ...copy.get(number) } : null,
        };
      }),
    };
  }
  function open(data, draft) {
    if (box.open || !data.timing.ranges.length) return;
    model = data;
    const saved = draft?.batch;
    pad.value = String(saved?.pad ?? 0);
    pad.dataset.applied = pad.value;
    motion.reset();
    retain=!!saved?.baselines;
    rechecks.clear();
    burn.checked = saved?.burn ?? true;
    covers.checked = saved?.covers ?? false;
    shape.value = saved?.output?.aspect ?? 'source';
    mode.value = saved?.output?.mode ?? 'fit';
    position.value = String(saved?.output?.position ?? 0);
    showCover = saved?.output?.showCover ?? covers.checked;
    pans.clear();
    configure();
    copy.clear();
    frames.clear();
    theme.value = String(saved?.theme ?? -1);
    aspect.value = String(
      saved?.ratio ??
        (data.meta.height > data.meta.width ? 3 : data.meta.height === data.meta.width ? 4 : 0),
    );
    search.value = '';
    progress.hidden = true;
    rows = draft?.rows ?? MovieBatch.plan(data.meta, data.timing, 0);
    selected = new Set();
    if (saved) {
      for (const r of saved.rows) {
        if (r.motion) motion.paths.set(r.number, r.motion);
        if (r.pan !== undefined) pans.set(r.number, r.pan);
        if (r.selected) selected.add(r.number);
        if (r.frame !== null) frames.set(r.number, r.frame);
        if (r.copy) copy.set(r.number, { ...r.copy });
      }
      if(saved.baselines){
        for(const result of MovieBaseline.validate(model.meta,rows,motion.paths,saved.baselines))
          rechecks.attach(result);
      }
      preview = rows.find((r) => r.number === saved.focus);
    } else {
      for (const r of rows) selected.add(r.number);
      preview = rows.find((r) => r.from <= data.index && data.index < r.to) ?? rows[0];
    }
    $('batchScope').textContent =
      (data.meta.trim ? '选区内' : '整片') + ' · ' + rows.length + ' 句';
    art.width = data.meta.width;
    art.height = data.meta.height;
    art.hidden = true;
    label.hidden = false;
    label.textContent = '正在定位画面…';
    // The editor owns the object URL. Use a separate, muted seek target so
    // closing the preview leaves the original playhead and selection intact.
    video = document.createElement('video');
    video.width = data.meta.width;
    video.height = data.meta.height;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onended = finish;
    video.onloadeddata = locate;
    video.onseeked = () => {
      // Wait until the decoder has presented the new picture before drawing.
      const target = video;
      requestAnimationFrame(() => {
        if (video === target) paint();
      });
    };
    video.onerror = () => {
      pause();
      label.textContent = '无法预览，请重新加载视频。';
      art.hidden = true;
      label.hidden = false;
    };
    video.src = data.meta.video.src;
    box.showModal();
    box.scrollTop = list.scrollTop = 0;
    showList();
    focusRow(preview, saved?.cursor);
    $(preview.id).scrollIntoView({ block: 'nearest' });
    box.scrollTop = 0;
    summary();
    if (saved)
      status(
        '已恢复批量工程 · 第 ' +
          preview.number +
          ' 句 · 原片第 ' +
          (saved.cursor + 1) +
          ' 帧。' +
          (selected.size ? '' : '请先勾选要导出的句子。'),
      );
  }
  function close() {
    if (job) {
      job.abort();
      status('正在取消导出…');
      return;
    }
    pause();
    baseline.close();
    MovieComposeUI.close();
    clearPin();
    rechecks.clear();
    $('recheckCard').hidden=true;
    handoff.reset();
    review.reset();
    motion.reset();
    video.onended = null;
    const { onClose } = model;
    video.onloadeddata = video.onseeked = video.onerror = null;
    video.removeAttribute('src');
    video.load();
    list.replaceChildren();
    copy.clear();
    headline.value = sub.value = '';
    frames.clear();
    search.value = '';
    art.width = art.height = 1;
    guide.width = guide.height = 1;
    screenBox.classList.remove('hasGuide', 'wideResult');
    $('batchSource').hidden = true;
    model = preview = rows = selected = video = null;
    layout = overlay = null;
    pans.clear();
    box.close();
    onClose();
  }
  function lock(value) {
    for (const el of box.querySelectorAll('button,select,input'))
      if (el.id !== 'batchClose') el.disabled = value;
    $('batchClose').textContent = value ? '取消导出' : '返回视频';
    if (!value) {
      motion.sync();
      review.reload();
      $('batchAll').disabled = $('batchNone').disabled = !list.childElementCount;
      save.disabled = !selected.size;
    }
  }
  async function download(page) {
    if (job || !selected.size) return;
    pause();
    const picked = page?.rows ?? rows.filter((r) => selected.has(r.number));
    const state = { meta:model.meta, aspect:shape.value, paths:motion.paths };
    job = new AbortController();
    lock(true);
    progress.value = 0;
    progress.hidden = false;
    status('正在检查原片和音轨…');
    try {
      const blob = await MovieBatch.exportZip({
        ...model,
        rows: layout ? picked.map((r) => ({
          ...r, pan: pans.get(r.number) ?? 50, motion: motion.paths.get(r.number),
        })) : picked,
        output: output(),
        burn: burn.checked,
        covers: page ? null : settings(),
        comparison: page?.comparison,
        reviewPage: page && ((files,signal) =>
          MovieReviewPage.build(state,page.items,picked,files,signal,page.comparison)),
        signal: job.signal,
        progress(n, total, part) {
          if (n === null) {
            status(page?'正在校验并生成复核页…':'正在校验并打包…');
            return;
          }
          if (part === 0) {
            progress.value = 0.8 + (0.2 * n) / total;
            status('正在生成封面 ' + n + ' / ' + total + '…');
            return;
          }
          progress.value = (n / total) * (covers.checked ? 0.8 : 1);
          status('正在导出 ' + part + ' / ' + picked.length + ' 段 · ' + n + ' / ' + total + ' 帧');
        },
      });
      job.signal.throwIfAborted();
      if (page) {
        saveFile(blob,page.comparison?'TakeKit-compare.html':'TakeKit-review.html');
        status('已请求下载复核页，包含 '+picked.length+' 条短片。可用桌面 Chrome 离线打开。');
        return;
      }
      saveFile(blob, 'TakeKit-lines.zip');
      status(
        covers.checked
          ? '已请求下载 ' + picked.length + ' 条短片及配套字幕、封面、工程和清单。'
          : '已请求下载 ' + picked.length + ' 段视频、' + picked.length + ' 份字幕和 1 份清单。',
      );
    } catch (e) {
      status(job.signal.aborted ? '已取消导出，未下载残缺文件。' : e.message, !job.signal.aborted);
    } finally {
      job = null;
      lock(false);
      progress.hidden = true;
    }
  }
  save.onclick = () => download();
  $('batchSaveProject').onclick = () => MovieProject.save();
  $('batchClose').onclick = close;
  box.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  $('batchAll').onclick = () => chooseAll(true);
  $('batchNone').onclick = () => chooseAll(false);
  pad.onchange = refresh;
  burn.onchange = () => {
    paint();
    summary();
  };
  seek.oninput = () => {
    if (showCover) frames.set(preview.number, seek.valueAsNumber);
    locate();
  };
  covers.onchange = () => {
    showCover = covers.checked;
    focusRow(preview);
    summary();
  };
  function switchView(cover) {
    if (showCover !== cover) {
      showCover = cover;
      seek.value = cover ? frames.get(preview.number) ?? preview.center : shortCursor;
      locate();
      summary();
    } else paint();
  }
  view.onclick = () => switchView(!showCover);
  shape.onchange =
    mode.onchange =
    position.onchange =
      () => {
        if (showCover) seek.value = shortCursor;
        configure();
        showCover = !layout && covers.checked;
        if (showCover) seek.value = frames.get(preview.number) ?? preview.center;
        locate();
        summary();
      };
  pan.oninput = () => {
    motion.set(+pan.value);
  };
  $('batchCenter').onclick = () => {
    pan.value = 50;
    pan.oninput();
  };
  aspect.onchange = theme.onchange = () => switchView(true);
  headline.oninput = sub.oninput = () => {
    copy.set(preview.number, { title: headline.value, sub: sub.value });
    switchView(true);
  };
  $('batchOriginal').onclick = () => {
    copy.delete(preview.number);
    updateCopy();
    switchView(true);
  };
  $('batchReset').onclick = () => {
    frames.delete(preview.number);
    showCover = true;
    focusRow(preview);
    summary();
  };
  search.oninput = showList;
  root.MovieBatchUI = {
    open,
    snapshot,
    baselines: () => ({refs:rechecks.snapshot(rows,motion.paths),retain}),
    busy: () => !!job || $('followBox').open || $('handoffBox').open || $('baseBox').open,
    saved(keep){
      retain=keep;
      status(keep?'已请求下载含旧取景的工程，重开后可继续对照。':'已请求下载批量工程，请确认保存完成后再关闭。');
    },
  };
})(globalThis);
