'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../soundstage/movie-follow.js');
require('../soundstage/movie-reframe.js');
const F = MovieFollow;
const make = (kind, i) => ({frame: i, stamp: i*10000, kind,
  ...(kind === 'missing' ? {} : {x: .25+i/100, y: .55, pan: 30+i})});
const draft = kinds => F.proposal(kinds.split('').map((k,i) =>
  make(({m:'matched',a:'anchor','-':'missing'})[k], i)), 1);

test('List each gap once and never extrapolate either edge', () => {
  const d = draft('-a--m-m--');
  assert.deepEqual(d.missing, [
    {from:0,to:1,bounded:false}, {from:2,to:4,bounded:true},
    {from:5,to:6,bounded:true}, {from:7,to:9,bounded:false}
  ]);
  for (const g of d.missing) {
    const i=F.suggestedIndex(g);
    assert.ok(i>=g.from && i<g.to);
  }
  for (const i of [0,1,4,8]) assert.throws(()=>F.bridge(d,i), /另一侧/);
  const d2=F.bridge(d,5);
  assert.equal(d2.path,null);
  assert.equal(d2.missing.length,3);
  assert.equal(d.points[5].kind,'missing');
  assert.equal(d2.points[2],d.points[2]);
});

test('Use presentation time on a variable-rate clip, including fractional crop values', () => {
  const d=draft('a--m');
  Object.assign(d.points[0],{x:.1,y:.9,pan:10});
  Object.assign(d.points[3],{x:.9,y:.1,pan:95,stamp:80000});
  const filled=F.bridge(d,2);
  assert.deepEqual(filled.filled,[{from:1,to:3}]);
  assert.equal(filled.points[1].pan,20.625);
  assert.equal(filled.points[2].pan,31.25);
  assert.ok(Math.abs(filled.points[1].x-.2)<1e-8);
  assert.ok(Math.abs(filled.points[1].y-.8)<1e-8);
  assert.equal(MovieReframe.positionAt(filled.path,20000),31.25);
  assert.deepEqual(filled.path.keys.map(k=>k.frame),[0,3]);
  assert.equal(d.points[1].kind,'missing');
});

test('Keep every manual anchor and both sides of every estimate during simplification', () => {
  const d=draft('mam--mm--mam');
  const one=F.bridge(d,8);
  assert.equal(one.path,null);
  const both=F.bridge(one,3);
  assert.deepEqual(both.path.keys.map(k=>k.frame),[0,1,2,5,6,9,10,11]);
  assert.deepEqual(both.filled,[{from:3,to:5},{from:7,to:9}]);
  assert.ok(both.path.keys.every(k=>Object.keys(k).sort().join(',')==='frame,pan,stamp'));
  assert.deepEqual(F.bridge(F.bridge(d,3),8).path,both.path);
});

test('Reject paths that would erase required evidence or exceed the motion limit', () => {
  assert.equal(draft('a'.repeat(24)).path.keys.length,24);
  assert.throws(()=>draft('a'.repeat(25)), /24/);
  const d=draft('a'.repeat(22)+'mm-mm');
  assert.throws(()=>F.bridge(d,24), /24/);
  assert.equal(d.points[24].kind,'missing');
});

function synthetic() {
  const frames=Array.from({length:20},(_,i)=>i);
  const sample = new Uint8Array(90*64);
  for(let i=0;i<sample.length;i++) sample[i]=(i*i*37+13*i)%251;
  const blank = new Uint8Array(sample.length);
  const planes=new Map(frames.map(i=>[i,i===6 || i===12 ? blank : sample]));
  return {meta:{width:90,height:64,times:frames.map(i=>40000*i)},
    layout:{width:36,height:64,axis:'x'},point:{x:.5,y:.5},size:18,
    signal:new AbortController().signal,progress:()=>{},buffer:{width:90,height:64,frames,planes}};
}

test('Recover each side independently using cached frames without disturbing earlier work', async () => {
  const opts=synthetic();
  const d=await F.follow({...opts,seed:9});
  assert.deepEqual(d.missing.map(g=>[g.from,g.to]),[[0,7],[12,20]]);
  const left=await F.follow({...opts,seed:2,draft:d});
  assert.equal(left.points[8],d.points[8]);
  const partial=F.bridge(left,6);
  const right=await F.follow({...opts,seed:17,draft:partial});
  assert.equal(right.points[6],partial.points[6]);
  assert.equal(right.points[6].kind,'estimated');
  assert.deepEqual(right.missing,[{from:12,to:13,bounded:true}]);
  assert.ok(F.bridge(right,12).path);
  for(const seed of [6,9,17]) await assert.rejects(F.follow({...opts,seed,draft:right}),/缺口/);
});

test('Abort mid-recovery without mutating the draft', async () => {
  const opts=synthetic(), controller=new AbortController();
  const d=await F.follow({...opts,seed:9});
  const before=JSON.stringify(d);
  await assert.rejects(F.follow({...opts,draft:d,seed:19,signal:controller.signal,
    progress:()=>controller.abort()}),{name:'AbortError'});
  assert.equal(JSON.stringify(d),before);
});
