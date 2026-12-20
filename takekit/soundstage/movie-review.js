(function (root) {
  'use strict';

  // Store actual source-frame ranges, even when the tracker skipped frames.
  // The two matched samples on the outside are deliberately excluded.
  function attach(result, times) {
    const { path, points, filled } = result;
    if (!path || !filled.length) return path;
    const estimates = filled.map(g => {
      const from = points[g.from - 1].frame + 1;
      const to = points[g.to].frame;
      return { from, to, startUs: times[from], endUs: times[to], reviewedFor: null };
    });
    return { ...path, estimates };
  }

  // A key affects the open interval between its adjacent keys. The end
  // values extend to the edges of the clip. Keep unrelated reviews intact.
  function edited(previous, next, frame) {
    if (!previous?.estimates || !next) return next;
    const keys = previous.keys;
    const left = keys.findLast(k => k.frame < frame)?.frame ?? -1;
    const right = keys.find(k => k.frame > frame)?.frame ?? Infinity;
    const estimates = previous.estimates.map(e => {
      if (e.reviewedFor === null) return e;
      if (frame !== undefined && (e.to <= left + 1 || e.from >= right)) return e;
      return { ...e, reviewedFor: null };
    });
    return { ...next, estimates };
  }

  function mark(path, index, aspect) {
    return { ...path, estimates: path.estimates.map((e, i) => i === index
      ? { ...e, reviewedFor: e.reviewedFor === aspect ? null : aspect }
      : e) };
  }

  function entries(rows, paths, aspect) {
    const items = [];
    for (const row of rows) {
      const estimates = paths.get(row.number)?.estimates;
      estimates?.forEach((e, index) => items.push({
        ...e, index, row, done: e.reviewedFor === aspect,
      }));
    }
    return items;
  }

  function nextPending(items, line, frame) {
    return items.find(e => !e.done && (e.row.number > line ||
      (e.row.number === line && e.from > frame))) ?? items.find(e => !e.done);
  }

  function context(item, times) {
    const { row, from, to, startUs, endUs } = item;
    let start = from, end = to - 1;
    while (start > row.from && times[start - 1] >= startUs - 400000) start--;
    while (end + 1 < row.to && times[end + 1] < endUs + 400000) end++;
    return { start, end, middle: Math.floor((from + to - 1) / 2) };
  }

  function report(items, times, selected, aspect) {
    const lines = ['line,selected,aspect,reviewed,first_frame,last_frame,source_start_us,' +
      'source_end_us_exclusive,clip_start_us,clip_end_us_exclusive'];
    for (const e of items) {
      const n = e.row.number, base = times[e.row.from];
      lines.push([n, +selected.has(n), aspect, +e.done, e.from + 1, e.to,
        e.startUs, e.endUs, e.startUs - base, e.endUs - base].join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }
  root.MovieReview = { attach, edited, mark, entries, nextPending, context, report };
})(globalThis);
