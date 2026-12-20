(function (root) {
  'use strict';
  const W = WordTime,
    L = SoundLyrics,
    dlg = $('beatBox'),
    artwork = $('beatArt'),
    draw = Soundstage.scene(artwork),
    line = $('beatLine'),
    seek = $('beatSeek'),
    rate = $('beatRate'),
    words = $('beatWords'),
    at = $('beatAt'),
    custom = $('beatCustomBox'),
    input = $('beatInput'),
    notice = $('beatNotice');
  let session,
    style,
    commit,
    track,
    initial,
    timeRate,
    selected = 0,
    current = 0,
    playing = false;
  const stamp = (ms) => L.stamp(Math.max(0, ms)).slice(1, -1);
  const entry = () => session.entry(current);
  const span = () => session.duration(current);
  const base = () => entry().start + session.track.delta;
  const inLine = () => session.at(current);
  const items = () => inLine().parts;
  const now = () => Math.round(audio.currentTime * 1000);
  const bounded = (ms) => Math.max(+seek.min, Math.min(+seek.max, ms));
  function say(message, warn = false) {
    notice.textContent = message;
    notice.classList.toggle('songWarn', warn);
  }
  function run(action) {
    try {
      action();
    } catch (e) {
      say(e.message, true);
    }
  }
  function preview() {
    if (!dlg.open || !session || !track) return;
    const ms = now(),
      duration = audio.duration || 0;
    if (playing && ms >= +seek.max) {
      playing = false;
      audio.pause();
      if (ms !== +seek.max) audio.currentTime = +seek.max / 1000;
    }
    const value = bounded(ms);
    seek.value = value;
    $('beatTime').textContent = stamp(value);
    $('beatPlay').textContent = audio.paused ? '播放本句' : '暂停';
    const pos = Math.min(base() + span() - 1, value);
    draw({ ...options, lyrics: track }, bands, pos / 1000, duration);
    const index = items().findIndex((p) => p.end === null || pos - base() < p.end);
    [...words.children].forEach((btn, i) => btn.classList.toggle('sounding', i === index));
  }
  function stop() {
    playing = false;
    audio.pause();
  }
  function move(ms) {
    stop();
    if (Number.isFinite(audio.duration)) audio.currentTime = bounded(ms) / 1000;
    preview();
  }
  function play(restart) {
    if (!audio.paused && !restart) {
      stop();
      return;
    }
    if (restart || now() >= +seek.max || now() < +seek.min) move(+seek.min);
    audio.playbackRate = +rate.value;
    playing = true;
    start().catch(() => {
      playing = false;
      say('无法播放，请检查音频。', true);
    });
  }
  function markers() {
    const list = items(),
      n = list.filter((p) => p.end !== null).length;
    const target = list[selected];
    $('beatWhich').textContent = '第 ' + (selected + 1) + ' 组';
    $('beatProgress').textContent = n + ' / ' + list.length + ' 已标记';
    $('beatPrompt').textContent =
      n === list.length ? '本句已完成，可试听或微调' : '正在标记第 ' + (selected + 1) + ' 组';
    $('beatUndo').disabled = !session.undo.length;
    $('beatRedo').disabled = !session.redo.length;
    $('beatFill').disabled = n === list.length;
    $('beatEarlier').disabled = $('beatLater').disabled = target.end === null;
    at.value = target.end ?? '';
    at.max = span();
    words.replaceChildren();
    list.forEach((part, j) => {
      const btn = document.createElement('button'),
        label = document.createElement('strong'),
        clock = document.createElement('span');
      label.textContent = part.text.trim() || '停顿';
      clock.textContent = part.end === null ? '待打点' : (part.end / 1000).toFixed(3) + ' s';
      btn.append(label, clock);
      btn.classList.toggle('marked', part.end !== null);
      btn.setAttribute('aria-pressed', String(j === selected));
      btn.onclick = () => {
        selected = j;
        if (audio.paused) {
          const prior = list
            .slice(0, j)
            .reverse()
            .find((p) => p.end !== null);
          move(base() + (prior?.end ?? inLine().lead));
        }
        markers();
        $('beatTap').focus({ preventScroll: true });
      };
      words.append(btn);
    });
    const focus = words.children[selected];
    if (
      focus.offsetTop < words.scrollTop ||
      focus.offsetTop + focus.offsetHeight > words.scrollTop + words.clientHeight
    )
      words.scrollTop = focus.offsetTop;
    track = { ...session.preview(current), color: L.colors[style.color] };
    const missing = [...session.edits].find(
      ([, r]) => r.parts.some((p) => p.end !== null) && r.parts.some((p) => p.end === null),
    );
    $('beatUse').disabled = $('beatSave').disabled = !!missing;
    for (const [i, r] of session.edits) {
      const done = r.parts.every((p) => p.end !== null);
      const blank = r.parts.every((p) => p.end === null);
      line.options[i].textContent =
        (done ? '✓ ' : blank ? '○ ' : '… ') + line.options[i].dataset.title;
    }
    say(
      missing
        ? '第 ' + (missing[0] + 1) + ' 句还有词尾待标记，可以用「均分剩余时间」补齐。'
        : session.edits.size
          ? '已调整 ' + session.edits.size + ' 句。写回后仍需在上一层应用。'
          : '试听时可按空格，也可暂停后拖动进度条定位。',
    );
    preview();
  }
  function pick(i, index) {
    stop();
    current = i;
    line.value = String(i);
    selected =
      index ??
      Math.max(
        0,
        items().findIndex((p) => p.end === null),
      );
    $('beatCount').textContent = i + 1 + ' / ' + session.track.entries.length;
    $('beatPrev').disabled = i === 0;
    $('beatNext').disabled = i === session.track.entries.length - 1;
    $('beatRange').textContent = stamp(entry().start) + ' – ' + stamp(entry().end);
    const length = Number.isFinite(audio.duration) ? Math.round(audio.duration * 1000) : 0;
    const available = base() < length && base() + span() > 0 && length > 0;
    seek.min = Math.max(0, base());
    seek.max = Math.max(+seek.min, Math.min(length, base() + span()));
    $('beatPlay').disabled =
      $('beatStart').disabled =
      $('beatTap').disabled =
      seek.disabled =
        !available;
    if (available) audio.currentTime = +seek.min / 1000;
    markers();
    if (!available) say('本句不在当前音频范围内。可以输入相对时间或切换到其他句。', true);
  }
  function mark(end, advance) {
    const i = selected;
    session.mark(current, i, end);
    if (advance) {
      const rest = items().findIndex((p, j) => j > i && p.end === null);
      selected = rest >= 0 ? rest : Math.min(i + 1, items().length - 1);
    }
    markers();
    if (advance && i === items().length - 1) stop();
  }
  function tap() {
    if (!dlg.open || !custom.hidden || $('beatTap').disabled) return;
    const value = bounded(now()) - base();
    run(() => mark(value, true));
  }
  function change(amount) {
    run(() => {
      const p = items()[selected];
      if (p.end !== null) {
        mark(p.end + amount, false);
        move(base() + items()[selected].end);
      }
    });
  }
  function update(i) {
    if (i === null) return;
    for (const option of line.options)
      if (!session.edits.has(+option.value)) option.textContent = option.dataset.title;
    const index = session.focus;
    pick(i, index);
    if (index !== undefined && items()[index].end !== null) move(base() + items()[index].end);
  }
  function regroup(labels) {
    session.regroup(current, labels);
    selected = Math.max(
      0,
      items().findIndex((p) => p.end === null),
    );
    markers();
  }
  function editing(value) {
    custom.hidden = !value;
    $('beatFine').hidden = value;
    for (const btn of dlg.querySelectorAll('button,input,select')) {
      if (custom.contains(btn) || btn.id === 'beatCancel') continue;
      if (value) {
        btn.dataset.locked = String(btn.disabled);
        btn.disabled = true;
      } else if ('locked' in btn.dataset) {
        btn.disabled = btn.dataset.locked === 'true';
        delete btn.dataset.locked;
      }
    }
    if (value) {
      stop();
      input.value = items()
        .map((p) => p.text)
        .join('\n');
      input.focus();
      say('每行是一个词组。确认分词后，可以手动打点或补齐时间。');
    }
  }
  function close(save) {
    const result = save ? session.result() : null;
    stop();
    editing(false);
    dlg.close();
    audio.playbackRate = timeRate;
    if (Number.isFinite(audio.duration))
      audio.currentTime = save
        ? Math.max(0, Math.min(audio.duration, (base() + span() * 0.5) / 1000))
        : initial;
    const fn = commit;
    session = track = commit = null;
    line.replaceChildren();
    words.replaceChildren();
    if (save) fn(result);
    else paint();
  }
  function open(state, onSave) {
    const draft = new W.Session(state.raw, state.delay);
    initial = audio.currentTime;
    timeRate = audio.playbackRate;
    stop();
    session = draft;
    style = state;
    commit = onSave;
    artwork.width = art.width / 2;
    artwork.height = art.height / 2;
    rate.value = '1';
    const active = L.active(draft.track, now());
    const next = draft.track.entries.findIndex((e) => e.start + draft.track.delta >= now());
    draft.track.entries.forEach((e, i) => {
      const title = i + 1 + '　' + e.lines[0].text;
      const op = new Option(title, i);
      op.dataset.title = title;
      line.add(op);
    });
    dlg.showModal();
    pick(active?.index ?? (next === -1 ? 0 : next));
  }
  $('beatPrev').onclick = () => pick(current - 1);
  $('beatNext').onclick = () => pick(current + 1);
  line.onchange = () => pick(+line.value);
  seek.oninput = () => move(seek.valueAsNumber);
  rate.onchange = () => {
    audio.playbackRate = +rate.value;
  };
  $('beatPlay').onclick = () => play(false);
  $('beatStart').onclick = () => play(true);
  $('beatAuto').onclick = () => run(() => regroup(W.group(entry().lines[0].text)));
  $('beatChar').onclick = () => run(() => regroup(W.group(entry().lines[0].text, true)));
  $('beatCustom').onclick = () => editing(true);
  $('beatDiscard').onclick = () => {
    editing(false);
    markers();
  };
  $('beatSplit').onclick = () =>
    run(() => {
      const labels = input.value.split('\n');
      session.regroup(current, labels);
      editing(false);
      selected = Math.max(
        0,
        items().findIndex((p) => p.end === null),
      );
      markers();
    });
  $('beatClear').onclick = () =>
    run(() => {
      session.clear(current);
      pick(current);
    });
  $('beatFill').onclick = () =>
    run(() => {
      session.complete(current);
      markers();
    });
  $('beatTap').onclick = tap;
  at.onchange = () => {
    try {
      mark(at.valueAsNumber, false);
      move(base() + items()[selected].end);
    } catch (e) {
      at.value = items()[selected].end ?? '';
      say(e.message, true);
    }
  };
  $('beatEarlier').onclick = () => change(-50);
  $('beatLater').onclick = () => change(50);
  $('beatUndo').onclick = () => update(session.restore());
  $('beatRedo').onclick = () => update(session.restore(true));
  $('beatSave').onclick = () =>
    run(() => {
      const result = W.withDelay(session.result(), style.delay);
      saveFile(new Blob([result], { type: 'text/plain;charset=utf-8' }), 'Soundstage.words.lrc');
      say('已校验词时间和译文，下载的 LRC 已计入整体偏移。');
    });
  $('beatCancel').onclick = () => close(false);
  $('beatUse').onclick = () => run(() => close(true));
  dlg.oncancel = (e) => {
    e.preventDefault();
    if (!custom.hidden) $('beatDiscard').click();
    else close(false);
  };
  dlg.onkeydown = (e) => {
    if (
      !custom.hidden ||
      e.target.matches('input:not([type=range]),textarea,select,[contenteditable]')
    )
      return;
    if (e.code === 'Space' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      if (!e.repeat) tap();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (!e.repeat) update(session.restore(e.shiftKey));
    }
  };
  root.BeatUI = { preview, open };
})(globalThis);
