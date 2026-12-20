(function(root){
  'use strict';
  // Motion edits replace the key array. A review mark reuses it. The old
  // crop is session-local unless the user includes a baseline in a v11 project.
  function session(){
    let sources=new WeakMap();
    function attach({ref,row,path,indices}){
      sources.set(path.keys,{
        old:{keys:ref.keys,curve:ref.curve},curve:path.curve,frame:ref.anchor,
        line:row.number,left:row.from,right:row.to,aspect:ref.aspect,indices
      });
    }
    function available(path,row){
      const ref=path && sources.get(path.keys);
      return ref && ref.curve===path.curve && ref.line===row.number &&
        ref.left===row.from && ref.right===row.to ? ref : null;
    }
    function snapshot(rows,paths){
      const result=[];
      for(const row of rows){
        const info=available(paths.get(row.number),row);
        if(info) result.push({line:row.number,aspect:info.aspect,anchor:info.frame,
          curve:info.old.curve,keys:info.old.keys.map(k=>({...k}))});
      }
      return result;
    }
    function remember({row,path,pin,aspect},result,meta){
      if(meta){
        const ref={line:row.number,aspect,anchor:pin.frame,curve:path.curve,keys:path.keys};
        const {indices,anchor}=MovieBaseline.measure(meta,row,result.path,ref,pin.frame,aspect);
        return attach({ref:{...ref,anchor},row,path:result.path,indices});
      }
      sources.set(result.path.keys,{
        old:{keys:path.keys,curve:path.curve}, curve:result.path.curve,
        frame:pin.frame, line:row.number, left:row.from, right:row.to,
        from:result.from, to:result.to, aspect
      });
    }
    function find(state,row){
      if(!row || !state.selected.has(row.number)) return null;
      const path=state.paths.get(row.number);
      const ref=available(path,row);
      if(!ref || ref.aspect!==state.aspect) return null;
      const items=MovieReview.entries([row],state.paths,state.aspect)
        .filter(e=>!e.done && (ref.indices ? ref.indices.includes(e.index) : e.from<ref.to && e.to>ref.from));
      if(!items.length) return null;
      const anchor=items.some(e=>e.from<ref.frame && e.to>=ref.frame) ? ref.frame : items[0].from+1;
      return {items,rows:[row],comparison:{old:ref.old,anchor,path}};
    }
    return {remember,attach,snapshot,find,clear(){sources=new WeakMap();}};
  }

  // Pack two crops from ONE decoded source frame into ONE encoded frame.
  // Every panel has even dimensions for 4:2:0, including the seam.
  function dimensions({width:w,height:h}){
    const stacked=w>h;
    const factor=Math.min(1,(w===h?720:960)/Math.max(w,h));
    const width=Math.round(w*factor/2)*2, height=Math.round(h*factor/2)*2;
    return {width:stacked?width:width*2,height:stacked?height*2:height,
      dx:stacked?0:width,dy:stacked?height:0,stacked};
  }
  function twin(layout,old,path){
    const {width,height,dx,dy}=dimensions(layout);
    function both(dest,fn){
      let painted=false;
      for(let i=0;i<2;i++){
        dest.save();
        try {
          dest.translate(dx*i,dy*i);
          dest.scale((dx||width)/layout.width,(dy||height)/layout.height);
          dest.beginPath();
          dest.rect(0,0,layout.width,layout.height);
          dest.clip();
          painted=fn(i) || painted;
        } finally {dest.restore();}
      }
      return painted;
    }
    return {
      target:{width,height,paint(dest,src,part,ms){
        if(part!==0) throw Error('只能为当前短片生成对照。');
        const stamp=Math.round(ms*1000);
        both(dest,i=>layout.paint(dest,src.canvas,MovieReframe.positionAt(i?path:old,stamp)));
      }},
      caption:(dest,ms,draw)=>both(dest,()=>draw(dest,ms))
    };
  }
  // This helper is also embedded in a stand-alone HTML page. Never include
  // editor state, filenames, paths, coordinates or notes from the old review.
  function panels(w,h,iw,ih,stacked,solo){
    const pw=stacked?iw:iw/2, ph=stacked?ih/2:ih;
    const scale=Math.min(w/(solo?pw:iw),h/(solo?ph:ih));
    const width=pw*scale,height=ph*scale;
    const dx=stacked?0:width,dy=stacked?height:0;
    const left=(w-width+(solo?0:dx))/2,top=(h-height+(solo?0:dy))/2;
    return {
      next:{left,top,width,height},
      old:{left:left-dx,top:top-dy,width,height},
      video:{left:left-dx,top:top-dy,width:iw*scale,height:ih*scale}
    };
  }
  root.MovieRecheck={session,dimensions,twin,panels};
})(globalThis);
