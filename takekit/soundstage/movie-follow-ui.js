(function (root) {
  'use strict';
  const dlg = $('followBox'), canvas = $('followArt'), ctx = canvas.getContext('2d'),
    run = $('followRun'), apply = $('followApply'), cancel = $('followCancel'),
    size = $('followSize'), seek = $('followSeek'), note = $('followNote'),
    progress = $('followProgress'), redo = $('followRedo'), bridge = $('followBridge'),
    back = $('followBack'), next = $('followNext'), rail = $('followRail');
  const history = [];
  let data, video, point, extra, result, buffer, work, loaded, drag, drawn;
  const current = () => result?.points[+seek.value];
  const selected = () => !result ? point : current().kind === 'missing' ? extra : current();
  const activeFrame = () => current()?.frame ?? data.seed;
  const gapHere = () => result?.missing.find(g => g.from <= +seek.value && +seek.value < g.to);
  const picking = () => !result || !!gapHere();
  function info(message, warning = false) {
    note.textContent = message;
    note.classList.toggle('warning', warning);
  }
  function drawTrack(w, h) {
    if (!result || !current()) return;
    const { meta, layout } = data, now = current();
    const pan = result.path ? MovieReframe.positionAt(result.path, now.stamp) : now.pan;
    if (pan !== undefined) {
      const [sx, sy, sw, sh] = MovieReframe.windowAt(meta, layout, pan).crop;
      const rect = [sx * w / meta.width, sy * h / meta.height,
        sw * w / meta.width, sh * h / meta.height];
      ctx.fillStyle = '#0b15248c';
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.rect(...rect);
      ctx.fill('evenodd');
      ctx.strokeStyle = '#83f6cc';
      ctx.lineWidth = 3;
      ctx.strokeRect(...rect);
    }
    for (const estimate of [false, true]) {
      ctx.beginPath();
      for (let i = 1; i < result.points.length; i++) {
        const a = result.points[i-1], b = result.points[i];
        if (a.kind === 'missing' || b.kind === 'missing') continue;
        if ((a.kind === 'estimated' || b.kind === 'estimated') !== estimate) continue;
        ctx.moveTo(a.x*w, a.y*h);
        ctx.lineTo(b.x*w, b.y*h);
      }
      ctx.setLineDash(estimate ? [6, 4] : []);
      ctx.strokeStyle = '#102329';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = estimate ? '#f1b7ff' : '#ffdf7f';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const a of result.points) {
      if (a.kind !== 'anchor' && !result.path?.keys.some(k => k.frame === a.frame)) continue;
      ctx.fillStyle = a.kind === 'anchor' ? '#f8fff8' : '#ffdc66';
      ctx.strokeStyle = '#293735';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(a.x*w, a.y*h, a.kind === 'anchor' ? 7 : 5, 0, Math.PI*2);
      ctx.fill();
      ctx.stroke();
    }
  }
  function draw() {
    if (!data || !loaded || video.seeking || video.readyState < 2) return;
    const { width: w, height: h } = canvas;
    ctx.drawImage(video, 0, 0, w, h);
    canvas.dataset.ready = 'true';
    ctx.save();
    drawTrack(w,h);
    const p = selected();
    if (p) {
      const x = p.x * w, y = p.y * h;
      const length = Math.min(w,h) * size.valueAsNumber / 100;
      const estimate = p.kind === 'estimated';
      for (const [color, width] of [['#142227', 6], [estimate ? '#f1b7ff' : '#ffeb84', 3]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        if (!estimate) ctx.strokeRect(x - length/2, y - length/2, length, length);
        ctx.beginPath();
        ctx.arc(x, y, estimate ? 8 : 4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  function locate() {
    const frame = activeFrame();
    $('followAt').textContent = '第 ' + (frame + 1) + ' 帧';
    $('followWhere').textContent = '第 ' + data.row.number + ' 句　/　原片第 ' + (frame + 1) + ' 帧';
    if (!loaded) return;
    canvas.dataset.ready = 'false';
    video.currentTime = data.sampleTime(data.meta, frame);
    if (!video.seeking) draw();
  }
  function timeline() {
    if (!result) return;
    const kind = current().kind;
    $('followKind').textContent = {
      missing:'未匹配', anchor:'手动选点', matched:'已跟随', estimated:'按时间估算',
    }[kind];
    $('followKind').dataset.kind = kind;
    if (drawn !== result) {
      const parts = document.createDocumentFragment();
      for (const p of result.points) {
        const span = document.createElement('i');
        span.dataset.kind = p.kind;
        parts.append(span);
      }
      rail.replaceChildren(parts);
      drawn = result;
    }
    rail.style.setProperty('--at', (100 * (+seek.value + .5) / result.points.length) + '%');
  }
  function sync() {
    const review = !!result, pending = !!work, gap = gapHere(), complete = !!result?.path;
    run.disabled = !loaded || !selected() || pending;
    run.hidden = pending || !picking();
    run.textContent = review ? '从这里续跟' : '开始跟随';
    redo.hidden = !review || pending;
    apply.hidden = !complete || pending;
    bridge.hidden = !gap?.bounded || pending;
    next.hidden = !review || pending || complete || (gap && result.missing.length === 1);
    back.hidden = !history.length || pending;
    $('followReview').hidden = rail.hidden = !review || pending;
    $('followPick').hidden = pending || !picking();
    progress.hidden = !pending;
    canvas.tabIndex = picking() && !pending ? 0 : -1;
    canvas.classList.toggle('picking', picking() && !pending);
    cancel.textContent = pending ? '取消分析' : review ? '放弃结果' : '返回';
    $('followTitle').textContent = pending ? '正在跟随' : complete ? '核对取景路径' :
      review ? '补选跟随目标' : '点选跟随目标';
    $('followTip').textContent = !review ? '本地分析 · 仅处理当前句' :
      result.points.length + ' 个采样帧 · ' + (complete ? result.path.keys.length + ' 个关键帧' :
        result.missing.length + ' 处缺口');
    $('followSizeValue').textContent = size.value + '%';
    timeline();
  }
  function explain() {
    if (!result) return;
    const gap = gapHere();
    if (gap) {
      const first = result.points[gap.from].frame + 1, last = result.points[gap.to-1].frame + 1;
      const span = '第 ' + first + (last === first ? '' : '–' + last) + ' 帧无法可靠匹配。';
      info(span + (gap.bounded ?
        '可继续补选，或按两端位置和实际时间估算这段取景。' :
        '拖到目标清晰的橙色区段，再点一次相同图案。已跟随的部分会保留。'), true);
    } else if (!result.path) {
      info('当前帧已有结果。点「定位缺口」或拖到橙色区段补选目标。');
    } else {
      const count = result.filled.reduce((n,g) => n + g.to - g.from, 0);
      info((count ? '紫色虚线为估算，共 ' + count + ' 个采样帧。请拖动检查遮挡前后的取景。' :
        '黄线是目标轨迹，绿框是实际取景。拖动时间条检查路径。') +
        (data.replace ? '应用后替换本句已有路径，可撤销。' : '确认后再应用。'));
    }
  }
  function show(draft, index) {
    result = draft;
    extra = null;
    seek.max = draft.points.length - 1;
    seek.value = index ?? (draft.missing.length ?
      MovieFollow.suggestedIndex(draft.missing[0]) : draft.at);
    sync();
    locate();
    explain();
  }
  function update(draft) {
    if (result) history.push({ draft: result, index: +seek.value, size: +size.value });
    show(draft);
  }
  function set(x, y) {
    const { width: w, height: h } = canvas;
    const length = Math.min(w,h) * size.valueAsNumber / 100;
    const pad = Math.max(w,h) / 150;
    const clamp = (v, d) => {
      const margin = Math.min(.49, (length / 2 + pad) / d);
      return Math.max(margin, Math.min(1 - margin, v));
    };
    const hit = { x: clamp(x,w), y: clamp(y,h) };
    if (result) {
      extra = hit;
      info('确认是同一目标后，点「从这里续跟」。只分析当前缺口，已有取景保持不变。');
    } else {
      point = hit;
      info('选框尽量只包含目标上的图案。可拖动或用方向键微调，程序将向前、向后跟随整句。');
    }
    sync();
    draw();
  }
  function pick(e) {
    const bounds = canvas.getBoundingClientRect();
    set((e.clientX - bounds.left) / bounds.width, (e.clientY - bounds.top) / bounds.height);
  }
  const canPick = () => canvas.dataset.ready === 'true' && picking() && !work;
  canvas.onpointerdown = e => {
    if (!canPick() || !e.isPrimary || e.button !== 0) return;
    drag = e.pointerId;
    canvas.setPointerCapture(drag);
    pick(e);
  };
  canvas.onpointermove = e => {
    if (e.pointerId === drag && canPick()) pick(e);
  };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onkeydown = e => {
    if (!canPick()) return;
    const dir = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1],
      ArrowDown: [0,1], ' ': [0,0] }[e.key];
    if (!dir) return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 2;
    set((selected()?.x ?? .5) + dir[0] * step / canvas.width,
        (selected()?.y ?? .5) + dir[1] * step / canvas.height);
  };
  size.oninput = () => selected() ? set(selected().x, selected().y) : sync();
  seek.oninput = () => {
    extra = null;
    sync();
    locate();
    explain();
  };
  rail.onclick = e => {
    const r = rail.getBoundingClientRect();
    seek.value = Math.floor((e.clientX - r.left) / r.width * result.points.length);
    seek.oninput();
  };
  next.onclick = () => {
    const gap = result.missing.find(g => g.from > +seek.value) ?? result.missing[0];
    seek.value = MovieFollow.suggestedIndex(gap);
    seek.oninput();
  };
  bridge.onclick = () => {
    try { update(MovieFollow.bridge(result, +seek.value)); }
    catch (e) { info(e.message, true); }
  };
  back.onclick = () => {
    const step = history.pop();
    if (!step) return;
    size.value = step.size;
    show(step.draft, step.index);
  };
  run.onclick = async () => {
    if (!selected() || !picking() || work || !loaded) return;
    const controller = work = new AbortController();
    progress.value = 0;
    sync();
    info(buffer ? '正在补充目标轨迹…' : '正在读取当前句的画面…');
    const options = {
      ...data, signal: controller.signal,
      progress(n) {
        progress.value = n;
        if (n >= .45) info('正在匹配目标并提取关键帧…');
      },
    };
    try {
      buffer ??= await MovieFollow.prepare(options);
      const draft = await MovieFollow.follow({
        ...options, point: selected(), size: +size.value, seed: activeFrame(), buffer, draft: result,
      });
      controller.signal.throwIfAborted();
      update(draft);
    } catch (e) {
      const aborted = controller.signal.aborted;
      info(aborted ? '已取消，原有取景保持不变。' : e.message, !aborted);
    } finally {
      work = null;
      sync();
      if (result) seek.focus({ preventScroll: true });
    }
  };
  function reset() {
    result = drawn = extra = null;
    history.length = 0;
    rail.replaceChildren();
  }
  function close() {
    if (work) { work.abort(); return; }
    video.onloadeddata = video.onseeked = video.onerror = null;
    video.removeAttribute('src');
    video.load();
    dlg.close();
    loaded = false;
    reset();
    video = data = point = buffer = drag = null;
    canvas.width = canvas.height = 1;
  }
  dlg.oncancel = e => { e.preventDefault(); close(); };
  cancel.onclick = close;
  apply.onclick = () => {
    if (!result?.path || work) return;
    const path = MovieReview.attach(result, data.meta.times), commit = data.apply;
    close();
    commit(path);
  };
  redo.onclick = () => {
    reset();
    sync();
    locate();
    info('已回到起始帧。请调整选框或重新点选目标。');
  };

  function open(options) {
    if (dlg.open) return;
    data = options;
    const { meta } = data;
    size.value = 18;
    const factor = Math.min(1, 960 / Math.max(meta.width, meta.height));
    canvas.width = Math.round(meta.width * factor);
    canvas.height = Math.round(meta.height * factor);
    canvas.dataset.ready = 'false';
    loaded = false;
    const target = video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onloadeddata = () => { loaded = true; locate(); sync(); };
    video.onseeked = () => requestAnimationFrame(() => { if (video === target) draw(); });
    video.onerror = () => info('无法读取画面，请返回检查视频。', true);
    video.src = meta.video.src;
    info('点击一个有明显纹理的目标，例如气球上的菱形。按空格可从画面中央开始。');
    sync();
    locate();
    dlg.showModal();
    dlg.scrollTop = 0;
  }
  root.MovieFollowUI = { open };
})(globalThis);
