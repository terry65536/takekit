(function(root) {
  'use strict';
  const box=$('framePlan'), slider=$('fpTarget'), seek=$('fpSeek');
  const apply=$('fpApply'), play=$('fpPlay'), guides=$('fpGuides');
  const percent=n=>(Math.round(n*1000)/10)+'%';
  let active;
  function close() {
    const c=active;
    if(!c) return;
    active=null;
    c.dispose();
    if(box.open) box.close();
  }
  function open(data) {
    close();
    const {meta,layout,row,path,pin,overlay,sampleTime,commit}=data;
    const xAxis=layout.axis==='x', anchor=pin.frame-1;
    const origin=(xAxis?pin.x:pin.y)/10000;
    let mode='linked', target=Math.abs(origin-.5)<.015?1/3:.5;
    let result, frame=anchor, presented=-1;
    let ready=false, playing=false, ticket, end, run=0;
    const video=document.createElement('video');
    video.muted=true;
    video.playsInline=true;
    video.preload='auto';
    const before=$('fpBefore'), after=$('fpAfter');
    for(const canvas of [before,after]) {
      canvas.width=layout.width;
      canvas.height=layout.height;
    }
    const live=()=>active?.video===video;
    function halt() {
      run++;
      playing=false;
      if(ticket!==undefined) {
        if(video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(ticket);
        else cancelAnimationFrame(ticket);
      }
      ticket=undefined;
      video.pause();
      play.setAttribute('aria-pressed','false');
      play.textContent='▶ 同步试看';
    }
    active={video,dispose() {
      halt();
      video.onseeked=video.onended=video.onloadeddata=video.onerror=null;
      video.removeAttribute('src');
      video.load();
      for(const canvas of [before,after]) canvas.width=canvas.height=1;
      for(const id of ['fpPlay','fpApply','fpHome','fpLinked','fpSingle','fpFirst','fpCenter','fpLast','fpAfter'])
        $(id).onclick=null;
      slider.oninput=seek.oninput=guides.onchange=null;
      $('fpNote').textContent='';
    }};
    function draw(canvas,motion,spot) {
      const c=canvas.getContext('2d',{alpha:false}), w=canvas.width, h=canvas.height;
      const stamp=meta.times[frame];
      layout.paint(c,video,MovieReframe.positionAt(motion,stamp));
      if(overlay) overlay(c,stamp/1000);
      if(!guides.checked) return;
      c.save();
      c.beginPath();
      for(const i of [1,2]) {
        c.moveTo(w*i/3,0); c.lineTo(w*i/3,h);
        c.moveTo(0,h*i/3); c.lineTo(w,h*i/3);
      }
      c.lineWidth=Math.max(2,Math.max(w,h)/550);
      c.strokeStyle='#ffffff96';
      c.stroke();
      c.restore();
      if(frame===anchor) MoviePins.draw(c,(xAxis?spot:pin.x/10000)*w,
        (xAxis?pin.y/10000:spot)*h, Math.max(w,h)*.032);
    }
    function paint() {
      if(!live() || !ready || video.seeking || video.readyState<2) return;
      draw(before,path,result.start);
      draw(after,result.path,result.actual);
      seek.value=frame;
      presented=frame;
      $('fpFrame').textContent='第 '+(frame+1)+' 帧'+(frame===anchor?' · 标注帧':'');
      apply.disabled=!result.changed || playing;
    }
    function go(i) {
      halt();
      frame=i;
      seek.value=i;
      presented=-1;
      apply.disabled=true;
      if(!ready) return;
      video.currentTime=sampleTime(meta,i);
      if(!video.seeking) paint();
    }
    function description() {
      const r=result;
      const changes=r.insert?'新增 1 个关键帧':'调整 '+r.changed+' 个关键帧';
      const range=r.changed?'第 '+(r.from+1)+'–'+r.to+' 帧可能受影响。':'';
      const warnings=[];
      if(r.why) warnings.push(r.why);
      if(r.changed && r.bounded) warnings.push('已到取景边缘，显示可达到的位置。');
      if(r.near) warnings.push('与相邻关键帧仅隔 1 帧，建议先试看。');
      if(r.reset) warnings.push(r.reset+' 处已核区间将恢复待核。');
      $('fpWarning').textContent=warnings.join('');
      $('fpValue').textContent='目标 '+percent(target);
      $('fpActual').textContent='标注点'+(xAxis?'距左':'距顶')+'　'+percent(r.start)+' → '+percent(r.actual);
      $('fpEffect').textContent=(mode==='linked'?(r.changed===1?'移动当前关键帧，联动前后取景。':'平移相邻关键帧，保留两者之间的运镜节奏。'):
        '在标注帧新增或更新一个关键帧。')+range;
      apply.textContent=r.changed?'应用构图 · '+changes:'无需调整';
    }
    function update() {
      result=MovieCompose.plan(data,target,mode);
      slider.value=Math.round(target*100);
      for(const [id,t] of [['fpFirst',1/3],['fpCenter',.5],['fpLast',2/3]])
        $(id).setAttribute('aria-pressed',String(target===t));
      $('fpLinked').setAttribute('aria-pressed',String(mode==='linked'));
      $('fpSingle').setAttribute('aria-pressed',String(mode==='single'));
      description();
      play.disabled=!ready || !result.changed;
      if(playing || frame!==anchor || presented!==anchor) go(anchor);
      else paint();
    }
    function fail(message) {
      halt();
      ready=false;
      $('fpWarning').textContent=message;
      apply.disabled=play.disabled=seek.disabled=true;
    }
    function audition() {
      if(playing) return go(frame);
      if(!ready || !result.changed) return;
      const span=MovieReview.context({row,from:result.from,to:result.to,
        startUs:meta.times[result.from],endUs:meta.times[result.to]??meta.duration*1000},meta.times);
      go(span.start);
      const serial=run;
      end=span.end;
      playing=true;
      play.setAttribute('aria-pressed','true');
      play.textContent='Ⅱ 暂停';
      apply.disabled=true;
      const alive=()=>live() && playing && run===serial;
      function tick(_,details) {
        if(!alive()) return;
        if(!video.seeking) {
          const i=MovieLayer.frameAt(meta.times,Math.round((details?.mediaTime??video.currentTime)*1e6));
          if(i>end) return go(anchor);
          if(i>=span.start) {frame=i;paint();}
        }
        schedule();
      }
      function schedule() {
        ticket=video.requestVideoFrameCallback?video.requestVideoFrameCallback(tick):requestAnimationFrame(tick);
      }
      schedule();
      video.play().catch(()=>{
        if(!alive()) return;
        go(anchor);
        $('fpWarning').textContent='无法连续播放，请拖动时间条查看。';
      });
    }
    for(const [id,t] of [['fpFirst',1/3],['fpCenter',.5],['fpLast',2/3]])
      $(id).onclick=()=>{target=t;update();};
    $('fpFirst').textContent=xAxis?'左三分线':'上三分线';
    $('fpLast').textContent=xAxis?'右三分线':'下三分线';
    $('fpAxis').textContent=xAxis?'标注点左右位置':'标注点上下位置';
    $('fpSource').textContent='第 '+row.number+' 句 · '+data.label;
    $('fpNote').textContent=data.note || '选择标注点在新画面中的位置。';
    $('fpHome').onclick=()=>go(anchor);
    $('fpLinked').onclick=()=>{mode='linked';update();};
    $('fpSingle').onclick=()=>{mode='single';update();};
    slider.oninput=()=>{target=slider.valueAsNumber/100;update();};
    after.onclick=e=>{
      if(!ready || playing || presented!==anchor) return;
      const r=after.getBoundingClientRect();
      const fit=MoviePins.fit(r.width,r.height,after.width,after.height);
      const pt=MoviePins.position(fit,e.clientX-r.left,e.clientY-r.top);
      if(!pt) return;
      target=Math.max(1,Math.min(99,Math.round((xAxis?pt.x:pt.y)/100)))/100;
      update();
    };
    guides.checked=true;
    guides.onchange=paint;
    play.onclick=audition;
    seek.min=row.from;
    seek.max=row.to-1;
    seek.oninput=()=>go(seek.valueAsNumber);
    $('fpFrame').textContent='正在读取画面…';
    apply.disabled=play.disabled=seek.disabled=true;
    apply.onclick=()=>{
      if(!live() || !ready || playing || !result.changed || apply.disabled) return;
      try {
        commit(result);
        close();
      } catch(e) {fail(e.message);}
    };
    video.onseeked=()=>{ if(!playing) paint(); };
    video.onended=()=>{if(live() && playing) go(anchor);};
    video.onerror=()=>{if(live()) fail('短片读取失败，请取消并重新打开标注。');};
    video.onloadeddata=()=>{
      if(!live() || ready) return;
      ready=true;
      seek.disabled=false;
      go(frame);
      play.disabled=!result.changed;
    };
    box.toggleAttribute('data-wide',layout.width>=layout.height);
    try {
      update();
      box.showModal();
      box.scrollTop=0;
      video.src=meta.video.src;
    } catch(e) {
      close();
      throw e;
    }
  }
  $('fpCancel').onclick=close;
  box.oncancel=e=>{e.preventDefault();close();};
  root.MovieComposeUI={open,close};
})(globalThis);
