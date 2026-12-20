(function (root) {
  'use strict';
  const api=MovieHandoff, team=MovieConsensus;
  function create({current, pause, download, focus, motion, status, recheck}) {
    const dlg=$('handoffBox'), confirm=$('handoffConfirm'), list=$('handoffRows');
    const info=$('handoffInfo'), hint=$('handoffHint'), pick=$('receiptFile');
    const previous=$('receiptAgain'), undo=$('receiptUndo');
    let controller, receipt, action;
    const labels={stale:'版本不符', excluded:'未勾选', pass:'可应用', revise:'需调整',
      open:'待核', same:'已核对'};
    function sync() {
      previous.hidden=!receipt;
      undo.hidden=!motion.canUndoImport();
    }
    function close() {
      controller?.abort();
      controller=null;
      action=null;
      if(dlg.open) dlg.close();
      delete dlg.dataset.multi;
      for(const id of ['handoffPanel','handoffPager','handoffSelect','handoffReport']) $(id).hidden=true;
      for(const id of ['handoffNext','handoffPrev','handoffSelect','handoffReport']) $(id).onclick=null;
      $('handoffFiles').replaceChildren();
      $('handoffTabs').replaceChildren();
      list.replaceChildren();
    }
    function reset() {
      close();
      receipt=null;
      sync();
    }
    function open(title) {
      pause();
      $('handoffTitle').textContent=title;
      info.textContent='';
      hint.textContent='';
      list.replaceChildren();
      confirm.hidden=true;
      confirm.disabled=true;
      dlg.showModal();
      dlg.scrollTop=0;
    }
    function row() {
      const el=document.createElement('div');
      el.className='handoffRow';
      list.append(el);
      return el;
    }
    function text(tag,s) {
      const el=document.createElement(tag);
      el.textContent=s;
      return el;
    }
    function compareEdit(){
      const page=recheck();
      if(!page) return status('此处没有可对照的待核镜头。',true);
      const {meta,burn,aspect}=current();
      const rowInfo=page.rows[0];
      open('生成前后对照页');
      info.textContent='第 '+rowInfo.number+' 句 · '+aspect+' · '+page.items.length+' 处待核';
      const item=row();
      item.append(text('strong','调整前 ＋ 调整后 · 同步播放'),
        text('span','定位到原片第 '+page.comparison.anchor+' 帧'));
      const range=row();
      range.append(text('strong','只复核新版'),
        text('span','第 '+page.items.map(i=>(i.from+1)+'–'+i.to).join('、')+' 帧'));
      hint.textContent='包含这一句调整前后的完整画面'+(meta.hasAudio?'与声音':'')+
        (burn?'，两边均含歌词':'')+'。不附旧留言和标记。只下载到本机，请在分享前检查两版内容。';
      confirm.textContent='下载对照页';
      confirm.hidden=confirm.disabled=false;
      action=()=>{
        const latest=recheck();
        if(!latest || latest.comparison.path!==page.comparison.path || current().burn!==burn){
          hint.textContent='内容已变化，请返回后重试。';
          confirm.disabled=true;
          return;
        }
        close();
        download(latest);
      };
    }
    $('recheckBuild').onclick=compareEdit;
    function prepare() {
      const s=current(), items=api.pending(s);
      const lines=new Set(items.map(e=>e.row.number));
      const rows=s.rows.filter(r=>lines.has(r.number));
      open('生成离线复核页');
      info.textContent=rows.length+' 条短片 · '+items.length+' 处待核 · '+s.aspect;
      if(!items.length) {
        hint.textContent='请勾选仍有待核区间的短片。';
        return;
      }
      const grouped=new Map();
      for(const e of items) {
        if(!grouped.has(e.row.number)) grouped.set(e.row.number,[]);
        grouped.get(e.row.number).push((e.from+1)+'–'+e.to);
      }
      for(const r of rows) {
        const el=row();
        el.append(text('strong','第 '+r.number+' 句 · '+(r.duration/1000).toFixed(3)+' 秒'),
          text('span','原片第 '+grouped.get(r.number).join('、')+' 帧'));
      }
      hint.textContent='页面包含以上每句的完整短片'+(s.meta.hasAudio?'及声音':'')+
        (s.burn?'，画面含歌词':'')+'。仅下载到本机，不会发送给他人。请在分享前自行检查内容。';
      confirm.textContent='下载复核页';
      confirm.hidden=confirm.disabled=false;
      action=()=>{
        close();
        download({items,rows});
      };
    }
    // Keep only a screenful of rows in the DOM. Selection is scoped to this
    // inspection and never survives a new comparison or a change of project.
    function pinButton(match,number) {
      const {item,r}=match, pin=r.pin;
      const label=(number?'#'+number+' · ':'')+'第 '+pin.frame+' 帧';
      const link=text('button','◎ '+label);
      link.className='pinLink';
      link.setAttribute('aria-label','定位标注 '+label);
      link.onclick=()=>{
        close();
        focus(item.row,pin.frame-1,{pin, label, note:r.note});
        status('已定位到原片第 '+pin.frame+' 帧，标注只在预览中显示。');
      };
      return link;
    }
    function showBatch(files, groups, aspect) {
      const panel=$('handoffPanel'), names=$('handoffFiles');
      const chosen=new Set();
      const follow=g=>!['pass','same','excluded'].includes(g.status);
      const attention=groups.filter(follow);
      const conflicts=groups.filter(g=>g.status==='conflict');
      const passes=groups.filter(g=>g.status==='pass');
      const tabs=$('handoffTabs');
      const size=24;
      let subset=groups, offset=0;
      dlg.dataset.multi='true';
      panel.hidden=false;
      names.replaceChildren();
      files.forEach((file,i)=>{
        const line=text('div','#'+(i+1)+'　');
        line.append(text('bdi',file.name));
        names.append(line);
      });
      $('handoffSources').open=false;
      $('handoffSummary').textContent=files.length+' 份回执 · 查看文件顺序';
      info.textContent=passes.length+' 处可应用 · '+conflicts.length+' 处意见分歧 · 共 '+groups.length+' 处';
      hint.textContent='本批回执全部通过的区间才可勾选。清单含全部留言，分享前请检查。';
      function update() {
        confirm.hidden=!passes.length || subset!==groups;
        confirm.disabled=!chosen.size;
        confirm.textContent=chosen.size?'应用 '+chosen.size+' 处通过记录':'请勾选通过记录';
        $('handoffSelect').hidden=confirm.hidden;
        $('handoffSelect').textContent=chosen.size===passes.length?'取消全选':'全选一致通过';
      }
      function paint() {
        list.replaceChildren();
        list.scrollTop=0;
        for(const match of subset.slice(offset,offset+size)) {
          const {r,item,votes,status:kind}=match;
          const el=row();
          el.dataset.status=kind;
          const header=document.createElement(kind==='pass'?'label':'div');
          header.className='groupHead';
          if(kind==='pass') {
            const input=document.createElement('input');
            input.type='checkbox';
            input.checked=chosen.has(match);
            input.onchange=()=>{
              if(input.checked) chosen.add(match);
              else chosen.delete(match);
              update();
            };
            header.append(input);
          }
          header.append(text('strong',team.name(r)),text('span',team.labels[kind]));
          if(item?.done && kind!=='same') header.append(text('small','本地已核对'));
          el.append(header);
          if(item) {
            const jump=text('button',votes.some(v=>v?.r.pin)?'区间中点':'定位');
            jump.setAttribute('aria-label','定位到'+team.name(r));
            jump.onclick=()=>{
              const mid=MovieReview.context(item,current().meta.times).middle;
              close();
              focus(item.row,mid);
              status(team.name(r)+' · '+team.labels[kind]+'。点「查看上次回执」继续比对。');
            };
            el.append(jump);
          }
          const detail=document.createElement('div');
          detail.className='opinions';
          votes.forEach((v,i)=>{
            const line=document.createElement('div');
            line.dataset.verdict=v?.status==='stale'?'stale':(v?.r.verdict||'missing');
            line.append(text('b','#'+(i+1)),text('em',team.decision(v)));
            if(v?.r.pin && v.item) line.append(pinButton(v,i+1));
            if(v?.r.note) line.append(text('p',v.r.note));
            detail.append(line);
          });
          el.append(detail);
        }
        $('handoffPager').hidden=subset.length<=size;
        $('handoffPage').textContent=(offset+1)+'–'+Math.min(offset+size,subset.length)+' / '+subset.length;
        $('handoffPrev').disabled=offset===0;
        $('handoffNext').disabled=offset+size>=subset.length;
        update();
      }
      tabs.replaceChildren();
      for(const [title,items] of [['全部',groups],['待跟进',attention],['有分歧',conflicts]]) {
        const btn=text('button',title+' '+items.length);
        btn.disabled=!items.length;
        btn.setAttribute('aria-pressed',String(items===groups));
        btn.onclick=()=>{
          subset=items;
          offset=0;
          for(const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab===btn));
          paint();
        };
        tabs.append(btn);
      }
      $('handoffPrev').onclick=()=>{offset-=size;paint();};
      $('handoffNext').onclick=()=>{offset+=size;paint();};
      $('handoffSelect').onclick=()=>{
        if(chosen.size===passes.length) chosen.clear();
        else for(const g of passes) chosen.add(g);
        paint();
      };
      $('handoffReport').onclick=()=>saveFile(new Blob(['\ufeff',team.report(groups,aspect)],
        {type:'text/plain;charset=utf-8'}),'TakeKit-review-notes.txt');
      $('handoffReport').hidden=false;
      paint();
      action=()=>{if(subset===groups) apply([...chosen]);};
    }
    function apply(chosen) {
      try {
        const changes=api.changes(current(),chosen);
        if(!changes.size) return;
        close();
        motion.importReviews(changes);
        sync();
        status('已应用 '+chosen.length+' 处通过记录。保存批量工程可保留进度。');
      } catch(e) {
        hint.textContent=e.message;
        confirm.disabled=true;
      }
    }
    async function inspect(files) {
      const multi=(files || receipt.files).length>1;
      open(multi?'对照多份回执':'核对回执');
      controller=new AbortController();
      const {signal}=controller;
      info.textContent='正在本机比对原片、区间与取景路径…';
      try {
        const batch=files ? {files:files.map(f=>({name:f.name})),docs:await team.read(files,signal)} : receipt;
        signal.throwIfAborted();
        const state=current();
        const matches=multi ? await team.compare(state,batch.docs,signal)
          : await api.compare(state,batch.docs[0],signal);
        signal.throwIfAborted();
        if(matches.some(e=>e.item)) receipt=batch;
        sync();
        if(multi) {
          showBatch(batch.files,matches,state.aspect);
          return;
        }
        const options=[];
        const count=key=>matches.filter(m=>m.status===key).length;
        info.textContent=count('pass')+' 处可应用 · '+count('revise')+' 处需调整 · '+
          count('stale')+' 处版本不符 · 共 '+matches.length+' 处';
        const update=()=>{
          const n=options.filter(o=>o.input.checked).length;
          confirm.disabled=n===0;
          confirm.textContent='应用 '+n+' 处通过记录';
        };
        for(const match of matches) {
          const {item,r,status:kind}=match;
          const el=row();
          el.dataset.status=kind;
          const header=document.createElement('label');
          const name='第 '+r.line+' 句 · '+r.first+'–'+r.last+' 帧';
          if(kind==='pass') {
            const input=document.createElement('input');
            input.type='checkbox';
            input.checked=true;
            input.onchange=update;
            header.append(input);
            options.push({input,match});
          }
          header.append(text('strong',name),text('span',labels[kind]));
          el.append(header);
          if(r.note) el.append(text('p',r.note));
          if(item && r.pin) el.append(pinButton(match));
          else if(item) {
            const jump=text('button','定位');
            jump.onclick=()=>{
              const mid=MovieReview.context(item,current().meta.times).middle;
              close();focus(item.row,mid);
              status('第 '+r.line+' 句 · '+labels[kind]+(r.note?' · '+r.note:''));
            };
            el.append(jump);
          }
        }
        hint.textContent='仅将勾选的通过记录标为已核。版本不符、未勾选和需调整的区间保持原状。说明保存在回执中。请确认文件来源可信。';
        confirm.hidden=!options.length;
        update();
        action=()=>apply(options.filter(o=>o.input.checked).map(o=>o.match));
      } catch(e) {
        if(signal.aborted) return;
        info.textContent='未应用任何改动';
        hint.textContent=e.message;
      }
    }
    $('reviewBuild').onclick=prepare;
    $('receiptOpen').onclick=()=>pick.click();
    pick.onchange=()=>{
      const files=Array.from(pick.files);
      pick.value='';
      if(files.length) inspect(files);
    };
    previous.onclick=()=>inspect(null);
    undo.onclick=()=>{
      if(motion.undoImport()) status('已撤回上次导入，恢复原有核对状态。');
      sync();
    };
    confirm.onclick=()=>action?.();
    $('handoffClose').onclick=close;
    dlg.oncancel=e=>{e.preventDefault(); close();};
    return {sync,reset};
  }
  root.MovieHandoffUI={create};
})(globalThis);
