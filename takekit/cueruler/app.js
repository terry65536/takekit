'use strict';
const C = CueRuler,
  sample = [
    [800, 3500, '如果音乐能变成一幅画，'],
    [3000, 5800, '你会给它选什么颜色？'],
    [6100, 9200, '低音落下，太阳沉进了海里。'],
    [9000, 12000, '远处的山也染上了橘红色。'],
    [12200, 11900, '天黑了。'],
    [14800, 17500, '一艘小船正驶向对岸。'],
  ].map(([start, end, text]) => ({ start, end, text }));
let cues = [],
  filename = '',
  historyStack = [],
  future = [],
  page = 0,
  editing = 0,
  request = 0;
const pageSize = 40;
document.querySelector('main').prepend($('status'));
function setData(data, name) {
  filename = name;
  cues = data;
  page = 0;
  historyStack = [];
  future = [];
  $('search').value = '';
  $('only').checked = false;
  $('shift').value = $('drift').value = 0;
  notify('');
  render();
}
function commit(next, msg, name = filename) {
  if (
    name === filename &&
    next.length === cues.length &&
    next.every(
      (c, i) => c.start === cues[i].start && c.end === cues[i].end && c.text === cues[i].text,
    )
  ) {
    render();
    return notify('没有需要改动的内容。');
  }
  future = [];
  historyStack.push({ cues, filename });
  if (historyStack.length > 20) historyStack.shift();
  filename = name;
  cues = next;
  notify(msg);
  render();
}
function el(tag, cl, content) {
  const node = document.createElement(tag);
  node.className = cl;
  if (content !== undefined) node.textContent = content;
  return node;
}
function render() {
  $('undo').disabled = !historyStack.length;
  $('redo').disabled = !future.length;
  const query = $('search').value.trim().toLocaleLowerCase();
  segments = C.buildIndex(cues);
  highlighted = new Set();
  $('subtitle').textContent = '—';
  $('filename').textContent = filename;
  const flags = C.inspect(cues, +$('rate').value);
  const length = cues.reduce((n, c) => Math.max(n, c.start, c.end), 1);
  $('total').textContent = cues.length;
  $('alerts').textContent = flags.filter((x) => x.length).length;
  $('duration').textContent = C.stamp(length).split(',')[0];
  timelineLength = Math.max(
    length,
    Number.isFinite(player.duration) ? Math.ceil(player.duration * 1000) : 0,
  );
  const g = $('line').getContext('2d');
  g.fillStyle = '#101215';
  g.fillRect(0, 0, 1600, 78);
  for (let x = 0; x < 1600; x += 32) {
    g.fillStyle = '#464953';
    g.fillRect(x, 0, 2, x % 160 ? 6 : 13);
  }
  const filtered = [];
  cues.forEach((c, i) => {
    const problem = flags[i].length > 0;
    const left = (c.start * 1592) / timelineLength;
    g.fillStyle = problem ? '#ffac76' : '#82e6c2';
    g.fillRect(
      4 + left,
      17 + (i % 2) * 24,
      Math.max(4, ((c.end - c.start) * 1592) / timelineLength - 2),
      21,
    );
    if ((!$('only').checked || problem) && (!query || c.text.toLocaleLowerCase().includes(query)))
      filtered.push(i);
  });
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  page = Math.max(0, Math.min(page, pages - 1));
  $('prev').disabled = page === 0;
  $('next').disabled = page === pages - 1;
  $('count').textContent = page + 1 + ' / ' + pages + ' 页';
  document.querySelector('.paging').hidden = pages === 1;
  const list = $('list');
  list.replaceChildren();
  if (!filtered.length)
    list.append(el('div', 'bar ok', query ? '没有匹配的字幕。' : '当前没有需要检查的字幕。'));
  for (const i of filtered.slice(page * pageSize, (page + 1) * pageSize)) {
    const c = cues[i],
      row = el('div', 'entry'),
      timing = el(mediaURL ? 'button' : 'div', mediaURL ? 'timing linked' : 'timing'),
      check = el('div', 'check'),
      marks = el('div', '');
    row.dataset.index = i;
    if (mediaURL) {
      timing.onclick = () => seek(c.start);
      timing.setAttribute('aria-label', '跳转到第 ' + (i + 1) + ' 条');
    }
    timing.append(el('span', '', C.stamp(c.start)), el('br', ''), el('span', '', C.stamp(c.end)));
    for (const f of flags[i]) marks.append(el('span', 'issue', f));
    if (!flags[i].length) marks.append(el('span', 'ok', '✓ 正常'));
    const btn = el('button', 'link', '编辑');
    btn.onclick = () => openEdit(i);
    btn.setAttribute('aria-label', '编辑第 ' + (i + 1) + ' 条');
    check.append(marks, btn);
    row.append(
      el('span', 'num', String(i + 1).padStart(2, '0')),
      timing,
      el('div', 'caption', c.text),
      check,
    );
    list.append(row);
  }
  syncPlayer();
}
function openEdit(i) {
  editing = i;
  $('marks').hidden = !mediaURL || !Number.isFinite(player.duration);
  if (mediaURL) player.pause();
  const c = cues[i];
  $('heading').textContent = '编辑第 ' + (i + 1) + ' 条';
  $('invalid').textContent = '';
  $('start').value = C.stamp(c.start);
  $('end').value = C.stamp(c.end);
  $('text').value = c.text;
  $('dialog').showModal();
  studioSend('busy', { value: true });
}
$('dialog').addEventListener('close', () => studioSend('busy', { value: false }));
$('close').onclick = () => $('dialog').close();
$('edit').onsubmit = (e) => {
  e.preventDefault();
  try {
    const start = C.parseTime($('start').value),
      end = C.parseTime($('end').value),
      text = C.cleanText($('text').value);
    if (end <= start) throw Error('结束时间必须晚于开始时间。');
    const next = cues.slice();
    next[editing] = { start, end, text };
    commit(next, '已更新第 ' + (editing + 1) + ' 条。');
    $('dialog').close();
  } catch (err) {
    $('invalid').textContent = err.message;
  }
};
function run(action) {
  try {
    action();
  } catch (e) {
    notify(e.message);
  }
}
$('prev').onclick = () => {
  page--;
  render();
};
$('next').onclick = () => {
  page++;
  render();
};
$('only').onchange = () => {
  page = 0;
  render();
};
$('rate').oninput = () => {
  $('rateText').textContent = $('rate').value + ' 字 / 秒';
  render();
};
$('earlier').onclick = () => {
  $('shift').value = Number($('shift').value) - 500;
};
$('later').onclick = () => {
  $('shift').value = Number($('shift').value) + 500;
};
$('apply').onclick = () =>
  run(() => {
    const next = C.adjust(cues, $('shift').valueAsNumber, $('drift').valueAsNumber);
    commit(next, '时间已更新，可撤销。');
    $('shift').value = $('drift').value = 0;
  });
$('repair').onclick = () =>
  run(() => commit(C.repair(cues), '已整理时间轴。请复查过短或语速过快的字幕。'));
$('undo').onclick = () => {
  if (historyStack.length) {
    future.push({ cues, filename });
    ({ cues, filename } = historyStack.pop());
    notify('已撤销上一次修改。');
    render();
  }
};
let pendingSubtitle = 0;
function editingSubtitles() {
  return (
    $('dialog').open ||
    $('burnDialog').open ||
    $('draftDialog').open ||
    $('pairDialog').open ||
    $('softDialog').open ||
    $('deliveryDialog').open
  );
}
async function read(file, pairedMedia) {
  if (editingSubtitles()) return;
  if (/\.txt$/i.test(file.name)) return CueDraft.open(file, pairedMedia);
  const id = ++request;
  pendingSubtitle = id;
  try {
    if (file.size > 8 * 1024 * 1024) throw Error('请选择小于 8 MiB 的 UTF-8 字幕文件。');
    const raw = await file.text();
    if (id !== request || editingSubtitles()) return;
    const bcc = /\.bcc$/i.test(file.name);
    const { cues: data, extras } = bcc ? CueDelivery.read(raw) : C.parse(raw);
    if (historyStack.length && !confirm('导入会替换当前修改，继续吗？')) return;
    if (pairedMedia) preview(pairedMedia);
    setData(data, file.name);
    if (bcc) notify('已读取 BCC，时间按毫秒取整。保留正文和时间，样式与位置请参照原文件。');
    else if (extras) notify('检测到附加信息。导出只会保留时间和正文，请保留原文件。');
  } catch (e) {
    notify('未导入，当前字幕未更改。' + e.message);
  } finally {
    if (pendingSubtitle === id) pendingSubtitle = 0;
  }
}
$('import').onclick = () => $('file').click();
function lyricFile() {
  if (editingSubtitles() || pendingSubtitle) throw Error('请先完成导入或编辑。');
  const raw = SoundLyrics.serialize(cues.map((c) => ({ ...c, text: C.plain(c.text) })));
  return new Blob([raw], { type: 'text/plain' });
}
$('lrcSave').onclick = () =>
  run(() => {
    saveFile(lyricFile(), filename.replace(/\.[^.]+$/, '') + '.lrc');
    notify('已请求下载 LRC，保留每句的起止时间。');
  });
$('lrcSend').onclick = () =>
  run(() => {
    studioSend('lyrics', { blob: lyricFile() });
  });
bindFile('file', read);
acceptDrop(onDrop);
for (const fmt of ['srt', 'vtt'])
  $(fmt).onclick = () =>
    run(() => {
      const raw = C.serialize(cues, fmt);
      saveFile(
        new Blob([raw], {
          type: fmt === 'srt' ? 'application/x-subrip;charset=utf-8' : 'text/vtt;charset=utf-8',
        }),
        filename.replace(/\.[^.]*$/, '') + '.fixed.' + fmt,
      );
      notify('已请求下载 ' + fmt.toUpperCase() + '，共 ' + cues.length + ' 条。');
    });
$('sample').onclick = () => {
  if (historyStack.length && !confirm('恢复示例会替换当前修改，继续吗？')) return;
  request++;
  setData(sample, '夜航 · 示例.srt');
};
const player = $('player');
let mediaURL = null,
  mediaFile = null,
  timelineLength = 1,
  segments = [],
  highlighted = new Set();
function detach() {
  player.pause();
  player.removeAttribute('src');
  player.load();
  if (mediaURL) URL.revokeObjectURL(mediaURL);
  mediaURL = null;
  mediaFile = null;
  $('preview').hidden = true;
  $('line').classList.remove('interactive');
  render();
}
function preview(file) {
  if (editingSubtitles()) return;
  if (mediaURL) detach();
  mediaFile = file;
  mediaURL = URL.createObjectURL(file);
  $('mediaName').textContent = file.name;
  player.src = mediaURL;
  player.classList.toggle('audioOnly', file.type.startsWith('audio/'));
  $('preview').hidden = false;
  $('line').classList.add('interactive');
  notify('');
  render();
}
function onDrop(file, files) {
  if ($('pairDialog').open) return PairUI.drop(files);
  if ($('draftDialog').open) return CueDraft.drop(files);
  if (files.length > 1) {
    const sub = files.find((f) => /\.(srt|vtt|bcc|txt)$/i.test(f.name));
    const media = files.find((f) => /\.(mp4|webm|m4v|wav|mp3|ogg|m4a|mov)$/i.test(f.name));
    if (files.length !== 2 || !sub || !media)
      return notify('请一次拖入一份 TXT、SRT、VTT 或 BCC 和一个音视频文件。');
    return read(sub, media);
  }
  if (
    (/^(audio|video)\//.test(file.type) && !/\.(srt|vtt|bcc)$/i.test(file.name)) ||
    /\.(mp4|webm|m4v|wav|mp3|ogg|m4a|mov)$/i.test(file.name)
  )
    preview(file);
  else read(file);
}
function seek(ms) {
  if (!mediaURL) return;
  if (!Number.isFinite(player.duration)) return notify('媒体尚未加载完成。');
  if (ms / 1000 > player.duration) return notify('这条字幕超出了媒体时长。');
  player.currentTime = ms / 1000;
  syncPlayer();
}
function syncPlayer() {
  if (!mediaURL) {
    $('playhead').hidden = true;
    return;
  }
  const ms = Math.max(0, Math.floor(player.currentTime * 1000 + 0.001));
  $('mediaClock').textContent = C.stamp(ms);
  $('playhead').hidden = false;
  $('playhead').style.left = 0.25 + 99.5 * Math.min(1, ms / timelineLength) + '%';
  const indices = C.activeIndices(segments, ms);
  if (indices.length === highlighted.size && indices.every((i) => highlighted.has(i))) return;
  highlighted = new Set(indices);
  $('subtitle').textContent = indices.map((i) => C.plain(cues[i].text)).join('\n') || '—';
  for (const row of $('list').children)
    row.classList.toggle('active', highlighted.has(Number(row.dataset.index)));
}
let follow = 0;
function trackPlayer() {
  syncPlayer();
  if (!player.paused) follow = requestAnimationFrame(trackPlayer);
}
player.onplay = () => {
  cancelAnimationFrame(follow);
  trackPlayer();
};
player.onpause = () => {
  cancelAnimationFrame(follow);
  syncPlayer();
};
player.onseeked = player.ontimeupdate = syncPlayer;
player.onloadedmetadata = render;
player.onerror = () => {
  if (mediaURL) {
    detach();
    notify('无法播放此媒体文件，请换成浏览器支持的 MP4、WebM 或音频。');
  }
};
$('chooseMedia').onclick = () => $('mediaFile').click();
bindFile('mediaFile', preview);
$('detach').onclick = detach;
$('line').onclick = (e) => {
  const bounds = $('line').getBoundingClientRect();
  const ratio = Math.min(
    1,
    Math.max(0, ((e.clientX - bounds.left) / bounds.width - 0.0025) / 0.995),
  );
  seek(Math.round(ratio * timelineLength));
};
$('search').oninput = () => {
  page = 0;
  render();
};
$('redo').onclick = () => {
  if (!future.length) return;
  historyStack.push({ cues, filename });
  ({ cues, filename } = future.pop());
  notify('已重做。');
  render();
};
document.addEventListener('keydown', (e) => {
  if (
    !(e.ctrlKey || e.metaKey) ||
    e.altKey ||
    editingSubtitles() ||
    e.target.matches('input,textarea,[contenteditable]')
  )
    return;
  const key = e.key.toLowerCase();
  if (key === 'z' || key === 'y') {
    e.preventDefault();
    $(key === 'y' || e.shiftKey ? 'redo' : 'undo').click();
  }
});
$('txt').onclick = () =>
  run(() => {
    const raw = cues.map((c) => C.plain(c.text)).join('\n') + '\n';
    saveFile(
      new Blob([raw], { type: 'text/plain;charset=utf-8' }),
      filename.replace(/\.[^.]*$/, '') + '.txt',
    );
    notify('已请求下载纯文本，共 ' + cues.length + ' 条。');
  });
for (const id of ['start', 'end'])
  $('mark' + id).onclick = () => {
    $(id).value = C.stamp(Math.round(player.currentTime * 1000));
  };
$('sample').click();

studioConnect(
  ({ kind, blob }) => {
    if (kind === 'pause') player.pause();
    if (kind === 'movie') {
      if (editingSubtitles()) {
        notify('请先保存或取消当前编辑，再发送视频。');
        return;
      }
      preview(new File([blob], 'Soundstage.mp4', { type: blob.type }));
      studioSend('notice', { text: '已加载声景的 MP4，字幕仍可单独导入。' });
    }
  },
  {
    collect() {
      if (editingSubtitles()) throw Error('请先确认或取消字幕编辑，再关闭压制预览。');
      if (pendingSubtitle || (mediaFile && !Number.isFinite(player.duration)))
        throw Error('请等字幕和对照素材加载完成。');
      return {
        file: mediaFile,
        state: {
          filename,
          cues,
          rate: +$('rate').value,
          position: mediaFile ? player.currentTime : 0,
          theme: Array.from($('burnThemes').children).findIndex(
            (b) => b.getAttribute('aria-pressed') === 'true',
          ),
          size: +$('fontScale').value,
          y: +$('lineY').value,
          search: $('search').value,
          only: $('only').checked,
          page,
        },
      };
    },
    async restore({ state: s, file }) {
      setData(s.cues, s.filename);
      $('rate').value = s.rate;
      $('fontScale').value = s.size;
      $('lineY').value = s.y;
      $('burnThemes').children[s.theme].click();
      $('search').value = s.search;
      $('only').checked = s.only;
      page = s.page;
      $('rate').oninput();
      if (file) {
        preview(file);
        await restorePosition(player, s.position, '对照音视频');
        syncPlayer();
      }
    },
  },
);
player.addEventListener('loadedmetadata', () => {
  $('pickStill').hidden = !studioPort || !player.videoWidth;
});
$('pickStill').onclick = () => {
  player.pause();
  if (!player.videoWidth || player.readyState < 2 || player.seeking)
    return notify('请等画面加载后再截取。');
  const canvas = document.createElement('canvas');
  canvas.width = player.videoWidth;
  canvas.height = player.videoHeight;
  canvas.getContext('2d').drawImage(player, 0, 0);
  offerCover(canvas);
};
