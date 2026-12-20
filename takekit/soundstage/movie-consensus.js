(function(root) {
  'use strict';
  const api = MovieHandoff;
  const labels = {
    pass:'一致通过', conflict:'意见分歧', revise:'需调整', open:'待核', missing:'回执不全',
    stale:'版本不符', excluded:'未勾选', same:'已核对',
  };
  const decisions = {pass:'通过', revise:'需调整', open:'待核'};
  const maxFiles = 12, maxEntries = 20000;
  function check(ok, message) {
    if (!ok) throw Error(message);
  }
  async function read(files, signal) {
    check(files.length && files.length<=maxFiles,'每次请选择 1 至 12 份 JSON 回执。');
    check(files.reduce((sum,f)=>sum+f.size,0)<=api.limit,'回执合计超过 32 MiB，请分批导入。');
    const docs = [];
    let total = 0;
    for (const file of files) {
      signal?.throwIfAborted();
      const number = docs.length+1;
      let doc;
      try {
        const bytes = await file.arrayBuffer();
        doc = api.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
      } catch(e) {
        throw Error('第 '+number+' 份回执无法读取。'+e.message);
      }
      signal?.throwIfAborted();
      total += doc.items.length;
      check(total<=maxEntries,'回执记录合计超过 20,000 条，请缩小范围。');
      docs.push(doc);
    }
    return docs;
  }
  function classify(votes, local) {
    if (votes.some(v=>v?.status==='stale')) return 'stale';
    if (local.status==='excluded') return 'excluded';
    const verdicts = new Set(votes.map(v=>v?.r.verdict));
    if (verdicts.has('revise')) return verdicts.has('pass') ? 'conflict' : 'revise';
    if (verdicts.has(undefined)) return 'missing';
    if (verdicts.has('open')) return 'open';
    return local.item.done ? 'same' : 'pass';
  }
  async function compare(state, docs, signal) {
    check(docs.length && docs.length<=maxFiles,'请选择 1 至 12 份回执。');
    check(docs.reduce((n,d)=>n+d.items.length,0)<=maxEntries,'回执记录过多。');
    docs.forEach((doc,i)=>check(doc.aspect===state.aspect,
      '第 '+(i+1)+' 份回执画幅为 '+doc.aspect+'，请仅选择 '+state.aspect+' 的回执。'));
    // Match the local movie and paths once for the entire batch. A missing slot
    // is an explicit non-approval, even when every available vote is a pass.
    const all = await api.compare(state, {aspect:state.aspect, items:docs.flatMap(d=>d.items)}, signal);
    const ranges = new Map();
    let offset = 0;
    docs.forEach((doc,i)=>{
      for (const r of doc.items) {
        const id = [r.line,r.first,r.last].join('/');
        if (!ranges.has(id)) ranges.set(id,Array(docs.length).fill(null));
        const slots = ranges.get(id);
        check(!slots[i],'同一份回执中有重复区间。');
        slots[i] = all[offset++];
      }
    });
    return Array.from(ranges.values(), votes=>{
      const local = votes.find(v=>v?.item) || votes.find(Boolean);
      const status = classify(votes,local);
      return {...local, status, votes};
    }).sort((a,b)=>a.r.line-b.r.line || a.r.first-b.r.first || a.r.last-b.r.last);
  }
  function decision(v) {
    if (!v) return '未提供';
    return (v.status==='stale'?'版本不符 · ':'')+decisions[v.r.verdict];
  }
  function name(r) {
    return '第 '+r.line+' 句 · '+r.first+'–'+r.last+' 帧';
  }
  function report(groups,aspect) {
    const n = groups[0].votes.length;
    const lines = ['TakeKit 取景复核意见清单','画幅 '+aspect+'　'+n+' 份回执　'+groups.length+' 个区间',
      '按导入顺序编号。此清单记录比对结果，不代表已应用。仅含至少一份回执提及的区间。'];
    for (const g of groups) {
      lines.push('',name(g.r)+'　'+labels[g.status]+(g.item?.done?'　（本地已核对）':''));
      g.votes.forEach((v,i)=>{
        const note = v?.r.note, p=v?.r.pin;
        const spot=p?'　原片第 '+p.frame+' 帧 · 短片 '+p.at+' µs · 左起 '+p.x/100+'% · 顶起 '+p.y/100+'%':'';
        // Quote comments on a single physical line, even with embedded newlines.
        lines.push('  #'+(i+1)+'　'+decision(v)+spot+(note?'　留言 '+JSON.stringify(note)
          .replace(/[\u0085\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,
            c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')):''));
      });
    }
    return lines.join('\r\n')+'\r\n';
  }
  root.MovieConsensus = {read, compare, name, labels, decision, report};
})(globalThis);
