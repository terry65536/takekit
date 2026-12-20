'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../soundstage/movie-review.js');
require('../soundstage/movie-handoff.js');
const H=MovieHandoff;
function setup() {
  const rows=[{number:1,from:0,to:10},{number:2,from:10,to:20}];
  const times=Array.from({length:20},(_,i)=>i*40000);
  const paths=new Map(rows.map(r=>[r.number,{
    curve:'linear',
    keys:[r.from,r.from+5,r.to-1].map(frame=>({frame,stamp:times[frame],pan:25+frame})),
    estimates:[r.from+1,r.from+6].map(from=>({
      from,to:from+2,startUs:times[from],endUs:times[from+2],reviewedFor:null,
    })),
  }]));
  return {rows,paths,aspect:'9:16',selected:new Set([1,2]),
    meta:{times,file:new Blob(['source A']),width:1280,height:720}};
}
async function receipt(state) {
  const items=await H.describe(state,H.pending(state));
  return {format:H.format,aspect:state.aspect,items:items.map(i=>({...i,verdict:'pass',note:''}))};
}
test('Hand off selected pending ranges only, with times relative to each individual clip',async()=>{
  const state=setup();
  state.paths.get(2).estimates[1].reviewedFor='9:16';
  state.selected.delete(1);
  const {items}=await receipt(state);
  assert.equal(items.length,1);
  assert.deepEqual([items[0].line,items[0].first,items[0].last,items[0].start,items[0].end],
    [2,12,13,40000,120000]);
  assert.match(items[0].binding,/^[a-f0-9]{64}$/);
});
test('Only chosen passes are applied and multiple edits on one path compose immutably',async()=>{
  const state=setup(), doc=await receipt(state);
  doc.items[2].verdict='revise';
  doc.items[2].note='<img> 文本说明';
  doc.items[3].verdict='open';
  const result=await H.compare(state,H.parse(JSON.stringify(doc)));
  assert.deepEqual(result.map(m=>m.status),['pass','pass','revise','open']);
  assert.throws(()=>H.changes(state,result));
  const edited=H.changes(state,result.slice(0,2));
  assert.equal(edited.size,1);
  assert.equal(edited.get(1).keys,state.paths.get(1).keys);
  assert.deepEqual(edited.get(1).estimates.map(e=>e.reviewedFor),['9:16','9:16']);
  assert.ok(state.paths.get(1).estimates.every(e=>e.reviewedFor===null));
  assert.throws(()=>H.changes(state,[result[0],result[0]]));
});
test('Replayed receipts, unselected lines and pending notes cannot revert local review',async()=>{
  const state=setup(), doc=await receipt(state);
  state.selected.delete(1);
  state.paths.get(2).estimates[0].reviewedFor='9:16';
  doc.items[2].verdict='revise';
  let result=await H.compare(state,doc);
  assert.deepEqual(result.map(m=>m.status),['excluded','excluded','revise','pass']);
  assert.throws(()=>H.changes(state,result.slice(2,3)));
  doc.items[2].verdict='pass';
  result=await H.compare(state,doc);
  assert.equal(result[2].status,'same');
  assert.equal(state.paths.get(2).estimates[0].reviewedFor,'9:16');
  state.paths.set(2,{...state.paths.get(2)});
  assert.throws(()=>H.changes(state,[result[3]]),/变化/);
});
test('Changed sources and paths never transfer approval to the wrong frames',async()=>{
  const doc=await receipt(setup());
  for(const mutate of [
    s=>s.paths.get(1).keys[1].pan++,
    s=>s.paths.get(1).curve='smooth',
    s=>s.paths.get(1).estimates[0].startUs++,
    s=>s.rows[0].to--,
    s=>s.paths.delete(1),
  ]) {
    const s=setup();mutate(s);
    assert.deepEqual((await H.compare(s,doc)).map(m=>m.status),['stale','stale','pass','pass']);
  }
  const s=setup();
  s.meta.file=new Blob(['source B']);
  assert.ok((await H.compare(s,doc)).every(m=>m.status==='stale'));
  s.aspect='1:1';
  await assert.rejects(H.compare(s,doc),/画幅/);
});
test('Reject malformed, duplicate, out-of-order time and unexpected fields',async()=>{
  const doc=await receipt(setup());
  const base=doc.items[0];
  for(const patch of [{line:0},{last:0},{first:3.4},{start:base.end},{binding:'wrong'},
    {extra:true},{note:'a'.repeat(161)},{note:'a\u0000'},{verdict:'passed'}]) {
    assert.throws(()=>H.parse(JSON.stringify({...doc,items:[{...base,...patch}]})));
  }
  assert.throws(()=>H.parse(JSON.stringify({...doc,items:[base,base]})),/重复/);
  for(const s of ['null','[]','{}','bad',JSON.stringify({...doc,format:'old'})]) assert.throws(()=>H.parse(s));
});
test('Cache source reads by Blob identity and honor cancellation before saving',async()=>{
  const state=setup(), file=state.meta.file;
  const read=file.arrayBuffer.bind(file);
  let n=0;
  file.arrayBuffer=()=>{n++;return read()};
  const doc=await receipt(state);
  await H.compare(state,doc);
  const c=new AbortController();c.abort();
  await assert.rejects(H.compare(state,doc,c.signal),{name:'AbortError'});
  assert.equal(n,1);
});
