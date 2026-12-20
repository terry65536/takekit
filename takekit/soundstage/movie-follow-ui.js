(function (root) {
  'use strict';
  const dlg = $('followBox'), canvas = $('followArt'), ctx = canvas.getContext('2d'),
    run = $('followRun'), apply = $('followApply'), cancel = $('followCancel'),
    size = $('followSize'), seek = $('followSeek'), note = $('followNote'),
    progress = $('followProgress'), redo = $('followRedo');
  let data, video, point, result, work, loaded, drag;
  const selected = () => result?.points[+seek.value] ?? point;
  const activeFrame = () => result ? selected().frame : data.seed;
  function info(message, warning = false) {
    note.textContent = message;
    note.classList.toggle('warning', warning);
  }
  function draw() {
    if (!data || !loaded || video.seeking || video.readyState < 2) return;
    const { width: w, height: h } = canvas;
    ctx.drawImage(video, 0, 0, w, h);
    canvas.dataset.ready = 'true';
    const p = selected();
    if (!p) return;
    const x = p.x * w, y = p.y * h;
    const length = Math.min(w, h) * size.valueAsNumber / 100;
    ctx.save();
    if (result) {
      const { meta, layout } = data;
      const pan = MovieReframe.positionAt(result.path, p.stamp);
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
      ctx.beginPath();
      for (const a of result.points) ctx.lineTo(a.x * w, a.y * h);
      ctx.strokeStyle = '#102329';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = '#ffdf7f';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      for (const a of result.points) {
        if (!result.path.keys.some(k => k.frame === a.frame)) continue;
        ctx.fillStyle = '#ffdc66';
        ctx.strokeStyle = '#293735';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(a.x * w, a.y * h, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    for (const [color, width] of [['#142227', 6], ['#ffeb84', 3]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.strokeRect(x - length / 2, y - length / 2, length, length);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  function locate() {
    const frame = activeFrame();
    $('followAt').textContent = '第 ' + (frame + 1) + ' 帧';
    $('followWhere').textContent = '第 ' + data.row.number + ' 句　/　原片第 ' + (frame + 1) + ' 帧';
    if (!loaded) return;
    video.currentTime = data.sampleTime(data.meta, frame);
    if (!video.seeking) draw();
  }
  function sync() {
    const review = !!result;
    run.disabled = !loaded || !point || !!work;
    run.hidden = review || !!work;
    redo.hidden = apply.hidden = $('followReview').hidden = !review;
    $('followPick').hidden = review || !!work;
    progress.hidden = !work;
    canvas.tabIndex = review || work ? -1 : 0;
    canvas.classList.toggle('picking', !review && !work);
    cancel.textContent = work ? '取消分析' : review ? '放弃结果' : '返回';
    $('followTitle').textContent = work ? '正在跟随' : review ? '核对取景路径' : '点选跟随目标';
    $('followTip').textContent = review
      ? result.points.length + ' 个采样帧 · ' + result.path.keys.length + ' 个关键帧'
      : '本地分析 · 仅处理当前句';
    $('followSizeValue').textContent = size.value + '%';
  }
  function set(x, y) {
    const { width: w, height: h } = canvas;
    const length = Math.min(w,h) * size.valueAsNumber / 100;
    const pad = Math.max(w,h) / 150;
    const clamp = (v, d) => {
      const margin = Math.min(.49, (length / 2 + pad) / d);
      return Math.max(margin, Math.min(1 - margin, v));
    };
    point = { x: clamp(x,w), y: clamp(y,h) };
    info('选框尽量只包含目标上的图案。可拖动或用方向键微调，程序将向前、向后跟随整句。');
    sync();
    draw();
  }
  function pick(e) {
    const bounds = canvas.getBoundingClientRect();
    set((e.clientX - bounds.left) / bounds.width, (e.clientY - bounds.top) / bounds.height);
  }
  canvas.onpointerdown = e => {
    if (canvas.dataset.ready !== 'true' || result || work || !e.isPrimary || e.button !== 0) return;
    drag = e.pointerId;
    canvas.setPointerCapture(drag);
    pick(e);
  };
  canvas.onpointermove = e => {
    if (e.pointerId === drag && !work && !result) pick(e);
  };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onkeydown = e => {
    if (canvas.dataset.ready !== 'true' || work || result) return;
    const dir = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1],
      ArrowDown: [0,1], ' ': [0,0] }[e.key];
    if (!dir) return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 2;
    set((point?.x ?? .5) + dir[0] * step / canvas.width,
        (point?.y ?? .5) + dir[1] * step / canvas.height);
  };
  size.oninput = () => point ? set(point.x, point.y) : sync();
  seek.oninput = locate;
  run.onclick = async () => {
    if (!point || work || result || !loaded) return;
    const controller = work = new AbortController();
    progress.value = 0;
    sync();
    info('正在读取当前句的画面…');
    try {
      result = await MovieFollow.follow({
        ...data, point, size: +size.value, signal: controller.signal,
        progress(n) {
          progress.value = n;
          if (n >= .45) info('正在匹配目标并提取关键帧…');
        },
      });
      seek.max = result.points.length - 1;
      seek.value = result.at;
      locate();
      info('拖动检查每个采样点。黄线是目标轨迹，绿框是实际取景。' +
        (data.replace ? '应用后替换本句已有路径，可撤销。' : '确认后再应用。'));
    } catch (e) {
      result = null;
      const aborted = controller.signal.aborted;
      info(aborted ? '已取消，原有取景保持不变。' : e.message, !aborted);
    } finally {
      work = null;
      sync();
      if (result) seek.focus({ preventScroll: true });
    }
  };
  function close() {
    if (work) { work.abort(); return; }
    video.onloadeddata = video.onseeked = video.onerror = null;
    video.removeAttribute('src');
    video.load();
    dlg.close();
    loaded = false;
    video = data = point = result = drag = null;
    canvas.width = canvas.height = 1;
  }
  dlg.oncancel = e => { e.preventDefault(); close(); };
  cancel.onclick = close;
  apply.onclick = () => {
    if (!result || work) return;
    const { path } = result, commit = data.apply;
    close();
    commit(path);
  };
  redo.onclick = () => {
    result = null;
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
