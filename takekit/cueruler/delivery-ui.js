(function (root) {
  'use strict';
  const D = CueDelivery,
    dlg = $('deliveryDialog'),
    zip = $('dlZip'),
    bcc = $('dlBcc'),
    filter = $('dlFilter'),
    first = $('dlFirst'),
    second = $('dlSecond'),
    rows = $('dlRows'),
    limit = 25;
  let source = '',
    report,
    tracks = [],
    mode = '',
    split = false,
    singleLanguage = 'und',
    topLanguage = 'zho',
    selected = 0,
    offset = 0,
    busy = false,
    serial = 0;
  function say(text, warn = false) {
    $('dlStatus').textContent = text;
    $('dlStatus').classList.toggle('warn', warn);
  }
  function close() {
    serial++;
    dlg.close();
    report = null;
    tracks = [];
    busy = false;
    if (mode !== 'movie') studioSend('busy', { value: false });
  }
  function lock(flag) {
    busy = flag;
    for (const n of dlg.querySelectorAll('button,input,select'))
      if (n.id !== 'dlClose') n.disabled = flag;
    $('dlClose').textContent = flag ? '取消打包' : mode === 'movie' ? '返回回看' : '返回校对';
    if (!flag) {
      $('dlSplit').disabled = !!report?.invalid;
      zip.disabled = !tracks.length || tracks.some((t) => t.report.blocks);
      bcc.disabled = !tracks.length || !!tracks[selected]?.report.blocks;
      pageView();
    }
  }
  function pageView() {
    const t = tracks[selected];
    rows.replaceChildren();
    $('dlPager').hidden = true;
    $('dlStats').textContent = '';
    if (!t) return;
    const { rows: all, blocks, warnings } = t.report;
    const ids = [];
    for (const [i, r] of all.entries()) {
      if (!filter.checked || r.errors.length || r.notes.length) ids.push(i);
    }
    $('dlStats').textContent =
      all.length + ' 条 · ' + blocks + ' 条需修改 · ' + warnings + ' 条提醒';
    $('dlStats').className = blocks || warnings ? 'warn' : 'num';
    const count = Math.max(1, Math.ceil(ids.length / limit));
    offset = Math.max(0, Math.min(count - 1, offset));
    $('dlPager').hidden = count === 1;
    $('dlPage').textContent = offset + 1 + ' / ' + count;
    $('dlPrev').disabled = !offset;
    $('dlNext').disabled = offset + 1 >= count;
    if (!ids.length) rows.append(el('p', 'dlEmpty', '没有待复查的字幕。'));
    for (const i of ids.slice(offset * limit, (offset + 1) * limit)) {
      const r = all[i],
        row = el('div', 'dlRow'),
        body = el('div', 'dlText');
      const stamps = el('span', 'dlTime');
      try {
        stamps.textContent = C.stamp(r.start, 'vtt') + '  →  ' + C.stamp(r.end, 'vtt');
      } catch {
        stamps.textContent = '时间码无效';
      }
      body.append(stamps, el('div', 'dlLine', D.textFor(r, t) || '（空白）'));
      const flags = [...r.errors, ...r.notes];
      if (flags.length) body.append(el('span', 'dlFlag', flags.join(' · ')));
      row.append(el('span', 'dlNumber', String(i + 1).padStart(2, '0')), body);
      if (mode === 'editor') {
        const btn = el('button', 'link', '校对');
        btn.setAttribute('aria-label', '校对第 ' + (i + 1) + ' 条');
        btn.onclick = () => {
          close();
          openEdit(i);
        };
        row.append(btn);
      }
      rows.append(row);
    }
    rows.scrollTop = 0;
  }
  function active(i) {
    selected = i;
    offset = 0;
    [...$('dlTabs').children].forEach((n, j) => n.setAttribute('aria-pressed', String(j === i)));
    lock(false);
    const { blocks, warnings } = tracks[i].report;
    if (blocks)
      say(
        mode === 'editor'
          ? '需修改的字幕不能打包。点「校对」可定位到原句。'
          : '这条轨道有时间或正文问题，请先校对。',
        true,
      );
    else if (warnings) say('请检查提醒项。导出会保留原时间，不会截短或丢弃字幕。', true);
    else say('将导出所有轨道的纯文本与时间。请在投稿前核对语言和显示效果。');
  }
  function refresh() {
    const movie = mode === 'movie';
    $('dlSettings').hidden = movie;
    $('dlDemo').hidden = movie;
    $('dlDemo').textContent = mode === 'demo' ? '回到当前列表' : '试用双语示例';
    $('dlOrigin').textContent = movie
      ? '来自内嵌字幕'
      : mode === 'demo'
        ? '双语示例 · 保留原列表'
        : '来自当前列表 · 全部字幕';
    $('dlSource').textContent = source;
    $('dlOne').setAttribute('aria-pressed', String(!split));
    $('dlSplit').setAttribute('aria-pressed', String(split));
    $('dlFirstTitle').textContent = split ? '第一行' : '字幕语言';
    $('dlSecondBox').hidden = !split;
    $('dlHint').textContent = report?.invalid
      ? '第 ' + report.invalid + ' 条不是两行。拆分需要每条恰好两行。'
      : split
        ? '第一行和第二行分别导出，同时保留完整双语轨。请核对语言顺序。'
        : '保留全部正文和换行。双语字幕可按行拆成三轨。';
    $('dlTabs').replaceChildren();
    $('dlInventory').replaceChildren();
    $('dlCount').textContent = '';
    selected = offset = 0;
    filter.checked = false;
    if (!movie) {
      try {
        tracks = D.splitTracks(report, { split, first: first.value, second: second.value });
      } catch (e) {
        tracks = [];
        lock(false);
        say(e.message, true);
        rows.append(el('p', 'dlEmpty', e.message));
        return;
      }
    }
    for (const [i, t] of tracks.entries()) {
      const b = el('button', '', t.label);
      b.onclick = () => active(i);
      $('dlTabs').append(b);
      const line = el('div', 'dlItem');
      line.append(el('span', 'dlCode', t.lang), el('span', 'dlTrackName', t.label));
      for (const fmt of ['BCC', 'SRT', 'VTT']) line.append(el('span', 'dlFmt', fmt));
      $('dlInventory').append(line);
    }
    $('dlCount').textContent = tracks.length * 3 + ' 份字幕';
    active(0);
  }
  function editor(demo) {
    let data = cues;
    if (demo) {
      const P = CuePair,
        side = P.read(P.example);
      data = P.align(P.mainExample, side, { offset: P.firstShift(P.mainExample, side) }).cues;
    }
    const length =
      !demo && mediaURL && Number.isFinite(player.duration)
        ? Math.round(player.duration * 1000)
        : 0;
    const next = D.analyze(data, { length });
    source = demo ? 'night.bilingual.srt' : filename;
    mode = demo ? 'demo' : 'editor';
    report = next;
    split = demo;
    singleLanguage = 'und';
    topLanguage = 'zho';
    first.value = demo ? topLanguage : singleLanguage;
    second.value = 'eng';
    refresh();
  }
  function open() {
    if (editingSubtitles() || pendingSubtitle) return;
    run(() => {
      player.pause();
      editor(false);
      dlg.showModal();
      studioSend('busy', { value: true });
    });
  }
  function fromMovie(embedded, name) {
    if (!embedded.length || dlg.open) return;
    tracks = D.embedded(embedded, embedded[0].length);
    mode = 'movie';
    source = name;
    report = null;
    refresh();
    dlg.showModal();
  }
  for (const [tag, label] of Object.entries(CueSoft.langNames)) {
    first.add(new Option(label, tag));
    if (tag !== 'und') second.add(new Option(label, tag));
  }
  $('deliveryOpen').onclick = open;
  $('dlDemo').onclick = () => {
    try {
      editor(mode !== 'demo');
    } catch (e) {
      say(e.message, true);
    }
  };
  $('dlClose').onclick = close;
  dlg.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  $('dlOne').onclick = () => {
    if (!split) return;
    topLanguage = first.value;
    split = false;
    first.value = singleLanguage;
    refresh();
  };
  $('dlSplit').onclick = () => {
    if (split) return;
    singleLanguage = first.value;
    split = true;
    first.value = topLanguage;
    refresh();
  };
  first.onchange = second.onchange = refresh;
  $('dlPrev').onclick = () => {
    offset--;
    pageView();
  };
  $('dlNext').onclick = () => {
    offset++;
    pageView();
  };
  filter.onchange = () => {
    offset = 0;
    pageView();
  };
  const prefix = () =>
    source
      .replace(/\.[^.]*$/, '')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 100) || 'subtitles';
  bcc.onclick = () => {
    if (busy || !tracks.length) return;
    try {
      const file = D.make(tracks[selected], 'bcc', selected);
      saveFile(file.blob, prefix() + '.' + file.name);
      say('已校验并请求下载「' + tracks[selected].label + '」BCC。');
    } catch (e) {
      say(e.message, true);
    }
  };
  zip.onclick = async () => {
    if (busy || !tracks.length) return;
    const id = ++serial;
    lock(true);
    try {
      const blob = await D.pack(tracks, async (done, total) => {
        if (id !== serial) throw Error('取消');
        say('正在生成并回读字幕 ' + (done + 1) + ' / ' + total + ' …');
        await new Promise((resolve) => setTimeout(resolve, 16));
        if (id !== serial) throw Error('取消');
      });
      if (id !== serial) return;
      saveFile(blob, prefix() + '.captions.zip');
      say('已回读校验 ' + tracks.length * 3 + ' 份字幕，已请求下载 ZIP。');
    } catch (e) {
      if (id === serial) say('未打包。' + e.message, true);
    } finally {
      if (id === serial) lock(false);
    }
  };
  root.DeliveryUI = { fromMovie };
})(globalThis);
