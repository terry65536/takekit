(function (root) {
  'use strict';
  const K = TakeKaraoke,
    L = SoundLyrics,
    dlg = $('karaBox'),
    screen = $('karaArt'),
    draw = Soundstage.scene(screen);
  const c = screen.getContext('2d'),
    first = $('karaFirst'),
    last = $('karaLast'),
    seek = $('karaSeek'),
    both = $('karaBoth'),
    zero = $('karaZero');
  const effects = ['sweep', 'step', 'line'],
    positions = ['bottom', 'middle', 'top'];
  let sourceTrack,
    pack,
    formats,
    aspect,
    effect,
    position,
    initial,
    cursor,
    playing = false,
    busy = false;
  const now = () => Math.round(audio.currentTime * 1000);
  const clock = (ms) => (ms < 0 ? '−' : '') + L.stamp(Math.abs(ms)).slice(1, -1);
  const bound = (ms) => Math.max(+seek.min, Math.min(+seek.max, ms));
  function status(message, warning = false) {
    $('karaStatus').textContent = message;
    $('karaStatus').classList.toggle('songWarn', warning);
  }
  function font(size, index) {
    return (index ? 500 : 700) + ' ' + size + 'px "Microsoft YaHei", "Segoe UI", sans-serif';
  }
  function measure(text, size, index) {
    c.font = font(size, index);
    return c.measureText(text).width;
  }
  function overlay(hit, format, ms) {
    const e = hit.entry;
    for (const [j, line] of e.lines.entries()) {
      const { x, y, scale, size } = format.layouts[hit.index][j];
      c.save();
      c.translate(x, y);
      c.scale(scale / 100, 1);
      c.font = font(size, j);
      c.textBaseline = 'middle';
      c.textAlign = 'center';
      c.lineJoin = 'round';
      c.strokeStyle = '#1d1120';
      c.lineWidth = j ? 4 : 6;
      c.strokeText(line.text, 0, 0);
      c.fillStyle = j ? '#ebe6ef' : '#fffaf4';
      c.fillText(line.text, 0, 0);
      if (!j) {
        const width = (s) => c.measureText(s).width;
        const fill = K.fraction(e, ms, pack.effect, width);
        if (fill > 0) {
          const w = width(line.text);
          c.beginPath();
          c.rect(-w / 2 - 4, -size, w * fill + (fill >= 1 ? 8 : 4), size * 2);
          c.clip();
          c.fillStyle = pack.color;
          c.fillText(line.text, 0, 0);
        }
      }
      c.restore();
    }
  }
  function stop() {
    if (playing && pack) cursor = bound(now() - pack.origin);
    playing = false;
    audio.pause();
  }
  function preview() {
    if (!dlg.open || !pack) return;
    const f = formats[aspect];
    if (playing) {
      cursor = bound(now() - pack.origin);
      if (cursor >= +seek.max || audio.paused) stop();
    }
    const ms = cursor,
      origin = pack.origin + ms;
    seek.value = ms;
    $('karaPlay').disabled =
      !Number.isFinite(audio.duration) ||
      origin < 0 ||
      pack.entries[0].start + pack.origin >= audio.duration * 1000;
    $('karaPlay').textContent = playing ? '暂停' : '试听';
    $('karaClock').textContent = clock(ms);
    if (screen.width !== f.width || screen.height !== f.height) {
      screen.width = f.width;
      screen.height = f.height;
    }
    draw(
      { ...options, showTime: false, lyrics: null },
      bands,
      Math.max(0, origin) / 1000,
      audio.duration || 0,
    );
    const hit = L.active(pack, ms);
    if (hit) overlay(hit, f, ms);
    $('karaSize').textContent = f.width + ' × ' + f.height;
    $('karaCount').textContent = hit ? '第 ' + hit.entry.number + ' 句' : '间奏';
    $('karaText').textContent = hit ? hit.entry.body : '此处无字幕';
  }
  function sync() {
    const ready = !!pack;
    screen.hidden = !ready;
    $('karaEmpty').hidden = ready;
    $('karaZip').disabled = $('karaSave').disabled = busy || !ready;
    $('karaPlay').disabled = seek.disabled = !ready;
    for (const n of dlg.querySelectorAll(
      'select, input[type="checkbox"], .opts button,#karaAll,#karaClose',
    ))
      n.disabled = busy;
    both.disabled = busy || !sourceTrack.entries.some((e) => e.lines.length === 2);
    if (!ready) {
      for (const id of ['karaText', 'karaClock', 'karaCount', 'karaSize']) $(id).textContent = '—';
      $('karaPlay').textContent = '试听';
      $('karaSource').textContent = '';
    }
  }
  function refresh(keep = true) {
    stop();
    const before = keep && pack ? cursor + pack.origin : NaN;
    pack = formats = null;
    try {
      const result = K.make(sourceTrack, {
        first: +first.value,
        last: +last.value,
        zero: zero.checked,
        bilingual: both.checked,
        position: positions[position],
        effect: effects[effect],
      });
      formats = Soundstage.aspects.map((a) => K.format(result, a, measure));
      pack = result;
      const rows = pack.entries,
        begin = rows[0].start,
        end = rows.at(-1).end;
      seek.min = begin;
      seek.max = end;
      const t = (Number.isFinite(before) ? before : initial * 1000) - pack.origin;
      cursor =
        t >= begin && t < end ? Math.round(t) : begin + Math.floor((rows[0].end - begin) * 0.46);
      $('karaSource').textContent =
        '原曲 ' +
        clock(begin + pack.origin) +
        ' – ' +
        clock(end + pack.origin) +
        ' · ' +
        (zero.checked ? '从 0 开始' : '保留原时间');
      const minScale = Math.min(...formats.map((f) => f.minScale));
      const short = minScale < 55;
      const outside = begin + pack.origin < 0 || end + pack.origin > audio.duration * 1000;
      status(
        rows.length +
          ' 句 · ' +
          pack.timed +
          ' 句有词时间 · ' +
          (pack.rounded ? pack.rounded + ' 句按 10 ms 取整' : 'ASS 时间精度 10 ms') +
          (short ? '。有长句缩至 ' + minScale + '%，建议拆分。' : '') +
          (outside ? '。选段超出音频，字幕仍完整保留。' : ''),
        short || outside,
      );
    } catch (e) {
      pack = formats = null;
      status(e.message, true);
    }
    sync();
    preview();
  }
  function pressed(id, i) {
    [...$(id).children].forEach((el, j) => el.setAttribute('aria-pressed', String(i === j)));
  }
  function open(track) {
    initial = audio.currentTime;
    audio.pause();
    sourceTrack = track;
    effect = track.mode === 'line' ? 2 : 0;
    position = 0;
    aspect = Soundstage.aspects.indexOf(options.aspect);
    pressed('karaEffect', effect);
    pressed('karaPosition', 0);
    pressed('karaAspect', aspect);
    both.checked = track.entries.some((e) => e.lines.length > 1);
    zero.checked = false;
    const list = document.createDocumentFragment();
    track.entries.forEach((e, i) => list.append(new Option(i + 1 + '　' + e.lines[0].text, i)));
    first.replaceChildren(list.cloneNode(true));
    last.replaceChildren(list);
    first.selectedIndex = 0;
    last.selectedIndex = track.entries.length - 1;
    dlg.showModal();
    dlg.scrollTop = 0;
    refresh(false);
  }
  function close() {
    if (busy) return;
    stop();
    dlg.close();
    pack = sourceTrack = formats = null;
    first.replaceChildren();
    last.replaceChildren();
    $('karaText').textContent = '';
    if (Number.isFinite(audio.duration)) audio.currentTime = initial;
    paint();
  }
  $('karaPlay').onclick = () => {
    if (playing) {
      stop();
      preview();
      return;
    }
    if (cursor >= +seek.max || cursor + pack.origin >= audio.duration * 1000) cursor = +seek.min;
    if (cursor + pack.origin < 0) {
      status('播放位置早于歌曲开头，请拖到有效时间。', true);
      return;
    }
    audio.currentTime = (cursor + pack.origin) / 1000;
    playing = true;
    start().catch(() => {
      playing = false;
      status('无法播放，请检查音频。', true);
    });
  };
  seek.oninput = () => {
    const ms = seek.valueAsNumber;
    stop();
    cursor = ms;
    preview();
  };
  first.onchange = last.onchange = zero.onchange = both.onchange = () => refresh();
  $('karaAll').onclick = () => {
    first.selectedIndex = 0;
    last.selectedIndex = sourceTrack.entries.length - 1;
    zero.checked = false;
    refresh(false);
  };
  choose('karaAspect', (i) => {
    aspect = i;
    preview();
  });
  choose('karaEffect', (i) => {
    effect = i;
    refresh();
  });
  choose('karaPosition', (i) => {
    position = i;
    refresh();
  });
  $('karaSave').onclick = () => {
    const f = formats[aspect];
    saveFile(new Blob([f.text], { type: 'text/plain;charset=utf-8' }), f.name);
    status('已请求下载 ' + f.name + '，请在支持 ASS 的工具中查看。');
  };
  $('karaZip').onclick = async () => {
    if (busy || !pack) return;
    busy = true;
    sync();
    try {
      const archive = await CoverArchive.zip(K.files(pack, formats));
      saveFile(archive, 'Soundstage-edit.zip');
      status('已请求下载 5 份字幕，SRT 和 LRC 回读一致。');
    } catch (e) {
      status(e.message, true);
    } finally {
      busy = false;
      sync();
      preview();
    }
  };
  $('karaClose').onclick = close;
  dlg.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  root.KaraokeUI = { open, preview };
})(globalThis);
