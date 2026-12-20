'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../soundstage/movie-reframe.js');
require('../soundstage/movie-compose.js');
const {plan}=MovieCompose;
function scene(vertical=false) {
  const times=Array.from({length:40},(_,i)=>10000*i+i*i*1234);
  const key=(frame,pan)=>({frame,stamp:times[frame],pan});
  const path={curve:'smooth',keys:[key(1,10),key(7,35),key(14,55),key(21,72),key(30,75)],
    estimates:[[1,2],[2,4],[8,11],[14,16],[21,22],[24,25]].map(([from,to])=>(
      {from,to,startUs:times[from],endUs:times[to],reviewedFor:'1:1'}))};
  const meta={times,width:vertical?500:1000,height:vertical?1000:500};
  const layout={width:500,height:500,axis:vertical?'y':'x'};
  const pin={frame:10,at:times[9]-times[1],x:6400,y:3200};
  return {meta,layout,row:{from:1,to:34},path,pin};
}
const pos=(s,k)=>MovieReframe.positionAt(s.path,s.meta.times[k]);
test('Linked composition preserves the exact easing profile between shifted keys on a VFR timeline',()=>{
  const s=scene(), old=structuredClone(s);
  const r=plan(s,.5,'linked');
  assert.equal(r.changed,2);
  assert.deepEqual(r.path.keys.map(k=>k.pan),[10,49,69,72,75]);
  for(let i=7;i<=14;i++) assert.ok(Math.abs(pos({...s,path:r.path},i)-pos(s,i)-14)<1e-8);
  assert.equal(r.actual,.5);
  assert.deepEqual(s,old);
  assert.equal(r.path.curve,'smooth');
  assert.deepEqual(r.path.keys.map(k=>k.stamp),s.path.keys.map(k=>k.stamp));
});
test('Only estimated intervals overlapping changed frames need a fresh review',()=>{
  const s=scene(), r=plan(s,.5,'linked');
  assert.deepEqual([r.from,r.to,r.reset],[2,21,3]);
  assert.deepEqual(r.path.estimates.map(e=>e.reviewedFor),['1:1',null,null,null,'1:1','1:1']);
  for(const i of [1,21,22,30,33]) assert.equal(pos(s,i),pos({...s,path:r.path},i));
  const one=plan(s,.5,'single');
  assert.deepEqual([one.from,one.to,one.reset],[8,14,1]);
  assert.equal(one.insert,true);
  assert.equal(one.path.keys.length,6);
  assert.equal(one.path.keys[2].stamp,s.meta.times[9]);
  assert.ok(Math.abs(one.actual-.5)<=.005);
});
test('Vertical crops use y, preserve x and keep the same source location',()=>{
  const s=scene(true), r=plan(s,2/3,'linked');
  assert.ok(Math.abs(r.actual-2/3)<.005);
  const oldCrop=MovieReframe.windowAt(s.meta,s.layout,r.pan).crop;
  const newCrop=MovieReframe.windowAt(s.meta,s.layout,r.actualPan).crop;
  assert.equal(oldCrop[0],newCrop[0]);
  assert.ok(Math.abs(oldCrop[1]+.32*oldCrop[3]-newCrop[1]-r.actual*newCrop[3])<.0001);
});
test('Crop limits cap both linked offsets equally, and an unreachable move is a no-op',()=>{
  const s=scene();
  s.path.keys[2].pan=97;
  const r=plan(s,.33,'linked');
  assert.equal(r.bounded,true);
  assert.deepEqual(r.path.keys.map(k=>k.pan),[10,38,100,72,75]);
  s.path.keys[2].pan=100;
  const blocked=plan(s,.33,'linked');
  assert.equal(blocked.changed,0);
  assert.equal(blocked.path,s.path);
  assert.equal(plan(s,.64,'single').changed,0);
});
test('24-key paths allow linked moves and existing-key edits, and refuse insertion',()=>{
  const s=scene();
  s.path.keys=s.meta.times.map((stamp,frame)=>({frame,stamp,pan:40})).filter(k=>k.frame>0&&k.frame!==9).slice(0,24);
  assert.equal(plan(s,.5,'linked').changed,2);
  assert.match(plan(s,.5,'single').why,/24/);
  s.pin.frame=11;
  s.pin.at=s.meta.times[10]-s.meta.times[1];
  for(const mode of ['linked','single']) {
    const r=plan(s,.5,mode);
    assert.equal(r.changed,1);
    assert.equal(r.insert,false);
    assert.equal(r.path.keys.length,24);
    assert.equal(r.path.keys.find(k=>k.frame===10).pan,54);
  }
});
test('A held key can move at either end and a one-frame neighbor is flagged',()=>{
  const s=scene();
  s.path.keys=[s.path.keys[1]];
  const r=plan(s,.5,'linked');
  assert.deepEqual([r.changed,r.from,r.to],[1,1,34]);
  s.pin.frame=9;
  s.pin.at=s.meta.times[8]-s.meta.times[1];
  assert.ok(plan(s,.5,'single').near);
});
test('Wrong time, pin, axis, mode, aspect or missing annotation never produce an edit',()=>{
  for(const mutate of [s=>s.pin.at++,s=>s.pin.x=-1,s=>s.pin.y=10001,s=>s.path.estimates=[],
    s=>s.layout.axis='y',s=>s.meta.width=s.meta.height,s=>s.pin.frame=40]){
    const s=scene();mutate(s);
    assert.throws(()=>plan(s,.5,'linked'));
  }
  assert.throws(()=>plan(scene(),.5,'guess'));
  assert.throws(()=>plan(scene(),NaN,'single'));
});
