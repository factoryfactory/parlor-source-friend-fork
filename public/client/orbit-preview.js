import {isSeat,seatTints,livingSpawns,sunroomSpawns,validTransform,headsetFaces} from './avatar-seats.js';
import {deviceFace} from './camera-picture.js';
import {createOrbitPaper} from './note-orbit.js';
import {cityInMotion,cityFrame} from './machine-city.js';
import {sunroomFloor,planFloor,nearbyFloor,sunroomLandings,livingLandings,landingAt,landingRay,deviceElevation} from './navigation.js';
import {decks,drawOrbitRecord,hitOrbitDeck} from './vinyl-art.js';
import {bindViewInput,clamp,limitTilt,overviewTilt,showSky,screenHeading} from './view-input.js';
import {loadImage,loadScenery,paintOpening} from './orbit-window.js';
// Pre-rendered orbit for built-in rooms on devices where WebGL is unavailable.
// The atlas is only requested by this fallback, with one active image at a time.
export function createOrbitPreview(surface, gesture, resetButton, onTurntable, onPose) {
  const paper=createOrbitPaper(refresh);
  let noteRoom=null,noteList=[],placingNote=false,sendNoteAction=null;
  function setNotes(notes=[],placing=false,id=room){
    noteRoom=id;noteList=notes;placingNote=Boolean(placing);
    updatePaper();refresh();
  }
  function updatePaper(){paper.set(room,noteRoom===room?noteList:[],noteRoom===room&&placingNote)}
  const actorPolygons=[];
  function coversAvatar(x,y){
    return actorPolygons.some(([a,b,c])=>{
      const ex=b[0]-a[0],ey=b[1]-a[1],fx=c[0]-a[0],fy=c[1]-a[1],det=ex*fy-ey*fx;
      if(Math.abs(det)<.02)return false;
      const u=((x-a[0])*fy-(y-a[1])*fx)/det,v=((y-a[1])*ex-(x-a[0])*ey)/det;
      return u>=0&&u<=1&&v>=0&&v<=1;
    });
  }
  function noteTargetAt(clientX,clientY){
    if(!placingNote||room!==noteRoom)return null;
    const r=surface.getBoundingClientRect();
    if(!r.width||!r.height||clientX<r.left||clientX>=r.left+r.width||clientY<r.top||clientY>=r.top+r.height)return null;
    const x=(clientX-r.left)*canvas.width/r.width,y=(clientY-r.top)*canvas.height/r.height;
    if(first)return walkDraw?.wallAt(ctx,x,y)||null;
    return coversAvatar(x,y)?null:paper.targetAt(x,y);
  }
  function tapNoteAt(x,y){
    const action=noteTargetAt(x,y);
    if(!action||!sendNoteAction)return false;
    sendNoteAction(action);return true;
  }
  function noteTap(action){
    if(!action)return false;
    sendNoteAction?.(action);return true;
  }
  const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
  surface.append(canvas);
  const count=40, columns=8;
  const frame=document.createElement('canvas'),frameCtx=frame.getContext('2d');
  frame.width=448;frame.height=368;
  let poses,textures,tvCorners,chosen='auto',lastFrame=-1,atlasKey,atlasJob,scenicKey,scenicJob;
  let room,night=false,angle=0,zoom=1,image=null,request=0,raf=0;
  let tilt=overviewTilt,panX=0,panY=0,layout=null,self=-1,poseAt=0;
  const actors=seatTints.map(()=>null),feeds=seatTints.map(()=>null),bodyTurns=seatTints.map(()=>0);
  const baseYaw=Math.atan2(5.9,9.8),atlasTilt=Math.atan2(7.4-1.13,Math.hypot(5.9,9.8));
  const spawn=i=>(room==='living'?livingSpawns:sunroomSpawns)[i];
  let first=false,placed=false,follow=false,motor=false,recordClock=()=>0,screen=null;
  let walkYaw=0,walkPitch=0,walkFov=66,walkPosition=[0,1.8],walkDraw=null,walkPick=null,walkFailed=false;
  let livingPlan=null,loadedWalk=null;
  const walkers=new Map();
  fetch('/art/orbit/living-floor.json').then(r=>r.json()).then(p=>{livingPlan=p;if(room==="living"){preparePosition();refresh()}}).catch(()=>{});
  function clearFloor(x,z){return room==='sunroom'?sunroomFloor(x,z):!!livingPlan&&planFloor(livingPlan,x,z)}
  const furniture=()=>room==='sunroom'?sunroomLandings:livingLandings;
  function clearPosition(x,z){return landingAt(furniture(),x,z)||clearFloor(x,z)}
  function elevation(point,kind){return deviceElevation(landingAt(furniture(),...point)?.height,kind)}
  function preparePosition(){
    const seat=self<0?0:self;
    walkPosition=nearbyFloor(...(placed?walkPosition:spawn(seat)),clearPosition);
    if(!placed){walkYaw=Math.atan2(walkPosition[0],walkPosition[1]+2);walkPitch=0}
    placed=true;if(actors[self])actors[self].position=walkPosition;
  }
  function startWalk(){
    if(!enabled()||loadedWalk===room)return;
    loadedWalk=room;walkDraw=null;walkFailed=false;
    const id=room;
    if(!walkers.has(id))walkers.set(id,import('./first-person-canvas.js').then(async m=>({draw:await m.prepareFallbackWalk(id),pick:m.walkFloorPoint})));
    walkers.get(id).then(({draw,pick})=>{
      if(room===id){walkDraw=draw;walkPick=pick;gesture.textContent="Drag to look · Tap a surface to move";refresh()}
    }).catch(()=>{walkers.delete(id);if(room===id){loadedWalk=null;walkFailed=true;gesture.textContent='First-person view could not load';refresh()}});
  }
  function devices(includeSelf){
    return actors.flatMap((a,seat)=>{
      if(!a||(seat===self&&!includeSelf))return [];
      const [x,z]=a.position||spawn(seat),own=seat===self;
      return [{seat,kind:a.kind,x,z,y:a.eye??elevation([x,z],a.kind),yaw:own?screenHeading(walkYaw):a.yaw,
        pitch:own?-walkPitch:a.pitch,turn:bodyTurns[seat],video:feeds[seat],head:a.head,hands:a.hands}];
    });
  }
  const view=()=>({x:walkPosition[0],y:elevation(walkPosition,actors[self]?.kind),z:walkPosition[1],yaw:walkYaw,pitch:walkPitch,fov:walkFov,night,
    screen,paper:paper.faces,recordTime:recordClock(),exterior:chosen,invalidate:refresh,devices:devices(false)});
  function moveTo(x,z){
    if(!clearPosition(x,z))return;
    if(!first&&follow&&layout&&self>=0){
      const old=actors[self]?.position||spawn(self);
      const a=project(old[0],elevation(old,actors[self]?.kind),old[1]),b=project(x,elevation([x,z],actors[self]?.kind),z);
      panX+=(a[0]-b[0])/(surface.clientWidth*Math.min(devicePixelRatio||1,2));
      panY+=(a[1]-b[1])/(surface.clientHeight*Math.min(devicePixelRatio||1,2));
    }
    walkPosition=[x,z];if(actors[self])actors[self].position=walkPosition;
    sendGaze();refresh();
  }
  function walk(side,forward){
    if(!first)return;
    const [x,z]=walkPosition,xx=x+side*Math.cos(walkYaw)-forward*Math.sin(walkYaw),zz=z-side*Math.sin(walkYaw)-forward*Math.cos(walkYaw);
    if(clearPosition(xx,zz))moveTo(xx,zz);else if(clearPosition(x,zz))moveTo(x,zz);else if(clearPosition(xx,z))moveTo(xx,z);
  }
  function project(x,y,z){
    const {yaw,scale,cx,cy}=layout;
    const depth=x*Math.sin(yaw)+z*Math.cos(yaw);
    return [cx+scale*(x*Math.cos(yaw)-z*Math.sin(yaw)),cy+scale*(depth*Math.sin(atlasTilt)-(y-1.13)*Math.cos(atlasTilt))];
  }
  function drawScreen(){
    const width=screen?.videoWidth||screen?.width,height=screen?.videoHeight||screen?.height;
    if(!width||!height||!tvCorners)return;
    const [tl,tr,bl,br]=tvCorners.map(p=>project(...p));
    const rear=tr[0]<tl[0];
    const [a,b,c]=rear?[tr,tl,br]:[tl,tr,bl];
    const tvWidth=tvCorners[1][0]-tvCorners[0][0],tvHeight=tvCorners[0][1]-tvCorners[2][1];
    const fit=Math.min(tvWidth/width,tvHeight/height),w=width*fit/tvWidth,h=height*fit/tvHeight;
    ctx.save();
    ctx.transform(b[0]-a[0],b[1]-a[1],c[0]-a[0],c[1]-a[1],...a);
    ctx.fillStyle='#151917';ctx.fillRect(0,0,1,1);
    ctx.drawImage(screen,(1-w)/2,(1-h)/2,w,h);
    ctx.restore();
  }
  function drawDevices(){
    const depth=([x,y,z])=>(x*Math.sin(layout.yaw)+z*Math.cos(layout.yaw))*Math.cos(atlasTilt)+y*Math.sin(atlasTilt);
    // Painter order follows the orbit camera when participants cross in front of one another.
    const parts=[];
    for(const device of devices(true)){
      if(device.kind==='vr'){
        for(const face of headsetFaces(device)){
          parts.push({face,depth:face.points.reduce((sum,p)=>sum+depth(p),0)/4});
        }
      }else parts.push({device,depth:depth([device.x,device.y,device.z])});
    }
    parts.sort((a,b)=>a.depth-b.depth);
    for(const part of parts){
      if(part.face){
        const projected=part.face.points.map(p=>project(...p));actorPolygons.push(projected);
        ctx.beginPath();ctx.moveTo(...projected[0]);for(const i of [1,3,2])ctx.lineTo(...projected[i]);
        ctx.closePath();ctx.fillStyle=part.face.color;ctx.fill();continue;
      }
      const {seat,kind,yaw,pitch,turn,video,x,y,z}=part.device;
      const face=deviceFace(kind,yaw,pitch,turn),w=face.width,h=face.height;
      const corner=(dx,dy)=>{
        const [xx,yy,zz]=face.point(dx,dy+face.bodyY);
        return project(x+xx,y+yy,z+zz);
      };
      const a=corner(-w/2,h/2),b=corner(w/2,h/2),c=corner(-w/2,-h/2);actorPolygons.push([a,b,c]);
      const acrossX=b[0]-a[0],acrossY=b[1]-a[1],downX=c[0]-a[0],downY=c[1]-a[1];
      ctx.save();ctx.transform(acrossX,acrossY,downX,downY,a[0],a[1]);
      ctx.fillStyle=seatTints[seat];ctx.fillRect(0,0,1,1);
      if(acrossX*downY-acrossY*downX>0){
        const width=face.screenWidth/w,height=face.screenHeight/h,left=(1-width)/2;
        const top=(1-height)/2+(face.bodyY-face.screenY)/h;
        if(video?.frameVersion||video?.readyState>=2)ctx.drawImage(video,left,top,width,height);
        else{ctx.fillStyle='#283936';ctx.fillRect(left,top,width,height)}
      }
      ctx.restore();
    }
  }
  function sendGaze(){
    if(self<0||!enabled())return;
    onPose({yaw:screenHeading(walkYaw),pitch:-walkPitch,firstPerson:first,eye:elevation(walkPosition,actors[self]?.kind),position:walkPosition});
  }
  const enabled=()=>room==='living'||room==='sunroom';
  let outdoorStamp=-1,cityTimer=0;
  // Redraw an idle viewport only at the city's animation rate.
  function animateOutside(){
    if(chosen!=='uprising'||!enabled()||!cityInMotion()||cityTimer)return;
    cityTimer=setTimeout(()=>{cityTimer=0;refresh()},112);
  }
  document.addEventListener('visibilitychange',refresh);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',refresh);
  function draw(){
    raf=0;
    layout=null;actorPolygons.length=0;
    if(first&&enabled()){
      const ratio=Math.min(devicePixelRatio||1,1.5),w=Math.round(surface.clientWidth*ratio),h=Math.round(surface.clientHeight*ratio);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
      if(walkDraw){
        animateOutside();
        canvas.style.display='block';surface.classList.add('orbit-frame');walkDraw(ctx,view());
        if(motor||screen?.srcObject||feeds.some((feed,i)=>feed&&i!==self)){setTimeout(refresh,45)}
        if(performance.now()-poseAt>120){sendGaze();poseAt=performance.now()}return;
      }
      if(!walkFailed)gesture.textContent='Opening first-person view…';
    }
    const i=(Math.round(angle*count/(2*Math.PI))%count+count)%count;
    const moving=Boolean(image && (screen||chosen!=='auto'||i!==0||zoom!==1||panX||panY||tilt!==overviewTilt||actors.some(Boolean)||(motor||recordClock()>0)));
    showSky(surface,chosen,night,angle+baseYaw,enabled()?tilt:overviewTilt);
    canvas.style.display=(moving||paper.ready)?'block':'none';
    surface.classList.toggle('orbit-frame',moving);
    if(!moving&&!paper.ready)return;
    animateOutside();
    const ratio=Math.min(devicePixelRatio||1,2);
    const w=Math.round(surface.clientWidth*ratio),h=Math.round(surface.clientHeight*ratio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    if(!moving){
      ctx.clearRect(0,0,w,h);
      const fraction=matchMedia('(max-width:660px)').matches ? .92 : .88;
      layout={cx:w/2,cy:h/2,yaw:baseYaw,scale:w*fraction/9.55};
      paper.draw(ctx,project,0,night);return;
    }
    const sw=image.width/columns,sh=image.height/(count/columns);
    const widthFraction=matchMedia('(max-width:660px)').matches ? .92 : .88;
    const scale=widthFraction*w/sw*zoom;
    const dw=sw*scale,dh=sh*scale;
    ctx.clearRect(0,0,w,h);
    const stamp=chosen==='uprising'?cityFrame():-1;
    if(lastFrame!==i||outdoorStamp!==stamp){
      outdoorStamp=stamp;
      frameCtx.clearRect(0,0,sw,sh);
      paintOpening(frameCtx,poses[i],textures);
      frameCtx.drawImage(image,(i%columns)*sw,Math.floor(i/columns)*sh,sw,sh,0,0,sw,sh);
      lastFrame=i;
    }
    const lift=overviewTilt-tilt;
    const cx=w*(.5+panX),cy=h*(.5+panY)+lift*h*.69+Math.max(0,-tilt)*dh*.48;
    layout={cx,cy,yaw:baseYaw+i*2*Math.PI/count,scale:dw/9.55};
    ctx.drawImage(frame,cx-dw/2,cy-dh/2,dw,dh);
    drawScreen();
    drawOrbitRecord(ctx,project,recordClock(),night,layout.yaw,decks[room]);
    paper.draw(ctx,project,i,night);
    drawDevices();
    if(feeds.some(Boolean)||motor||screen?.srcObject){
      if(performance.now()-poseAt>130){sendGaze();poseAt=performance.now()}
      refresh();
    }
  }
  function refresh(){if(!raf)raf=requestAnimationFrame(draw)}
  function reset(){angle=0;zoom=1;tilt=overviewTilt;panX=panY=0;layout=null;if(first)startWalk();refresh()}
  function load(){
    const id=++request;image=null;refresh();
    resetButton.hidden=!enabled();
    gesture.textContent=first&&enabled()?'Drag to look · Tap a surface to move':enabled()?(matchMedia('(pointer:coarse)').matches?'One finger to orbit · Two to pan or pinch':'Drag to orbit · Shift-drag to pan'):'2D call view';
    surface.tabIndex=enabled()?0:-1;
    if(!enabled())return;
    const key=room+'-'+(night?'night':'day'),style=chosen==='auto'?(room==='living'?'harbor':'hills'):chosen;
    if(atlasKey!==key){
      atlasKey=key;
      atlasJob=Promise.all([loadImage('/art/orbit/'+key+'.webp'),
        fetch('/art/orbit/'+room+'.json').then(r=>{if(!r.ok)throw Error('View unavailable');return r.json()}),
        fetch('/art/walk/'+room+'.json').then(r=>r.json()).then(meta=>meta.screen).catch(()=>null)]);
    }
    if(scenicKey!==style+night){scenicKey=style+night;scenicJob=loadScenery(style,night)}
    Promise.all([atlasJob,scenicJob]).then(([[atlas,openings,corners],art])=>{
      if(id===request){image=atlas;poses=openings;tvCorners=corners;textures=art;lastFrame=-1;refresh()}
    }).catch(()=>{if(id===request){atlasKey=scenicKey=null;gesture.textContent='Still view · Rotation preview unavailable';resetButton.hidden=true}});
  }
  bindViewInput(surface,{
    enabled,reset,
    orbit(dx,dy){if(first){walkYaw-=dx*.006;walkPitch=clamp(walkPitch-dy*.005,-1.45,1.45);sendGaze()}
      else{angle-=dx*.006;tilt=limitTilt(tilt+dy*.005)}refresh()},
    zoom(factor){if(first)walkFov=clamp(walkFov/factor,30,90);else zoom=clamp(zoom*factor,.75,5);refresh()},
    walk,
    pan(dx,dy){if(first){walk(dx*.008,-dy*.008);return}panX=clamp(panX+dx/surface.clientWidth,-2,2);panY=clamp(panY+dy/surface.clientHeight,-2,2);refresh()},
    tap(clientX,clientY){
      if(placingNote&&room===noteRoom){if(!tapNoteAt(clientX,clientY))sendNoteAction?.({type:'miss'});return}
      const r=surface.getBoundingClientRect(),ratio=Math.min(devicePixelRatio||1,2);
      if(first){
        if(!walkDraw||!walkPick)return;
        const v=view(),px=(clientX-r.left)*canvas.width/r.width,py=(clientY-r.top)*canvas.height/r.height;
        if(noteTap(walkDraw.noteAt(ctx,px,py)))return;
        if(walkDraw.hitTurntable(ctx,px,py)){onTurntable();return}
        const point=landingRay(furniture(),height=>v.y>height?walkPick(ctx,{...v,y:v.y-height},px,py):null,clearFloor);if(point)moveTo(point.x,point.z);
        return;
      }
      if(!layout){
        const w=r.width*ratio;
        layout={cx:w/2,cy:r.height*ratio/2,yaw:baseYaw,scale:w*(matchMedia('(max-width:660px)').matches ? .92 : .88)/9.55};
      }
      const hitX=(clientX-r.left)*ratio,hitY=(clientY-r.top)*ratio;
      if(!coversAvatar(hitX,hitY)&&noteTap(paper.hit(hitX,hitY)))return;
      if(hitOrbitDeck(ctx,project,decks[room],layout.yaw,(clientX-r.left)*ratio,(clientY-r.top)*ratio,3*ratio)){onTurntable();return}
      if(self<0||!actors[self])return;
      const across=((clientX-r.left)*ratio-layout.cx)/layout.scale;
      const point=landingRay(furniture(),height=>{
        const depth=(((clientY-r.top)*ratio-layout.cy)/layout.scale+(height-1.13)*Math.cos(atlasTilt))/Math.sin(atlasTilt);
        return {x:across*Math.cos(layout.yaw)+depth*Math.sin(layout.yaw),z:-across*Math.sin(layout.yaw)+depth*Math.cos(layout.yaw)};
      },clearFloor);
      if(point)moveTo(point.x,point.z);
    }
  });
  new ResizeObserver(refresh).observe(surface);
  return {
    setNotes,tapNoteAt,noteTargetAt,onNoteAction(fn){sendNoteAction=fn},
    sendPose:sendGaze,
    setPreferences(p){follow=p.follow;if(first!==p.first){first=p.first;if(first)startWalk();sendGaze()}refresh()},
    setRecordClock(clock){recordClock=clock},setMotor(on){motor=on;refresh()},
    television(video){if(screen!==video){screen=video;refresh()}},
    setSelf(i){if(i!==-1&&!isSeat(i))return;if(i!==self){self=i;placed=false;preparePosition()}if(first)startWalk();refresh()},
    actor(i,kind){
      if(!isSeat(i))return;
      if(!kind){actors[i]=feeds[i]=null;bodyTurns[i]=0}
      else if(actors[i]?.kind!==kind){
        actors[i]={yaw:0,pitch:0,...actors[i],head:null,hands:null,kind};
        if(i===self)actors[i].position=walkPosition;
      }
      refresh();
    },
    cameraFeed(i,video,turn=0){
      if(!isSeat(i))return;
      if(feeds[i]!==video||bodyTurns[i]!==turn){feeds[i]=video;bodyTurns[i]=turn;refresh()}
    },
    receivePose(i,p){
      const a=actors[i];if(!isSeat(i)||!a)return;
      if(a.kind==='vr'){
        if(!validTransform(p?.head))return;
        a.head=p.head;a.hands=[0,1].map(j=>validTransform(p.hands?.[j])?p.hands[j]:null);
        refresh();return;
      }
      if(!Number.isFinite(p?.yaw))return;
      a.yaw=p.yaw;a.eye=Number.isFinite(p.eye)?clamp(p.eye,.1,8):null;a.pitch=Number.isFinite(p.pitch)?clamp(p.pitch,-1.57,1.57):0;
      if(Array.isArray(p.position)&&p.position.length===2&&p.position.every(v=>Number.isFinite(v)&&Math.abs(v)<12))a.position=p.position;
      refresh();
    },
    setStyle(style){if(chosen!==style){chosen=style;load()}},
    setRoom(id){if(id!==room){room=id;loadedWalk=null;updatePaper();
      for(const a of actors)if(a){a.position=null;a.eye=null;a.head=null;a.hands=null}
      if(enabled())preparePosition();reset();load()}},
    setNight(on){if(night!==on){night=on;load()}},
    reset
  };
}
