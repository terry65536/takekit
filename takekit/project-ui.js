// Project operations are initiated only by the local studio toolbar.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const dialog = $('projectDialog'),
    confirm = $('confirmProject'),
    cancel = $('cancelProject'),
    input = $('projectName'),
    summary = $('summary'),
    picker = $('projectFile');
  const colors = ['#ffac76', '#82e6c2', '#ffda54'];
  let serial = 0,
    name = '',
    working = false;
  function call(slot, kind, payload) {
    const id = ++serial;
    return new Promise((resolve, reject) => {
      function finish({ error, result }) {
        clearTimeout(timer);
        slot.pending.delete(id);
        if (error) reject(Error(error));
        else resolve(result);
      }
      const timer = setTimeout(
        () => finish({ error: '工具响应超时，请确认素材可正常打开。' }),
        payload?.series || payload?.state?.movie ? 120000 : 30000,
      );
      slot.pending.set(id, finish);
      try {
        post(slot, { kind, id, payload });
      } catch (e) {
        finish({ error: e.message });
      }
    });
  }
  function discard(group) {
    group.forEach((slot) => {
      slot.pending.forEach((finish) => finish({ error: '操作已结束。' }));
      slot.port?.close();
      slot.frame.remove();
    });
  }
  async function restore(doc) {
    if (doc.tools[0]?.state.movie) {
      await call(assure(0), 'restore', { ...doc.tools[0], name: doc.name });
      projectLock = false;
      show(0);
      return;
    }
    // Hydrate a separate set of frames. Never partially apply a failed load.
    const staged = [];
    try {
      await Promise.all(
        doc.tools.map((tool, i) => tool && call(assure(i, staged), 'restore', tool)),
      );
    } catch (e) {
      discard(staged);
      throw e;
    }
    discard(slots);
    slots = staged;
    buttons.forEach((b, i) => {
      b.removeAttribute('aria-controls');
      if (slots[i]) {
        slots[i].frame.id = 'tool-' + i;
        b.setAttribute('aria-controls', 'tool-' + i);
      }
    });
    current = -1;
    projectLock = false;
    show(doc.active);
  }
  function canStart() {
    if (projectLock) return false;
    if (slots.some((s) => s.busy)) {
      info('请先结束录制或导出，关闭编辑与预览窗口。');
      return false;
    }
    return true;
  }
  function busy(message) {
    working = true;
    $('includeSeries').disabled = true;
    confirm.disabled = cancel.disabled = input.disabled = true;
    summary.textContent = message;
    summary.className = '';
  }
  function close() {
    dialog.close();
    confirm.onclick = null;
    projectLock = working = false;
  }
  function failure(e) {
    working = false;
    summary.className = 'warning';
    summary.textContent = (e.message || '操作失败。') + ' 当前工作台已保留。';
    confirm.hidden = true;
    confirm.onclick = null;
    cancel.disabled = false;
    cancel.textContent = '返回工作台';
    cancel.focus();
  }
  function describe(tools) {
    $('contents').replaceChildren();
    tools.forEach((tool, i) => {
      if (!tool) return;
      const li = document.createElement('li'),
        label = document.createElement('b'),
        detail = document.createElement('span'),
        size = document.createElement('em');
      label.style.color = colors[i];
      label.textContent = ['声景', '字幕尺', '封面台'][i];
      const s = tool.state;
      if (s.batch)
        detail.textContent =
          '批量工程 · 已选 ' +
          s.batch.rows.filter((r) => r.selected).length +
          ' / ' +
          s.batch.rows.length +
          ' 句 · 预览第 ' +
          (s.batch.cursor + 1) +
            ' 帧' + (s.batch.baselines ? ' · 保留 '+s.batch.baselines.length+' 句旧取景' : '');
      else if (s.movie)
        detail.textContent =
          (s.movie.trim
            ? '视频选段 · ' + (s.movie.trim.to - s.movie.trim.from) + ' 帧 · '
            : '视频工程 · 第 ' + (s.movie.frame + 1) + ' 帧 · ') + tool.file.name;
      else if (i === 1)
        detail.textContent = s.cues.length + ' 条字幕' + (tool.file ? ' · ' + tool.file.name : '');
      else
        detail.textContent =
          (i === 0 && s.lyrics ? '含歌词 · ' : '') +
          (i === 0 && s.aspect ? s.aspect + ' · ' : '') +
          (tool.file?.name || '文案与配色');
      detail.title = detail.textContent;
      size.textContent = tool.file
        ? tool.file.size < 104858
          ? Math.ceil(tool.file.size / 1024) + ' KiB'
          : (tool.file.size / 1048576).toFixed(1) + ' MiB'
        : '仅文字';
      li.append(label, detail, size);
      $('contents').append(li);
    });
  }
  function seriesReview(tool, loading) {
    const box = $('includeSeries'),
      hint = $('seriesHint');
    if (tool?.seriesError) {
      hint.textContent =
        '本次不会保存系列封面。' + tool.seriesError + ' 可取消保存并返回封面台修正。';
      return;
    }
    if (!tool?.series) return;
    const { count, bytes, missing } = TakeProject.describeSeries(tool.series);
    const label =
      '系列封面 · ' +
      count +
      ' 期 · ' +
      tool.series.files.length +
      ' 张配图 · ' +
      (bytes / 1048576).toFixed(1) +
      ' MiB';
    $('seriesChoice').hidden = false;
    $('seriesDescription').textContent = (loading ? '' : '包含') + label;
    box.checked = true;
    box.hidden = box.disabled = !!loading;
    const refresh = () => {
      hint.textContent = !box.checked
        ? '本次仅保存单张封面和其他工具内容，系列清单及配图会被排除。'
        : (missing ? '还缺 ' + missing + ' 张系列配图，打开后可继续补图。' : '') +
          (loading ? '在封面台点「系列封面」继续编辑。' : '只收录清单引用的系列配图原件。');
    };
    box.onchange = refresh;
    refresh();
  }
  async function review(file) {
    if (!canStart()) return;
    projectLock = true;
    info('');
    send(current, { kind: 'pause' });
    $('projectTitle').textContent = file ? '打开本地工程' : '保存本地工程';
    $('seriesChoice').hidden = true;
    $('includeSeries').checked = true;
    $('includeSeries').onchange = null;
    $('seriesHint').textContent = '';
    $('contents').replaceChildren();
    $('nameLabel').hidden = confirm.hidden = true;
    cancel.textContent = '取消';
    busy(file ? '正在校验工程和素材…' : '正在整理已打开的工具…');
    dialog.showModal();
    try {
      const doc = file
        ? await TakeProject.unpack(file)
        : {
            active: current,
            tools: await Promise.all(
              slugs.map((_, i) => (slots[i] ? call(slots[i], 'collect') : null)),
            ),
          };
      input.value = file ? doc.name : name || doc.tools[0]?.state.title.trim() || '我的工程';
      if (!file) TakeProject.prepare(input.value, doc.active, doc.tools);
      input.readOnly = !!file;
      $('nameLabel').hidden = confirm.hidden = false;
      describe(doc.tools);
      seriesReview(doc.tools[2], !!file);
      summary.className = file ? 'warning' : '';
      const movie = doc.tools[0]?.state.movie;
      summary.textContent = doc.tools[0]?.state.batch
        ? '将恢复批量窗口、各句选帧和封面文案。工程包含完整原片与歌词。'
        : movie
          ? '将打开歌词视频草稿，保留工作台的音频、已应用歌词、字幕和封面。'
          : file
            ? '打开后会替换当前工作台的内容，未保存的编辑会丢失。若要先保存，请点取消。'
            : '工程包含上方素材原件和已应用的编辑，仅下载到本机。分享前请检查文件名和私人内容。';
      confirm.textContent = file ? '确认打开' : '下载 .takekit';
      confirm.disabled = cancel.disabled = input.disabled = working = false;
      confirm.onclick = async () => {
        if (working) return;
        const next = input.value.trim();
        if (!next) {
          summary.textContent = '请先填写工程名称。';
          input.focus();
          return;
        }
        try {
          if (file) {
            busy('正在加载素材，成功后将切换到新工程…');
            await restore(doc);
          } else {
            busy('正在打包原始素材…');
            const tools = doc.tools.slice();
            if (tools[2]?.series) {
              if ($('includeSeries').checked) await TakeProject.checkImages(tools[2].series.files);
              else tools[2] = { state: tools[2].state, file: tools[2].file };
            }
            const zip = await TakeProject.pack(next, doc.active, tools);
            const url = URL.createObjectURL(zip);
            const a = document.createElement('a');
            a.href = url;
            a.download = next.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_') + '.takekit';
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
          }
          if (!movie) {
            name = next;
            document.title = next + ' · TakeKit';
          }
          close();
          info(file ? '工程已打开 · ' + next : '已请求下载工程，请确认下载完成后再关闭。');
        } catch (e) {
          failure(e);
        }
      };
      if (file) cancel.focus();
      else {
        input.focus();
        input.select();
      }
    } catch (e) {
      failure(e);
    }
  }
  cancel.onclick = close;
  dialog.oncancel = (e) => {
    e.preventDefault();
    if (!working) close();
  };
  $('saveProject').onclick = () => {
    if (!projectLock && current === 0 && slots[0]?.movieEditor) send(0, { kind: 'movieSave' });
    else review();
  };
  $('openProject').onclick = () => {
    if (canStart()) picker.click();
  };
  picker.onchange = () => {
    const file = picker.files[0];
    picker.value = '';
    if (file) review(file);
  };
})();
