(function () {
  'use strict';
  const $=id=>document.getElementById(id), player=$('player');
  let source, state, job, current=0, result, playingMix=false, mixURL, urls=[], cache=[], generation=0;
  let prev=[],next=[];
  const num=n=>String(n).padStart(2,'0');
  const stamp=n=>CueRuler.stamp(n,'vtt').slice(3);
  const duration=n=>(n/1000).toFixed(3)+' 秒';
  const name=i=>CueRuler.plain(source.clips[i].cue.text).split('\n')[0];
  const order=()=>state.ids.filter(i=>state.enabled[i]);
  const node=(tag,cls,text)=>{
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text!==undefined)n.textContent=text;
    return n;
  };
  function status(msg='',error=false){
    $('status').className=error?'error':'';
    $('status').textContent=msg;
  }
  function update(){
    const locked=!!job, chosen=state?order():[];
    for(const id of ['sample','load','pick'])$(id).disabled=locked;
    $('cancel').hidden=$('progress').hidden=!locked;
    $('render').hidden=!!result || locked;
    $('downloads').hidden=!result || locked;
    $('render').disabled=!chosen.length;
    if(!chosen.length)$('render').textContent='生成合辑';
    $('undo').disabled=locked || !prev.length;
    $('redo').disabled=locked || !next.length;
    $('reset').disabled=locked || !state || state.ids.every((v,i)=>v===i && state.enabled[i]);
    $('list').inert=$('track').inert=locked;
    $('summary').textContent=locked?job.label:
      result?'合辑已生成。点时间线可回看每个切点。':
      !chosen.length?'请至少勾选一个片段。':'点缩略图预览，按箭头调整顺序。';
    if(!source)return;
    $('tip').textContent='成片包含 MP4、SRT、VTT、BCC 和剪辑清单。'+
      (source.hasAudio?'声音重新编码为 AAC。':'此包无音轨。')+(source.burned?'画面已含歌词。':'');
    if(!chosen.length){
      $('count').textContent='尚未选择';$('tail').textContent='00:00.000';return;
    }
    try {
      const p=Reel.plan(source,chosen);
      $('tail').textContent=stamp(p.duration);
      $('count').textContent=chosen.length+' 段 · '+p.frames+' 帧';
      $('render').textContent='生成合辑　·　'+duration(p.duration);
    }catch(e){$('render').disabled=true;status(e.message,true);}
  }
  function highlight(){
    for(const item of document.querySelectorAll('[data-clip]')){
      const match=Number(item.dataset.clip)===current;
      item.classList.toggle('current',match);
      if(match)item.setAttribute('aria-current','true');
      else item.removeAttribute('aria-current');
    }
  }
  function sync(){
    if(!source)return;
    const at=Math.round(player.currentTime*1000);
    $('clock').textContent=stamp(at);
    $('seek').value=at;
    $('play').textContent=player.paused?'▶':'Ⅱ';
    $('bigPlay').hidden=!player.paused;
    if(playingMix && result){
      const rows=result.plan.rows;
      const id=(rows.find(r=>at<r.end)||rows.at(-1)).i;
      if(current!==id){current=id;highlight();}
    }
  }
  function view(i,mix=false,at=0){
    if(!source)return;
    current=i;playingMix=mix;
    player.pause();
    const url=mix?mixURL:urls[i];
    if(player.src!==url)player.src=url;
    const length=mix?result.plan.duration:source.clips[i].v.length;
    $('seek').max=length;
    $('end').textContent=stamp(length);
    $('mode').textContent=mix?'成片预览':'片段预览　/　原句 '+num(source.clips[i].line);
    $('sound').hidden=!source.hasAudio;
    $('play').disabled=$('seek').disabled=false;
    player.currentTime=at/1000;
    highlight();sync();
  }
  function pick(i) {
    const r=result?.plan.rows.find(row=>row.i===i);
    if(r)view(i,true,r.start);else view(i);
  }
  function paint(){
    const list=$('list'), scroll=list.scrollTop;
    list.replaceChildren();
    state.ids.forEach((i,pos)=>{
      const clip=source.clips[i], label='原句 '+num(clip.line);
      const item=node('li','cut'+(state.enabled[i]?'':' skip'));
      item.dataset.clip=i;
      const checkbox=node('input');
      checkbox.type='checkbox';checkbox.checked=state.enabled[i];
      checkbox.setAttribute('aria-label','选用'+label);
      checkbox.onchange=()=>change(s=>s.enabled[i]=checkbox.checked,i,'input');
      const btn=node('button','clip');
      btn.setAttribute('aria-label','预览'+label+' '+name(i));
      btn.title=clip.cue.text;
      const text=node('span','label');
      text.append(node('small','',label+'　'+duration(clip.v.length)),node('strong','',name(i)));
      btn.append(cache[i],text);
      btn.onclick=()=>pick(i);
      const arrows=node('div','arrows');
      for(const dir of [-1,1]){
        const up=dir<0, b=node('button',up?'up':'down',up?'↑':'↓');
        b.disabled=pos+dir<0||pos+dir>=state.ids.length;
        b.setAttribute('aria-label',(up?'上移':'下移')+label);
        b.onclick=()=>change(s=>{
          [s.ids[pos],s.ids[pos+dir]]=[s.ids[pos+dir],s.ids[pos]];
        },i,up?'.up':'.down');
        arrows.append(b);
      }
      item.append(checkbox,btn,arrows);list.append(item);
    });
    list.scrollTop=scroll;
    const track=$('track');track.replaceChildren();
    for(const i of order()){
      const clip=source.clips[i], title=num(clip.line)+'　'+name(i);
      const b=node('button','',title);b.title='原句 '+title;
      b.dataset.clip=i;b.style.flexGrow=clip.v.length;
      b.onclick=()=>pick(i);track.append(b);
    }
    highlight();update();
  }
  function discard(){
    if(mixURL)URL.revokeObjectURL(mixURL);
    result=mixURL=null;playingMix=false;
  }
  function restore(s){
    state=s;
    discard();status();paint();
    view(order().includes(current)?current:order()[0]??current);
  }
  function change(edit,i,selector){
    if(job)return;
    const s=structuredClone(state);
    edit(s);prev.push(state);if(prev.length>40)prev.shift();next=[];
    restore(s);
    if(i===undefined)return;
    const item=$('list').querySelector('[data-clip="'+i+'"]');
    const focus=item.querySelector(selector);
    (focus.disabled?item.querySelector('.clip'):focus).focus({preventScroll:true});
    const list=$('list'), box=list.getBoundingClientRect(), row=item.getBoundingClientRect();
    if(row.bottom>box.bottom)list.scrollTop+=row.bottom-box.bottom;
    else if(row.top<box.top)list.scrollTop-=box.top-row.top;
  }
  function initial(){
    return {ids:source.clips.map((_,i)=>i),enabled:source.clips.map(()=>true)};
  }
  $('undo').onclick=()=>{if(prev.length){next.push(state);restore(prev.pop());}};
  $('redo').onclick=()=>{if(next.length){prev.push(state);restore(next.pop());}};
  $('reset').onclick=()=>change(s=>Object.assign(s,initial()));
  async function thumbs(token){
    for(const [i,canvas] of cache.entries()){
      if(token!==generation)return;
      const v=node('video');
      v.muted=true;v.preload='auto';
      try{
        await new Promise((resolve,reject)=>{
          const timer=setTimeout(reject,5000);
          v.onloadedmetadata=()=>{v.currentTime=v.duration*.45;};
          v.onseeked=()=>{clearTimeout(timer);resolve();};
          v.onerror=()=>{clearTimeout(timer);reject();};v.src=urls[i];
        });
        if(token!==generation)return;
        canvas.getContext('2d').drawImage(v,0,0,canvas.width,canvas.height);
      }catch{/* The clip label remains usable when thumbnail decoding fails. */}
      finally{v.removeAttribute('src');v.load();}
    }
  }
  async function run(label,fn) {
    if(job)return;
    const ctrl=new AbortController();
    job={label,ctrl};
    $('progress').removeAttribute('value');player.pause();status();update();
    try{await fn(ctrl.signal);}
    catch(e){
      if(ctrl.signal.aborted)status('已取消，原有内容保持不变。');
      else status(e.message||'操作失败，请检查原始文件。',true);
    }finally{job=null;update();}
  }
  function load(file,title){
    return run('正在核对原包、字幕和视频…',async signal=>{
      const data=await Reel.open(file,signal);
      signal.throwIfAborted();
      const newURLs=data.clips.map(c=>URL.createObjectURL(c.file));
      discard();urls.forEach(url=>URL.revokeObjectURL(url));
      urls=newURLs;source=data;state=initial();prev=[];next=[];
      cache=data.clips.map(()=>{
        const c=node('canvas','thumb');
        c.width=Math.round(192*data.width/Math.max(data.width,data.height));
        c.height=Math.round(192*data.height/Math.max(data.width,data.height));
        c.setAttribute('aria-hidden','true');return c;
      });
      $('title').textContent=title;
      $('meta').textContent=data.clips.length+' 个片段　·　'+(data.hasAudio?'有声':'无声')+'　·　'+(data.burned?'歌词已烧录':'外挂字幕');
      $('spec').textContent=data.width+' × '+data.height+'　H.264';
      current=0;paint();view(0,false,Math.floor(data.clips[0].v.length*.4));thumbs(++generation);
    });
  }
  function sample(){
    const bytes=Uint8Array.from(atob(reelSample),s=>s.charCodeAt(0));
    return load(new Blob([bytes]),'《夜航》示例');
  }
  $('sample').onclick=sample;
  $('load').onclick=()=>$('pick').click();
  $('pick').onchange=()=>{
    const f=$('pick').files[0];$('pick').value='';if(f)load(f,f.name);
  };
  document.ondragover=e=>{
    e.preventDefault();if(!job && !$('help').open)document.body.classList.add('drag');
  };
  document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag');};
  document.ondrop=e=>{
    e.preventDefault();document.body.classList.remove('drag');
    if(job||$('help').open)return;
    const files=e.dataTransfer.files;
    if(files.length!==1)return status('请一次拖入一份声景分句 ZIP。',true);
    load(files[0],files[0].name);
  };
  $('cancel').onclick=()=>job?.ctrl.abort();
  $('render').onclick=()=>run('正在拼接画面并处理声音…',async signal=>{
    const built=await Reel.render(source,order(),signal,v=>$('progress').value=v);
    signal.throwIfAborted();
    mixURL=URL.createObjectURL(built.movie);result=built;
    view(result.plan.rows[0].i,true);
  });
  function save(blob,name){
    const a=node('a');a.href=URL.createObjectURL(blob);a.download=name;
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  $('zip').onclick=()=>run('正在打包视频与字幕…',async signal=>{
    const data=await CoverArchive.zip([{name:'reel.mp4',blob:result.movie},...result.files],{signal});
    signal.throwIfAborted();save(data,'TakeKit-Reel.zip');
  });
  $('mp4').onclick=()=>save(result.movie,'TakeKit-Reel.mp4');
  $('srt').onclick=()=>save(result.files[0].blob,'TakeKit-Reel.srt');
  $('seek').oninput=()=>{player.currentTime=+$('seek').value/1000;sync();};
  $('play').onclick=$('bigPlay').onclick=player.onclick=()=>{
    if(!source)return;
    if(!player.paused)player.pause();
    else player.play().catch(e=>{if(e.name!=='AbortError')status('无法播放，请检查浏览器的视频支持。',true);});
  };
  $('sound').onclick=()=>{
    player.muted=!player.muted;$('sound').textContent=player.muted?'有声':'静音';
    $('sound').setAttribute('aria-pressed',String(player.muted));
  };
  $('full').onclick=async()=>{
    try{await player.requestFullscreen();}
    catch{status('当前浏览器不允许全屏。',true);}
  };
  for(const e of ['timeupdate','seeked','play','pause','loadedmetadata','ended'])player.addEventListener(e,sync);
  player.onerror=()=>status('无法播放该片段，请检查浏览器的 H.264 支持。',true);
  $('helpOpen').onclick=()=>{player.pause();$('help').showModal();};
  $('close').onclick=()=>$('help').close();
  sample();
})();
