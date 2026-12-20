'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
for(const m of ['reframe','review','recheck']) require('../soundstage/movie-'+m+'.js');
const {session,panels,dimensions,twin}=MovieRecheck;
function fixture(){
  const row={number:4,from:0,to:50};
  const state={aspect:'9:16',selected:new Set([4]),paths:new Map()};
  const path={keys:[{frame:7,stamp:75000,pan:13}],curve:'linear',
    estimates:[[3,6],[7,9],[12,15],[20,25]].map(([from,to])=>({from,to,reviewedFor:null}))};
  const next={...path,keys:[{...path.keys[0],pan:28}]};
  state.paths.set(4,next);
  const store=session();
  store.remember({row,path,pin:{frame:8},aspect:state.aspect},{path:next,from:6,to:20});
  return {store,state,row,next,path};
}
test('Only intersecting pending intervals of this selected line enter a recheck',()=>{
  const {store,state,row,next}=fixture();
  const first=store.find(state,row);
  assert.deepEqual(first.items.map(e=>e.from),[7,12]);
  assert.equal(first.comparison.anchor,8);
  const marked=MovieReview.mark(next,1,'9:16');
  state.paths.set(4,marked);
  assert.equal(store.find(state,row).comparison.anchor,13);
  state.paths.set(4,MovieReview.mark(marked,2,'9:16'));
  assert.equal(store.find(state,row),null);
  state.paths.set(4,next);
  assert.deepEqual(store.find(state,row),first);
});
test('Selection, curve, key edits, clip edges, aspect and project lifetime gate comparison',()=>{
  const {store,state,row,next}=fixture();
  for(const changes of [{selected:new Set()},{aspect:'1:1'},{paths:new Map()},
      {paths:new Map([[4,{...next,curve:'smooth'}]])},{paths:new Map([[4,structuredClone(next)]])}])
    assert.equal(store.find({...state,...changes},row),null);
  assert.equal(store.find(state,{...row,to:53}),null);
  store.clear();
  assert.equal(store.find(state,row),null);
});
test('Comparison does not retain old pin, verdict or note in the renderer input',()=>{
  const {store,state,row}=fixture();
  const {old}=store.find(state,row).comparison;
  assert.deepEqual(Object.keys(old).sort(),['curve','keys']);
});
test('Two even panels fit a single encode for portrait, square and landscape',()=>{
  for(const [w,h,width,height] of [[1080,1920,1080,960],[1920,1080,960,1080],[1080,1080,1440,720],[360,640,720,640],[640,360,640,720]]){
    const d=dimensions({width:w,height:h});
    assert.equal(d.width,width);assert.equal(d.height,height);
    assert.equal(d.stacked,w>h);
    assert.equal(d.dx%2+d.dy%2,0);
  }
});
test('Solo and twin modes keep all pointer coordinates relative to the newer half',()=>{
  for(const [width,height] of [[300,586],[730,300],[1024,1024]])
    for(const stacked of [false,true]) for(const solo of [false,true]){
      const {old,next,video}=panels(width,height,stacked?960:1080,stacked?1080:960,stacked,solo);
      assert.ok(Math.abs(next.left+next.width-video.left-video.width)<1e-8);
      assert.ok(Math.abs(next.top+next.height-video.top-video.height)<1e-8);
      assert.ok(next.left>=-1e-8 && next.top>=-1e-8);
      assert.equal(next.width,old.width);
      assert.equal(next.height,old.height);
      if(solo){
        assert.ok(Math.abs(next.left*2+next.width-width)<1e-8);
        assert.ok(Math.abs(next.top*2+next.height-height)<1e-8);
      }
    }
});
test('Both panels evaluate the same VFR timestamp with separate saved transforms',()=>{
  const keys=[{stamp:2000,pan:10},{stamp:30000,pan:80}];
  const path={curve:'linear',keys};
  const newer={curve:'linear',keys:keys.map(k=>({...k,pan:k.pan+7}))};
  let depth=0;
  const ctx={save(){depth++;},restore(){depth--;},translate(){},scale(){},beginPath(){},rect(){},clip(){}};
  const values=[];
  const pair=twin({width:720,height:1280,paint:(_,img,x)=>{values.push(x);}},path,newer);
  pair.target.paint(ctx,{canvas:{}},0,12.347);
  assert.deepEqual(values,[path,newer].map(p=>MovieReframe.positionAt(p,12347)));
  let captions=0;
  assert.equal(pair.caption(ctx,12.347,()=>++captions>0),true);
  assert.equal(captions,2);
  assert.throws(()=>pair.caption(ctx,0,()=>{throw Error('caption error');}));
  assert.equal(depth,0);
  assert.throws(()=>pair.target.paint(ctx,{},1,0));
});
