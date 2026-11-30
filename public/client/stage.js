import {isSeat,seatTints,modelSpawns,sunroomSpawns,validTransform} from './avatar-seats.js';
import {sunroomFloor,nearbyFloor,landingAt,landingRay,sunroomLandings,deviceElevation} from './navigation.js';
import * as T from "../vendor/three.module.min.js";
import {createPanoramas} from './panorama.js';
import {noteMeshes,meshWallTarget} from './note-meshes.js';
import {createCutaway} from "./cutaway.js";
import { furnish, deviceModel, controllerModel } from "./interior.js";

import {bindViewInput,limitTilt,overviewTilt,orbitPose,showSky,screenHeading} from './view-input.js';

export function createStage(surface, onPose, onMode, onTurntable) {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.xr.enabled = true;
  surface.append(renderer.domElement);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.035, 100),
    rig = new T.Group();
  rig.add(camera);
  scene.add(rig);
  const sky = new T.HemisphereLight(0xfff5df, 0x9ba58e, 1.82);
  scene.add(sky);
  const sun = new T.DirectionalLight(0xffe0b1, 3.2);
  sun.position.set(2.4, 7.7, 4.6);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -5.7,
    right: 5.7,
    top: 5.4,
    bottom: -5.4,
    near: 0.2,
    far: 19,
  });
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.normalBias = 0.018;
  sun.shadow.bias = -0.00035;
  scene.add(sun);
  const rim = new T.DirectionalLight(0xffe3bb, 1.1);
  rim.position.set(-4, 5, -1);
  scene.add(rim);
  const lamp = new T.PointLight(0xffaf6a, 0, 7, 2);
  lamp.position.set(-2.73, 1.49, -1.61);
  scene.add(lamp);
  const bounce = new T.PointLight(0xffb880, 0, 7, 2);
  bounce.position.set(1.3, 2.55, -1.8);
  scene.add(bounce);
  const ground = new T.Mesh(
    new T.PlaneGeometry(140, 140),
    new T.ShadowMaterial({ opacity: 0.16 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.323;
  ground.receiveShadow = true;
  scene.add(ground);
  const sunroom=new T.Group(); scene.add(sunroom);
  const papers=noteMeshes();scene.add(papers.group);
  let noteRoom=null,noteList=[],placingNote=false,sendNoteAction=null;
  function setNotes(notes=[],placing=false,id=surface.dataset.interior){
    noteRoom=id;noteList=notes;placingNote=Boolean(placing);papers.set(noteRoom,noteList,placingNote);
  }
  let cutaway,panoramas,exterior='auto';
  const viewPosition=new T.Vector3();
  let room,original,model,activeVideo=null,fitVideo;
  const
    actors = seatTints.map(()=>null),
    feeds = seatTints.map(()=>null),
    bodyTurns = seatTints.map(()=>0),
    tvMaterials = new WeakMap();
  let spawns=sunroomSpawns;
  let self = -1,
    night = false,
    yaw = 0.59,
    tilt = overviewTilt,
    zoom = 1,
    fit = 12;
  let first=false,placed=false,xrAlign=false,follow=false,walkYaw=0,walkPitch=0,walkFov=66;
  const walker=new T.Vector3(0,1.12,1.8);
  let recordSeconds=()=>0;
  const target=new T.Vector3(0,1.12,0);
  function cameraView() {
    if(renderer.xr.isPresenting)return;
    const lens=first?walkFov:32;
    if(camera.fov!==lens){camera.fov=lens;camera.updateProjectionMatrix()}
    if(first){
      camera.position.copy(walker);camera.rotation.set(walkPitch,walkYaw,0,'YXZ');camera.updateMatrixWorld();
      showSky(surface,exterior,night,walkYaw,-walkPitch);return;
    }
    const view=orbitPose(yaw,tilt,fit*zoom,target);
    camera.position.set(view.x,view.y,view.z);
    camera.rotation.set(-tilt,yaw,0,'YXZ');
    camera.updateMatrixWorld();
    showSky(surface,exterior,night,yaw,tilt);
  }
  function resize() {
    const w = Math.max(1, surface.clientWidth),
      h = Math.max(1, surface.clientHeight);
    if (renderer.xr.isPresenting) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fit = Math.max(
      10.6,
      8.85 / (2 * Math.tan(T.MathUtils.degToRad(16)) * camera.aspect),
    );
    cameraView();
  }
  new ResizeObserver(resize).observe(surface);
  resize();
  const clamp=T.MathUtils.clamp, picker=new T.Raycaster(),ndc=new T.Vector2();
  function visibleHit(ignoreWallNotes=false){
    const candidates=[...room.group.children,papers.group,...actors.filter(Boolean).map(a=>a.g)];
    return picker.intersectObjects(candidates,true).find(({object,face})=>{
      if(ignoreWallNotes&&object.userData.noteAction?.type==='open')return false;
      const m=Array.isArray(object.material)?object.material[face?.materialIndex]:object.material;
      if(!m?.visible||m.opacity<.15)return false;
      for(let p=object;p;p=p.parent)if(!p.visible)return false;
      return true;
    });
  }
  function aim(clientX,clientY){
    const bounds=surface.getBoundingClientRect();
    if(clientX<bounds.left||clientX>bounds.left+bounds.width||clientY<bounds.top||clientY>bounds.top+bounds.height)return false;
    ndc.set(2*(clientX-bounds.left)/bounds.width-1,1-2*(clientY-bounds.top)/bounds.height);
    picker.setFromCamera(ndc,camera);return true;
  }
  function noteAtRay(){
    if(!placingNote||!room)return null;
    return meshWallTarget(noteRoom,picker.ray,()=>visibleHit(true));
  }
  function noteTargetAt(x,y){return aim(x,y)?noteAtRay():null}
  function tapNoteAt(x,y){
    const action=noteTargetAt(x,y);if(!action||!sendNoteAction)return false;
    sendNoteAction(action);return true;
  }
  function pickObject(){
    if(!room)return false;
    if(placingNote){sendNoteAction?.(noteAtRay()||{type:'miss'});return true}
    const hit=visibleHit(),action=hit?.object.userData.noteAction;
    if(action){sendNoteAction?.(action);return true}
    for(let o=hit?.object;o;o=o.parent)if(o===room.turntable){onTurntable();return true}
    return false;
  }
  function tap(clientX,clientY) {
    if(!aim(clientX,clientY))return;
    if(pickObject()||(!first&&(self<0||!actors[self])))return;
    const hit=pickSurface(picker.ray.origin,picker.ray.direction);
    if(hit)placeTablet(hit.x,hit.z);
  }
  const furniture=()=>model?model.landings:sunroomLandings;
  function pickSurface(origin,direction){
    if(direction.y>=-.01)return null;
    return landingRay(furniture(),h=>{
      const t=(h-origin.y)/direction.y;
      return t>0?{x:origin.x+t*direction.x,z:origin.z+t*direction.z}:null;
    },clearFloor);
  }
  function elevation(x,z,kind){
    return deviceElevation(landingAt(furniture(),x,z)?.height,kind);
  }
  function clearPosition(x,z){return landingAt(furniture(),x,z)||clearFloor(x,z)}
  function placeTablet(x,z){
    const a=actors[self],y=elevation(x,z,a?.kind);
    if(!first&&follow&&a){target.x+=x-walker.x;target.y+=y-walker.y;target.z+=z-walker.z}
    walker.set(x,y,z);placed=true;
    if(a)a.g.position.copy(walker);
    cameraView();
  }
  function walk(side,forward){
    const dx=side*Math.cos(walkYaw)-forward*Math.sin(walkYaw);
    const dz=-side*Math.sin(walkYaw)-forward*Math.cos(walkYaw);
    const x=walker.x+dx,z=walker.z+dz;
    if(clearPosition(x,z))placeTablet(x,z);
    else if(clearPosition(x,walker.z))placeTablet(x,walker.z);
    else if(clearPosition(walker.x,z))placeTablet(walker.x,z);
  }
  function preparePosition(){
    const i=self<0?0:self;
    const [x,z]=nearbyFloor(...(placed?[walker.x,walker.z]:spawnFor(i)),clearPosition);
    if(!placed){walkYaw=Math.atan2(x,z+2);walkPitch=0}
    walker.set(x,elevation(x,z,actors[i]?.kind),z);
    placed=true;
    if(actors[self])actors[self].g.position.copy(walker);
  }
  function reset(){
    yaw=.59;tilt=overviewTilt;zoom=1;walkFov=66;target.set(0,1.12,0);cameraView();
  }
  bindViewInput(surface,{
    enabled:()=>!renderer.xr.isPresenting,
    orbit(dx,dy){if(first){walkYaw-=dx*.006;walkPitch=clamp(walkPitch-dy*.005,-1.45,1.45)}
      else{yaw-=dx*.006;tilt=limitTilt(tilt+dy*.005)}cameraView()},
    zoom(factor){if(first)walkFov=clamp(walkFov/factor,30,90);else zoom=clamp(zoom/factor,.12,1.65);cameraView()},
    walk:(side,forward)=>{if(first)walk(side,forward)},
    pan(dx,dy){
      if(first){walk(dx*.008,-dy*.008);return}
      const scale=2*fit*zoom*Math.tan(camera.fov*Math.PI/360)/Math.max(1,surface.clientHeight);
      target.addScaledVector(posRight.setFromMatrixColumn(camera.matrixWorld,0),-dx*scale);
      target.addScaledVector(posUp.setFromMatrixColumn(camera.matrixWorld,1),dy*scale);
      target.clamp(panMin,panMax);cameraView();
    },reset,tap
  });
  const posRight=new T.Vector3(),posUp=new T.Vector3(),panMin=new T.Vector3(-8,-3,-8),panMax=new T.Vector3(8,8,8);
  function lighting(on) {
    night = on;
    cameraView();
    sky.color.set(on ? 0x92b4d9 : 0xfff5df);
    sky.groundColor.set(on ? 0x6e635f : 0x9ba58e);
    sky.intensity = on ? 0.64 : 1.82;
    sun.color.set(on ? 0xf1b593 : 0xffe0b1);
    sun.intensity = on ? 0.7 : 3.2;
    rim.color.set(on ? 0x749ded : 0xffe3bb);
    rim.intensity = on ? 0.9 : 1.1;
    lamp.intensity = on ? 15 : 0;
    bounce.intensity = on ? 9 : 0;
    room?.setNight(on);
    panoramas?.setNight(on);
    surface.parentElement.classList.toggle("night", on);
    if (renderer.xr.isPresenting)
      scene.background = new T.Color(on ? 0x27383c : 0xcad9c5);
  }
  function videoMat(video) {
    let m = tvMaterials.get(video);
    if (!m) {
      const map = video.frameVersion===undefined ? new T.VideoTexture(video) : new T.CanvasTexture(video);
      map.colorSpace = T.SRGBColorSpace;
      m = new T.MeshBasicMaterial({ map, toneMapped: false });
      tvMaterials.set(video, m);
    }
    return m;
  }
  function releaseVideo(video){
    if(!video||video===activeVideo||feeds.includes(video))return;
    const material=tvMaterials.get(video);
    if(material){material.map.dispose();material.dispose();tvMaterials.delete(video)}
  }
  function cameraFeed(seat, video, turn=0) {
    if (!isSeat(seat)) return;
    const previous=feeds[seat];
    feeds[seat] = video;bodyTurns[seat]=turn;
    const a = actors[seat];
    if(a?.body)a.body.rotation.z=-turn*Math.PI/180;
    if (a?.screen) a.screen.material = video ? videoMat(video) : a.off;
    releaseVideo(previous);
  }
  function television(video) {
    if(activeVideo&&fitVideo)activeVideo.removeEventListener("resize",fitVideo);
    const previous=activeVideo;activeVideo=video;releaseVideo(previous);if(!room)return;
    room.setSharing?.(Boolean(video));
    room.tv.material = video ? videoMat(video) : room.standby;
    room.tv.scale.set(1, 1, 1);
    const fit = () => {
      const width=video?.videoWidth||video?.width, height=video?.videoHeight||video?.height;
      if (room.tv.material !== tvMaterials.get(video) || !width || !height)return;
      const aspect = width / height,
        screen = room.aspect || 1.86 / 1.035;
      room.tv.scale.set(
        Math.min(1, aspect / screen),
        Math.min(1, screen / aspect),
        1,
      );
    };
    if (video) {
      fit();
      {
        fitVideo=fit;
        video.addEventListener("resize", fit);
      }
    }
  }
  function spawnFor(i) {
    return spawns[i];
  }
  function positionActor(i){
    if(!actors[i])return;
    const a=actors[i];
    if(i===self){preparePosition();return}
    const [x,z]=spawnFor(i);
    a.g.position.set(x,elevation(x,z,a.kind),z);a.flatTarget=null;a.target=null;
  }
  function setRoom(next){
    const video=activeVideo;
    if(video)television(null);
    cutaway?.dispose();
    panoramas?.dispose();
    if(model){scene.remove(model.group);model.dispose()}
    model=next;spawns=next?modelSpawns(next):sunroomSpawns;sunroom.visible=!next;
    if(next){room=next;scene.add(next.group)}else{original??=furnish(sunroom);room=original}
    panoramas=createPanoramas(room.group);
    panoramas.setStyle(exterior);
    cutaway=createCutaway(room.group,room.tv,room.tvBacks);
    papers.set(noteRoom,noteList,placingNote);
    lamp.position.fromArray(next?.lights[0]||[-2.73,1.49,-1.61]);bounce.position.fromArray(next?.lights[1]||[1.3,2.55,-1.8]);
    preparePosition();
    actors.forEach((_,i)=>positionActor(i));
    if(renderer.xr.isPresenting && self>=0){
      const head=renderer.xr.getCamera().getWorldPosition(new T.Vector3());
      rig.position.x+=walker.x-head.x;rig.position.z+=walker.z-head.z;
    }
    renderer.shadowMap.needsUpdate=true;lighting(night);television(video);reset();
  }
  function actor(seat, kind) {
    if (!isSeat(seat)) return;
    if(!kind)cameraFeed(seat,null,0);
    if (actors[seat]?.kind === kind) return;
    const prev = actors[seat];
    if (prev) {
      scene.remove(prev.g, ...prev.hands);
      for (const obj of [prev.g, ...prev.hands])
        obj.traverse((k) => k.geometry?.dispose());
      actors[seat] = null;
    }
    if (!kind) return;
    const a = deviceModel(kind, seat);
    a.kind = kind;
    a.hands = [controllerModel("#e3dec7"), controllerModel("#e3dec7")];
    a.target = null;
    for (const h of a.hands) h.visible = false;
    scene.add(a.g, ...a.hands);
    actors[seat] = a;
    if(seat===self && prev){a.g.position.copy(walker);cameraView()}
    else positionActor(seat);
    if(seat!==self && prev){
      a.g.position.copy(prev.g.position);a.g.quaternion.copy(prev.g.quaternion);
      if(kind!=='vr'&&prev.kind!=='vr'){a.eye=prev.eye;a.flatYaw=prev.flatYaw;a.flatPitch=prev.flatPitch;a.flatTarget=prev.flatTarget}
    }
    if(seat===self)cameraView();
    cameraFeed(seat, feeds[seat],bodyTurns[seat]);
    if (renderer.xr.isPresenting && seat === self) a.g.visible = false;
  }
  const good = (v, len) =>
    Array.isArray(v) &&
    v.length === len &&
    v.every(
      (n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 30,
    );
  const pos = new T.Vector3(),
    quat = new T.Quaternion(),
    headOffset = new T.Vector3(),
    rayDir = new T.Vector3(),
    rayOrigin = new T.Vector3();
  function track(o, t, k = 1) {
    pos.fromArray(t.p);
    quat.fromArray(t.q);
    o.position.lerp(pos, k);
    o.quaternion.slerp(quat, k);
  }
  function receivePose(seat, p) {
    const a = actors[seat];
    if (!a || !p) return;
    if (a.kind === "vr" && validTransform(p.head))
      a.target = {
        head: p.head,
        hands: [0, 1].map((i) =>
          validTransform(p.hands?.[i]) ? p.hands[i] : null,
        ),
      };
    else if (a.kind !== "vr" && Number.isFinite(p.yaw)) {
      a.eye=Number.isFinite(p.eye)?clamp(p.eye,.1,8):null;
      a.flatYaw=clamp(p.yaw,-Math.PI,Math.PI);
      a.flatPitch=Number.isFinite(p.pitch)?clamp(p.pitch,-Math.PI/2,Math.PI/2):0;
      if (
        good(p.position, 2) &&
        Math.abs(p.position[0]) <= (model?model.floor[0]/2:3.4) &&
        Math.abs(p.position[1]) <= (model?model.floor[1]/2:2.8)
      )
        a.flatTarget = p.position;
    }
  }
  const controls = [0, 1].map((_, i) => {
    const c = renderer.xr.getController(i),
      grip = renderer.xr.getControllerGrip(i);
    rig.add(c, grip);
    const hand = controllerModel("#e8e1c7");
    grip.add(hand);
    const line = new T.Line(
      new T.BufferGeometry().setFromPoints([
        new T.Vector3(),
        new T.Vector3(0, 0, -1),
      ]),
      new T.LineBasicMaterial({ color: 0xf2dcaa }),
    );
    line.scale.z = 1.2;
    c.add(line);
    const state = {
      c,
      grip,
      which: i,
      live: false,
      source: null,
      turnHeld: false,
    };
    c.addEventListener("connected", (e) => {
      state.live = true;
      state.source = e.data;
      state.which =
        e.data.handedness === "right"
          ? 1
          : e.data.handedness === "left"
            ? 0
            : i;
    });
    c.addEventListener("disconnected", () => {
      state.live = false;
      state.source = null;
      state.turnHeld = false;
    });
    c.addEventListener("select", () => {
      c.getWorldPosition(picker.ray.origin);
      c.getWorldQuaternion(quat);picker.ray.direction.set(0,0,-1).applyQuaternion(quat);
      if(pickObject())return;
      const hit = hitFloor(c);
      if (hit) {
        renderer.xr.getCamera().getWorldPosition(headOffset);
        rig.position.y += hit.height-(landingAt(furniture(),headOffset.x,headOffset.z)?.height||0);
        rig.position.x += hit.x - headOffset.x;
        rig.position.z += hit.z - headOffset.z;
      }
    });
    return state;
  });
  const marker = new T.Mesh(
    new T.RingGeometry(0.11, 0.17, 32),
    new T.MeshBasicMaterial({ color: 0xffe8a6, side: T.DoubleSide }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  scene.add(marker);
  function clearFloor(x, z) {
    if(model)return model.clear(x,z);
    return sunroomFloor(x,z);
  }
  function hitFloor(controller) {
    controller.getWorldPosition(rayOrigin);
    controller.getWorldQuaternion(quat);
    rayDir.set(0, 0, -1).applyQuaternion(quat);
    return pickSurface(rayOrigin,rayDir);
  }
  function packed(o) {
    o.getWorldPosition(pos);
    o.getWorldQuaternion(quat);
    return { p: pos.toArray(), q: quat.toArray() };
  }
  async function enterVR() {
    if (renderer.xr.isPresenting) return;
    const session = await navigator.xr.requestSession("immersive-vr", {
      optionalFeatures: ["local-floor", "bounded-floor"],
    });
    let ref = "local-floor";
    try {
      await session.requestReferenceSpace("local-floor");
    } catch {
      ref = "local";
    }
    renderer.xr.setReferenceSpaceType(ref);
    xrAlign=true;
    rig.position.set(0,0,0);
    camera.position.set(0, 0, 0);
    camera.quaternion.identity();
    try {
      await renderer.xr.setSession(session);
    } catch (e) {
      await session.end().catch(() => {});
      rig.position.set(0, 0, 0);
      resize();
      throw e;
    }
    scene.background = new T.Color(night ? 0x27383c : 0xcad9c5);
    onMode(true);
  }
  renderer.xr.addEventListener("sessionend", () => {
    scene.background = null;
    marker.visible = false;
    rig.rotation.set(0, 0, 0);
    rig.position.set(0, 0, 0);
    xrAlign=false;
    onMode(false);
    resize();
  });
  const remoteAngles=new T.Euler();
  let lastPose = 0,
    lastTime = 0;
  renderer.setAnimationLoop((time) => {
    const dt = Math.min(0.1, (time - lastTime) / 1000);
    lastTime = time;
    room?.setRecordTime?.(recordSeconds());
    const xr = renderer.xr.isPresenting;
    let localPose = null;
    if (xr) {
      const headset = renderer.xr.getCamera();
      if(xrAlign){
        headset.getWorldQuaternion(quat);remoteAngles.setFromQuaternion(quat,'YXZ');
        rig.rotation.y+=walkYaw-remoteAngles.y;rig.updateMatrixWorld(true);
        headset.getWorldPosition(headOffset);rig.position.add(walker).sub(headOffset);rig.updateMatrixWorld(true);
        xrAlign=false;
      }
      const hands = [null, null];
      let hit = null;
      for (const s of controls) {
        if (!s.live) continue;
        const axes = s.source?.gamepad?.axes;
        const stick = axes?.length >= 4 ? axes[2] : axes?.[0] || 0;
        if (Math.abs(stick) > 0.75 && !s.turnHeld) {
          s.turnHeld = true;
          headset.getWorldPosition(headOffset);
          rig.rotation.y -= (Math.sign(stick) * Math.PI) / 6;
          rig.updateMatrixWorld(true);
          headset.getWorldPosition(pos);
          rig.position.x += headOffset.x - pos.x;
          rig.position.z += headOffset.z - pos.z;
        } else if (Math.abs(stick) < 0.35) s.turnHeld = false;
        hands[s.which] = packed(s.grip);
        hit = hitFloor(s.c) || hit;
      }
      marker.visible = Boolean(hit);
      if (hit) marker.position.set(hit.x,hit.height+.035,hit.z);
      headset.getWorldPosition(walker);headset.getWorldQuaternion(quat);
      remoteAngles.setFromQuaternion(quat,'YXZ');walkYaw=remoteAngles.y;walkPitch=remoteAngles.x;
      if (time - lastPose > 67) localPose = { head: packed(headset), hands };
    }
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (!a) continue;
      const feed=feeds[i];
      if(feed && a.screen && feed.frameVersion!==undefined && a.frame!==feed.frameVersion){
        a.screen.material.map.needsUpdate=true;a.frame=feed.frameVersion;
      }
      if (i === self) {
        a.g.visible = !xr&&!first;
        if (!xr) {
          // Display meshes face local +Z. Publish the camera owner's forward gaze
          // in room coordinates so observers see the same physical orientation.
          const heading=screenHeading(walkYaw),pitch=-walkPitch;
          a.g.position.copy(walker);a.g.rotation.set(pitch,heading,0,'YXZ');
          if (time - lastPose > 130)
            localPose = {
              yaw:heading,pitch,eye:walker.y,firstPerson:first,
              position: [a.g.position.x, a.g.position.z],
            };
        }
      } else if (a.kind !== "vr" && Number.isFinite(a.flatYaw)) {
        quat.setFromEuler(remoteAngles.set(a.flatPitch,a.flatYaw,0,'YXZ'));
        a.g.quaternion.slerp(quat,1-Math.exp(-18*dt));
        if(!a.flatTarget)continue;
        const k = 1 - Math.exp(-18 * dt);
        a.g.position.y+=((a.eye??elevation(...a.flatTarget,a.kind))-a.g.position.y)*k;
        a.g.position.x += (a.flatTarget[0] - a.g.position.x) * k;
        a.g.position.z += (a.flatTarget[1] - a.g.position.z) * k;
      } else if (a.kind === "vr" && a.target) {
        const t = a.target,
          k = 1 - Math.exp(-18 * dt);
        track(a.g, t.head, k);
        a.hands.forEach((h, j) => {
          h.visible = Boolean(t.hands[j]);
          if (h.visible) track(h, t.hands[j], k);
        });
      }
    }
    if (localPose && self !== -1) {
      onPose(localPose);
      lastPose = time;
    }
    (xr?renderer.xr.getCamera():camera).getWorldPosition(viewPosition);
    panoramas?.update(viewPosition);
    cutaway?.update(viewPosition,dt,Boolean(activeVideo));
    papers.update(viewPosition,dt);
    renderer.render(scene, camera);
  });
  return {
    setNotes,noteTargetAt,tapNoteAt,onNoteAction(fn){sendNoteAction=fn},
    get hasWindows(){return panoramas?.available},
    setExterior(style){exterior=style;panoramas?.setStyle(style);cameraView()},
    setPreferences(p){
      follow=p.follow;
      if(first!==p.first){first=p.first;cameraView()}
    },
    setRecordClock(clock){recordSeconds=clock},
    setRoom,
    actor,
    cameraFeed,
    television,
    reset,
    lighting,
    receivePose,
    enterVR,
    setSelf(seat) {
      if(seat!==-1&&!isSeat(seat))return;
      if(self!==seat){self=seat;placed=false;preparePosition();cameraView()}
    },
    exitVR() {
      return renderer.xr.getSession()?.end();
    },
  };
}
