(function (root) {
  'use strict';
  const box = $('movieReview'),
    name = $('movieName'),
    ok = $('movieConfirm'),
    cancel = $('movieCancel'),
    details = $('movieDetails'),
    message = $('movieMessage');
  const baseSave=$('baseSave'), keep=$('baseKeep');
  let working = false;
  function lock(busy) {
    working = ok.disabled = cancel.disabled = name.disabled = keep.disabled = busy;
  }
  function say(text, warn = false) {
    message.classList.toggle('songWarn', warn);
    message.textContent = text;
  }
  function close() {
    if (working) return;
    box.close();
    ok.onclick = keep.onchange = null;
    baseSave.hidden=true;
    studioSend('busy', { value: $('lyricBox').open });
  }
  function error(e) {
    lock(false);
    say(e.message + ' 当前编辑已保留。', true);
    ok.hidden = true;
    ok.onclick = null;
    cancel.textContent = '返回';
    cancel.focus();
  }
  function describe({ file, state: { movie: m, batch } }) {
    const time = CueRuler.stamp(Math.round(m.stamp / 1000))
      .replace(',', '.')
      .replace(/^00:/, '');
    const range = m.first === m.last ? m.first + 1 : m.first + 1 + '–' + (m.last + 1);
    $('movieAt').textContent =
      (batch ? '主视频 · ' : '') + time + '　·　第 ' + (m.frame + 1) + ' / ' + m.frames + ' 帧';
    const info = $('movieBatchInfo');
    info.hidden = !batch;
    info.textContent = batch
      ? '批量预览 · 第 ' +
        batch.focus +
        ' 句 · 原片第 ' +
        (batch.cursor + 1) +
        ' 帧\n已选 ' +
        batch.rows.filter((r) => r.selected).length +
        ' / ' +
        batch.rows.length +
        ' 句 · ' +
        (batch.pad ? '留白 ' + batch.pad + ' 帧' : '不留白') +
        ' · ' +
        (batch.covers ? CoverSeries.labels[batch.ratio] + ' 封面' : '不导出封面') +
        (batch.output
          ? '\n短片画幅 ' +
            (batch.output.aspect === 'source'
              ? '原片'
              : batch.output.aspect + ' · ' +
                (batch.output.mode === 'fit' ? '全画面＋柔焦' : '裁切铺满'))
          : '') +
        (batch.rows.some((r) => r.motion)
          ? ' · ' + batch.rows.reduce((n, r) => n + (r.motion?.keys.length ?? 0), 0) + ' 个取景关键帧'
          : '') +
        (batch.rows.some(r => r.motion?.estimates)
          ? ' · ' + batch.rows.reduce((n,r) => n + (r.motion?.estimates?.length ?? 0), 0) + ' 段估算'
          : '')
      : '';
    if(batch?.baselines) info.textContent+='\n已保留 '+batch.baselines.length+' 句调整前取景 · 格式 11';
    $('movieLook').textContent =
      '第 ' +
      range +
      ' 句 · ' +
      { sweep: '扫色', step: '逐词', line: '整句' }[m.effect] +
      ' · ' +
      m.size +
      '% · 垂直 ' +
      m.y +
      '%' +
      (m.plate ? ' · 深底' : '');
    $('movieMedia').textContent =
      (m.trim ? '截取第 ' + (m.trim.from + 1) + '–' + m.trim.to + ' 帧 · ' : '') +
      file.name +
      ' · ' +
      (file.size / 1048576).toFixed(2) +
      ' MiB';
  }
  async function review(file) {
    const mixing = $('mixBox').open;
    const savingBatch = !file && $('batchBox').open;
    if (
      box.open ||
      recording ||
      $('exportBox').open ||
      ($('lyricBox').open && !mixing) ||
      (savingBatch ? MovieBatchUI.busy() : MovieLyrics.blocked())
    )
      return;
    MovieLyrics.pause();
    audio.pause();
    $('movieTitle').textContent = file ? '打开视频工程' : '保存视频工程';
    baseSave.hidden=true;
    keep.checked=false;
    keep.onchange=null;
    details.hidden = ok.hidden = true;
    cancel.textContent = '取消';
    lock(true);
    say(file ? '正在核对工程与原片…' : '正在整理视频和歌词…');
    studioSend('busy', { value: true });
    box.showModal();
    try {
      const doc = file ? await TakeProject.unpack(file, { movieOnly: true }) : null;
      const tool = doc ? doc.tools[0] : MovieLyrics.snapshot();
      const batch = tool.state.batch;
      if (batch) $('movieTitle').textContent = file ? '打开批量工程' : '保存批量工程';
      name.value =
        doc?.name ??
        tool.name ??
        tool.file.name.replace(/\.[^.]*$/, '').slice(0, 55) + ' · 歌词视频';
      if (!file) TakeProject.prepare(name.value, 0, [tool, null, null]);
      name.readOnly = !!file;
      describe(tool);
      if(savingBatch){
        const {refs,retain}=MovieBatchUI.baselines();
        if(refs.length){
          baseSave.hidden=false;
          keep.checked=retain;
          keep.onchange=()=>{
            $('baseExplain').textContent=keep.checked
              ? '含 '+refs.length+' 句旧取景，重开可继续对照。格式 11 需要 TakeKit 1.30 或更新版。只增加取景参数，不复制视频。'
              : '本次只保存当前取景，兼容 TakeKit 1.29。勾选后重开仍能生成前后对照页。';
            if(keep.checked) batch.baselines=refs;
            else delete batch.baselines;
          };
          keep.onchange();
        }
      }
      say(
        file
          ? mixing
            ? '将替换当前视频和未保存的歌词草稿。确定继续吗？'
            : batch
              ? '将恢复批量窗口和各句的选帧、文案与勾选。保留已应用的歌词及声景音频。'
              : '将打开视频和歌词草稿，保留已应用的歌词及声景音频。'
          : batch
            ? '包含整段原片、原声、完整歌词和全部封面修改，未勾选的句子也会保留。搜索词不保存。只分享成品请用「下载 ZIP」。'
            : '包含原片全长、原声和完整歌词，未选中的句子也会保留。其他工具和另配的音频不会打包。分享前请检查素材。',
        !!file && mixing,
      );
      ok.textContent = file ? '确认打开' : '下载 .takekit';
      details.hidden = ok.hidden = false;
      lock(false);
      if (file) cancel.focus();
      else {
        name.focus();
        name.select();
      }
      ok.onclick = async () => {
        if (working) return;
        const title = name.value.trim();
        if (!title) {
          say('请填写工程名称。', true);
          name.focus();
          return;
        }
        lock(true);
        try {
          if (file) {
            say('正在解码并定位到保存的画面…');
            await MovieLyrics.restore({ ...tool, name: title });
          } else {
            say('正在打包原片和歌词…');
            const data = await TakeProject.pack(title, 0, [tool, null, null]);
            MovieLyrics.rename(title);
            saveFile(data, title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_') + '.takekit');
          }
          lock(false);
          close();
          if (savingBatch) MovieBatchUI.saved(!!batch.baselines);
          else if (!file) $('mixStatus').textContent = '已请求下载工程，请确认保存完成后再关闭。';
        } catch (e) {
          error(e);
        }
      };
    } catch (e) {
      error(e);
    }
  }
  cancel.onclick = close;
  box.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  name.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing && !name.readOnly && !ok.hidden) ok.click();
  };
  $('mixLaunch').onclick = $('mixOpen').onclick = () => $('movieProjectFile').click();
  bindFile('movieProjectFile', review);
  const save = () => {
    if ($('mixBox').open) review();
  };
  $('mixSaveProject').onclick = save;
  root.MovieProject = { review, save };
})(globalThis);
