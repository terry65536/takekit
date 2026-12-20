(function(root){
  'use strict';
  function create({current,pause,status,attach}){
    const box=$('baseBox'),file=$('baseFile'),note=$('baseNote'),pair=$('basePair'),use=$('baseUse');
    let serial=0,video=null;
    function release(){
      if(video){
        video.onloadeddata=video.onseeked=video.onerror=null;
        video.removeAttribute('src');
        video.load();
        video=null;
      }
      for(const id of ['baseOld','baseNew']) $(id).width=$(id).height=1;
      pair.hidden=true;
      use.disabled=true;
      use.onclick=null;
    }
    function close(){
      ++serial;
      release();
      if(box.open) box.close();
    }
    function choose(){
      const s=current();
      if(!s || !s.selected.has(s.row.number) || !s.paths.get(s.row.number)?.estimates?.length){
        status('请先勾选并预览有估算区间的短片。',true);
        return;
      }
      pause();
      file.click();
    }
    async function inspect(oldFile){
      const state=current();
      if(!state || !oldFile) return;
      const {row,layout,meta,aspect}=state;
      const turn=++serial;
      const live=()=>turn===serial && box.open;
      release();
      note.classList.remove('warn');
      note.textContent='正在核对两份工程的原片和帧时间…';
      if(!box.open) box.showModal();
      box.scrollTop=0;
      function fail(text){
        if(!live()) return;
        release();
        note.textContent=text+' 当前工程已保留。';
        note.classList.add('warn');
      }
      try{
        if(!state.selected.has(row.number)) throw Error('请先勾选这一句。');
        const doc=await TakeProject.unpack(oldFile,{movieOnly:true});
        if(!live()) return;
        const tool=doc.tools[0];
        if(!await MovieHandoff.sameSource(meta.file,tool.file))
          throw Error('两份工程的原片内容不同，请选择同一原片的旧工程。');
        if(!live()) return;
        const result=MovieBaseline.recover(state,row,tool,state.preferred);
        const {ref,path}=result;
        const stamp=meta.times[ref.anchor-1];
        box.toggleAttribute('data-wide',layout.width>=layout.height);
        const v=video=document.createElement('video');
        v.muted=true;
        v.playsInline=true;
        v.preload='auto';
        function show(){
          if(!live() || v!==video || v.seeking || v.readyState<2) return;
          try{
            for(const [id,motion] of [['baseOld',ref],['baseNew',path]]){
              const c=$(id);
              c.width=layout.width;c.height=layout.height;
              layout.paint(c.getContext('2d',{alpha:false}),v,MovieReframe.positionAt(motion,stamp));
            }
            note.textContent='第 '+row.number+' 句 · 原片第 '+ref.anchor+' 帧 · '+aspect+
              ' · '+result.count+' 处待核区间有变化';
            pair.hidden=false;
            use.disabled=false;
            use.onclick=()=>{
              if(!live()) return;
              const s=current();
              if(!s || s.meta!==meta || s.row!==row || s.aspect!==aspect ||
                 !s.selected.has(row.number) || s.paths.get(row.number)!==path)
                return fail('取景已变化，请重新选择。');
              close();
              attach(result);
            };
          }catch(e){fail(e.message);}
        }
        v.onloadeddata=()=>{
          if(!live() || v!==video) return;
          v.currentTime=state.sampleTime(meta,ref.anchor-1);
          if(!v.seeking) show();
        };
        v.onseeked=show;
        v.onerror=()=>{if(v===video) fail('无法读取原片预览。');};
        v.src=meta.video.src;
      }catch(e){fail(e.message);}
    }
    file.onchange=()=>{
      const picked=file.files[0];
      file.value='';
      if(picked) inspect(picked);
    };
    $('baseOpen').onclick=$('baseAgain').onclick=choose;
    $('baseCancel').onclick=close;
    box.oncancel=e=>{e.preventDefault();close();};
    return {close};
  }
  root.MovieBaselineUI={create};
})(globalThis);
