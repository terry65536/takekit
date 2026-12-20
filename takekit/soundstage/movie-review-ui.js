(function (root) {
  'use strict';
  function create({ current, focus, preview, mark }) {
    const api = MovieReview;
    const card = $('reviewCard'), menu = $('reviewList'), next = $('reviewNext'),
      check = $('reviewMark'), replay = $('reviewPlay'), bands = $('reviewBands');
    const narrow = matchMedia('(max-width: 800px)');
    const dock = () => $(narrow.matches ? 'reviewSmall' : 'reviewWide').append(card);
    narrow.addEventListener('change', dock);
    dock();
    let items = [], active, drawn, forLine = new Map();

    function reset() {
      items = [];
      active = drawn = null;
      forLine.clear();
      bands.replaceChildren();
      menu.replaceChildren();
      card.hidden = true;
    }
    function reload() {
      const { rows, paths, selected, aspect, enabled } = current();
      reset();
      if (!enabled) return;
      items = api.entries(rows, paths, aspect);
      if (!items.length) return;
      card.hidden = false;
      const missing = items.filter(e => !e.done);
      $('reviewTotal').textContent = (items.length - missing.length) + ' / ' + items.length + ' 已核对';
      $('reviewPending').textContent = '已选短片中待核 ' +
        missing.filter(e => selected.has(e.row.number)).length + ' 段';
      $('reviewMeter').style.width = 100 * (items.length - missing.length) / items.length + '%';
      next.disabled = !missing.length;
      const options = document.createDocumentFragment();
      options.append(new Option('选择区间，跳到中间帧', ''));
      items.forEach((e,i) => {
        e.id = String(i);
        const n = e.row.number;
        if (!forLine.has(n)) forLine.set(n, []);
        forLine.get(n).push(e);
        const frame = e.from + 1 === e.to ? e.to : (e.from + 1) + '–' + e.to;
        const label = (e.done ? '已核' : '待核') + ' · 第 ' + n + ' 句 · ' + frame +
          ' 帧' + (selected.has(n) ? '' : ' · 未勾选');
        options.append(new Option(label, e.id));
      });
      menu.append(options);
      sync();
    }
    function sync() {
      if (card.hidden) return;
      const { row, frame, times } = current();
      const local = forLine.get(row.number);
      if (drawn !== row) {
        bands.replaceChildren();
        for (const e of local ?? []) {
          const bar = document.createElement('i');
          const start = times[row.from], length = times[row.to-1] - start;
          bar.style.left = 100 * (times[e.from] - start) / length + '%';
          bar.style.width = 100 * (times[e.to] - times[e.from]) / length + '%';
          bar.classList.toggle('done', e.done);
          bands.append(bar);
        }
        drawn = row;
      }
      active = local?.find(e => e.from <= frame && frame < e.to);
      menu.value = active?.id ?? '';
      check.disabled = replay.disabled = !active;
      check.textContent = active?.done ? '改为待核' : '标为已核';
      check.classList.toggle('done', !!active?.done);
      const hint = active
        ? '原片第 ' + (active.from + 1) + '–' + active.to + ' 帧 · ' +
          ((active.endUs - active.startUs) / 1e6).toFixed(3) + ' 秒'
        : '选择区间，或点取景曲线上的色带。';
      if ($('reviewHint').textContent !== hint) $('reviewHint').textContent = hint;
    }
    function jump(e) {
      if (!e) return sync();
      focus(e.row, api.context(e, current().times).middle);
    }
    menu.onchange = () => jump(items[menu.value]);
    next.onclick = () => {
      const { row, frame } = current();
      jump(api.nextPending(items, row.number, frame));
    };
    replay.onclick = () => {
      if (active) preview(api.context(active, current().times));
    };
    check.onclick = () => {
      if (!active) return;
      const { paths, aspect, row } = current();
      mark(api.mark(paths.get(row.number), active.index, aspect));
    };
    $('reviewCsv').onclick = () => {
      const { times, selected, aspect } = current();
      saveFile(new Blob([api.report(items, times, selected, aspect)], { type:'text/csv;charset=utf-8' }),
        'TakeKit-review.csv');
    };
    return { reset, reload, sync };
  }
  root.MovieReviewUI = { create };
})(globalThis);
