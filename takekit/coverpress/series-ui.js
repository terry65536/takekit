// The series borrows the editor's bitmap
// without closing or modifying it. Other bitmaps are released after each row.
(function (root) {
  'use strict';
  const S = CoverSeries,
    dlg = $('seriesDialog'),
    zoom = $('seriesInspect'),
    gallery = $('seriesGallery'),
    input = $('seriesInput'),
    format = $('seriesFormat'),
    view = $('seriesView'),
    pack = $('seriesPack'),
    saveSheet = $('seriesSheet'),
    meter = $('seriesProgress'),
    status = $('seriesStatus');
  let original,
    framing,
    pool = new Map(),
    rows = [],
    ready = false,
    busy = false,
    reading = false,
    tracked = false,
    followsEditor = true,
    edited = false;
  let revision = 0,
    importId = 0,
    detailId = 0,
    current = 0,
    abort = null,
    timer;
  const pause = () => new Promise((resolve) => setTimeout(resolve, 0));
  const ratio = () => Number(view.value);
  const selected = () =>
    Array.from($('seriesRatios').querySelectorAll('input:checked'), (b) => Number(b.value));
  const pad = (n) => String(n).padStart(2, '0');
  function info(s, warn = false) {
    status.textContent = s;
    status.classList.toggle('warn', warn);
  }
  function controls() {
    const frozen = busy || reading;
    dlg.querySelectorAll('button,input,select,textarea').forEach((x) => {
      if (x.id !== 'seriesCancel') x.disabled = frozen;
    });
    const total = selected().length * rows.length;
    pack.disabled = frozen || !ready || !total;
    pack.textContent = total && ready ? '打包 ' + total + ' 张 ZIP ↓' : '打包下载 ZIP ↓';
    saveSheet.disabled = frozen || !ready;
    pack.hidden = saveSheet.hidden = busy;
    $('seriesCancel').hidden = meter.hidden = !busy;
    $('seriesClear').hidden = !pool.size;
    $('seriesPool').textContent = pool.size ? '已选 ' + pool.size + ' 张' : '沿用当前配图';
  }
  function summary() {
    controls();
    if (!ready || busy || reading) return;
    const n = selected().length;
    const used = new Set(rows.filter((r) => r.image).map((r) => S.fileKey(r.image))).size;
    info(
      n
        ? rows.length +
            ' 期 × ' +
            n +
            ' 种画幅 · 共 ' +
            n * rows.length +
            ' 张 PNG' +
            (pool.size ? '　匹配 ' + used + ' / ' + pool.size + ' 张配图' : '')
        : '请至少选择一种导出画幅。',
      !n,
    );
  }
  function empty(message) {
    gallery.replaceChildren();
    $('seriesEmpty').hidden = false;
    $('seriesEmpty').firstElementChild.textContent = message;
    ready = false;
    rows = [];
    controls();
    info('请修正清单后再导出。', true);
  }
  async function useImage(row, fn) {
    if (!row.image) return fn(original.image);
    const file = pool.get(S.fileKey(row.image));
    let image;
    try {
      image = await createImageBitmap(file);
    } catch {
      throw Error('第 ' + row.line + ' 行，无法读取配图 ' + row.image + '。');
    }
    try {
      return await fn(image);
    } finally {
      image.close();
    }
  }
  function draw(canvas, row, i, image) {
    CoverPress.draw(canvas, S.options(original, framing, row, i, image));
  }
  function thumb(source) {
    const c = document.createElement('canvas');
    const factor = Math.min(600 / source.width, 640 / source.height);
    c.width = Math.round(source.width * factor);
    c.height = Math.round(source.height * factor);
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(source, 0, 0, c.width, c.height);
    return c;
  }
  function card(canvas, row, index) {
    const button = document.createElement('button'),
      title = document.createElement('strong'),
      number = document.createElement('b');
    number.textContent = pad(index + 1);
    title.append(number, document.createTextNode(row.title.replace(/\n/g, ' ')));
    title.title = row.title;
    button.append(canvas, title);
    button.onclick = () => {
      if (!busy && !reading && ready) inspect(index);
    };
    return button;
  }
  async function preview(token) {
    const source = document.createElement('canvas'),
      i = ratio();
    source.getContext('2d', { willReadFrequently: true });
    try {
      const items = S.parse(input.value, format.value);
      const missing = S.missing(items, pool);
      if (missing.length) {
        const detail = missing
          .slice(0, 6)
          .map((r) => '第 ' + r.line + ' 行 · ' + r.image)
          .join('\n');
        return empty(
          '缺少配图，请点击「选择配图」补齐。\n\n' +
            detail +
            (missing.length > 6 ? '\n另有 ' + (missing.length - 6) + ' 期缺图。' : ''),
        );
      }
      gallery.dataset.portrait = String(i > 1);
      for (const [j, row] of items.entries()) {
        if (token !== revision) return;
        await useImage(row, (image) => {
          if (token !== revision) return;
          draw(source, row, i, image);
          gallery.append(card(thumb(source), row, j));
        });
        if (token !== revision) return;
        info('正在预览 ' + (j + 1) + ' / ' + items.length + ' 期…');
        await pause();
      }
      if (token !== revision) return;
      rows = items;
      ready = true;
      summary();
    } catch (e) {
      if (token === revision) empty(e.message);
    } finally {
      source.width = source.height = 1;
    }
  }
  function rebuild(delay = 0) {
    const token = ++revision;
    clearTimeout(timer);
    ready = false;
    rows = [];
    gallery.replaceChildren();
    gallery.scrollTop = 0;
    $('seriesEmpty').hidden = true;
    controls();
    info('正在整理清单…');
    timer = setTimeout(() => preview(token), delay);
  }
  function replaceText(raw, mode, custom = false) {
    if (
      edited &&
      input.value.trim() &&
      input.value !== raw &&
      !confirm('替换当前系列清单？单张封面保持不变。')
    )
      return false;
    input.value = raw;
    format.value = mode;
    edited = custom;
    followsEditor = false;
    return true;
  }
  async function importFiles(files) {
    if (!dlg.open || zoom.open || busy || reading || !files.length) return;
    if (files.some((f) => /\.takekit$/i.test(f.name))) {
      if (files.length !== 1) return info('请单独拖入一份系列工程。', true);
      return reviewProject(files[0]);
    }
    const token = ++importId;
    const docs = files.filter((f) => /\.(csv|txt|tsv)$/i.test(f.name));
    const images = files.filter((f) => !docs.includes(f));
    reading = true;
    controls();
    try {
      if (docs.length > 1) throw Error('一次只能导入一份清单。');
      const next = S.addFiles(pool, images);
      if (docs.length) {
        const doc = docs[0];
        if (doc.size > 262144) throw Error('请选择不超过 256 KiB 的 UTF-8 清单。');
        const raw = await doc.text();
        if (token !== importId) return;
        const mode = doc.name.split('.').at(-1).toLowerCase();
        const kind = mode === 'txt' ? 'lines' : mode;
        S.parse(raw, kind);
        if (!replaceText(raw, kind, true)) return;
      }
      pool = next;
      if (docs.length) tracked = true;
      rebuild();
    } catch (e) {
      if (token === importId) info('未导入，原清单与配图保留。' + e.message, true);
    } finally {
      if (token === importId) {
        reading = false;
        controls();
      }
    }
  }
  function setRatios(list) {
    $('seriesRatios')
      .querySelectorAll('input')
      .forEach((b) => (b.checked = list.includes(+b.value)));
    summary();
  }
  function open() {
    if (dlg.open) return true;
    if (pendingImage || $('batch').disabled) {
      notify('请等当前图片处理完成。');
      return false;
    }
    original = { ...o };
    framing = crops.map((c) => ({ ...c }));
    if (followsEditor) {
      input.value = o.title.replace(/\n/g, '\\n');
      format.value = 'lines';
    }
    if (!tracked) view.value = o.ratio;
    dlg.showModal();
    studioSend('busy', { value: true });
    rebuild();
    input.focus({ preventScroll: true });
    input.select();
    return true;
  }
  function close() {
    if (busy || reading) return;
    badge();
    ++importId;
    ++revision;
    clearTimeout(timer);
    gallery.replaceChildren();
    rows = [];
    ready = false;
    original = framing = null;
    dlg.close();
    studioSend('busy', { value: false });
  }
  async function inspect(j) {
    if (j < 0 || j >= rows.length) return;
    const token = ++detailId;
    current = j;
    const row = rows[j];
    $('inspectPrev').disabled = j === 0;
    $('inspectNext').disabled = j === rows.length - 1;
    $('inspectTitle').textContent = row.title.replace(/\n/g, ' ');
    $('inspectIndex').textContent =
      pad(j + 1) + ' / ' + pad(rows.length) + '  ·  ' + S.labels[ratio()];
    if (!zoom.open) zoom.showModal();
    try {
      await useImage(row, (image) => {
        if (token === detailId && zoom.open) draw($('inspectArt'), row, ratio(), image);
      });
    } catch (e) {
      if (token === detailId) {
        zoom.close();
        info(e.message, true);
      }
    }
  }
  function saveOverview() {
    if (!ready || busy) return;
    const images = Array.from(gallery.querySelectorAll('canvas'));
    const [w, h] = CoverPress.sizes[ratio()];
    const cols = Math.min(images.length, w > h ? 3 : 4);
    const cell = Math.min(540, Math.round((570 * w) / h)),
      height = Math.round((cell * h) / w);
    const gap = 22,
      canvas = document.createElement('canvas');
    canvas.width = gap + (cell + gap) * cols;
    canvas.height = gap + (height + gap) * Math.ceil(images.length / cols);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#121316';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    images.forEach((img, i) =>
      ctx.drawImage(
        img,
        gap + (i % cols) * (cell + gap),
        gap + Math.floor(i / cols) * (height + gap),
        cell,
        height,
      ),
    );
    const name = 'CoverPress-overview-' + w + 'x' + h + '.png';
    const token = revision;
    canvas.toBlob((blob) => {
      canvas.width = canvas.height = 1;
      if (token !== revision) return;
      if (blob) {
        saveFile(blob, name);
        info('已请求下载当前画幅的总览图。');
      } else info('无法生成总览图，请减少期数。', true);
    });
  }
  async function exportSeries() {
    if (busy || reading || !ready) return;
    const ratios = selected(),
      files = [];
    if (!ratios.length) return summary();
    const total = S.checkPlan(rows, ratios);
    abort = new AbortController();
    const signal = abort.signal;
    busy = true;
    controls();
    meter.max = total;
    meter.value = 0;
    let bytes = 0;
    try {
      info('准备生成 ' + total + ' 张封面…');
      for (const [j, row] of rows.entries()) {
        const folder = S.folder(row, j);
        signal.throwIfAborted();
        await useImage(row, async (image) => {
          for (const i of ratios) {
            signal.throwIfAborted();
            const file = await renderPNG(i, S.options(original, framing, row, i, image));
            signal.throwIfAborted();
            bytes += file.blob.size;
            if (bytes > S.byteLimit) throw Error('图片合计超过 256 MiB，请分批导出。');
            files.push({ name: folder + '/' + file.name, blob: file.blob });
            meter.value = files.length;
            info(
              '已生成 ' +
                files.length +
                ' / ' +
                total +
                ' 张 · 第 ' +
                (j + 1) +
                ' 期 · ' +
                S.labels[i],
            );
            await pause();
          }
        });
      }
      signal.throwIfAborted();
      info('正在打包 ' + files.length + ' 张封面…');
      const bundle = await CoverArchive.zip(files);
      signal.throwIfAborted();
      saveFile(bundle, 'CoverPress-' + rows.length + 'x' + ratios.length + '.zip');
      info(
        '已请求下载 ' +
          rows.length +
          ' 期、' +
          total +
          ' 张封面 · ' +
          (bundle.size / 1048576).toFixed(1) +
          ' MiB',
      );
    } catch (e) {
      info(
        signal.aborted ? '已取消，未下载不完整的压缩包。' : '打包失败。' + e.message,
        !signal.aborted,
      );
    } finally {
      busy = false;
      abort = null;
      controls();
    }
  }
  function cancel() {
    abort?.abort();
    info('正在取消…');
  }
  function badge() {
    let hint = '';
    if (tracked) {
      try {
        hint = ' · ' + S.parse(input.value, format.value).length + ' 期';
      } catch {
        hint = ' · 待修正';
      }
    }
    $('seriesOpen').textContent = '系列封面' + hint;
  }
  function snapshot() {
    const raw = followsEditor ? o.title.replace(/\n/g, '\\n') : input.value;
    return S.snapshot(raw, format.value, ratio(), selected(), pool);
  }
  function collect() {
    if (!tracked) return {};
    try {
      const series = snapshot();
      TakeProject.describeSeries(series);
      return { series };
    } catch (e) {
      return { seriesError: e.message };
    }
  }
  function restore(series) {
    tracked = edited = true;
    followsEditor = false;
    input.value = series.text;
    format.value = series.format;
    view.value = series.preview;
    pool = S.addFiles(new Map(), series.files);
    setRatios(series.ratios);
    badge();
    if (dlg.open) {
      original = { ...o };
      framing = crops.map((c) => ({ ...c }));
      rebuild();
    }
  }
  const documentPicker = $('seriesProjectFile');
  let docName = '';
  async function reviewProject(file) {
    if (busy || reading || !dlg.open || zoom.open) return;
    reading = true;
    controls();
    try {
      const result = await SeriesDocument.review(file, docName, () => ({
        ...coverSnapshot(),
        series: snapshot(),
      }));
      if (!result) return;
      docName = result;
      if (!file) {
        tracked = true;
        info('已请求下载「' + result + '.takekit」，请确认下载完成。');
      }
    } finally {
      reading = false;
      controls();
    }
  }
  $('seriesSave').onclick = () => reviewProject();
  $('seriesLoad').onclick = () => documentPicker.click();
  documentPicker.onchange = () => {
    const file = documentPicker.files[0];
    documentPicker.value = '';
    if (file) reviewProject(file);
  };
  for (const [i, name] of S.labels.entries()) {
    view.add(new Option(name, String(i)));
    const label = document.createElement('label'),
      check = document.createElement('input'),
      caption = document.createElement('span');
    check.type = 'checkbox';
    check.value = i;
    check.checked = true;
    check.onchange = () => {
      tracked = true;
      summary();
    };
    caption.append(document.createElement('i'), document.createTextNode(name));
    label.append(check, caption);
    $('seriesRatios').append(label);
  }
  $('seriesOpen').onclick = open;
  $('seriesClose').onclick = close;
  dlg.oncancel = (e) => {
    e.preventDefault();
    if (busy) cancel();
    else close();
  };
  input.oninput = () => {
    tracked = true;
    followsEditor = false;
    edited = true;
    rebuild(170);
  };
  input.onpaste = (e) => {
    if (
      input.selectionStart === 0 &&
      input.selectionEnd === input.value.length &&
      e.clipboardData?.getData('text/plain')
    )
      format.value = 'auto';
  };
  format.onchange = () => {
    tracked = true;
    followsEditor = false;
    rebuild();
  };
  view.onchange = () => {
    tracked = true;
    rebuild();
  };
  $('seriesSample').onclick = () => {
    if (replaceText(S.sample, 'csv')) {
      tracked = true;
      rebuild();
    }
  };
  $('seriesCurrent').onclick = () => {
    if (replaceText(original.title.replace(/\n/g, '\\n'), 'lines')) {
      followsEditor = true;
      tracked = true;
      rebuild();
    }
  };
  $('seriesTemplate').onclick = () =>
    saveFile(
      new Blob(['\uFEFF', S.sample.replace(/\n/g, '\r\n') + '\r\n'], {
        type: 'text/csv;charset=utf-8',
      }),
      'CoverPress-template.csv',
    );
  $('seriesVideo').onclick = () => {
    tracked = true;
    setRatios([0, 3, 4]);
  };
  $('seriesAll').onclick = () => {
    tracked = true;
    setRatios([0, 1, 2, 3, 4]);
  };
  $('seriesPick').onclick = () => $('seriesTable').click();
  $('seriesAdd').onclick = () => $('seriesImages').click();
  for (const key of ['seriesTable', 'seriesImages'])
    $(key).onchange = () => {
      const files = Array.from($(key).files);
      $(key).value = '';
      importFiles(files);
    };
  $('seriesClear').onclick = () => {
    pool = new Map();
    rebuild();
  };
  $('seriesSheet').onclick = saveOverview;
  pack.onclick = exportSeries;
  $('seriesCancel').onclick = cancel;
  $('inspectPrev').onclick = () => inspect(current - 1);
  $('inspectNext').onclick = () => inspect(current + 1);
  $('inspectClose').onclick = () => zoom.close();
  zoom.onclose = () => {
    ++detailId;
    $('inspectArt').width = $('inspectArt').height = 1;
  };
  zoom.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      inspect(current + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  };
  root.SeriesUI = {
    collect,
    restore,
    drop(files) {
      if (open()) importFiles(files);
    },
  };
})(globalThis);
