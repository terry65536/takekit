(function (root) {
  'use strict';
  const api=MovieHandoff;
  function create({current, pause, download, focus, motion, status}) {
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
    async function inspect(file) {
      open('核对回执');
      controller=new AbortController();
      const {signal}=controller;
      info.textContent='正在本机比对原片、区间与取景路径…';
      try {
        if(file && file.size>api.limit) throw Error('回执文件过大。');
        const doc=file?api.parse(await file.text()):receipt;
        signal.throwIfAborted();
        const matches=await api.compare(current(),doc,signal);
        signal.throwIfAborted();
        if(matches.some(e=>e.item)) receipt=doc;
        sync();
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
          if(item) {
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
        action=()=>{
          const chosen=options.filter(o=>o.input.checked).map(o=>o.match);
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
        };
      } catch(e) {
        if(signal.aborted) return;
        info.textContent='未应用任何改动';
        hint.textContent=e.message;
      }
    }
    $('reviewBuild').onclick=prepare;
    $('receiptOpen').onclick=()=>pick.click();
    pick.onchange=()=>{
      const file=pick.files[0];
      pick.value='';
      if(file) inspect(file);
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
