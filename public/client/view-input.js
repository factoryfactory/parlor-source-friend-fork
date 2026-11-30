// Pointer distances and translations are measured in CSS pixels in both renderers.
export function bindViewInput(surface, {enabled, orbit, zoom, pan, reset, tap, walk}) {
  const points=new Map();
  let candidate=null, dragPan=false;
  const distance=([a,b])=>Math.hypot(a.x-b.x,a.y-b.y);
  surface.addEventListener('contextmenu',e=>{if(enabled())e.preventDefault()});
  surface.addEventListener('pointerdown',e=>{
    if(!enabled()||![0,1,2].includes(e.button))return;
    surface.setPointerCapture(e.pointerId);
    points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(points.size===1)dragPan=e.button!==0||e.shiftKey;
    candidate=points.size===1&&!dragPan?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
  });
  surface.addEventListener('pointermove',e=>{
    const last=points.get(e.pointerId);
    if(!last||!enabled())return;
    const dx=e.clientX-last.x,dy=e.clientY-last.y;
    if(candidate&&Math.hypot(e.clientX-candidate.x,e.clientY-candidate.y)>5)candidate=null;
    const old=points.size===2?distance(points.values()):0;
    points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(points.size===2){
      const span=distance(points.values());
      if(old>1&&span>1)zoom(span/old);
      pan(dx/2,dy/2);
    }else if(points.size===1){
      if(dragPan||e.shiftKey)pan(dx,dy);
      else orbit(dx,dy);
    }
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])
    surface.addEventListener(event,e=>{
      if(!points.delete(e.pointerId))return;
      if(event==='pointerup'&&candidate?.id===e.pointerId&&enabled()&&Math.hypot(e.clientX-candidate.x,e.clientY-candidate.y)<=5)tap?.(e.clientX,e.clientY);
      candidate=null;
    });
  surface.addEventListener('wheel',e=>{
    if(!enabled())return;
    e.preventDefault();
    const unit=e.deltaMode===1?16:e.deltaMode===2?surface.clientHeight:1;
    const dx=e.deltaX*unit,dy=e.deltaY*unit;
    // Precision trackpads send pixel deltas. Traditional wheel notches normally
    // use line units or jumps of 100/120 pixels. Ctrl-pinch always means zoom.
    const notch=e.deltaMode!==0||(!dx&&Math.abs(dy)>=100&&dy%10===0);
    if(e.ctrlKey||e.metaKey||notch)zoom(Math.exp(-Math.max(-180,Math.min(180,dy))*(e.ctrlKey ? .008 : .0018)));
    else pan(-dx,-dy);
  },{passive:false});
  surface.addEventListener('keydown',e=>{
    if(!enabled())return;
    const arrows={ArrowLeft:[16,0],ArrowRight:[-16,0],ArrowUp:[0,-16],ArrowDown:[0,16]};
    const motion={w:[0,.24],s:[0,-.24],a:[-.24,0],d:[.24,0]};
    if(walk&&Object.hasOwn(motion,e.key.toLowerCase())){walk(...motion[e.key.toLowerCase()]);e.preventDefault();return}
    if(Object.hasOwn(arrows,e.key)){
      const [dx,dy]=arrows[e.key];
      if(e.shiftKey)pan(dx,dy);else orbit(dx,dy);
    }else if(['+','=','-'].includes(e.key))zoom(e.key==='-'?1/1.1:1.1);
    else if(e.key==='Home')reset();else return;
    e.preventDefault();
  });
}

export const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export const overviewTilt=.43;
export const limitTilt=t=>clamp(t,-1.48,1.34);

// At the horizon the camera stops descending and pivots upward from eye level.
export const screenHeading=yaw=>Math.atan2(-Math.sin(yaw),-Math.cos(yaw));
export function orbitPose(yaw,tilt,radius,target) {
  const elevation=Math.max(0,tilt),distance=radius*Math.cos(elevation);
  return {
    x:target.x+Math.sin(yaw)*distance,
    y:Math.max(.12,target.y+radius*Math.sin(elevation)),
    z:target.z+Math.cos(yaw)*distance,
  };
}
export function showSky(surface,style,night,yaw,tilt) {
  const sky=surface.parentElement.querySelector('.open-sky');
  if(!sky)return;
  const selected=style==='auto'?(surface.dataset.interior==='living'?'harbor':'hills'):style;
  sky.style.backgroundImage='url(/art/panorama/'+selected+'-'+(night?'night':'day')+'-sky.webp)';
  // The landscape was drawn on a 6:1 strip. Keep the sun and moon round
  // in both portrait and landscape, and carry them down as the viewer looks up.
  const w=surface.clientWidth,h=surface.clientHeight;
  const sheetHeight=Math.max(h*2.3,w/2),sheetWidth=6*sheetHeight;
  const longitude=.5+(.79-yaw)/(2*Math.PI);
  const centerV=.64+Math.min(0,tilt)*.4;
  sky.style.backgroundSize=sheetWidth+'px '+sheetHeight+'px';
  sky.style.backgroundColor=selected==='uprising'?(night?'#1a1f37':'#656d80'):(night?'#25374f':'#8ebcc1');
  sky.style.backgroundPosition=(w*.5-sheetWidth*longitude)+'px '+(h*.5-sheetHeight*centerV)+'px';
  sky.style.opacity=String(clamp((.12-tilt)/.34,0,1));
}
