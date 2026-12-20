'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
for(const n of ['lib/core','lib/mp4','lib/reader','lib/archive','lib/delivery','audio','reel','demo']){
  require('../'+n+'.js');
}
const data=Buffer.from(reelSample,'base64');
const file=new Blob([data]);
const signal=()=>new AbortController().signal;
const source=Reel.open(file);
function sourceFile(s,i) {
  return {name:'video/line-00'+(i+1)+'.mp4',blob:s.clips[i].file};
}
async function rebuilt(change,extra=[]) {
  const s=await source;
  const files=[], clips=[];
  for(const i of [0,1]){
    const c=s.clips[i], f=sourceFile(s,i);
    const sub={name:'subtitles/line-00'+(i+1)+'.srt',blob:new Blob([CueRuler.serialize([c.cue])])};
    files.push(f,sub);
    clips.push({line:c.line,video:f.name,subtitle:sub.name,firstFrame:1,lastFrame:c.v.items.length,
      frames:c.v.items.length,durationMs:c.v.length,captionStartMs:c.cue.start,captionEndMs:c.cue.end,text:c.cue.text});
  }
  const m={version:1,width:s.width,height:s.height,hasAudio:true,lyricsBurned:true,clips};
  change(m,files,s);
  return CoverArchive.zip([...files,...extra,{name:'clips.json',blob:new Blob([JSON.stringify(m)])}]);
}
test('read original bilingual archive and both audio descriptor lengths',async()=>{
  const s=await source;
  assert.equal(s.clips.length,3);
  assert.deepEqual(s.clips.map(c=>c.v.items.length),[67,70,95]);
  for(const c of s.clips)assert.equal(ReelAudio.settings(c.a).sampleRate,48000);
  assert.equal(s.clips[2].a.skip,1920);
  assert.throws(()=>ReelAudio.settings({...s.clips[0].a,scale:44100}),/AAC/);
});
test('permutation and a selected subset preserve original in and out times',async()=>{
  const s=await source, p=Reel.plan(s,[2,0]);
  assert.deepEqual(p.rows.map(r=>[r.line,r.start,r.end]),[[3,0,3800],[1,3800,6480]]);
  assert.equal(p.frames,162);assert.equal(p.samples,6480*48);
  assert.equal(p.rows[0].cue.text,s.clips[2].cue.text);
  assert.equal(s.clips[0].cue.start,0);
});
test('absolute rounding at 30000/1001 fps never adds per-clip drift',()=>{
  const clips=[{v:{length:33,scale:30000,items:[{}]},line:9,file:{size:2},ticks:1001,
    cue:{start:0,end:33,text:'x'}}];
  const p=Reel.plan({clips},Array(120).fill(0));
  assert.equal(p.duration,4004);
  assert.equal(p.samples,192192);
  for(let i=1;i<p.rows.length;i++){
    assert.equal(p.rows[i-1].cue.end,p.rows[i].cue.start);
    assert.equal(p.rows[i-1].to,p.rows[i].from);
  }
});
test('honour internal caption padding and escape literal markup',async()=>{
  const s=await source, clip={...s.clips[0],cue:{text:'A &amp; B\n&lt;C&gt;',start:80,end:2600}};
  const p=Reel.plan({clips:[clip]},[0,0]);
  const f=Reel.textFiles(p,s);
  assert.deepEqual(p.rows.map(r=>[r.cue.start,r.cue.end]),[[80,2600],[2760,5280]]);
  for(const x of f.slice(0,3)){
    const rows=(x.name.endsWith('.bcc')?CueDelivery.read:CueRuler.parse)(await x.blob.text()).cues;
    assert.deepEqual(rows,p.rows.map(r=>r.cue));
  }
  assert.deepEqual(JSON.parse(await f[3].blob.text()).cuts.map(c=>c.startMs),[0,2680]);
});
test('empty selection, invalid ids and excessive duration rejected',async()=>{
  const s=await source;
  for(const ids of [[],[3],[-1],['0'],Array(120).fill(2)])assert.throws(()=>Reel.plan(s,ids));
});
test('reject duplicate line numbers and manifest disagreements',async()=>{
  for(const change of [m=>m.clips[1].line=1,m=>m.width++,m=>m.clips[0].durationMs++,m=>m.hasAudio=false,
    m=>m.clips[0].lastFrame++,m=>m.clips[0].text='换掉了',m=>m.clips[0].captionStartMs++]){
    await assert.rejects(Reel.open(await rebuilt(change)),/不符|不一致/);
  }
});
test('reject ambiguous or unsafe ZIP names',async()=>{
  for(const name of ['clips.json','video/line-001.mp4','../x','covers/../file']){
    await assert.rejects(Reel.open(await rebuilt(()=>{},[{name,blob:new Blob(['x'])}])),/ZIP/);
  }
});
test('corrupt media checksum never passes',async()=>{
  const broken=Buffer.from(data);broken[128]^=1;
  await assert.rejects(Reel.open(new Blob([broken])),/校验/);
});
test('bounds, truncation, compression flags and central pointers checked',async()=>{
  const offset=data.readUInt32LE(data.length-6);
  for(const pos of [8,offset+42,offset+16,offset+46,data.length-6]){
    const broken=Buffer.from(data);broken[pos]^=1;
    await assert.rejects(Reel.open(new Blob([broken])));
  }
  await assert.rejects(Reel.open(file.slice(0,-1)));
  await assert.rejects(Reel.open({size:193*1048576}));
});
test('pre-cancelled jobs do not read or export',async()=>{
  const c=new AbortController();c.abort();
  await assert.rejects(Reel.open(file,c.signal),{name:'AbortError'});
  await assert.rejects(Reel.render(await source,[0],c.signal),{name:'AbortError'});
});
test('no audio in, no synthetic audio out; verify every AVC sample',async()=>{
  const f=await rebuilt((m,files,s)=>{
    m.hasAudio=false;m.lyricsBurned=false;
    for(const [i,c] of s.clips.slice(0,2).entries()){
      const {v}=c;
      files[i*2].blob=TakeMP4.assemble({video:{items:v.items,ticks:v.ticks,timeScale:v.scale,
        config:v.decoder.description},width:v.width,height:v.height,duration:v.length});
    }
  });
  const s=await Reel.open(f);
  const result=await Reel.render(s,[1,0],signal());
  const {audio,video}=CueMP4.parse(await result.movie.arrayBuffer());
  assert.equal(audio,null);assert.equal(video.length,5480);
  assert.deepEqual(video.items.map(x=>x.data),[...s.clips[1].v.items,...s.clips[0].v.items].map(x=>x.data));
});
test('AAC preroll and excess tail are excluded for stereo and mono',()=>{
  const track=[new Float32Array(480),new Float32Array(480)];
  const pcm=new Float32Array(1900).fill(.8);pcm.fill(.25,1024,1504);
  ReelAudio.splice(track,{from:0,to:480},[pcm],{skip:1024,scale:48000,length:10});
  assert.ok(track.every(t=>t.every(x=>x===.25)));
  assert.throws(()=>ReelAudio.splice(track,{from:0,to:480},[pcm],{skip:1024,scale:48000,length:1}),/相差/);
});
test('44.1 kHz resampling and two-sided ramps leave distant samples unchanged',()=>{
  const target=[new Float32Array(960),new Float32Array(960)];
  const a={scale:44100,length:10,skip:0};
  for(const from of [0,480])ReelAudio.splice(target,{from,to:from+480},[new Float32Array(441).fill(.5)],a);
  for(const t of target){
    assert.equal(t[0],.5);assert.equal(t[479],0);assert.equal(t[480],0);assert.equal(t[959],.5);
  }
});
