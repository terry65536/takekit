(function (root) {
  'use strict';
  // The editor and the encoder both evaluate the same source-time path.
  // Point arrays are replaced, never mutated, so undo can keep cheap snapshots.
  function create({ current, go, status, pans, changed }) {
    const paths = new Map(), history = new Map();
    const edit = $('batchKey'), jump = $('batchKeys'), curve = $('batchCurve'),
      undo = $('batchUndo'), graph = $('batchGraph'), pane = $('batchMotion');
    const slider = $('batchPan');
    let displayed, drag, last;
    const get = () => paths.get(current().row.number);
    function position() {
      const { row, meta, frame } = current();
      return MovieReframe.positionAt(get(), meta.times[frame], pans.get(row.number));
    }
    function locateX(stamp) {
      const { meta, row } = current();
      const a = meta.times[row.from], b = meta.times[row.to - 1];
      return b === a ? 0.5 : (stamp - a) / (b - a);
    }
    function redraw(path) {
      const { meta, row } = current();
      jump.replaceChildren(new Option(path.keys.length + ' 个关键帧', ''));
      const x = k => 1000 * locateX(k.stamp);
      const y = k => 89 - 0.78 * k.pan;
      const dots = $('batchDots');
      dots.replaceChildren();
      let d = 'M0 ' + y(path.keys[0]);
      let prev;
      for (const k of path.keys) {
        const at = MovieLayer.elapsed(meta, row.from, k.frame) / 1000;
        jump.add(new Option(at.toFixed(3) + ' 秒 · ' + k.pan + '%', String(k.frame)));
        if (prev && path.curve === 'smooth') {
          const dx = (x(k) - x(prev)) / 3;
          d += ' C' + (x(prev) + dx) + ' ' + y(prev) + ' ' +
            (x(k) - dx) + ' ' + y(k) + ' ' + x(k) + ' ' + y(k);
        } else d += ' L' + x(k) + ' ' + y(k);
        const dot = document.createElement('i');
        dot.style.left = x(k) / 10 + '%';
        dot.style.top = y(k) + '%';
        dots.append(dot);
        prev = k;
      }
      $('batchPath').setAttribute('d', d + ' H1000');
      curve.value = path.curve;
    }
    function sync() {
      const { active, row, frame, meta, busy } = current();
      const path = get();
      const value = position();
      slider.value = Math.round(value);
      const readout = Math.round(value * 10) / 10 + '%';
      $('batchPanValue').textContent = readout;
      slider.setAttribute('aria-valuetext', readout);
      pane.hidden = !active;
      if (!active) return;
      const onKey = path?.keys.some(k => k.frame === frame);
      undo.disabled = busy || !history.get(row.number)?.length;
      edit.disabled = busy || (!onKey && path?.keys.length >= 24);
      edit.textContent = onKey ? '移除关键帧' : '＋ 关键帧';
      edit.setAttribute('aria-pressed', String(!!onKey));
      jump.hidden = curve.hidden = graph.hidden = !path;
      if (path) {
        if (path !== displayed) redraw(path);
        jump.value = onKey ? String(frame) : '';
        $('batchNeedle').style.left = 100 * locateX(meta.times[frame]) + '%';
      }
      displayed = path;
      const hint = !path ? '先在起点加关键帧，再拖时间条到下一处，调整取景。'
        : path.keys.length === 1 ? '已定起点。换到另一帧，拖动原片就会添加终点。'
        : path.keys.length >= 24 ? '已达 24 帧上限。点曲线定位，移除一个后才能新增。'
        : '点曲线跳到最近的关键帧。换帧后调整取景可继续加点。';
      if (last !== hint) $('batchHint').textContent = last = hint;
    }
    function remember(id = current().row.number) {
      if (drag?.saved && drag.id === id) return;
      if (drag) Object.assign(drag, { saved: true, id });
      if (!history.has(id)) history.set(id, []);
      const stack = history.get(id);
      stack.push({ path: paths.get(id), pan: pans.get(id) ?? 50 });
      if (stack.length > 40) stack.shift();
    }
    function commit(path, pan) {
      const id = current().row.number;
      if (path) paths.set(id, path);
      else paths.delete(id);
      if (pan !== undefined) pans.set(id, pan);
      changed();
      go(current().frame);
    }
    function set(value, force = false) {
      const { meta, frame, busy } = current();
      if (busy) return;
      let path;
      try {
        if (get() || force)
          path = MovieReframe.putKey(get(), { frame, stamp: meta.times[frame], pan: value });
      } catch (e) {
        sync();
        status(e.message, true);
        return;
      }
      remember();
      commit(MovieReview.edited(get(), path, frame), path ? undefined : value);
    }
    edit.onclick = () => {
      const { frame } = current();
      const path = get();
      if (!path?.keys.some(k => k.frame === frame)) return set(+slider.value, true);
      remember();
      const keys = path.keys.filter(k => k.frame !== frame);
      if (keys.length) commit(MovieReview.edited(path, { ...path, keys }, frame));
      else commit(null, +slider.value);
    };
    undo.onclick = () => {
      const { row } = current();
      const stack = history.get(row.number);
      const previous = stack?.at(-1);
      if (!previous) return;
      if (previous.path?.keys.some(k => k.frame < row.from || k.frame >= row.to) ||
          previous.path?.estimates?.some(e => e.from <= row.from || e.to >= row.to)) {
        status('上一次取景包含留白帧。请先恢复留白，再撤销。', true);
        return;
      }
      stack.pop();
      commit(previous.path, previous.pan);
    };
    curve.onchange = () => {
      remember();
      commit(MovieReview.edited(get(), { ...get(), curve: curve.value }));
    };
    jump.onchange = () => {
      if (jump.value !== '') go(+jump.value);
      else sync();
    };
    graph.onclick = (e) => {
      if (current().busy || !get()) return;
      const r = $('batchDots').getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const t = current().meta.times;
      const span = get().estimates?.find(e => x >= locateX(t[e.from]) && x < locateX(t[e.to]));
      if (span) return go(Math.floor((span.from + span.to - 1) / 2));
      const distance = k => Math.abs(x - locateX(k.stamp));
      go(get().keys.reduce((a, b) => distance(a) < distance(b) ? a : b).frame);
    };
    for (const control of [slider, $('batchGuide')]) {
      control.addEventListener('pointerdown', () => { drag = {}; }, true);
      for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
        control.addEventListener(event, () => { drag = null; });
    }
    let imported;
    function canUndoImport() {
      return !!imported && imported.every(({id,after,record}) =>
        paths.get(id) === after && history.get(id)?.at(-1) === record);
    }
    return {
      paths, position, sync, set, canUndoImport,
      importReviews(changes) {
        imported = [];
        for (const [id, after] of changes) {
          remember(id);
          imported.push({ id, after, record:history.get(id).at(-1) });
          paths.set(id, after);
        }
        changed();
        go(current().frame);
      },
      undoImport() {
        if (!canUndoImport()) return false;
        for (const {id,record} of imported) {
          history.get(id).pop();
          paths.set(id, record.path);
        }
        imported = null;
        changed();
        go(current().frame);
        return true;
      },
      apply(path) {
        remember();
        commit(path);
      },
      reset() {
        imported = null;
        displayed = drag = last = null;
        paths.clear();
        history.clear();
      },
    };
  }
  root.MovieMotion = { create };
})(globalThis);
