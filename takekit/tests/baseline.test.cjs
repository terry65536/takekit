'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
for(const script of ['lrc','archive','project','reader','cue-core','karaoke',
  'movie-lyrics','movie-batch','movie-reframe','movie-review','movie-baseline','movie-recheck','movie-handoff'])
  require('../soundstage/'+script+'.js');
const open=n=>TakeProject.unpack(new Blob([fs.readFileSync(path.join(__dirname,'../examples/Cloud-Pass-'+n+'.takekit'))]),{movieOnly:true});
async function scene(){
  const doc=await open('composed'),current=doc.tools[0],s=current.state,b=s.batch;
  const meta=MovieLayer.describe(CueMP4.parse(await current.file.arrayBuffer()).video,true);
  const timing=MovieLayer.plan(TakeKaraoke.make(SoundLyrics.compile(s.lyrics),s.movie),meta,s.movie.offset);
  const rows=MovieBatch.resume(meta,timing,b), row=rows[1],paths=new Map(b.rows.map(r=>[r.number,r.motion]));
  const state={meta,paths,aspect:'9:16',selected:new Set([2])};
  const prior=(await open('approved')).tools[0];
  const get=()=>MovieBaseline.recover(state,row,prior,131);
  return {doc,current,b,meta,timing,rows,row,paths,state,prior,get};
}
test('Project readers in Studio and both independent apps remain byte-identical',()=>{
  const src=fs.readFileSync(path.join(__dirname,'../project.js'));
  for(const folder of ['soundstage','coverpress'])assert.deepEqual(src,fs.readFileSync(path.join(__dirname,'..',folder,'project.js')));
});
test('V11 adds only a small reference and removing it writes v10 again',async()=>{
  const {doc,b,get,rows,paths,meta,timing}=await scene();
  const store=MovieRecheck.session();
  store.attach(get());
  b.baselines=store.snapshot(rows,paths);
  const save=()=>TakeProject.pack('Review',0,doc.tools);
  const file=await save();
  const again=await TakeProject.unpack(file,{movieOnly:true});
  assert.deepEqual(again.tools[0].state.batch,b);
  assert.equal(MovieBatch.resume(meta,timing,b).length,3);
  assert.deepEqual(b.baselines.map(e=>e.anchor),[131]);
  const version=async()=>JSON.parse(await TakeProject.prepare('Review',0,doc.tools)[0].blob.text()).version;
  assert.equal(await version(),11);
  delete b.baselines;
  assert.equal(await version(),10);
  const change=file.size-(await save()).size;
  assert.ok(change>0 && change<1024,change);
});
test('Malformed references cannot pass project validation or hide user text',async()=>{
  const {doc,b,get}=await scene();
  const {ref}=get();
  for(const bad of [[],null,true,[ref,ref],[{...ref,line:3}],[{...ref,note:'private'}],[{...ref,anchor:132}],
    [{...ref,aspect:'source'}],[{...ref,keys:[]}],[{...ref,curve:'other'}],[{...ref,keys:[...ref.keys,ref.keys[0]]}],
    [{...ref,keys:[{...ref.keys[0],pan:101}]}]]){
    b.baselines=bad;
    assert.throws(()=>TakeProject.prepare('test',0,doc.tools));
  }
});
test('Stale timestamps and identical crops fail before restore even on excluded rows',async()=>{
  const {meta,b,get,timing}=await scene();
  const {ref}=get();
  b.rows[1].selected=false;
  const invalid=structuredClone(ref);
  invalid.keys[2].stamp++;
  b.baselines=[invalid];
  assert.throws(()=>MovieBatch.resume(meta,timing,b),/关键帧/);
  b.baselines=[{...ref,keys:b.rows[1].motion.keys}];
  assert.throws(()=>MovieBatch.resume(meta,timing,b),/取景相同/);
});
test('Source matching checks actual bytes even when file names and sizes match',async()=>{
  const {prior,current}=await scene();
  assert.equal(await MovieHandoff.sameSource(prior.file,current.file),true);
  const bytes=new Uint8Array(await current.file.arrayBuffer());
  bytes[bytes.length-1]^=1;
  assert.equal(await MovieHandoff.sameSource(current.file,new File([bytes],current.file.name)),false);
});
test('Wrong layout, boundary, stale motion, already reviewed and unrelated crops stay separate',async()=>{
  const {prior,get,state,paths}=await scene(), old=prior.state.batch.rows[1];
  old.from++;
  assert.throws(get,/起止帧/); old.from--;
  prior.state.batch.output.aspect='16:9';
  assert.throws(get,/画幅/); prior.state.batch.output.aspect='9:16';
  old.motion.keys[0].stamp++;
  assert.throws(get,/关键帧/);old.motion.keys[0].stamp--;
  paths.set(2,MovieReview.mark(paths.get(2),0,state.aspect));
  assert.throws(get,/已核对/);
  old.motion=paths.get(2);
  assert.throws(get,/取景相同/);
});
test('A VFR change between two identical estimates does not create a false positive',()=>{
  const times=[0,9000,31000,66000,93000,145000,167000,222000,261000];
  const key=(frame,pan)=>({frame,stamp:times[frame],pan});
  const a={curve:'linear',keys:[key(0,50),key(8,50)]};
  const path={...a,estimates:[{from:1,to:3},{from:5,to:7}]};
  const meta={width:1280,height:720,times};
  const test=()=>MovieBaseline.measure(meta,{from:0,to:9},path,a,2,'9:16');
  a.keys=[key(2,50),key(3,80),key(5,50)];
  assert.throws(test,/取景相同/);
  a.keys[2]=key(6,50);
  assert.deepEqual(test(),{indices:[1],anchor:6});
});
test('A saved reference survives review changes but never drifts to another edit',async()=>{
  const {get,rows,paths,state,row}=await scene();
  const store=MovieRecheck.session(),now=paths.get(2);
  store.attach(get());
  const snapshot=store.snapshot(rows,paths);
  assert.equal(store.find(state,row).comparison.anchor,131);
  paths.set(2,MovieReview.mark(now,0,state.aspect));
  assert.equal(store.find(state,row),null);
  assert.deepEqual(store.snapshot(rows,paths),snapshot);
  paths.set(2,structuredClone(now));
  assert.deepEqual(store.snapshot(rows,paths),[]);
  paths.set(2,now);
  assert.deepEqual(store.snapshot(rows,paths),snapshot);
  store.clear();
  assert.deepEqual(store.snapshot(rows,paths),[]);
});
