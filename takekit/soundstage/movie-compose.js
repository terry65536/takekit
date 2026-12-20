(function(root) {
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

  // Convert a point in the reviewed crop back to a fixed source position.
  // The requested position is measured along the one axis the crop can move.
  function plan({meta,layout,row,path,pin},target,mode) {
    const frame=pin.frame-1, times=meta.times;
    if(!Number.isFinite(target) || target<0 || target>1 || !['linked','single'].includes(mode))
      throw Error('目标位置无效。');
    if(!Number.isInteger(frame) || frame<row.from || frame>=row.to ||
       times[frame]-times[row.from]!==pin.at || !path?.keys?.length ||
       !path.estimates?.some(e=>e.from<=frame && frame<e.to) ||
       ![pin.x,pin.y].every(v=>Number.isInteger(v) && v>=0 && v<=10000))
      throw Error('标注与当前短片不匹配，请重新导入。');
    const stamp=times[frame];
    const pan=MovieReframe.positionAt(path,stamp);
    const {axis,crop}=MovieReframe.windowAt(meta,layout,pan);
    if(!axis || layout.axis!==axis) throw Error('当前画幅没有可移动的取景范围。');
    const horizontal=axis==='x';
    const size=horizontal?crop[2]:crop[3];
    const travel=(horizontal?meta.width:meta.height)-size;
    const start=(horizontal?pin.x:pin.y)/10000;
    const shift=100*(start-target)*size/travel;
    const keys=path.keys;
    const exact=keys.findIndex(k=>k.frame===frame);
    const left=keys.findLastIndex(k=>k.frame<=frame);
    const right=keys.findIndex(k=>k.frame>=frame);
    const first=left<0?0:left, last=right<0?keys.length-1:right;
    const linked=mode==='linked';
    const insert=!linked && exact<0;
    // In linked mode translate both bracketing keys by the SAME amount.
    // This preserves speed and easing between them, even for VFR material.
    const controls=linked?keys.slice(first,last+1):[];
    const low=linked?-Math.min(...controls.map(k=>k.pan)):0;
    const high=linked?100-Math.max(...controls.map(k=>k.pan)):100;
    const desired=linked?shift:pan+shift;
    const value=clamp(Math.round(desired),low,high);
    const bounded=desired<low-1e-8 || desired>high+1e-8;
    const actualPan=linked?pan+value:value;
    const actual=start-(actualPan-pan)*travel/(size*100);
    const disabled=why=>({axis,frame,pan,start,actual:start,actualPan:pan,bounded,why,path,changed:0,reset:0});
    if(insert && keys.length>=24) return disabled('已达 24 个关键帧，可改用「联动调整」。');
    if(actual<0 || actual>1 || Math.abs(actual-target)+1e-9>=Math.abs(start-target))
      return disabled(bounded?'受原片边缘限制，无法再向该方向移动。':'已是最接近的取景位置。');
    const next=linked?{...path,keys:keys.map((k,i)=>i<first || i>last?k:{...k,pan:k.pan+value})}:
      MovieReframe.putKey(path,{frame,stamp,pan:value});
    // The unchanged outer keys are exact boundaries. Beyond the ends of a
    // path its first and last values extend to the corresponding clip edge.
    const a=linked?keys[first].frame:frame, b=linked?keys[last].frame:frame;
    const before=keys.findLast(k=>k.frame<a), after=keys.find(k=>k.frame>b);
    const from=before?before.frame+1:row.from, to=after?after.frame:row.to;
    let reset=0;
    next.estimates=path.estimates.map(e=>{
      if(e.to<=from || e.from>=to || e.reviewedFor===null) return e;
      reset++;
      return {...e,reviewedFor:null};
    });
    const near=!linked && ((before && frame-before.frame===1) || (after && after.frame-frame===1));
    return {axis,frame,pan,start,actual,actualPan,bounded,from,to,insert,
      changed:linked?controls.length:1,reset,near:!!near,path:next};
  }
  root.MovieCompose={plan};
})(globalThis);
