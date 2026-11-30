import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.min.js';
import {bindViewInput,orbitPose,screenHeading,limitTilt} from '../public/client/view-input.js';
import {walkFloorPoint} from '../public/client/first-person-canvas.js';
import {nearbyFloor,sunroomFloor} from '../public/client/navigation.js';
import {parseMusicLink} from '../public/client/music-link.js';

test('a camera-enabled screen faces its owner’s full forward vector around the orbit and above the horizon',()=>{
  for(const yaw of [-Math.PI,-1,.6,Math.PI,6.7])for(const tilt of [-1.48,-.1,.43,1.34]){
    const pose=orbitPose(yaw,tilt,10,new T.Vector3(0,1.12,0));
    assert.ok(pose.y>=1.12);
    const camera=new T.PerspectiveCamera();
    camera.rotation.set(-tilt,yaw,0,'YXZ');
    const look=camera.getWorldDirection(new T.Vector3());
    const tablet=new T.Vector3(0,0,1).applyEuler(new T.Euler(tilt,screenHeading(yaw),0,'YXZ'));
    assert.ok(look.dot(tablet)>.999999);
    if(tilt<0)assert.ok(look.y>0);
  }
  assert.ok(limitTilt(-10)<-1.4);
});

test('parallel touch drags pan and a centered pinch zooms without orbiting or tapping',()=>{
  const events={},surface={addEventListener:(type,f)=>events[type]=f,setPointerCapture(){}};
  let dx=0,dy=0,scale=1,orbits=0,taps=0;
  bindViewInput(surface,{enabled:()=>true,pan:(x,y)=>{dx+=x;dy+=y},zoom:k=>scale*=k,orbit:()=>orbits++,tap:()=>taps++,reset(){}});
  const send=(type,id,x,y)=>events[type]({type,pointerId:id,button:0,clientX:x,clientY:y});
  send('pointerdown',1,10,20);send('pointerdown',2,60,20);
  send('pointermove',1,20,27);send('pointermove',2,70,27);
  assert.equal(dx,10);assert.equal(dy,7);assert.ok(Math.abs(scale-1)<1e-8);
  send('pointermove',1,10,27);send('pointermove',2,80,27);
  assert.equal(dx,10);assert.ok(Math.abs(scale-1.4)<1e-8);
  send('pointerup',2,80,27);send('pointerup',1,10,27);
  assert.equal(orbits,0);assert.equal(taps,0);
});
test('music links preserve the selected song or playlist while removing tracking',()=>{
  assert.equal(parseMusicLink('https://music.apple.com/us/album/example/123?i=456&at=tracking').embed,'https://embed.music.apple.com/us/album/example/123?i=456');
  assert.equal(parseMusicLink('https://music.youtube.com/watch?v=abcdefghijk&list=PLtest').playlist,'PLtest');
  assert.equal(parseMusicLink('https://open.spotify.com/intl-es/album/1234567890123456789012?si=test').uri,'spotify:album:1234567890123456789012');
  for(const url of ['javascript:alert(1)','https://youtube.com@invalid.example/watch?v=abcdefghijk','https://music.apple.com:999/us/song/hi/1','https://www.youtube.com/'])assert.equal(parseMusicLink(url),null);
});

test('first-person floor taps follow the tablet heading and avoid a furnished starting point',()=>{
  const ctx={canvas:{width:600,height:400}},view={x:.4,y:1.2,z:1,yaw:0,pitch:-Math.PI/4,fov:66};
  const forward=walkFloorPoint(ctx,view,300,200);
  assert.ok(Math.abs(forward.x-.4)<1e-6 && Math.abs(forward.z+.2)<1e-6);
  const left=walkFloorPoint(ctx,{...view,yaw:Math.PI/2},300,200);
  assert.ok(Math.abs(left.x+.8)<1e-6 && Math.abs(left.z-1)<1e-6);
  assert.equal(walkFloorPoint(ctx,{...view,pitch:0},300,180),null);
  const start=[-1.94,.46];
  assert.equal(sunroomFloor(...start),false);
  assert.ok(sunroomFloor(...nearbyFloor(...start,sunroomFloor)));
});

test('placing a tablet selects the furniture top in front of the floor',async()=>{
  const {landingRay,livingLandings,deviceElevation}=await import('../public/client/navigation.js');
  for(const item of livingLandings){
    const p=landingRay(livingLandings,h=>h===item.height?{x:item.x,z:item.z}:{x:2,z:2},()=>true);
    assert.equal(p.height,item.height);assert.equal(p.x,item.x);
    assert.ok(Math.abs(deviceElevation(p.height,'mobile')-.335-p.height)<1e-8);
  }
});
test('rotation fits a complete sideways frame onto the screen',async()=>{
  const {drawCamera,quarterTurn}=await import('../public/client/camera-picture.js');
  const ops=[],ctx={canvas:{width:360,height:640},save(){},restore(){},fillRect(){},translate(){},rotate:a=>ops.push(a),drawImage:(_,x,y,w,h)=>ops.push([x,y,w,h])};
  const input={readyState:2,videoWidth:640,videoHeight:360};
  assert.ok(drawCamera(ctx,input,quarterTurn('90')));
  assert.deepEqual(ops,[Math.PI/2,[-320,-180,640,360]]);
  assert.equal(quarterTurn(3601),0);
});

test('switching to a monitor camera replaces only video and releases the old input after success',async()=>{
  const {replaceCamera}=await import('../public/client/camera-source.js');
  const steps=[],previous={stop:()=>steps.push('stop laptop')},next={};
  const mediaDevices={async getUserMedia({audio,video}){
    assert.equal(audio,false);assert.equal(video.deviceId.exact,'monitor');return {getVideoTracks:()=>[next]};
  }};
  await replaceCamera({id:'monitor',previous,active:()=>true,mediaDevices,apply:async t=>{assert.equal(t,next);steps.push('replace video')}});
  assert.deepEqual(steps,['replace video','stop laptop']);
});
test('an exclusive camera restores the previous source if the replacement is unavailable',async()=>{
  const {replaceCamera}=await import('../public/client/camera-source.js');
  const requested=[],restored={},previous={getSettings:()=>({deviceId:'laptop'}),stop(){}};
  const mediaDevices={async getUserMedia({video}){
    requested.push(video.deviceId.exact);
    if(video.deviceId.exact==='monitor')throw Object.assign(Error('busy'),{name:'NotReadableError'});
    return {getVideoTracks:()=>[restored]};
  }};
  let sender;
  await assert.rejects(()=>replaceCamera({id:'monitor',previous,mediaDevices,active:()=>true,apply:async t=>{sender=t}}),/busy/);
  assert.deepEqual(requested,['monitor','monitor','laptop']);assert.equal(sender,restored);
});

test('every device roll preserves the selected camera correction, world position and gaze',async()=>{
  const {cameraAlignment,deviceFace}=await import('../public/client/camera-picture.js');
  const {deviceModel,seatPositions}=await import('../public/client/interior.js');
  for(const seat of seatPositions.keys())for(const kind of ['desktop','mobile','vr']){
    const {g,body,screen}=deviceModel(kind,seat),yaw=seat?1.4:-.8,pitch=.34;
    g.rotation.set(pitch,yaw,0,'YXZ');
    const heading=g.getWorldDirection(new T.Vector3()),position=g.position.clone();
    for(const angle of [0,90,180,270])for(const roll of [0,90,180,270]){
      const alignment=cameraAlignment(angle,roll);
      assert.equal(alignment.body,roll);
      assert.equal((alignment.picture+alignment.body)%360,angle);
      assert.equal(alignment.preview,angle);
      body.rotation.z=-alignment.body*Math.PI/180;
      g.updateMatrixWorld(true);
      assert.ok(g.getWorldDirection(new T.Vector3()).distanceTo(heading)<1e-8);
      assert.ok(g.position.equals(position));
      assert.ok(body.getWorldDirection(new T.Vector3()).distanceTo(heading)<1e-8);
      if(!screen)continue;
      assert.ok(screen.getWorldDirection(new T.Vector3()).distanceTo(heading)<1e-8);
      const front=deviceFace(kind,yaw,pitch,alignment.body);
      // Both canvas renderers use this same basis for the physical screen.
      for(const [x,y] of [[-.5,.5],[.5,-.5]]){
        const fromFallback=new T.Vector3(...front.point(x*front.screenWidth,front.screenY+y*front.screenHeight,screen.position.z)).add(position);
        const fromModel=screen.localToWorld(new T.Vector3(x*front.screenWidth,y*front.screenHeight,0));
        assert.ok(fromFallback.distanceTo(fromModel)<1e-7);
      }
    }
  }
});
