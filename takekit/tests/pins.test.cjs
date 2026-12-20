'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../soundstage/movie-pins.js');
require('../soundstage/movie-review.js');
require('../soundstage/movie-handoff.js');
require('../soundstage/movie-consensus.js');
const P=MoviePins, H=MovieHandoff;
const times=[0,12345,23345,61952,80573,168058,202102,284321];
const gap={from:2,to:6,startUs:23345,endUs:202102,reviewedFor:null};
const row={number:1,from:1,to:8};
async function sample(){
  const state={aspect:'9:16',selected:new Set([1]),rows:[row],
    meta:{file:new Blob(['x']),times,width:320,height:240},
    paths:new Map([[1,{curve:'linear',keys:[1,7].map(frame=>({frame,stamp:times[frame],pan:50})),estimates:[gap]}]])};
  const items=await H.describe(state,H.pending(state));
  const r={...items[0],verdict:'pass',note:'test',pin:{frame:5,at:times[4]-times[1],x:5678,y:3000}};
  return {state,r,doc:{format:P.format,aspect:state.aspect,items:[r]}};
}
test('Clip times are rebased at the padded start with an exclusive boundary',()=>{
  const edges=P.timeline(times,{...gap,row});
  assert.deepEqual(edges,[11000,49607,68228,155713,189757]);
  assert.equal(P.frameAt(edges,10999),-1);
  assert.equal(P.frameAt(edges,189757),-1);
  for(let i=0;i<4;i++) {
    assert.equal(P.frameAt(edges,edges[i]),i);
    assert.equal(P.frameAt(edges,edges[i+1]-1),i);
    assert.equal(P.frameAt(edges,P.center(edges,i)*1e6),i);
  }
  assert.throws(()=>P.timeline(times,{...gap,row,endUs:202103}));
  assert.throws(()=>P.timeline([0,1,2,4,4,6,7],{...gap,row}));
});
test('Letterbox and pillarbox bars are outside the clickable content',()=>{
  const portrait=P.fit(1000,800,720,1280),wide=P.fit(800,800,1280,720);
  assert.deepEqual(portrait,{left:275,width:450,top:0,height:800});
  assert.deepEqual(wide,{left:0,width:800,top:175,height:450});
  assert.equal(P.position(portrait,274,100),null);
  assert.equal(P.position(wide,400,626),null);
  assert.deepEqual(P.position(portrait,500,400),{x:5000,y:5000});
  assert.deepEqual(P.position(wide,800,625),{x:10000,y:10000});
});
test('Coordinates map to the matching point in shifted horizontal or vertical crops',()=>{
  assert.deepEqual(P.project({x:2500,y:8000},[400,0,200,500]),[450,400]);
  assert.deepEqual(P.project({x:7000,y:5000},[0,130,100,80]),[70,170]);
  assert.deepEqual(P.project({x:0,y:10000},[0,0,720,1280]),[0,1280]);
});
test('Malformed pin payloads and misplaced legacy fields fail closed',async()=>{
  const {r,doc}=await sample();
  for(const change of [{x:-1},{y:10001},{x:1.1},{frame:7},{frame:2},{at:r.end},{at:0},
    {extra:'<svg>'},{at:2.2},{frame:'3'},{y:null},{x:undefined}]) {
    assert.throws(()=>H.parse(JSON.stringify({...doc,items:[{...r,pin:{...r.pin,...change}}]})));
  }
  assert.throws(()=>H.parse(JSON.stringify({...doc,format:H.format})));
  assert.throws(()=>H.parse(JSON.stringify({...doc,items:[{...r,pin:undefined}]})));
  assert.equal(H.parse(JSON.stringify({...doc,items:[{...r,pin:null}]})).items[0].pin,null);
});
test('Time mismatch rejects a pin even when its binding and frame range look current',async()=>{
  const {state,r,doc}=await sample();
  assert.equal((await H.compare(state,doc))[0].status,'pass');
  r.pin.at++;
  const [result]=await H.compare(state,H.parse(JSON.stringify(doc)));
  assert.equal(result.status,'stale');
  assert.equal(result.item,undefined);
  assert.throws(()=>H.changes(state,[result]));
});
test('Version 1 and 2 share crop bindings and keep separate frame notes',async()=>{
  const {state,r,doc}=await sample();
  const other=structuredClone(doc);
  other.items[0].pin={frame:3,at:r.start,x:0,y:10000};
  const old=H.parse(JSON.stringify({...doc,format:H.format,items:[{...r,pin:undefined}]}));
  const groups=await MovieConsensus.compare(state,[doc,old,other]);
  assert.equal(groups[0].status,'pass');
  const report=MovieConsensus.report(groups,state.aspect);
  assert.match(report,/#1　通过　原片第 5 帧.*56.78%/);
  assert.match(report,/#3　通过　原片第 3 帧/);
  assert.equal(H.changes(state,groups).size,1);
  other.items[0].verdict='revise';
  assert.equal((await MovieConsensus.compare(state,[doc,old,other]))[0].status,'conflict');
});
