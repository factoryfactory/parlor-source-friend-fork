// Apply each camera owner's quarter-turn at the display endpoints. The original
// WebRTC track stays intact, including on browsers without canvas capture.
export function quarterTurn(value){
  const n=Number(value);
  return [0,90,180,270].includes(n)?n:0;
}
// Compensate for chassis roll in screen coordinates so the owner's camera
// correction stays the same in the room and in their separate self-view.
export function cameraAlignment(cameraAngle=0,deviceAngle=0){
  const preview=quarterTurn(cameraAngle),body=quarterTurn(deviceAngle);
  return {preview,body,picture:(preview-body+360)%360};
}
export function deviceFace(kind,yaw,pitch,turn){
  const heading=Math.sin(yaw),across=Math.cos(yaw),tilt=Math.sin(pitch),upright=Math.cos(pitch);
  const radians=quarterTurn(turn)*Math.PI/180,s=Math.sin(radians),c=Math.cos(radians);
  const mobile=kind==='mobile';
  return {
    width:mobile ? .375 : .72,height:mobile ? .67 : .47,bodyY:mobile ? 0 : .04,
    screenWidth:mobile ? .326 : .654,screenHeight:mobile ? .55 : .365,screenY:mobile ? .003 : .05,
    point(x,y,front=0){
      const right=x*c+y*s,up=y*c-x*s;
      return [right*across+up*heading*tilt+front*heading*upright,
        up*upright-front*tilt,-right*heading+up*across*tilt+front*across*upright];
    },
  };
}
export function drawCamera(ctx,video,rotation){
  const {width,height}=ctx.canvas,w=video.videoWidth,h=video.videoHeight;
  if(!w||!h||video.readyState<2)return false;
  const sideways=rotation%180!==0;
  const scale=Math.min(width/(sideways?h:w),height/(sideways?w:h));
  ctx.save();ctx.fillStyle='#17201e';ctx.fillRect(0,0,width,height);
  ctx.translate(width/2,height/2);ctx.rotate(rotation*Math.PI/180);
  ctx.drawImage(video,-w*scale/2,-h*scale/2,w*scale,h*scale);ctx.restore();
  return true;
}
export function cameraPicture(video,preview=null){
  const screen=document.createElement('canvas'),ctx=screen.getContext('2d');
  const selfCtx=preview?.getContext('2d');
  let active=false,rotation=0,pictureAngle=0,device='',show=false,frame=0,timer=0,priorTime=-1;
  screen.frameVersion=0;
  function draw(){
    if(!drawCamera(ctx,video,pictureAngle))return;
    screen.frameVersion++;priorTime=video.currentTime;
    if(show&&selfCtx){
      const aspect=rotation%180 ? video.videoHeight/video.videoWidth : video.videoWidth/video.videoHeight;
      const w=Math.round(300*Math.min(1,aspect)),h=Math.round(w/aspect);
      if(preview.width!==w||preview.height!==h){preview.width=w;preview.height=h}
      drawCamera(selfCtx,video,rotation);
    }
  }
  function tick(){
    if(!active)return;
    if(video.currentTime!==priorTime)draw();
    if(video.requestVideoFrameCallback)frame=video.requestVideoFrameCallback(tick);
    else timer=setTimeout(tick,54);
  }
  function update(on,kind,alignment=cameraAlignment(),showPreview=false){
    const changed=rotation!==alignment.preview||pictureAngle!==alignment.picture||device!==kind||show!==showPreview;
    if(device!==kind){screen.width=kind==='mobile'?288:480;screen.height=kind==='mobile'?486:268}
    device=kind;rotation=alignment.preview;pictureAngle=alignment.picture;show=showPreview;
    if(on&&!active){active=true;priorTime=-1;tick()}
    else if(!on&&active){
      active=false;if(frame)video.cancelVideoFrameCallback?.(frame);clearTimeout(timer);
      ctx.clearRect(0,0,screen.width,screen.height);screen.frameVersion++;
      selfCtx?.clearRect(0,0,preview.width,preview.height);priorTime=-1;
    }else if(on&&changed)draw();
    return on?screen:null;
  }
  return {update};
}
