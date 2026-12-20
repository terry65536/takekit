'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../soundstage/movie-follow.js');
require('../soundstage/movie-reframe.js');
const F = MovieFollow;
function plane(points=[], lift=0) {
  const p = new Uint8Array(90*64).fill(32+lift);
  for (const [x,y] of points) {
    for (let a=-5;a<=5;a++) for (let b=-5;b<=5;b++)
      p[(y+b)*90+x+a]=lift+42+((a+6)*33+(b+9)*73+(b*a)*9)%181;
  }
  return p;
}
test('Sampling preserves first, last, and the clicked frame without duplicates', () => {
  for (const n of [2,3,30,239,240,241,999,40000]) {
    const seed=8+Math.floor(n/3), frames=F.sampleFrames(8,8+n,seed);
    assert.ok(frames.includes(seed));
    assert.equal(frames[0],8);
    assert.equal(frames.at(-1),n+7);
    assert.ok(frames.length<=240);
    assert.ok(frames.every((f,i)=>!i || f>frames[i-1]));
    if (n<=239) assert.equal(frames.length,n);
  }
  assert.throws(()=>F.sampleFrames(4,5,4));
  assert.throws(()=>F.sampleFrames(1,7,7));
});
test('A moving pattern is located before and after its anchor despite brightness changes', () => {
  const find=F.tracker(plane([[45,30]]),90,64,45,30,5);
  for (const [x,y] of [[50,32],[37,27],[45,30]]) {
    const hit=find(plane([[x,y]],20),{x:45,y:30});
    assert.ok(Math.abs(hit.x-x)<0.3 && Math.abs(hit.y-y)<0.3);
  }
});
test('Refuse a blank patch, an off-frame patch and ambiguous matches', () => {
  assert.throws(()=>F.tracker(plane(),90,64,45,30,5),/明暗/);
  assert.throws(()=>F.tracker(plane(),90,64,3,30,5),/边缘/);
  const find=F.tracker(plane([[45,30]]),90,64,45,30,5);
  assert.equal(find(plane(),{x:45,y:30}),null);
  assert.equal(find(plane([[38,30],[52,30]]),{x:45,y:30}),null);
  assert.equal(find(plane([[68,30]]),{x:45,y:30}),null);
});
test('Simplification uses source time rather than the number of frames', () => {
  const pts=[0,3,7,11,50,80,100].map((pan,i)=>({stamp:1000*pan,pan,frame:4+i,x:1,y:2}));
  const path=F.simplify(pts,3);
  assert.equal(path.curve,'linear');
  assert.deepEqual(path.keys.map(k=>k.frame),[4,7,10]);
  assert.deepEqual(Object.keys(path.keys[0]),['frame','stamp','pan']);
  for (const p of pts)assert.ok(Math.abs(MovieReframe.positionAt(path,p.stamp)-p.pan)<1e-6);
});
test('Turning points and anchor survive within the 24-key budget', () => {
  const pts=Array.from({length:230},(_,i)=>({frame:i+10,stamp:i*33333,pan:i%2?100:0}));
  const path=F.simplify(pts,193);
  assert.equal(path.keys.length,24);
  assert.ok(path.keys.some(k=>k.frame===203));
  assert.ok(path.keys.every((k,i)=>!i||k.frame>path.keys[i-1].frame));
  pts.forEach((p,i)=>p.pan=Math.round(100-Math.abs(100-i)*.75));
  assert.ok(F.simplify(pts,31).keys.some(k=>k.frame===110));
});
test('The original movie and all crops other than the applied lines stay intact', async () => {
  for (const module of ['lrc','archive','project']) require('../soundstage/'+module+'.js');
  const fs=require('node:fs'), path=require('node:path');
  const load=tag=>TakeProject.unpack(new Blob([fs.readFileSync(
    path.join(__dirname,'../examples/Sky-Drift-'+tag+'.takekit'))]), {movieOnly:true});
  const a=(await load('start')).tools[0], b=(await load('follow')).tools[0];
  assert.deepEqual(Buffer.from(await a.file.arrayBuffer()),Buffer.from(await b.file.arrayBuffer()));
  assert.deepEqual(a.state.movie,b.state.movie);
  assert.deepEqual(a.state.lyrics,b.state.lyrics);
  for (const [i,row] of b.state.batch.rows.entries()) {
    const {motion,...rest}=row;
    assert.deepEqual(rest,a.state.batch.rows[i]);
    if (i===2) assert.equal(motion,null);
    else {
      assert.equal(motion.curve,'linear');
      assert.ok(motion.keys.length>2 && motion.keys.length<=24);
      assert.equal(motion.keys[0].frame,row.from);
      assert.equal(motion.keys.at(-1).frame,row.to-1);
    }
  }
});
