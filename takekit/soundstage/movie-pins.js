(function(root) {
  'use strict';
  // This function also travels inside the single-file reviewer. It must
  // remain self-contained and must never interpolate user content as code.
  function geometry() {
    const format='takekit.crop-review.v2';
    const fields=['frame','at','x','y'];
    function valid(p,r) {
      if(p===null) return true;
      return !!p && typeof p==='object' && !Array.isArray(p) &&
        Object.keys(p).length===fields.length &&
        fields.every(k=>Object.hasOwn(p,k) && Number.isSafeInteger(p[k])) &&
        p.frame>=r.first && p.frame<=r.last && p.at>=r.start && p.at<r.end &&
        p.x>=0 && p.x<=10000 && p.y>=0 && p.y<=10000;
    }
    // Edges are microseconds relative to this clip, including the exclusive end.
    function frameAt(edges,us) {
      if(!Number.isFinite(us) || us<edges[0] || us>=edges.at(-1)) return -1;
      let lo=0, hi=edges.length-1;
      while(hi-lo>1) {
        const m=(lo+hi)>>>1;
        if(edges[m]<=us) lo=m;
        else hi=m;
      }
      return lo;
    }
    function center(edges,i) {
      return (edges[i]+edges[i+1])/2e6;
    }
    function fit(w,h,iw,ih) {
      const scale=Math.min(w/iw,h/ih);
      return {left:(w-iw*scale)/2,top:(h-ih*scale)/2,width:iw*scale,height:ih*scale};
    }
    function position(rect,x,y) {
      const u=(x-rect.left)/rect.width, v=(y-rect.top)/rect.height;
      if(!(u>=0 && u<=1 && v>=0 && v<=1)) return null;
      return {x:Math.round(u*10000), y:Math.round(v*10000)};
    }
    return {format,valid,frameAt,center,fit,position};
  }
  function timeline(times,item) {
    const values=[];
    for(let i=item.from;i<=item.to;i++) {
      const t=times[i]-times[item.row.from];
      if(!Number.isSafeInteger(t) || t<=0 || t<=values.at(-1))
        throw Error('缺少可用于逐帧标注的时间信息。');
      values.push(t);
    }
    if(values[0]!==item.startUs-times[item.row.from] || values.at(-1)!==item.endUs-times[item.row.from])
      throw Error('区间与原片时间不一致。');
    return values;
  }
  function project(pin,crop) {
    const [x,y,w,h]=crop;
    return [x+w*pin.x/10000,y+h*pin.y/10000];
  }
  // Called only by the two preview canvases. Encoders use separate surfaces.
  function draw(ctx,x,y,r) {
    ctx.save();
    ctx.translate(x,y);
    ctx.beginPath();
    ctx.arc(0,0,r,0,Math.PI*2);
    ctx.lineWidth=r*.39;
    ctx.strokeStyle='#1e1320ea';
    ctx.stroke();
    ctx.lineWidth=r*.2;
    ctx.strokeStyle='#ffcc49';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0,0,r*.2,0,Math.PI*2);
    ctx.fillStyle='#ffcc49';
    ctx.fill();
    ctx.restore();
  }
  root.MoviePins={...geometry(),geometry,timeline,project,draw};
})(globalThis);
