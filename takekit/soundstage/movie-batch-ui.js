(function (root) {
  'use strict';
  const box = $('batchBox'),
    seek = $('batchSeek'),
    art = $('batchArt'),
    label = $('batchWaiting'),
    ctx = art.getContext('2d', { alpha: false }),
    burn = $('batchBurn'),
    pad = $('batchPad'),
    save = $('batchSave'),
    search = $('batchSearch'),
    list = $('batchRows'),
    progress = $('batchProgress');
  const seconds = (ms) => (ms / 1000).toFixed(3) + ' 秒';
  let model, rows, selected, preview, video, job;
  function status(message, warn = false) {
    $('batchStatus').textContent = message;
    $('batchStatus').classList.toggle('songWarn', warn);
  }
  function paint() {
    if (!model || video.seeking || video.readyState < 2) return;
    const i = seek.valueAsNumber;
    ctx.drawImage(video, 0, 0, art.width, art.height);
    if (burn.checked) model.draw(ctx, model.meta.times[i] / 1000);
    label.hidden = true;
    art.hidden = false;
  }
  function locate() {
    if (!model) return;
    $('batchClock').textContent =
      seconds(MovieLayer.elapsed(model.meta, preview.from, seek.valueAsNumber)) +
      ' / ' +
      seconds(preview.duration);
    if (video.readyState < 2 && !video.seeking) return;
    video.currentTime = model.sampleTime(model.meta, seek.valueAsNumber);
    if (!video.seeking) paint();
  }
  function focusRow(row) {
    preview = row;
    const cur = list.querySelector('[aria-pressed="true"]');
    cur?.setAttribute('aria-pressed', 'false');
    $(row.id)?.setAttribute('aria-pressed', 'true');
    $('batchCurrent').textContent = '第 ' + row.number + ' 句';
    $('batchFrames').textContent = '原片第 ' + (row.from + 1) + '–' + row.to + ' 帧';
    seek.min = row.from;
    seek.max = row.to - 1;
    seek.value = row.center;
    locate();
  }
  function matching() {
    const query = search.value.trim().toLowerCase();
    return query ? rows.filter((r) => r.cue.text.toLowerCase().includes(query)) : rows;
  }
  function summary() {
    const picked = rows.filter((r) => selected.has(r.number));
    const duration = picked.reduce((total, r) => total + r.duration, 0);
    $('batchTotal').textContent =
      '已选 ' +
      picked.length +
      ' / ' +
      rows.length +
      ' 句 · ' +
      seconds(duration) +
      ' · ' +
      (picked.length ? picked.length * 2 + 1 : 0) +
      ' 个文件';
    save.disabled = !picked.length || !!job;
    $('batchHelp').textContent =
      (burn.checked ? '沿用当前歌词样式。' : '保留原片画面，歌词单独放在 SRT 中。') +
      (pad.value === '0' ? '每句只保留显示歌词的帧。' : '两句间的空白帧由相邻片段分配，不会重复。');
    status(
      picked.length ? '每句一份 MP4 和 SRT，另附片段清单 clips.json。' : '请勾选要导出的句子。',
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
    rows = MovieBatch.plan(model.meta, model.timing, +pad.value);
    focusRow(rows.find((r) => r.number === current));
    showList();
    summary();
  }
  function open(data) {
    if (box.open || !data.timing.ranges.length) return;
    model = data;
    pad.value = '0';
    burn.checked = true;
    search.value = '';
    progress.hidden = true;
    rows = MovieBatch.plan(data.meta, data.timing, 0);
    selected = new Set(rows.map((r) => r.number));
    preview = rows.find((r) => r.from <= data.index && data.index < r.to) ?? rows[0];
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
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onloadeddata = locate;
    video.onseeked = () => {
      // Wait until the decoder has presented the new picture before drawing.
      const target = video;
      requestAnimationFrame(() => {
        if (video === target) paint();
      });
    };
    video.onerror = () => {
      label.textContent = '无法预览，请重新加载视频。';
      art.hidden = true;
      label.hidden = false;
    };
    video.src = data.meta.video.src;
    box.showModal();
    box.scrollTop = list.scrollTop = 0;
    showList();
    focusRow(preview);
    $(preview.id).scrollIntoView({ block: 'nearest' });
    box.scrollTop = 0;
    summary();
  }
  function close() {
    if (job) {
      job.abort();
      status('正在取消导出…');
      return;
    }
    const { onClose } = model;
    video.onloadeddata = video.onseeked = video.onerror = null;
    video.removeAttribute('src');
    video.load();
    list.replaceChildren();
    search.value = '';
    art.width = art.height = 1;
    model = preview = rows = selected = video = null;
    box.close();
    onClose();
  }
  function lock(value) {
    for (const el of box.querySelectorAll('button,select,input'))
      if (el.id !== 'batchClose') el.disabled = value;
    $('batchClose').textContent = value ? '取消导出' : '返回视频';
    if (!value) {
      $('batchAll').disabled = $('batchNone').disabled = !list.childElementCount;
      save.disabled = !selected.size;
    }
  }
  async function download() {
    if (job || !selected.size) return;
    const picked = rows.filter((r) => selected.has(r.number));
    job = new AbortController();
    lock(true);
    progress.value = 0;
    progress.hidden = false;
    status('正在检查原片和音轨…');
    try {
      const blob = await MovieBatch.exportZip({
        ...model,
        rows: picked,
        burn: burn.checked,
        signal: job.signal,
        progress(n, total, part) {
          if (n === null) {
            status('正在校验并打包…');
            return;
          }
          progress.value = n / total;
          status('正在导出 ' + part + ' / ' + picked.length + ' 段 · ' + n + ' / ' + total + ' 帧');
        },
      });
      job.signal.throwIfAborted();
      saveFile(blob, 'TakeKit-lines.zip');
      status('已请求下载 ' + picked.length + ' 段视频、' + picked.length + ' 份字幕和 1 份清单。');
    } catch (e) {
      status(job.signal.aborted ? '已取消导出，未下载残缺文件。' : e.message, !job.signal.aborted);
    } finally {
      job = null;
      lock(false);
      progress.hidden = true;
    }
  }
  save.onclick = download;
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
  seek.oninput = locate;
  search.oninput = showList;
  root.MovieBatchUI = { open };
})(globalThis);
