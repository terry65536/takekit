// Read the STORE subset produced by Soundstage. No file is extracted to disk.
(function (root) {
  'use strict';
  const MiB = 1048576;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  function requireThat(ok, reason = '请使用声景导出的原始分句 ZIP，勿解压后重新压缩。') {
    if (!ok) throw Error(reason);
  }
  const integer = (v, min = 0) => Number.isSafeInteger(v) && v >= min;
  const equal = (a,b) => a.length === b.length && a.every((v,i) => v === b[i]);
  async function readFiles(blob, signal) {
    requireThat(blob.size >= 22 && blob.size <= 192 * MiB, '请选择 192 MiB 以内的分句 ZIP。');
    async function view(at, size) {
      signal?.throwIfAborted();
      requireThat(at >= 0 && at+size <= blob.size);
      const buf = await blob.slice(at, at+size).arrayBuffer();
      const v = new DataView(buf);
      return { u:p => v.getUint32(p,true), s:p => v.getUint16(p,true) };
    }
    async function nameAt(pos,n) {
      return decoder.decode(await blob.slice(pos,pos+n).arrayBuffer());
    }
    const end = await view(blob.size-22,22);
    const count=end.s(10), offset=end.u(16);
    requireThat(end.u(0)===0x06054b50 && !end.u(4) && count===end.s(8) && count>0 &&
      count<=362 && !end.s(20) && end.u(12)+offset===blob.size-22);
    let at=0, cp=offset;
    const files = new Map();
    for(let i=0;i<count;i++){
      const l=await view(at,30), d=await view(cp,46);
      const n=l.s(26), len=l.u(18), crc=l.u(14);
      requireThat(l.u(0)===0x04034b50 && d.u(0)===0x02014b50 && d.u(42)===at &&
        l.s(6)===2048 && l.s(8)===0 && d.s(8)===2048 && !d.s(10) &&
        !l.s(28) && !d.s(30) && !d.s(32) && !d.s(34) && crc===d.u(16) &&
        n>0 && n<=80 && n===d.s(28) && len>0 && len===l.u(22) && len===d.u(20) &&
        len===d.u(24) && at+30+n+len<=offset);
      const name=await nameAt(at+30,n);
      requireThat(name===await nameAt(cp+46,n) && !files.has(name) &&
        /^(?:clips\.json|covers\.takekit|(?:video\/line-\d{3,6}\.mp4|subtitles\/line-\d{3,6}\.srt|covers\/line-\d{3,6}\.png))$/.test(name));
      at+=30+n; cp+=46+n;
      const file=blob.slice(at,at+len,name.endsWith('.mp4')?'video/mp4':'');
      requireThat(await CoverArchive.checksum(file,signal)===crc, name+' 校验失败，请重新导出原包。');
      files.set(name,file);
      at+=len;
    }
    requireThat(cp===blob.size-22 && at===offset && files.has('clips.json'));
    return files;
  }
  async function open(blob, signal) {
    const files=await readFiles(blob,signal);
    const meta=files.get('clips.json');
    requireThat(meta.size<=4*MiB,'片段清单过大。');
    let m;
    try { m=JSON.parse(decoder.decode(await meta.arrayBuffer())); }
    catch { throw Error('无法读取 clips.json。'); }
    requireThat(m?.version===1 && typeof m.hasAudio==='boolean' && typeof m.lyricsBurned==='boolean' &&
      Array.isArray(m.clips) && m.clips.length>0 && m.clips.length<=120,'需要包含 1 到 120 段的声景分句清单。');
    const clips=[], ids=new Set();
    let total=0, body=0;
    for (const c of m.clips) {
      signal?.throwIfAborted();
      const id='line-'+String(c?.line).padStart(3,'0');
      const problem='第 '+(clips.length+1)+' 段的清单与素材不符。';
      requireThat(integer(c?.line,1) && !ids.has(c.line) && c.video==='video/'+id+'.mp4' &&
        c.subtitle==='subtitles/'+id+'.srt' && files.has(c.video) && files.has(c.subtitle) &&
        integer(c.frames,1) && integer(c.firstFrame,1) && c.lastFrame===c.firstFrame+c.frames-1 &&
        integer(c.durationMs,1) && integer(c.captionStartMs) && integer(c.captionEndMs,1) &&
        c.captionEndMs>c.captionStartMs && c.captionEndMs<=c.durationMs && typeof c.text==='string',problem);
      ids.add(c.line);
      const file=files.get(c.video), sub=files.get(c.subtitle);
      total+=c.durationMs; body+=file.size;
      requireThat(total<=300000 && body<=128*MiB && sub.size<=65536,'限视频合计 128 MiB、5 分钟，每段字幕 64 KiB。');
      const rows=CueRuler.parse(decoder.decode(await sub.arrayBuffer())).cues;
      requireThat(rows.length===1 && rows[0].start===c.captionStartMs && rows[0].end===c.captionEndMs &&
        rows[0].text===c.text, '第 '+c.line+' 句的字幕和清单不一致。');
      const {video:v,audio:a,layout}=CueMP4.parse(await file.arrayBuffer(),{forRemux:true});
      requireThat(!layout.embedded.length && v.length===c.durationMs && v.width===m.width && v.height===m.height &&
        v.items.length===c.frames && !!a===m.hasAudio,problem);
      const ref=clips[0]?.v;
      requireThat(!ref || (ref.scale===v.scale && equal(ref.decoder.description,v.decoder.description)),
        'H.264 参数或视频时基不同，请使用同一批次的短片。');
      let ticks=0;
      for(let j=0;j<v.items.length;j++){
        requireThat(v.items[j].pts===ticks && v.items[j]===v.ordered[j],'不支持画面重排或轨道偏移。');
        ticks+=v.ticks[j];
      }
      requireThat(Math.round(ticks*1000/v.scale)===c.durationMs,problem);
      requireThat(v.items[0].key && ticks>0 && ticks<0x100000000,problem);
      clips.push({line:c.line,file,cue:rows[0],v,a,ticks});
    }
    requireThat([...files.keys()].filter(n=>/^(video|subtitles)\//.test(n)).length===clips.length*2);
    signal?.throwIfAborted();
    return {width:m.width,height:m.height,hasAudio:m.hasAudio,burned:m.lyricsBurned,clips};
  }

  // Carry the unrounded video clock across cuts. Round each absolute boundary
  // once, including the ends of captions that touch a cut.
  function plan(source,order) {
    requireThat(Array.isArray(order) && order.length>0 && order.length<=120,'请选 1 到 120 段。');
    const scale=source.clips[0].v.scale;
    let at=0,bytes=0,frames=0;
    const ms=t=>Math.round(t*1000/scale), pcm=t=>Math.round(t*48000/scale);
    const rows=order.map(i=>{
      requireThat(integer(i) && i<source.clips.length,'找不到所选片段。');
      const clip=source.clips[i], {v,cue,line}=clip;
      const t=at; at+=clip.ticks; frames+=v.items.length; bytes+=clip.file.size;
      requireThat(at<=0xffffffff && ms(at)<=300000 && frames<=18000 && bytes<=128*MiB,
        '合辑超出 5 分钟、18000 帧、128 MiB 或视频时基上限。');
      const start=ms(t), end=ms(at);
      const stamp=x=>x===v.length ? end : Math.min(end,Math.round(t*1000/scale+x));
      const caption={start:stamp(cue.start),end:stamp(cue.end),text:cue.text};
      requireThat(caption.end>caption.start,'取整后字幕不足 1 毫秒。');
      return {i,line,start,end,from:pcm(t),to:pcm(at),cue:caption};
    });
    return {rows,frames,scale,duration:ms(at),samples:pcm(at),ticks:at};
  }
  function textFiles(plan,source) {
    const cues=plan.rows.map(r=>r.cue);
    const track={lang:'und',line:-1,report:CueDelivery.analyze(cues,{length:plan.duration})};
    const files=['srt','vtt','bcc'].map(fmt=>({
      name:'reel.'+fmt,blob:CueDelivery.make(track,fmt,0).blob,
    }));
    const record={version:1,width:source.width,height:source.height,durationMs:plan.duration,
      videoScale:plan.scale,videoTicks:plan.ticks,frames:plan.frames,
      audio:source.hasAudio?'AAC-LC 48000 stereo':null,lyricsBurned:source.burned,
      cuts:plan.rows.map(({line,start,end,cue})=>({line,startMs:start,endMs:end,
        captionStartMs:cue.start,captionEndMs:cue.end}))};
    files.push({name:'reel.json',blob:new Blob([JSON.stringify(record,null,2)+'\n'],{type:'application/json'})});
    return files;
  }
  async function render(source,order,signal,progress=()=>{}) {
    const p=plan(source,order);
    const files=textFiles(p,source);
    const items=[], ticks=[];
    for(const row of p.rows) {
      const {v}=source.clips[row.i];
      items.push(...v.items); ticks.push(...v.ticks);
    }
    signal.throwIfAborted();
    const audio=source.hasAudio ? await ReelAudio.join(source,p,signal,progress) : null;
    signal.throwIfAborted();
    const movie=TakeMP4.assemble({width:source.width,height:source.height,duration:p.duration,
      video:{items,ticks,timeScale:p.scale,config:source.clips[0].v.decoder.description},audio});
    const check=CueMP4.parse(await movie.arrayBuffer());
    signal.throwIfAborted();
    requireThat(check.video.length===p.duration && equal(check.video.ticks,ticks) &&
      check.video.items.every((item,i)=>equal(item.data,items[i].data)) &&
      (audio ? check.audio?.length===p.duration && check.audio.skip===audio.skip : !check.audio),
      '合辑回读不一致，已停止导出。');
    return {movie,files,plan:p};
  }
  root.Reel={open,plan,render,textFiles};
})(globalThis);
