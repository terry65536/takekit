'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
for (const name of ['lrc','archive','project','reader','cue-core','karaoke',
  'movie-lyrics','movie-batch','movie-reframe','movie-review'])
  require('../soundstage/' + name + '.js');
const R = MovieReview;
const fixture = name => TakeProject.unpack(new Blob([fs.readFileSync(
  path.join(__dirname,'../examples/Cloud-Pass-' + name + '.takekit'))]), {movieOnly:true});
const times = [0,2,3,9,10,14,15,18,26,28,33,36,42,51,52,58,62].map(x=>x*40000);
function sample() {
  const path = {curve:'linear', keys:[0,2,7,10,12,15].map(frame=>
    ({frame,pan:frame,stamp:times[frame]}))};
  const points = [0,2,5,7,10,11,12,15].map(frame=>({frame}));
  return R.attach({points,path,filled:[{from:2,to:3},{from:5,to:6}]},times);
}
test('Expand sparse estimates to source frames with exact presentation times', () => {
  const path=sample();
  assert.deepEqual(path.estimates,[
    {from:3,to:7,startUs:360000,endUs:720000,reviewedFor:null},
    {from:11,to:12,startUs:1440000,endUs:1680000,reviewedFor:null},
  ]);
  assert.equal(R.attach({path,filled:[]},times),path);
  assert.equal(R.attach({path:null,filled:[{}]},times),null);
});
test('Scope reviews to the aspect and reopen only affected spans after key edits', () => {
  const raw=sample();
  const path=R.mark(R.mark(raw,0,'9:16'),1,'9:16');
  const status=p=>p.estimates.map(e=>e.reviewedFor);
  assert.deepEqual(status(raw),[null,null]);
  assert.deepEqual(status(R.mark(path,0,'9:16')),[null,'9:16']);
  assert.deepEqual(status(R.mark(path,1,'1:1')),['9:16','1:1']);
  const check = (i,expected) => {
    const next=MovieReframe.putKey(path,{frame:i,stamp:times[i],pan:75});
    assert.deepEqual(status(R.edited(path,next,i)), expected);
  };
  for (const i of [2,4,7]) check(i,[null,'9:16']);
  for (const i of [10,11,12]) check(i,['9:16',null]);
  for (const i of [0,8,15]) check(i,['9:16','9:16']);
  assert.deepEqual(status(R.edited(path,{...path,curve:'smooth'})),[null,null]);
  assert.deepEqual(status(path),['9:16','9:16']);
  assert.equal(R.edited(path,null,7),null);
});
test('Pending navigation skips reviewed ranges, wraps around, keeps unselected rows', () => {
  const rows=[{number:2,from:0,to:16},{number:4,from:0,to:16}];
  const paths=new Map([[4,sample()],[2,R.mark(sample(),0,'9:16')]]);
  const queue=R.entries(rows,paths,'9:16');
  assert.deepEqual(queue.map(e=>e.done),[true,false,false,false]);
  assert.ok(R.entries(rows,paths,'1:1').every(e=>!e.done));
  assert.equal(R.nextPending(queue,1,0),queue[1]);
  assert.equal(R.nextPending(queue,2,11),queue[2]);
  assert.equal(R.nextPending(queue,4,12),queue[1]);
  assert.equal(R.nextPending([],2,1),undefined);
});
test('Playback handles clip edges and uses time padding on nonuniform samples', () => {
  const queue=R.entries([{number:1,from:1,to:14}],new Map([[1,sample()]]),'9:16');
  assert.deepEqual(R.context(queue[0],times),{start:1,end:8,middle:4});
  assert.deepEqual(R.context(queue[1],times),{start:8,end:13,middle:11});
  const csv=R.report(queue,times,new Set([1]),'9:16').trim().split('\r\n');
  assert.equal(csv[1],'1,1,9:16,0,4,7,360000,720000,280000,640000');
  assert.equal(csv[2],'1,1,9:16,0,12,12,1440000,1680000,1360000,1600000');
});
test('Old projects stay v9. Save review progress as v10 without changing the movie', async () => {
  const {name,tools}=await fixture('recovered');
  const state=tools[0].state, row=state.batch.rows[0];
  const version=async()=>JSON.parse(await TakeProject.prepare(name,0,tools)[0].blob.text()).version;
  assert.equal(await version(),9);
  row.motion.estimates=[{from:30,to:53,startUs:1200000,endUs:2120000,reviewedFor:'9:16'}];
  assert.equal(await version(),10);
  const reopened=await TakeProject.unpack(await TakeProject.pack(name,0,tools),{movieOnly:true});
  assert.deepEqual(reopened.tools[0].state,state);
  assert.deepEqual(await reopened.tools[0].file.arrayBuffer(),await tools[0].file.arrayBuffer());
  delete row.motion.estimates;
  assert.equal(await version(),9);
});
test('Strict validation of overlap, ordering, times, bounds and review states', async () => {
  const {name,tools}=await fixture('review');
  const row=tools[0].state.batch.rows[0], m=row.motion, e=m.estimates[0];
  for(const bad of [[],null,{},[e,e],[{...e,extra:1}],[{...e,reviewedFor:true}],
    [{...e,reviewedFor:'source'}],[{...e,from:row.from}],[{...e,to:row.to}],
    [{...e,from:32.5}],[{...e,from:e.to}],[{...e,endUs:e.startUs}],
    [e,{...e,from:e.to,to:e.to+2,startUs:e.endUs+1,endUs:e.endUs+4}]]) {
    m.estimates=bad;
    assert.throws(()=>TakeProject.prepare(name,0,tools));
  }
});
test('Reject stale estimate timestamps even in an unselected line', async () => {
  const {tools}=await fixture('review');
  const s=tools[0].state;
  const meta=MovieLayer.describe(CueMP4.parse(await tools[0].file.arrayBuffer()).video,true);
  const pack=TakeKaraoke.make(SoundLyrics.compile(s.lyrics),s.movie);
  const timing=MovieLayer.plan(pack,meta,s.movie.offset);
  assert.equal(MovieBatch.resume(meta,timing,s.batch).length,3);
  s.batch.rows[1].selected=false;
  const e=s.batch.rows[1].motion.estimates[0];
  for(const key of ['startUs','endUs']) {
    e[key]++;
    assert.throws(()=>MovieBatch.resume(meta,timing,s.batch),/帧时间/);
    e[key]--;
  }
});
