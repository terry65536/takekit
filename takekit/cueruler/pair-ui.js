(function (root) {
  'use strict';
  const P = CuePair,
    dlg = $('pairDialog'),
    map = $('pairMap'),
    list = $('pairList'),
    text = $('pairText'),
    mode = $('pairMode'),
    offset = $('pairOffset'),
    apply = $('pairApply'),
    download = $('pairDownload'),
    blank = $('pairBlank'),
    message = $('pairMessage');
  let main,
    baseName,
    sideName,
    other,
    plan,
    targetIndex,
    visiblePage = 0,
    serial = 0,
    timer,
    reading = false;
  const manual = new Map(),
    pageLength = 30;
  function status(s, warn = false) {
    message.textContent = s;
    message.classList.toggle('warn', warn);
  }
  function showBlank(s, warn = false) {
    blank.hidden = false;
    blank.classList.toggle('warn', warn);
    blank.firstElementChild.textContent = s;
  }
  function controls() {
    apply.disabled = download.disabled = reading || !plan;
    for (const key of ['pairEarlier', 'pairLater', 'pairAlign', 'pairOffset'])
      $(key).disabled = reading || !other?.timed;
    for (const key of [
      'pairText',
      'pairMode',
      'pairCurrent',
      'pairSample',
      'pairPickBase',
      'pairPickSide',
      'pairOrder',
      'pairReview',
      'pairReset',
    ])
      $(key).disabled = reading;
    $('pairReset').hidden = !manual.size;
  }
  function changeMain(data, name) {
    main = data;
    baseName = name;
    $('pairBaseName').textContent = baseName;
    $('pairBaseName').title = baseName;
    $('pairBaseCount').textContent = main.length + ' 条 · 以此为时间基准';
    manual.clear();
    offset.value = 0;
  }
  function changeSide(raw, name, kind) {
    text.value = raw;
    sideName = name;
    mode.value = kind;
    offset.value = 0;
    manual.clear();
  }
  function drawRows() {
    if (!plan) return;
    blank.hidden = true;
    const filtered = $('pairReview').checked ? plan.rows.filter((row) => row.note) : plan.rows;
    const pages = Math.max(1, Math.ceil(filtered.length / pageLength));
    visiblePage = Math.max(0, Math.min(pages - 1, visiblePage));
    $('pairPages').hidden = pages === 1;
    $('pairPage').textContent = visiblePage + 1 + ' / ' + pages;
    $('pairPrev').disabled = !visiblePage;
    $('pairNext').disabled = visiblePage >= pages - 1;
    list.replaceChildren();
    list.scrollTop = 0;
    if (!filtered.length) showBlank('没有待核对的句子。取消筛选可查看全部字幕。');
    for (const r of filtered.slice(visiblePage * pageLength, (visiblePage + 1) * pageLength)) {
      const card = el('article', 'pairCue' + (r.note ? ' checkCue' : '')),
        stamp = el('div', 'pairStamp'),
        words = el('div', 'pairWords');
      const id =
        r.id === null
          ? 'B · ' + (r.linked[0].index + 1)
          : 'A · ' + String(r.id + 1).padStart(2, '0');
      stamp.append(
        el('b', '', id),
        el('span', '', C.stamp(r.start, 'vtt')),
        el('br', ''),
        el('span', '', C.stamp(r.end, 'vtt')),
      );
      if (r.note) stamp.append(el('br', ''), el('em', '', r.note));
      for (const link of r.linked) {
        const label = 'B' + (link.index + 1) + (link.forced ? ' 手动' : '');
        const node = el(
          other.timed ? 'button' : 'span',
          other.timed ? 'translation link' : 'translation',
        );
        node.append(el('small', '', label), document.createTextNode(link.text));
        if (other.timed) {
          node.title =
            '译文 ' +
            C.stamp(link.start, 'vtt') +
            ' — ' +
            C.stamp(link.end, 'vtt') +
            '，点此修改配对';
          node.onclick = () => {
            if (!reading) showMap(link);
          };
        }
        words.append(node);
      }
      if (r.main) {
        const a = el('div', 'pairOriginal', r.main);
        if ($('pairOrder').value === 'ba') words.append(a);
        else words.prepend(a);
      }
      card.append(stamp, words);
      list.append(card);
    }
  }
  function preview(keepPage = false) {
    clearTimeout(timer);
    plan = null;
    other = null;
    if (!keepPage) visiblePage = 0;
    list.replaceChildren();
    $('pairStats').hidden = $('pairPages').hidden = true;
    $('pairHelp').textContent = '保留主字幕时间。未匹配的译文会单独保留。';
    $('pairSideName').textContent = sideName || (text.value.trim() ? '粘贴的译文' : '等待译文');
    try {
      if (!text.value.trim()) {
        showBlank('准备好两份字幕了吗？\n在左侧导入译文，或点「试用中英示例」。');
        status('写入前不会改动字幕列表。');
        return;
      }
      other = P.read(text.value, mode.value);
      if (!other.timed) offset.value = 0;
      $('pairSideName').textContent =
        (sideName || '译文') +
        ' · ' +
        (other.timed ? other.cues.length + ' 条' : other.lines.length + ' 行');
      plan = P.align(main, other, {
        offset: other.timed ? offset.valueAsNumber : 0,
        reverse: $('pairOrder').value === 'ba',
        manual,
      });
      const stats = $('pairStats');
      stats.hidden = false;
      stats.replaceChildren();
      for (const [label, count] of [
        ['已配对', plan.paired],
        ['缺译文', plan.missing],
        ['译文单列', plan.separate],
        ['待核对', plan.review],
      ]) {
        const item = el('span', label === '待核对' && count ? 'toCheck' : '');
        item.append(el('b', '', count), document.createTextNode(label));
        stats.append(item);
      }
      if (other.timed) {
        const gap = offset.valueAsNumber - P.firstShift(main, other);
        stats.append(
          el(
            'span',
            gap ? 'pairGap shifted' : 'pairGap',
            gap ? '译文首句' + (gap > 0 ? '晚 ' : '早 ') + Math.abs(gap) + ' ms' : '首句已对齐',
          ),
        );
      }
      $('pairHelp').textContent = other.timed
        ? '点蓝色译文可手动配对。主字幕时间不变，未匹配译文单列。'
        : '逐行译文直接使用主字幕时间。空行会跳过。';
      drawRows();
      status(
        '共 ' +
          plan.cues.length +
          ' 条 · ' +
          (plan.review
            ? '请核对 ' + plan.review + ' 条，写入和下载均包含全部内容。'
            : '全部配对。写入后可撤销。') +
          (other.extras ? ' 附加样式与定位不会导出。' : ''),
        !!plan.review,
      );
    } catch (e) {
      showBlank(e.message, true);
      status('请修正后再合并，当前字幕未改动。', true);
    } finally {
      controls();
    }
  }
  function showMap(link) {
    targetIndex = link.index;
    $('pairMapTitle').textContent = '为译文 B' + (link.index + 1) + ' 指定主字幕';
    $('pairQuote').textContent =
      C.stamp(link.start, 'vtt') + ' — ' + C.stamp(link.end, 'vtt') + '\n' + link.text;
    $('pairTarget').max = main.length;
    $('pairTarget').value = link.target + 1;
    updateMatch();
    map.showModal();
    $('pairTarget').focus();
    $('pairTarget').select();
  }
  function updateMatch() {
    const value = $('pairTarget').valueAsNumber;
    const valid = Number.isInteger(value) && value >= 0 && value <= main.length;
    $('pairMapOK').disabled = !valid;
    const c = main[value - 1];
    $('pairMatch').textContent = !valid
      ? '请输入 0 至 ' + main.length + ' 的整数。'
      : value === 0
        ? '保留为单独的译文。'
        : 'A' +
          value +
          '　' +
          C.stamp(c.start, 'vtt') +
          ' — ' +
          C.stamp(c.end, 'vtt') +
          '\n' +
          c.text;
  }
  $('pairTarget').oninput = updateMatch;
  $('pairMapOK').onclick = () => {
    manual.set(targetIndex, $('pairTarget').valueAsNumber - 1);
    map.close();
    preview(true);
  };
  $('pairAuto').onclick = () => {
    manual.delete(targetIndex);
    map.close();
    preview(true);
  };
  $('pairMapBack').onclick = () => map.close();
  $('pairReset').onclick = () => {
    manual.clear();
    preview();
  };
  function open() {
    if (pendingSubtitle || editingSubtitles()) return notify('请等待当前操作完成。');
    player.pause();
    reading = false;
    changeMain(cues, filename);
    changeSide('', '', 'auto');
    $('pairReview').checked = false;
    $('pairOrder').value = 'ab';
    dlg.showModal();
    dlg.scrollTop = 0;
    studioSend('busy', { value: true });
    preview();
  }
  function close() {
    ++serial;
    clearTimeout(timer);
    map.close();
    dlg.close();
    studioSend('busy', { value: false });
    main = other = plan = null;
    text.value = '';
    list.replaceChildren();
    manual.clear();
  }
  async function useFile(file, base) {
    if (reading || !dlg.open || map.open) return;
    const token = ++serial;
    clearTimeout(timer);
    reading = true;
    controls();
    status('正在读取本地文件…');
    try {
      if (file.size > 8 * 1024 * 1024) throw Error('文件不能超过 8 MiB。');
      if (!/\.(srt|vtt|bcc)$/i.test(file.name) && (base || !/\.txt$/i.test(file.name)))
        throw Error(base ? '主字幕请选 SRT、VTT 或 BCC。' : '译文请选 SRT、VTT、BCC 或 TXT。');
      let raw = await file.text();
      if (token !== serial) return;
      if (/\.bcc$/i.test(file.name)) raw = C.serialize(CueDelivery.read(raw).cues);
      const kind = /\.txt$/i.test(file.name) ? 'lines' : 'timed';
      const track = P.read(raw, kind);
      if (base) changeMain(track.cues, file.name);
      else changeSide(raw, file.name, kind);
      $('pairReview').checked = false;
      preview();
    } catch (e) {
      if (token !== serial) return;
      preview();
      status('文件未导入，保留上次预览。' + e.message, true);
    } finally {
      if (token === serial) {
        reading = false;
        controls();
      }
    }
  }
  $('pairOpen').onclick = open;
  $('pairClose').onclick = close;
  dlg.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  $('pairSample').onclick = () => {
    if (
      text.value.trim() &&
      text.value.trim() !== P.example &&
      !confirm('示例将替换合并窗口中的两份输入，原字幕列表会保留。继续吗？')
    )
      return;
    changeMain(P.mainExample, 'night.srt');
    changeSide(P.example, 'night.en.vtt', 'timed');
    $('pairReview').checked = false;
    preview();
  };
  $('pairCurrent').onclick = () => {
    changeMain(cues, filename);
    preview();
  };
  $('pairPickBase').onclick = () => $('pairBaseFile').click();
  $('pairPickSide').onclick = () => $('pairSideFile').click();
  bindFile('pairBaseFile', (f) => useFile(f, true));
  bindFile('pairSideFile', (f) => useFile(f, false));
  text.onpaste = () => {
    if (text.selectionStart === 0 && text.selectionEnd === text.value.length) {
      mode.value = 'auto';
      offset.value = 0;
    }
  };
  text.oninput = () => {
    sideName = '';
    manual.clear();
    plan = other = null;
    controls();
    list.replaceChildren();
    $('pairStats').hidden = $('pairPages').hidden = true;
    showBlank('正在配对…');
    status('正在更新预览…');
    clearTimeout(timer);
    timer = setTimeout(preview, 170);
  };
  mode.onchange = () => {
    manual.clear();
    offset.value = 0;
    preview();
  };
  offset.oninput = () => preview();
  $('pairAlign').onclick = () => {
    try {
      offset.value = P.firstShift(main, other);
      preview();
    } catch (e) {
      status(e.message, true);
    }
  };
  for (const [id, delta] of [
    ['pairEarlier', -100],
    ['pairLater', 100],
  ])
    $(id).onclick = () => {
      offset.value = (Number(offset.value) || 0) + delta;
      preview();
    };
  $('pairOrder').onchange = () => preview(true);
  $('pairReview').onchange = () => {
    visiblePage = 0;
    drawRows();
  };
  $('pairPrev').onclick = () => {
    visiblePage--;
    drawRows();
  };
  $('pairNext').onclick = () => {
    visiblePage++;
    drawRows();
  };
  function name() {
    return (
      baseName
        .replace(/\.[^.]*$/, '')
        .replace(/\.bilingual$/i, '')
        .slice(0, 180) + '.bilingual.srt'
    );
  }
  download.onclick = () => {
    if (!plan || reading) return;
    saveFile(
      new Blob([C.serialize(plan.cues)], { type: 'application/x-subrip;charset=utf-8' }),
      name(),
    );
    status('已请求下载全部 ' + plan.cues.length + ' 条字幕，原列表未改动。');
  };
  apply.onclick = () => {
    if (!plan || reading) return;
    const data = plan.cues,
      next = name();
    $('search').value = '';
    $('only').checked = false;
    page = 0;
    $('shift').value = $('drift').value = 0;
    close();
    commit(data, '已写入 ' + data.length + ' 条字幕，可撤销。', next);
  };
  root.PairUI = {
    drop(files) {
      if (map.open || reading) return;
      if (files.length !== 1)
        return status('在合并窗口一次拖入一份译文。主字幕请点「换一份」。', true);
      useFile(files[0], false);
    },
  };
})(globalThis);
