// The original cuts contain AAC preroll and trailing padding. Decode complete
// packets first, then splice only the audible range onto the shared video clock.
(function (root) {
  'use strict';
  const RATE=48000, N=1024;
  const config={codec:'mp4a.40.2',numberOfChannels:2,sampleRate:RATE,bitrate:160000};
  const tick=(i,rate)=>Math.round(i*1e6/rate);
  const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
  function need(ok,msg='需要 AAC-LC、单声道或双声道、44.1 或 48 kHz 音轨。') {
    if(!ok) throw Error(msg);
  }
  // Follow the MPEG-4 descriptor lengths, including the four-byte form.
  function settings(a) {
    const data=a.entry, view=new DataView(data.buffer,data.byteOffset,data.byteLength);
    let p=36;
    while(p+12<=data.length && view.getUint32(p+4)!==0x65736473){
      const n=view.getUint32(p); need(n>=8); p+=n;
    }
    need(p+12<=data.length);
    let end=p+view.getUint32(p); need(end<=data.length); p+=12;
    function descriptor(id){
      need(p<end && data[p++]===id);
      let n=0;
      for(let j=0;j<4;j++){
        need(p<end);
        const b=data[p++];
        n=n*128+(b&127);
        if(!(b&128)){need(n>0 && p+n<=end);end=p+n;return;}
      }
      need(false);
    }
    descriptor(3);
    p+=2; const flags=data[p++];
    if(flags&128)p+=2;
    if(flags&64)p+=1+data[p];
    if(flags&32)p+=2;
    descriptor(4);
    need(data[p]===0x40);p+=13;
    descriptor(5);
    need(end>=p+2 && end-p<=64);
    const desc=data.slice(p,end), bits=(desc[0]<<8)+desc[1];
    const rate=({3:48000,4:44100})[(bits>>7)&15], channels=(bits>>3)&15;
    need((bits>>11)===2 && rate && rate===a.scale && [1,2].includes(channels) && !(bits&7) &&
      a.ticks.every((n,i)=>n===N || (i===a.ticks.length-1 && n<=N)) &&
      a.skip<8192 && a.items.length*N <= rate*301);
    return {codec:config.codec,sampleRate:rate,numberOfChannels:channels,description:desc};
  }

  async function decode(items,cfg,signal) {
    const rate=cfg.sampleRate,ch=cfg.numberOfChannels;
    const pcm=Array.from({length:ch},()=>new Float32Array(items.length*N));
    let at=0,failure;
    const check=()=>{signal.throwIfAborted();if(failure)throw failure;};
    const d=new AudioDecoder({
      error:e=>{failure=e;},
      output:f=>{
        try{
          need(f.sampleRate===rate && f.numberOfChannels===ch && at+f.numberOfFrames<=pcm[0].length,
            'AAC 解码后的采样格式不匹配。');
          for(let i=0;i<ch;i++)
            f.copyTo(pcm[i].subarray(at,at+f.numberOfFrames),{planeIndex:i,format:'f32-planar'});
          at+=f.numberOfFrames;
        }catch(e){failure=e;}finally{f.close();}
      },
    });
    try{
      d.configure(cfg);
      for(let i=0;i<items.length;i++){
        check();
        d.decode(new EncodedAudioChunk({type:'key',timestamp:tick(i*N,rate),data:items[i].data}));
        if(i%64===63)while(d.decodeQueueSize>32){await yieldUI();check();}
      }
      await d.flush();check();
      need(at===pcm[0].length,'解码采样数与 AAC 包不符，已停止以免声音错位。');
      return pcm;
    }finally{if(d.state!=='closed')d.close();}
  }

  async function encode(channels,signal,progress=()=>{}) {
    const items=[];
    let failure,description;
    const check=()=>{signal.throwIfAborted();if(failure)throw failure;};
    const e=new AudioEncoder({
      error:err=>{failure=err;},
      output:(c,m)=>{
        const data=new Uint8Array(c.byteLength);c.copyTo(data);
        items.push({data,ts:c.timestamp});
        if(m?.decoderConfig?.description)description=new Uint8Array(m.decoderConfig.description);
      },
    });
    try{
      e.configure(config);
      const length=channels[0].length;
      // Explicitly feed a silent tail. Some encoders do not emit delayed
      // samples on flush, even when the timestamp of the first packet is zero.
      for(let at=0;at<length+8192;at+=N){
        check();
        const data=new Float32Array(2*N);
        for(let k=0;k<2;k++)data.set(channels[k].subarray(at,at+N),k*N);
        const f=new AudioData({format:'f32-planar',sampleRate:RATE,numberOfFrames:N,
          numberOfChannels:2,timestamp:tick(at,RATE),data});
        try{e.encode(f);}finally{f.close();}
        if(at%(64*N)===0){
          progress(Math.min(1,at/length));
          do{await yieldUI();check();}while(e.encodeQueueSize>32);
        }
      }
      await e.flush();check();
      need(description?.[0]===17 && description[1]===144,'浏览器未提供标准 AAC-LC 双声道配置。');
      return {items,config:description};
    }finally{if(e.state!=='closed')e.close();}
  }

  // Calibrate once per export with a separate, deterministic wideband signal.
  // Never place a probe in the user's track. Reject ambiguous/missing offsets.
  async function delay(signal) {
    const probe=new Float32Array(8192);
    let state=41;
    for(let i=2048;i<3072;i++){
      state=(Math.imul(1664525,state)+1013904223)>>>0;
      probe[i]=(state/4294967296-.5)*.65;
    }
    const a=await encode([probe,probe],signal);
    const [x]=await decode(a.items,{...config,description:a.config},signal);
    let peak=0,skip=-1,sq=0;
    for(let i=2048;i<3072;i++)sq+=probe[i]*probe[i];
    for(let k=0;k<=8192 && k+3072<=x.length;k++){
      let dot=0,norm=0;
      for(let j=2048;j<3072;j++){
        dot+=probe[j]*x[j+k];norm+=x[j+k]**2;
      }
      const score=dot/Math.sqrt(sq*norm+1e-12);
      if(score>peak){peak=score;skip=k;}
    }
    need(peak>.55,'无法测出当前浏览器的 AAC 编码延迟。请切换桌面 Chrome 重试。');
    return skip;
  }
  function splice(target,row,pcm,a) {
    const length=row.to-row.from, rate=a.scale;
    const cap=Math.min(pcm[0].length-a.skip,Math.round(a.length*rate/1000));
    need(cap>0 && Math.abs(length-cap*RATE/rate)<=RATE*.003,'原片音轨与画面相差超过 3 毫秒。');
    for(let k=0;k<2;k++){
      const samples=pcm[k%pcm.length],out=target[k];
      if(rate===RATE)out.set(samples.subarray(a.skip,a.skip+Math.min(cap,length)),row.from);
      else for(let j=0;j<length;j++){
        const pos=j*rate/RATE, i=Math.floor(pos), f=pos-i;
        if(i>=cap)break;
        out[row.from+j]=(1-f)*samples[a.skip+i]+f*samples[a.skip+Math.min(i+1,cap-1)];
      }
      // Short ramps at internal cuts suppress clicks without moving the cut.
      const edge=Math.min(96,Math.floor(length/2));
      for(let j=0;j<edge;j++){
        if(row.from)out[row.from+j]*=j/edge;
        if(row.to<out.length)out[row.to-1-j]*=j/edge;
      }
    }
  }
  async function join(source,p,signal,progress) {
    need(root.AudioEncoder && root.AudioDecoder && (await AudioEncoder.isConfigSupported(config)).supported,
      '此浏览器缺少 AAC 编解码支持，请用支持 WebCodecs 的桌面 Chrome。');
    const target=[new Float32Array(p.samples),new Float32Array(p.samples)];
    const skip=await delay(signal);
    for(const [i,row] of p.rows.entries()){
      signal.throwIfAborted();
      const a=source.clips[row.i].a;
      const pcm=await decode(a.items,settings(a),signal);
      splice(target,row,pcm,a);
      progress(.5*(i+1)/p.rows.length);
    }
    const at=await encode(target,signal,x=>progress(.5+x*.48));
    const count=Math.ceil((skip+Math.max(p.samples,p.duration*48))/N);
    need(at.items.length>=count,'编码器未输出完整的音频。');
    return {items:at.items.slice(0,count),config:at.config,skip,length:p.duration};
  }
  root.ReelAudio={join,settings,splice};
})(globalThis);
