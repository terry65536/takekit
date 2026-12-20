(function (root) {
  'use strict';
  const format = 'takekit.crop-review.v1';
  const limit = 32 * 1024 * 1024;
  const hashes = new WeakMap();
  const key = e => [e.line,e.first,e.last].join('/');
  const check = (ok, why = '回执格式错误，请使用复核页下载的 JSON。') => {
    if (!ok) throw Error(why);
  };
  function fields(o, names) {
    check(o && typeof o === 'object' && !Array.isArray(o) &&
      Object.keys(o).length === names.length && names.every(n => Object.hasOwn(o,n)));
  }
  function pending(state) {
    return MovieReview.entries(state.rows, state.paths, state.aspect)
      .filter(e => !e.done && state.selected.has(e.row.number));
  }
  async function digest(data) {
    check(root.crypto?.subtle, '本浏览器不支持本地文件校验，请使用新版桌面 Chrome。');
    const bytes = await root.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
  }
  async function sourceKey(file) {
    if (!hashes.has(file)) hashes.set(file, file.arrayBuffer().then(digest));
    try { return await hashes.get(file); }
    catch (e) { hashes.delete(file); throw e; }
  }
  // These are content identifiers, not signatures. Never put file names, raw
  // source hashes, lyrics or reviewer text in generated executable code.
  async function describe(state, items, signal) {
    const { meta, aspect, paths } = state;
    signal?.throwIfAborted();
    const hash = await sourceKey(meta.file);
    const descriptors = [], bindings = new Map();
    for (const e of items) {
      signal?.throwIfAborted();
      const { row } = e;
      if (!bindings.has(row.number)) {
        const m = paths.get(row.number);
        const context = [format, hash, meta.width, meta.height, aspect,
          row.number, row.from, row.to, m.curve,
          m.keys.map(k => [k.frame,k.stamp,k.pan]),
          m.estimates.map(r => [r.from,r.to,r.startUs,r.endUs])];
        bindings.set(row.number, await digest(new TextEncoder().encode(JSON.stringify(context))));
      }
      const base = meta.times[row.from];
      descriptors.push({
        line: row.number, first:e.from+1, last:e.to, start:e.startUs-base, end:e.endUs-base,
        binding:bindings.get(row.number),
      });
    }
    signal?.throwIfAborted();
    return descriptors;
  }
  function parse(text) {
    check(typeof text === 'string' && text.length <= limit);
    let doc;
    try { doc = JSON.parse(text.replace(/^\uFEFF/,'')); }
    catch { throw Error('无法读取回执 JSON，请检查文件。'); }
    fields(doc,['format','aspect','items']);
    const pinned = doc.format === 'takekit.crop-review.v2';
    check((pinned || doc.format === format) && ['1:1','16:9','9:16'].includes(doc.aspect));
    check(Array.isArray(doc.items) && doc.items.length && doc.items.length <= 20000);
    const seen = new Set();
    for (const r of doc.items) {
      const keys=['line','first','last','start','end','binding','verdict','note'];
      if(pinned) keys.push('pin');
      fields(r,keys);
      check([r.line,r.first,r.last].every(v=>Number.isInteger(v) && v>0 && v<=40000));
      check(r.first <= r.last && Number.isInteger(r.start) && Number.isInteger(r.end) &&
        r.start>0 && r.end>r.start && r.end<=300001000);
      check(typeof r.binding === 'string' && /^[a-f0-9]{64}$/.test(r.binding));
      check(['open','pass','revise'].includes(r.verdict));
      check(typeof r.note==='string' && r.note.length<=160 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(r.note));
      if(pinned) check(MoviePins.valid(r.pin,r),'回执中的标注超出区间或坐标无效。');
      check(!seen.has(key(r)), '回执含有重复区间，未应用。');
      seen.add(key(r));
    }
    return doc;
  }
  async function compare(state, doc, signal) {
    const items = MovieReview.entries(state.rows, state.paths, state.aspect);
    check(doc.aspect === state.aspect, '回执画幅为 '+doc.aspect+'，请切换到相同画幅后重试。');
    const local = await describe(state,items,signal);
    const lookup = new Map(local.map((r,i)=>[key(r),i]));
    return doc.items.map(r => {
      const i = lookup.get(key(r)), match=local[i], item=items[i];
      if (!match || match.binding!==r.binding || match.start!==r.start || match.end!==r.end)
        return { r, status:'stale' };
      if(r.pin && state.meta.times[r.pin.frame-1]-state.meta.times[item.row.from]!==r.pin.at)
        return { r, status:'stale' };
      const status = !state.selected.has(r.line) ? 'excluded' : r.verdict==='revise' ? 'revise'
        : r.verdict==='open' ? 'open' : item.done ? 'same' : 'pass';
      return {r, item, status, original:state.paths.get(r.line), aspect:state.aspect, source:state.meta.file};
    });
  }
  function changes(state, entries) {
    const edits = new Map();
    for (const entry of entries) {
      const {r, status, item, original} = entry;
      check(status==='pass' && state.aspect===entry.aspect && state.meta.file===entry.source &&
        (!entry.votes || entry.votes.every(v=>v?.status==='pass')) &&
        state.selected.has(r.line) && original===state.paths.get(r.line) &&
        original.estimates[item.index].reviewedFor!==state.aspect, '取景或核对状态已变化，请重新导入。');
      const path = edits.get(r.line) ?? original;
      check(path.estimates[item.index].reviewedFor!==state.aspect);
      edits.set(r.line,MovieReview.mark(path,item.index,state.aspect));
    }
    return edits;
  }
  async function sameSource(a,b) {
    return a.size===b.size && await sourceKey(a)===await sourceKey(b);
  }
  root.MovieHandoff = {format,limit,pending,describe,parse,compare,changes,sameSource};
})(globalThis);
