(function(root){
  'use strict';
  function hasChange(a,b,time){
    return Math.abs(MovieReframe.positionAt(a,time)-MovieReframe.positionAt(b,time))>1e-7;
  }
  // Only compare source frames inside estimates. Use presentation timestamps,
  // including for VFR media. Never infer a change from the key count alone.
  function measure(meta,row,path,old,preferred,aspect){
    if(!path?.estimates?.length || !old?.keys?.length ||
       !MovieReframe.geometry(meta,MovieReframe.dimensions(meta,aspect)).axis)
      throw Error('这一句没有可比较的裁切取景。');
    if(old.keys.some(k=>k.frame<row.from || k.frame>=row.to || meta.times[k.frame]!==k.stamp))
      throw Error('旧取景的关键帧与原片时间不符。');
    const indices=[];
    let first=-1, firstOpen=-1, anchor=-1;
    for(const [index,e] of path.estimates.entries()){
      let changed=false;
      for(let i=e.from;i<e.to;i++){
        if(!hasChange(path,old,meta.times[i])) continue;
        changed=true;
        if(first<0) first=i;
        if(e.reviewedFor!==aspect && firstOpen<0) firstOpen=i;
        if(i+1===preferred) anchor=i;
      }
      if(changed) indices.push(index);
    }
    if(first<0) throw Error('两个版本在估算区间内取景相同，无需对照。');
    return {indices,anchor:(anchor>=0?anchor:firstOpen>=0?firstOpen:first)+1};
  }
  function validate(meta,rows,paths,refs){
    const byId=new Map(rows.map(r=>[r.number,r]));
    return refs.map(ref=>{
      const row=byId.get(ref.line),path=paths.get(ref.line);
      const result=measure(meta,row,path,ref,ref.anchor,ref.aspect);
      if(result.anchor!==ref.anchor) throw Error('对照定位帧与实际取景不符。');
      return {ref,row,path,indices:result.indices};
    });
  }
  function recover(state,row,tool,preferred){
    const {batch}=tool.state;
    if(!batch || batch.output?.mode!=='crop' || batch.output?.aspect!==state.aspect)
      throw Error('请选用相同裁切画幅的旧批量工程。');
    const other=batch.rows.find(r=>r.number===row.number);
    if(!other || row.from!==other.from || row.to!==other.to)
      throw Error('两版的歌词序号、起止帧或留白不一致，请核对后重试。');
    if(!other.motion?.keys) throw Error('旧版这一句没有取景关键帧。');
    const path=state.paths.get(row.number);
    const {curve,keys}=other.motion;
    const {indices,anchor}=measure(state.meta,row,path,{curve,keys},preferred,state.aspect);
    const pending=indices.filter(i=>path.estimates[i].reviewedFor!==state.aspect);
    if(!pending.length) throw Error('有差异的估算区间都已核对，可先将需要复核的区间改为待核。');
    const frame=pending.some(i=>path.estimates[i].from<anchor && path.estimates[i].to>=anchor)
      ?anchor:measure(state.meta,row,path,{curve,keys},null,state.aspect).anchor;
    const ref={line:row.number,aspect:state.aspect,anchor:frame,curve,keys};
    return {ref,row,path,indices,count:pending.length};
  }
  root.MovieBaseline={measure,validate,recover};
})(globalThis);
