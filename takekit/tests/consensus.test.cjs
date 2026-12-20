'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../soundstage/movie-review.js');
require('../soundstage/movie-handoff.js');
require('../soundstage/movie-consensus.js');
const H = MovieHandoff, C = MovieConsensus;

async function fixture() {
  const times = [0,40000,80000,130000,199000,240000,280000,320000];
  const state = {
    meta:{times, width:1280, height:720, file:new Blob(['A'])}, aspect:'9:16',
    rows:[{number:1,from:0,to:8}], selected:new Set([1]),
    paths:new Map([[1, {curve:'linear',keys:[0,7].map(frame=>({frame,stamp:times[frame],pan:50})),
      estimates:[1,4].map(from=>({from,to:from+2,startUs:times[from],endUs:times[from+2],reviewedFor:null}))}]]),
  };
  const items = await H.describe(state,H.pending(state));
  function receipt(...verdicts) {
    return H.parse(JSON.stringify({format:H.format,aspect:state.aspect,
      items:verdicts.map((verdict,i)=>verdict && {...items[i],verdict,note:''}).filter(Boolean)}));
  }
  return {state,receipt};
}
const kinds = groups=>groups.map(g=>g.status);
test('No majority override. Missing, open or revise veto a pass regardless of input order',async()=>{
  const {state,receipt} = await fixture();
  const a=receipt('pass','pass'), b=receipt('pass','revise'), c=receipt('open','pass');
  for(const order of [[a,b,c],[c,b,a],[b,c,a]]) {
    const groups=await C.compare(state,order);
    assert.deepEqual(kinds(groups),['open','conflict']);
    for(const group of groups) assert.throws(()=>H.changes(state,[group]));
  }
  const part=receipt(null,'pass');
  assert.deepEqual(kinds(await C.compare(state,[a,part])),['missing','pass']);
  assert.deepEqual(kinds(await C.compare(state,[b,receipt('pass','revise')])),['pass','revise']);
});
test('All combinations of three incoming decisions gate the same eligible range',async()=>{
  const {state,receipt}=await fixture();
  const values=['pass','revise','open',null];
  for(const a of values) for(const b of values) for(const c of values) {
    const votes=[a,b,c];
    const groups=await C.compare(state,votes.map(v=>receipt(v,'pass')));
    const eligible=groups.filter(g=>g.status==='pass');
    assert.equal(eligible.length,votes.every(v=>v==='pass')?2:1);
    const edits=H.changes(state,eligible);
    assert.equal(edits.size,1);
    assert.equal(edits.get(1).estimates[0].reviewedFor,eligible.length===2?'9:16':null);
    assert.equal(edits.get(1).estimates[1].reviewedFor,'9:16');
  }
  assert.ok(state.paths.get(1).estimates.every(e=>e.reviewedFor===null));
});
test('Stale bindings or shifted times never outvote a current receipt',async()=>{
  const {state,receipt}=await fixture();
  const a=receipt('pass','pass'), b=receipt('pass','pass');
  b.items[0].binding='f'.repeat(64);
  b.items[1].end++;
  for(const order of [[a,b],[b,a]]) {
    const groups=await C.compare(state,order);
    assert.deepEqual(kinds(groups),['stale','stale']);
    assert.throws(()=>H.changes(state,groups));
    assert.throws(()=>H.changes(state,[{...groups[0],status:'pass'}]));
  }
  b.aspect='1:1';
  await assert.rejects(C.compare(state,[a,b]),/第 2 份.*画幅/);
});
test('Do not reapply local checks or transfer to a new selection, movie or aspect',async()=>{
  const {state,receipt}=await fixture();
  const docs=[receipt('pass','pass'),receipt('pass','pass')];
  const groups=await C.compare(state,docs);
  assert.deepEqual(kinds(groups),['pass','pass']);
  for(const changed of [{aspect:'1:1'}, {selected:new Set()}, {meta:{...state.meta,file:new Blob(['B'])}}])
    assert.throws(()=>H.changes({...state,...changed},groups));
  state.selected.clear();
  assert.deepEqual(kinds(await C.compare(state,docs)),['excluded','excluded']);
  state.selected.add(1);
  state.paths.set(1,MovieReview.mark(state.paths.get(1),0,state.aspect));
  assert.throws(()=>H.changes(state,groups));
  assert.deepEqual(kinds(await C.compare(state,docs)),['same','pass']);
});
test('Merge the union by original frame range. Keep note order without embedding hashes or paths',async()=>{
  const {state,receipt}=await fixture();
  const a=receipt(null,'revise'), b=receipt('pass','pass');
  a.items[0].note='A\nB\u2028伪造标题';
  b.items.reverse();
  const groups=await C.compare(state,[a,b]);
  assert.deepEqual(groups.map(g=>g.r.first),[2,5]);
  const txt=C.report(groups,state.aspect);
  assert.match(txt,/#1　未提供/);
  assert.match(txt,/A\\nB\\u2028伪造标题/);
  assert.match(txt,/#2　通过/);
  assert.ok(!txt.includes(a.items[0].binding));
});
test('Atomic file validation, UTF-8, cancellation and size limits',async()=>{
  const {state,receipt}=await fixture();
  const doc=receipt('pass','pass');
  const f=new Blob([JSON.stringify(doc)]);
  assert.equal((await C.read([f,f])).length,2);
  await assert.rejects(C.read([f,new Blob(['{}'])]),/第 2 份/);
  await assert.rejects(C.read([new Blob([Uint8Array.of(0xff)])]),/第 1 份/);
  await assert.rejects(C.read([{size:H.limit},f]),/32 MiB/);
  await assert.rejects(C.read(Array(13).fill(f)),/12/);
  await assert.rejects(C.compare(state,[{items:Array(20000)},doc]),/20,000|过多/);
  const ctrl=new AbortController();
  ctrl.abort();
  await assert.rejects(C.read([f],ctrl.signal),{name:'AbortError'});
  await assert.rejects(C.compare(state,[doc,doc],ctrl.signal),{name:'AbortError'});
});
