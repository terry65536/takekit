(function (root) {
  'use strict';
  const template = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src data:">
<title>TakeKit · 取景复核</title>
<style>
:root{color-scheme:dark;--ink:#f1f3f3;--hint:#a2b2bd;--mint:#94edce;--violet:#e2b9fc;--line:#343c44}
*{box-sizing:border-box}
body{margin:0;background:#0e1317;color:var(--ink);font:15px/1.55 system-ui,"Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
main{width:min(1080px,94%);margin:24px auto 36px}
header,nav,.bar,.transport,.status{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
header,.bar,.status{justify-content:space-between}
header{padding:0 0 18px;border-bottom:1px solid var(--line)}
small{font-size:12px;color:var(--mint);font-weight:700;letter-spacing:.15em}
h1{margin:2px 0;font-size:clamp(25px,3vw,32px)}
button,.open{font:inherit;cursor:pointer;border-radius:9px;padding:9px 13px;border:1px solid #414b57;background:#212931;color:var(--ink);font-weight:600}
button:enabled:hover,.open:hover{border-color:#b6ecdd}
button:disabled{opacity:.47;cursor:default}
button:focus-visible,.open:focus-within,input:focus-visible{outline:3px solid #fcd06f;outline-offset:3px}
#resume{position:absolute;height:1px;width:1px;opacity:0}
#download,#pass[aria-pressed=true]{background:var(--mint);border-color:transparent;color:#152e2c}
#revise[aria-pressed=true]{color:var(--violet);background:#302739;border-color:#68557e}
#download{color:#102b24}
.status{font-size:14px;color:var(--hint);padding:15px 0}
#error{color:#ffbb8b;overflow-wrap:anywhere}
.grid{display:grid;grid-template-columns:minmax(0,1.23fr) minmax(0,1fr);gap:22px;align-items:start}
.screen{background:#070b0e;display:grid;place-items:center;border-radius:15px;overflow:hidden;position:relative}
video{width:100%;display:block;height:clamp(330px,56vh,548px);object-fit:contain}
#empty{position:absolute;background:#14131aeb;border-radius:12px;padding:20px;color:#f7cb99;text-align:center}
.transport{margin-top:14px}
#play{color:var(--mint);min-width:96px}
.seek{position:relative;flex:1;min-width:80px;height:26px;display:grid;align-items:center}
#band{position:absolute;inset:0 auto 0 0;background:#d397fa38;border-inline:1px dashed #dfb5ee;pointer-events:none}
#seek{accent-color:#87ddc1;margin:0;width:100%;z-index:1}
#clock{font-size:13px}
aside{padding:18px;border:1px solid var(--line);border-radius:16px;background:#161e25}
h2{font-size:19px;margin:0}
#total{color:var(--mint)}
#meter{background:#303e46;border-radius:10px;height:5px;margin:14px 0 18px;overflow:hidden}
#fill{display:block;height:100%;background:var(--mint)}
#rows{display:grid;position:relative;grid-template-columns:minmax(0,1fr);gap:8px;max-height:275px;overflow:auto}
#rows button{width:100%;text-align:left;display:flex;align-items:center;gap:12px;justify-content:space-between;min-width:0}
#rows button[aria-current=true]{border-color:#b892de;background:#30273a}
#rows button span{font-size:13px;color:var(--violet);white-space:nowrap}
#rows button[data-status=pass] span{color:var(--mint)}
#detail{margin-top:18px;border-top:1px solid var(--line);padding-top:16px}
#name{color:var(--violet);font-size:14px;overflow-wrap:anywhere}
#times{font-size:clamp(22px,2.5vw,28px);font-weight:650;line-height:1.45;margin:7px 0}
#original{color:#b5c0cb;font-size:14px}
#detail nav{margin:18px 0 0}
#detail button{flex:auto}
p{color:var(--hint);font-size:14px;line-height:1.7;margin:16px 0 0}
footer{padding-top:3px;margin-top:22px;border-top:1px solid var(--line)}
@media(max-width:760px){.grid{grid-template-columns:minmax(0,1fr);gap:15px}video{height:clamp(220px,39vh,400px)}main{margin-top:12px}aside{padding:13px}button,.open{font-size:14px;padding:8px 10px}nav{gap:7px}#play{min-width:80px}#clock{font-size:12px}.transport{gap:7px}#rows{max-height:165px}}
@media(max-width:370px){#clock{flex-basis:100%}}
#revise[aria-pressed=true]{color:#ffc88b;background:#493425;border-color:#b5815d}
#rows button[data-status=revise] span{color:#ffc88b}
#detail .bar{margin:17px 0 6px;color:#c1cfda;font-size:13px}
textarea{background:#0e1419;color:#eef8ff;width:100%;font:inherit;resize:vertical;border-radius:8px;padding:10px;border:1px solid var(--line)}
#rows{max-height:158px}
button:focus-visible,textarea:focus-visible{outline:2px solid #ffcf76;outline-offset:3px}
#pinTarget{position:absolute;border:0;border-radius:0;background:none;cursor:crosshair;padding:0;overflow:hidden;touch-action:manipulation}
#pinTarget:disabled{opacity:1;pointer-events:none}
#pinTarget:focus-visible{outline-offset:-4px}
#pinDot{position:absolute;width:34px;height:34px;transform:translate(-50%,-50%);border:3px solid #ffcc49;box-shadow:0 0 0 2px #20182eee,inset 0 0 0 2px #20182eee;border-radius:50%;pointer-events:none}
#pinDot:before{content:"";position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:6px;height:6px;background:#ffcc49;border-radius:50%}
#pinBox{margin-top:14px;border-radius:13px;padding:13px 15px;background:#1a1d28;border:1px solid #423a51}
#pinBox .bar{gap:6px}
#pinBox strong{font-size:14px;color:var(--violet)}
#pinNumber{color:var(--ink);font-size:14px}
#pinBox button{padding:6px 10px;min-height:34px;font-size:13px}
#pinRange{flex:1;min-width:60px;width:100%;accent-color:#d8afff}
#pinHint{font-size:13px;color:#c3d1db}
#pinJump{color:#ffda84;border-color:#856c44}
#pinBox .step{margin:10px 0;display:flex;align-items:center;gap:10px}
#pinBox [hidden]{display:none}
#pinBox .bar:last-child{justify-content:flex-start}
#pinBox .bar:last-child span{line-height:1.65}
@media(max-width:480px){#pinBox{padding:10px}#pinBox .step{gap:5px}#pinBox button{padding:6px 8px}}
body.paired main{width:min(1170px,94%)}
#pairBar[hidden]{display:none}
.paired .grid{grid-template-columns:minmax(0,1.55fr) minmax(345px,1fr);gap:22px}
.paired .screen{height:clamp(320px,55vh,600px)}
.paired video{position:absolute;object-fit:fill;max-width:none}
#pairBar:not([hidden]){display:flex;align-items:center;gap:7px;margin-bottom:12px;flex-wrap:wrap}
#pairBar button{padding:7px 12px;font-size:14px}
#pairBar [aria-pressed=true]{background:#143e36;color:#a8f0d7;border-color:#599d88}
#pairReturn{margin-left:auto;color:#ffdb89}
.pairBadge{pointer-events:none;position:absolute;border-radius:7px;padding:4px 9px;font-weight:650;color:#f8f3e8;background:#14212edb;font-size:13px}
#newBadge{background:#103b32df;color:#a6ffdc}
.paired #pinTarget{box-shadow:inset 0 0 0 1px #aaffd982}
#pairTip{font-size:13px;line-height:1.65;color:#b0e7d6;border-radius:9px;background:#102c27;padding:10px 12px;margin:15px 0 0}
.paired #empty{z-index:1}
@media(max-width:820px){.paired .grid{grid-template-columns:minmax(0,1fr);gap:16px}.paired main{max-width:600px}.paired .screen{height:clamp(260px,81vw,485px)}}
@media(max-width:480px){#pairBar button{font-size:13px;padding:6px 8px}#pairBar{gap:5px}.pairBadge{font-size:12px;padding:3px 6px}.paired .screen{height:min(104vw,390px)}}
</style>
</head>
<body>
<main>
<header>
<div><small>TAKEKIT　/　1.29</small><h1>取景复核</h1></div>
<nav>
<label class="open">继续上次复核<input id="resume" type="file" accept=".json,application/json"></label>
<button id="download">下载回执</button>
</nav>
</header>
<div class="status"><span id="source"></span><span id="error" role="status"></span></div>
<div class="grid">
<section>
<nav id="pairBar" aria-label="两版画面对照" hidden>
<button id="pairBoth" aria-pressed="true">同步对照</button>
<button id="pairOnly" aria-pressed="false">只看新版</button>
<button id="pairReturn" disabled></button>
</nav>
<div class="screen"><video id="video" playsinline muted preload="auto"></video>
<button id="pinTarget" aria-label="标注画面，回车标记中央，方向键微调位置" disabled><i id="pinDot" hidden></i></button>
<span class="pairBadge" id="oldBadge" hidden>调整前</span>
<span class="pairBadge" id="newBadge" hidden>调整后</span>
<div id="empty" hidden></div></div>
<div class="transport">
<button id="play">▶ 试看</button>
<div class="seek"><span id="band"></span><input id="seek" type="range" min="0" max="1" step="0.001" value="0" aria-label="短片播放时间"></div>
<span id="clock"></span>
</div>
<div id="pinBox">
<div class="bar"><strong>逐帧标注</strong><span id="pinNumber"></span></div>
<div class="step">
<button id="pinPrev">前一帧</button>
<input id="pinRange" type="range" min="1" max="1" step="1" value="1" aria-label="估算区间内的原片帧号">
<button id="pinNext">后一帧</button>
</div>
<div class="bar">
<span id="pinHint">暂停后，点画面标出问题位置。每个区间可标一处。</span>
<button id="pinJump" hidden></button><button id="pinClear" hidden>移除标注</button>
</div></div>
<p>紫色标出需要检查的区间。「试看」会静音播放一次，前后各多看约 0.4 秒。拖动滑块可查看短片中的其他位置。</p>
</section>
<aside>
<div class="bar"><h2>估算区间</h2><span id="total" role="status"></span></div>
<div id="meter"><i id="fill"></i></div>
<div id="rows" role="group" aria-label="选择估算区间"></div>
<div id="detail">
<div id="name"></div>
<div id="times"></div>
<div id="original"></div>
<div id="pairTip" hidden>只对调整后的画面作出判断。暂停后可以直接在新版上标注，回执交给剪辑师后需确认才会生效。</div>
<nav>
<button id="pass" aria-pressed="false">通过</button>
<button id="revise" aria-pressed="false">需调整</button>
<button id="next">下一处待核</button>
</nav>
<div class="bar"><label for="note">给剪辑师的说明（可选）</label><span id="count"></span></div>
<textarea id="note" rows="3" maxlength="160" placeholder="例如：气球出云时，镜头稍微往右移。"></textarea>
</div></aside></div>
<footer>
<p>本页仅在本机播放随附短片。点击「下载回执」保存判断与说明，稍后可用「继续上次复核」载入。未下载的修改会在关闭后丢失。</p>
<p>回执包含帧号、时间、取景校验值、判断和说明。有标注时会附上坐标，需用 TakeKit 1.27 或更新版打开。文件不含视频。请确认文字内容后再自行交给剪辑师。</p>
</footer></main>
<!--
MIT License

Copyright (c) 2026 TakeKit contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
-->
`;
// This script runs in the exported page, including when opened via file://.
  function run(math,panels) {
    'use strict';
    const $ = id => document.getElementById(id);
    const video=$('video'), seek=$('seek'), list=$('rows');
    const doc=JSON.parse($('payload').textContent);
    const items=doc.items.map(e=>({...e,verdict:'open',note:'',pin:null}));
    const labels={open:'待核',pass:'通过',revise:'需调整'};
    let index=0, ready=false, timer, end=null, dirty=false, revision=0, turn=0;
    const current=()=>items[index];
    const message=text=>{ $('error').textContent=text; };
const target=$('pinTarget'), dot=$('pinDot'), frames=$('pinRange');
    const edges=()=>doc.frames[index];
    const slot=()=>math.frameAt(edges(),Math.round(video.currentTime*1e6));
    const pair=doc.comparison, screen=video.parentElement;
    let solo=false;
    const anchorIndex=pair?items.findIndex(r=>r.first<=pair.anchor && pair.anchor<=r.last):0;
    if(pair){
      document.body.classList.add('paired');
      document.title='TakeKit · 前后对照复核';
      document.querySelector('h1').textContent='前后对照复核';
      $('pairBar').hidden=$('pairTip').hidden=false;
      $('pairReturn').textContent='回到第 '+pair.anchor+' 帧';
      $('pairReturn').onclick=()=>{
        if(index!==anchorIndex) jump(anchorIndex,true);
        else frameSeek(pair.anchor);
      };
      for(const id of ['pairBoth','pairOnly']) $(id).onclick=()=>{
        solo=id==='pairOnly';
        $('pairBoth').setAttribute('aria-pressed',String(!solo));
        $('pairOnly').setAttribute('aria-pressed',String(solo));
        resize();
      };
      target.setAttribute('aria-label','仅标注新版，回车标记中央，方向键微调位置');
    }
    function rect(el,bounds){
      for(const [k,n] of Object.entries(bounds)) el.style[k]=n+'px';
    }
    function resize() {
      if(!video.videoWidth) return;
      if(pair){
        const r=screen.getBoundingClientRect();
        const p=panels(r.width,r.height,video.videoWidth,video.videoHeight,pair.stacked,solo);
        rect(video,p.video);
        video.style.clipPath=!solo?'none':pair.stacked?'inset(50% 0 0 0)':'inset(0 0 0 50%)';
        rect(target,p.next);
        rect($('oldBadge'),{left:p.old.left+7,top:p.old.top+7});
        rect($('newBadge'),{left:p.next.left+7,top:p.next.top+7});
        $('oldBadge').hidden=solo;
        $('newBadge').hidden=false;
        return;
      }
      const r=video.getBoundingClientRect();
      const fit=math.fit(r.width,r.height,video.videoWidth,video.videoHeight);
      for(const [k,n] of Object.entries(fit)) target.style[k]=n+'px';
    }
    new ResizeObserver(resize).observe(pair?screen:video);
    function pinUI() {
      const r=current(), p=r.pin;
      const i=ready ? slot() : -1;
      const frame=r.first+i;
      const paused=ready && video.paused && end===null;
      const active=paused && i>=0 && !video.seeking && video.readyState>=2;
      target.disabled=!active;
      frames.disabled=!paused;
      frames.min=r.first;
      frames.max=r.last;
      frames.value=i>=0?frame:video.currentTime*1e6<r.start?r.first:r.last;
      $('pinPrev').disabled=!paused || (i>=0 && frame===r.first);
      $('pinNext').disabled=!paused || (i>=0 && frame===r.last);
      $('pinNumber').textContent=!ready?'读取中':i<0?'区间外':'第 '+frame+' 帧';
      $('pinJump').hidden=$('pinClear').hidden=!p;
      $('pinHint').hidden=!!p;
      if(pair){
        $('pairReturn').disabled=!ready;
        $('pinHint').textContent='暂停后点新版画面标注，每个区间可标一处。';
      }
      dot.hidden=!active || p?.frame!==frame;
      if(p) {
        $('pinJump').textContent='回到第 '+p.frame+' 帧';
        dot.style.left=p.x/100+'%';
        dot.style.top=p.y/100+'%';
      }
    }
    function frameSeek(frame) {
      if(!ready) return;
      stop();
      const r=current();
      const i=Math.max(r.first,Math.min(frame,r.last))-r.first;
      video.currentTime=math.center(edges(),i);
      tick();
    }
    function step(d) {
      const i=slot(),r=current();
      frameSeek(i>=0 ? r.first+i+d : video.currentTime*1e6<r.start ? r.first : r.last);
    }
    frames.oninput=()=>frameSeek(frames.valueAsNumber);
    $('pinPrev').onclick=()=>step(-1);
    $('pinNext').onclick=()=>step(1);
    $('pinJump').onclick=()=>frameSeek(current().pin.frame);
    $('pinClear').onclick=()=>{
      current().pin=null;
      row(index);edit();pinUI();message('已移除标注，说明仍保留。');
    };
    function place(point) {
      const i=slot();
      if(!point || i<0 || target.disabled || video.seeking || !video.paused || !ready) return;
      const r=current(),frame=r.first+i;
      r.pin={frame,at:edges()[i],...point};
      row(index);edit();pinUI();message('已标注第 '+frame+' 帧，重新点选可移动标注。');
    }
    target.onclick=e=>{
      if(e.detail===0) return place({x:5000,y:5000});
      place(math.position(target.getBoundingClientRect(),e.clientX,e.clientY));
    };
    target.onkeydown=e=>{
      const delta={ArrowUp:[0,-100],ArrowDown:[0,100],ArrowLeft:[-100,0],ArrowRight:[100,0]}[e.key];
      if(!delta) return;
      e.preventDefault();
      const p=current().pin;
      const base=p?.frame===current().first+slot()?p:{x:5000,y:5000};
      const bound=n=>Math.min(10000,Math.max(0,n));
      place({x:bound(base.x+delta[0]),y:bound(base.y+delta[1])});
    };
    video.onseeking=video.onloadeddata=video.onpause=pinUI;
    function stop() {
      clearTimeout(timer);
      video.pause(); end=null;
      $('play').textContent='▶ 试看';
      pinUI();
    }
    function row(i) {
      const r=items[i], b=list.children[i];
      b.dataset.status=r.verdict;
      b.lastChild.textContent=(r.pin?'◎ ':'')+labels[r.verdict];
    }
    function summary() {
      const done=items.filter(e=>e.verdict!=='open').length;
      $('total').textContent=done+' / '+items.length+' 已处理';
      $('fill').style.width=(100*done/items.length)+'%';
      $('next').disabled=done===items.length;
      for(const v of ['pass','revise']){
        $(v).setAttribute('aria-pressed',String(current().verdict===v));
        $(v).disabled=!ready;
      }
      $('download').textContent=dirty?'下载回执 *':'下载回执';
      $('count').textContent=current().note.length+' / 160';
    }
    function tick() {
      pinUI();
      if(!ready) return;
      seek.value=video.currentTime;
      $('clock').textContent=video.currentTime.toFixed(3)+' / '+video.duration.toFixed(3)+' s';
      if(end!==null && video.currentTime>=end) stop();
    }
    function jump(i,anchor=false) {
      stop();
      const token=++turn;
      list.children[index].removeAttribute('aria-current');
      index=i;
      const b=list.children[i], r=current();
      b.setAttribute('aria-current','true');
      if(b.offsetTop<list.scrollTop||b.offsetTop+b.offsetHeight>list.scrollTop+list.clientHeight)
        list.scrollTop=b.offsetTop;
      $('name').textContent='第 '+r.line+' 句 · 短片时间';
      $('times').textContent=(r.start/1e6).toFixed(3)+' – '+(r.end/1e6).toFixed(3)+' 秒';
      $('original').textContent='原片第 '+r.first+'–'+r.last+' 帧';
      $('note').value=r.note;
      ready=false;pinUI();
      $('play').disabled=seek.disabled=true;
      $('empty').textContent='正在读取短片…';
      $('empty').hidden=false;
      $('band').hidden=true;
      summary();
      video.onloadedmetadata=()=>{
        if(token!==turn) return;
        if(!Number.isFinite(video.duration) || video.duration+.002<r.end/1e6) {
          $('empty').textContent='时长不符，请重新生成复核页。';
          return;
        }
        ready=true;summary();
        $('play').disabled=seek.disabled=false;
        seek.max=video.duration;
        $('band').hidden=false;
        $('empty').hidden=true;
        $('band').style.left=(r.start/1e4/video.duration)+'%';
        $('band').style.width=((r.end-r.start)/1e4/video.duration)+'%';
        resize();
        const frame=anchor ? pair.anchor : r.pin?.frame ?? (pair && i===anchorIndex ? pair.anchor : null);
        video.currentTime=math.center(edges(),frame ? frame-r.first : Math.floor((r.last-r.first)/2));
        tick();
      };
      video.onerror=()=>{
        if(token!==turn) return;
        stop();ready=false;summary();pinUI();
        $('play').disabled=seek.disabled=true;
        $('empty').hidden=false;
        $('empty').textContent='无法播放此短片，请使用新版桌面 Chrome。';
      };
      video.src='data:video/mp4;base64,'+$('clip-'+r.line).textContent;
    }
    video.ontimeupdate=video.onseeked=tick;
    video.onended=stop;
    video.onplaying=()=>{
      clearTimeout(timer);
      if(end!==null) timer=setTimeout(()=>{
        if(end!==null&&video.currentTime>=end-.04) stop();
      }, Math.max(0,(end-video.currentTime)*1000));
    };
    seek.oninput=()=>{stop();video.currentTime=+seek.value;tick();};
    $('play').onclick=async()=>{
      if(end!==null) return stop();
      const token=turn, r=current();
      video.currentTime=Math.max(0,r.start/1e6-.4);
      end=Math.min(video.duration,r.end/1e6+.4);
      $('play').textContent='Ⅱ 暂停';pinUI();
      try {await video.play();}
      catch {if(token===turn){stop();message('播放中断，请拖动滑块检查。');}}
    };
    $('next').onclick=()=>{
      let i=items.findIndex((r,k)=>k>index&&r.verdict==='open');
      if(i<0) i=items.findIndex(r=>r.verdict==='open');
      if(i>=0) jump(i);
    };
    function edit() {
      dirty=true;revision++;message('');summary();
    }
    for(const v of ['pass','revise']) $(v).onclick=()=>{
      if(!ready) return;
      stop();
      current().verdict=current().verdict===v?'open':v;
      row(index);edit();
    };
    $('note').oninput=e=>{
      current().note=e.target.value.slice(0,160).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
      edit();
    };
    $('download').onclick=()=>{
      stop();
      const pinned=items.some(r=>r.pin);
      const data=JSON.stringify({format:pinned?math.format:doc.format,aspect:doc.aspect,
        items:pinned?items:items.map(({pin,...r})=>r)});
      const href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
      const a=document.createElement('a');a.href=href;a.download='TakeKit-feedback.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(href),1600);
      dirty=false;summary();message('已请求下载回执，请确认已保存。');
    };
    $('resume').onchange=async event=>{
      const input=event.target,file=input.files[0],start=revision;
      input.value='';
      if(!file) return;
      try {
        if(file.size>32*1024*1024) throw Error();
        const other=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));
        const pinned=other.format===math.format;
        if(start!==revision) return;
        if((!pinned && other.format!==doc.format) || Object.keys(other).length!==3 ||
          other.aspect!==doc.aspect || !Array.isArray(other.items) ||
          other.items.length!==items.length || other.items.some((r,i)=>
            !Object.keys(doc.items[i]).every(k=>r[k]===doc.items[i][k]) ||
            Object.keys(r).length!==(pinned?9:8) ||
            (pinned && (!math.valid(r.pin,r) || (r.pin && doc.frames[i][r.pin.frame-r.first]!==r.pin.at))) ||
            !['pass','revise','open'].includes(r.verdict) || typeof r.note!=='string' ||
            r.note.length>160 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(r.note))) throw Error();
        if(dirty&&!confirm('用回执替换本页还未下载的核对结果？')) return;
        other.items.forEach((r,i)=>{
          items[i].pin=r.pin??null;items[i].note=r.note;items[i].verdict=r.verdict;row(i);
        });
        dirty=false;revision++;
        const open=items.findIndex(e=>e.verdict==='open');
        jump(open<0 ? Math.max(0,items.findIndex(e=>e.pin)) : open);
        message('已恢复回执进度。');
      } catch {message('回执与本页不匹配，原记录已保留。');}
    };
    items.forEach((e,i)=>{
      const btn=document.createElement('button');
      btn.append('第 '+e.line+' 句 · '+e.first+'–'+e.last+' 帧',document.createElement('span'));
      btn.onclick=()=>jump(i);
      list.append(btn);row(i);
    });
    $('source').textContent=doc.aspect+'　/　'+new Set(items.map(i=>i.line)).size+' 条短片 · '+items.length+' 处估算区间';
    jump(anchorIndex);
  }

  function encode(blob,signal) {
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      const abort=()=>reader.abort();
      reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.onerror=()=>reject(reader.error);
      reader.onabort=()=>reject(Error('已取消生成。'));
      reader.onloadend=()=>signal.removeEventListener('abort',abort);
      signal.addEventListener('abort',abort,{once:true});
      reader.readAsDataURL(blob);
    });
  }
  async function build(state, items, rows, files, signal, comparison) {
    const videos=new Map(files.filter(f=>f.name.endsWith('.mp4')).map(f=>[f.name,f.blob]));
    if (Array.from(videos.values()).reduce((n,b)=>n+b.size,0)>64*1024*1024)
      throw Error('短片合计超过 64 MiB，建议分批勾选后生成。');
    const data={format:MovieHandoff.format,aspect:state.aspect,
      items:await MovieHandoff.describe(state,items,signal),
      frames:items.map(e=>MoviePins.timeline(state.meta.times,e))};
    if(comparison) {
      const {anchor,path}=comparison;
      if(rows.length!==1 || state.paths.get(rows[0].number)!==path ||
          !items.some(e=>e.from<anchor && anchor<=e.to))
        throw Error('取景已变化，请重新生成对照。');
      data.comparison={anchor,stacked:state.aspect==='16:9'};
    }
    const parts=[template,'<script id="payload" type="application/json">',
      JSON.stringify(data).replace(/</g,'\\u003c'),'</script>'];
    for (const row of rows) {
      signal.throwIfAborted();
      parts.push('<script id="clip-'+row.number+'" type="application/octet-stream">',
        await encode(videos.get(row.video),signal),'</script>');
    }
    signal.throwIfAborted();
    parts.push('<script>(',run.toString(),')((',MoviePins.geometry.toString(),')(),',comparison?MovieRecheck.panels.toString():'null',');</script></body></html>');
    return new Blob(parts,{type:'text/html;charset=utf-8'});
  }
  root.MovieReviewPage={build};
})(globalThis);
