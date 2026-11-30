import {roomTelevision} from './room-tv.js';
import {bindRoomAudio} from './room-audio.js';
import {guestMedia,listeningMix,receivingScreenAudio} from './guest-media.js';
import {wallNotes} from './wall-notes.js';
import {storedSetting,saveSetting} from './local-settings.js';
import {createMusicPlayer} from './music-player.js';
import {outdoors} from './outdoors.js';
import {cameraConstraints,replaceCamera} from './camera-source.js';
import {quarterTurn,cameraPicture,cameraAlignment} from './camera-picture.js';
import {fullscreenControl} from './viewport.js';
import { RoomCall, newTicket } from "./call.js";
import {watchRelease,resumeForRoom} from "./release-watch.js";
const $ = (id) => document.getElementById(id);
const platform =
  matchMedia("(pointer:coarse)").matches &&
  (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ||
    navigator.maxTouchPoints > 1)
    ? "mobile"
    : "desktop";
const names = { desktop: "Desktop", mobile: "Mobile", vr: "VR headset" };
let kind = platform,
  stage = null,
  orbitPreview = null,
  exterior='auto',
  current = null,
  night = false,
  supportsVR = false,
  joining = false;
let shareStream = null,
  localTracks = [null, null, null, null];
let noticeTimer;
let updateReloading = false;
const guests=new Map();
const renderer=()=>stage||orbitPreview;
const tv=roomTelevision(renderer,()=>Boolean(orbitPreview&&$('surface').dataset.interior==='custom'),$('flat-screen'),$('flat-artwork'));
const music=createMusicPlayer(()=>current,on=>orbitPreview?.setMotor(on),tv.setArtwork);
async function enterFromLobby(){
  const invite=$('code').value.trim().toLowerCase(),custom=$('custom-code').value.trim().toLowerCase();
  await joinRoom(invite||custom||newRoom(),!invite);
}
const notes=wallNotes({session:()=>current,notice:msg,enter:enterFromLobby});
bindRoomAudio(()=>current,enterFromLobby);
const preferences={first:false,follow:storedSetting('follow-tablet',false)};
$('follow-tablet').checked=preferences.follow;
function refreshView(){
  const supported=!(orbitPreview&&$('surface').dataset.interior==='custom');
  $('perspective').disabled=!supported||kind==='vr';
  const first=supported&&preferences.first;
  $('perspective').value=first?'first':'third';
  $('follow-tablet').disabled=first;
  (stage||orbitPreview)?.setPreferences({...preferences,first});
  if(supported)$('gesture').textContent=first?'Drag to look · Tap a surface to move':
    matchMedia('(pointer:coarse)').matches?'One finger to orbit · Two to pan or pinch':'Drag to orbit · Shift-drag to pan';
  $('surface').setAttribute('aria-label',first
    ? '3D room. Drag to look around. Tap a seat, table or the floor, move with two fingers, or use WASD to walk.'
    : '3D room. Drag to orbit and look up. Drag with two fingers or Shift-drag to pan. Pinch to zoom.');
  const on=Boolean(current&&localTracks[1]);
  $('self-tile').hidden=!on||selfMode!=='shown';
  $('restore-self').hidden=!on||selfMode!=='small';

}
const viewMenu=$('view-menu');
document.addEventListener('pointerdown',e=>{
  if(viewMenu.open&&!viewMenu.contains(e.target))viewMenu.open=false;
});
viewMenu.addEventListener('keydown',e=>{
  if(e.key==='Escape'){viewMenu.open=false;viewMenu.querySelector('summary').focus()}
});
$('perspective').onchange=e=>{preferences.first=e.target.value==='first';refreshView();screenViews()};
fullscreenControl($('surface').closest('.stage'),$('fullscreen'));
let selfMode=storedSetting('self-mode','shown');
if(!['shown','small','hidden'].includes(selfMode))selfMode='shown';
$('self-mode').value=selfMode;
function setSelfMode(value){
  selfMode=value;$('self-mode').value=value;saveSetting('self-mode',value);screenViews();
}
$('self-mode').onchange=e=>setSelfMode(e.target.value);
$('minimize-self').onclick=()=>{setSelfMode('small');$('restore-self').focus()};
$('restore-self').onclick=()=>{setSelfMode('shown');$('minimize-self').focus()};
$('follow-tablet').onchange=e=>{preferences.follow=e.target.checked;saveSetting('follow-tablet',preferences.follow);refreshView()};
const onAudioBlocked=()=>{$('unmute').hidden=false};
const voiceSound=listeningMix('voice',onAudioBlocked),streamSound=listeningMix('stream',onAudioBlocked,'tv-stream');
const localVideo = document.createElement("video"),
  localScreen = document.createElement("video");
for (const el of [localVideo, localScreen]) {
  el.autoplay = true;
  el.playsInline = true;
  el.muted = true;
  el.hidden = true;
  document.body.appendChild(el);
}
const localPicture=cameraPicture(localVideo,$('own-preview'));
const devices=$('camera-device'),rotation=$('camera-rotation'),roll=$('device-rotation');
let deviceAngle=quarterTurn(storedSetting('device-rotation',0,270));
roll.value=String(deviceAngle);
roll.onchange=()=>{
  deviceAngle=quarterTurn(roll.value);saveSetting('device-rotation',deviceAngle);updateLocal();
};
function updateSelfCamera(renderer,seat){
  const alignment=cameraAlignment(cameraAngle,deviceAngle);
  const feed=localPicture.update(Boolean(localTracks[1]),kind,alignment,selfMode==='shown');
  renderer?.cameraFeed(seat,feed,alignment.body);
}
function updateGuestCamera(renderer,seat,picture,active,kind,state){
  const alignment=cameraAlignment(state.rotation,state.deviceRotation);
  const feed=picture.update(active,kind,alignment);
  renderer?.cameraFeed(seat,feed,alignment.body);
}
let chosenCamera=storedSetting('camera-device',''),cameraBusy=false,menuVersion=0;
const rotationKey=()=> 'camera-angle-'+(localTracks[1]?.getSettings?.().deviceId||chosenCamera||'default');
const savedCameraAngle=()=>quarterTurn(storedSetting(rotationKey(),storedSetting('camera-angle-default',0,270),270));
let cameraAngle=savedCameraAngle();
rotation.value=String(cameraAngle);
async function listCameras(){
  const revision=++menuVersion;
  try{
    const cameras=(await navigator.mediaDevices?.enumerateDevices?.()||[]).filter(d=>d.kind==='videoinput'&&d.deviceId);
    if(revision!==menuVersion)return;
    const active=localTracks[1]?.getSettings?.().deviceId;
    const selected=active||chosenCamera;
    devices.replaceChildren(new Option('System default',''));
    for(const [i,d] of cameras.entries())devices.add(new Option(d.label||'Camera '+(i+1),d.deviceId));
    if(selected&&!cameras.some(d=>d.deviceId===selected))devices.add(new Option('Previously selected camera',selected));
    devices.value=selected;
  }catch{}
}
devices.onfocus=listCameras;
navigator.mediaDevices?.addEventListener?.('devicechange',listCameras);
rotation.onchange=()=>{
  cameraAngle=quarterTurn(rotation.value);saveSetting(rotationKey(),cameraAngle);updateLocal();
};
devices.onchange=()=>changeCamera(devices.value);
async function changeCamera(id){
  const call=current,previous=localTracks[1];
  if(!call||cameraBusy)return;
  if(!previous){
    chosenCamera=id;saveSetting('camera-device',id);
    cameraAngle=savedCameraAngle();rotation.value=String(cameraAngle);updateLocal();return;
  }
  cameraBusy=true;devices.disabled=$('camera').disabled=true;
  try{
    await replaceCamera({id,previous,active:()=>current===call,
      apply:track=>applyCapture(call,1,track),mediaDevices:navigator.mediaDevices});
    if(current!==call)return;
    chosenCamera=id;saveSetting('camera-device',id);
    cameraAngle=savedCameraAngle();rotation.value=String(cameraAngle);
    updateLocal();msg('');
  }catch(e){
    if(call===current)msg('Could not switch cameras. '+niceError(e));
  }finally{
    cameraBusy=false;
    if(current){devices.disabled=$('camera').disabled=!navigator.mediaDevices?.getUserMedia;listCameras()}
  }
}
function msg(text, transient = false) {
  clearTimeout(noticeTimer);
  $("notice").hidden = !text;
  $("notice").textContent = text || "";
  if (transient) noticeTimer = setTimeout(() => msg(""), 4200);
}
function stateText(s) {
  $("status").textContent = s;
}
function setPressed(button, on) {
  button.setAttribute("aria-pressed", String(on));
}
function applyExterior(style,broadcast=false){
  if(!outdoors.includes(style))return;
  exterior=style;$('exterior').value=style;
  stage?.setExterior(style);orbitPreview?.setStyle(style);
  if(broadcast)changeMood({exterior:style});
}
$('exterior').onchange=e=>applyExterior(e.target.value,true);
function applyNight(value, broadcast = false) {
  night = Boolean(value);
  setPressed($("day"), !night);
  setPressed($("night"), night);
  stage?.lighting(night);
  orbitPreview?.setNight(night);
  $("surface").parentElement.classList.toggle("night", night);
  if (broadcast) changeMood({night});
}
function changeMood(change){
  const call=current;
  if(call)call.setMood(change).catch(e=>{if(current===call)msg(niceError(e))});
}
function watch(el, track) {
  if (!track) {
    el.pause();
    el.srcObject = null;
    return;
  }
  if (el.srcObject?.getTracks().includes(track)) return;
  el.srcObject = new MediaStream([track]);
  el.play().catch(() => {
    if (el.tagName === "AUDIO" && !el.muted && current) {
      $("unmute").hidden = false;
    }
  });
}
function mediaState() {
  return {
    type: "state",
    kind,
    mic: !!localTracks[0],
    camera: !!localTracks[1],
    rotation:cameraAngle,deviceRotation:deviceAngle,
    screen: !!localTracks[2],
    screenAudio: !!localTracks[3],
  };
}
function screenViews() {
  const seat = current?.seat ?? -1;
  if (seat < 0){tv.setShare(null,false);return}
  refreshView();
  const view=renderer();
  updateSelfCamera(view,seat);
  const people=Array.from(guests.values()).sort((a,b)=>a.seat-b.seat);
  const presenters=people.filter(g=>g.state.screen).map(g=>g.seat);
  if(localTracks[2])presenters.push(seat);
  const presenter=Math.min(...presenters);
  let screen=presenter===seat?localScreen:null;
  let tvHasAudio=false;
  for(const g of people){
    const camera=Boolean(g.state.camera&&g.tracks[1]);
    updateGuestCamera(view,g.seat,g.picture,camera,g.kind,g.state);
    g.flatCamera.hidden=!camera||!orbitPreview||$('surface').dataset.interior!=='custom';
    g.flatCamera.style.transform='rotate('+quarterTurn(g.state.rotation)+'deg)';
    watch(g.flatCamera,g.flatCamera.hidden?null:g.tracks[1]);
    g.voice.update(g.tracks[0],Boolean(g.state.mic));
    const screenAudio=receivingScreenAudio(g,presenter);
    g.screenSound.update(g.tracks[3],screenAudio);
    if(screenAudio)tvHasAudio=true;
    if(g.seat===presenter&&g.tracks[2])screen=g.elements[2];
    if(g.voice.suspended||g.screenSound.suspended)onAudioBlocked();
  }
  $('shared-screen-mix').hidden=!tvHasAudio;
  tv.setShare(screen,presenters.length>0);
  $('peer-info').textContent=['You · '+names[kind],...people.map(g=>'Seat '+(g.seat+1)+' · '+names[g.kind]+(g.state.mic?' · Mic on':' · Mic off'))].join('   /   ');
  showRoomSize();
  $('share').disabled=!localTracks[2]&&(!navigator.mediaDevices?.getDisplayMedia||presenters.length>0);
}
let sizePending=null;
function showRoomSize(){
  const call=current;
  if(!call||call.seat<0)return;
  const count=guests.size+1,select=$('host-capacity');
  $('seat-count').textContent=count+' of '+call.capacity+' people';
  $('host-capacity-row').hidden=!call.isHost;
  select.disabled=sizePending===call;
  if(!select.disabled)select.value=String(call.capacity);
  for(const option of select.options)option.disabled=Number(option.value)<count;
}
$('host-capacity').onchange=async e=>{
  const call=current;
  if(!call?.isHost||sizePending===call)return;
  const capacity=Number(e.target.value),feedback=$('capacity-status');
  sizePending=call;showRoomSize();feedback.textContent='Updating room size…';
  try{
    await call.setCapacity(capacity);
    if(current===call)feedback.textContent='Room size set to '+call.capacity+' people.';
  }catch(error){if(current===call)feedback.textContent=niceError(error)}
  finally{if(sizePending===call)sizePending=null;showRoomSize()}
};
function updateLocal() {
  setPressed($("mic"), !!localTracks[0]);
  setPressed($("camera"), !!localTracks[1]);
  setPressed($("share"), !!localTracks[2]);
  screenViews();
  current?.send(mediaState());
}
function refreshStatus(){
  const people=Array.from(guests.values());
  const connected=people.filter(g=>g.status==='connected').length;
  const needsRetry=people.some(g=>['failed','unavailable','disconnected'].includes(g.status));
  $('session').classList.toggle('connected',connected>0);
  $('retry').hidden=!needsRetry;
  if(!people.length)stateText('Waiting for others to join');
  else if(connected===people.length)stateText('Call connected');
  else if(needsRetry)stateText(connected?connected+' connected · reconnect available':'People joined · reconnect available');
  else stateText('Connecting · '+connected+' of '+people.length+' guests');
}
function removeGuest(info){
  const g=guests.get(info.member);
  if(!g)return;
  guests.delete(info.member);g.close();
  renderer()?.actor(g.seat,null);
  refreshStatus();screenViews();
}
function bindPeople(view){
  if(!view||!current||current.seat<0)return;
  view.setSelf(current.seat);view.actor(current.seat,kind);
  for(const g of guests.values()){
    view.actor(g.seat,g.kind);if(g.pose)view.receivePose(g.seat,g.pose);
  }
  screenViews();
}
function showLobbyCapacity(){$('seat-count').textContent=$('room-capacity').value+'-person room'}
$('room-capacity').onchange=showLobbyCapacity;
function mode(active) {
  kind = active ? "vr" : platform;
  const s = current?.seat;
  if (s >= 0) {
    (stage||orbitPreview)?.actor(s, kind);
    updateLocal();
  }
}
function uiJoined(room, seat) {
  document.body.classList.add("in-room");
  $("lobby").hidden = true;
  $("session").hidden = false;
  $('capacity-status').textContent='';
  $("active-code").textContent = room;
  $("viewtag").lastChild.textContent = "Meeting room";
  $("vr").hidden = !supportsVR || !stage;
  $("retry").hidden = true;
  $("mic").disabled = !navigator.mediaDevices?.getUserMedia;
  devices.disabled=$("camera").disabled = !navigator.mediaDevices?.getUserMedia;listCameras();
  $("share").hidden = !navigator.mediaDevices?.getDisplayMedia;
  refreshStatus();
  (stage||orbitPreview)?.setSelf(seat);
  (stage||orbitPreview)?.actor(seat, kind);
  updateLocal();
  const link = new URL(location.href);
  link.searchParams.set("room", room);
  history.replaceState({...history.state,parlorResume:null}, "", link.pathname + link.search);
}
function end(reason = "", beacon = false) {
  const old = current;
  if (!old) return;
  // Invalidate asynchronous capture requests before allowing a new session.
  old.leave(beacon);
  const seat = old.seat;
  current = null;
  joining=false;
  stage?.exitVR()?.catch(()=>{});
  if(seat>=0)renderer()?.actor(seat,null);
  for(const guest of Array.from(guests.values()))removeGuest(guest);
  $('shared-screen-mix').hidden=true;
  $('unmute').hidden=true;showLobbyCapacity();
  notes.reset();
  music.reset();
  (stage||orbitPreview)?.setSelf(-1);
  tv.setShare(null,false);
  refreshView();
  for (const t of localTracks) {
    if (t) {
      t.onended = null;
      t.stop();
    }
  }
  for (const t of shareStream?.getTracks() || []) t.stop();
  localTracks = [null, null, null, null];
  shareStream = null;
  kind = platform;
  localPicture.update(false);
  watch(localVideo, null);
  watch(localScreen, null);
  document.body.classList.remove("in-room");
  $("session").hidden = true;
  $("lobby").hidden = false;
  picker.cancelPending();
  $("viewtag").lastChild.textContent = "Room preview";
  $("create").disabled = $("join").disabled = false;
  $("flat-screen").hidden=true;$("flat-screen").srcObject=null;
  const u = new URL(location.href);
  u.searchParams.delete("room");
  history.replaceState(null, "", u.pathname + u.search);
  msg(reason);
}
const wordsA = [
  "amber",
  "birch",
  "cedar",
  "fern",
  "honey",
  "juniper",
  "linden",
  "maple",
  "mint",
  "olive",
  "peach",
  "pine",
  "silver",
  "willow",
  "copper",
  "hazel",
];
const wordsB = [
  "grove",
  "meadow",
  "moss",
  "nook",
  "park",
  "pond",
  "reed",
  "ridge",
  "stone",
  "sun",
  "tide",
  "vale",
  "wood",
  "wren",
  "bloom",
  "cove",
];
function newRoom() {
  const n = crypto.getRandomValues(new Uint32Array(3));
  return (
    wordsA[n[0] % 16] +
    "-" +
    wordsB[n[1] % 16] +
    "-" +
    n[2].toString(36).padStart(7, "0")
  );
}
function niceError(e) {
  if (e.name === "NotAllowedError")
    return "Permission was declined. Use the browser’s site controls to allow access, then try again.";
  if (e.name === "NotFoundError")
    return "No matching input device is available.";
  if (e.name === "NotReadableError")
    return "That device is busy or unavailable.";
  if (e.message === "Failed to fetch" || e.name === "TimeoutError")
    return "Couldn’t reach the room service. Try again.";
  return e.message || "That action could not be completed.";
}
async function joinRoom(room,createOnly=false) {
  if (current || joining) return;
  if(picker.busy){msg("Wait for the room change to finish.");return}
  if (!/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/.test(room)) {
    msg("Use 3–32 letters, digits or hyphens. Start and end with a letter or digit.");
    return;
  }
  if (!window.RTCPeerConnection || !window.isSecureContext) {
    msg("Open this room over HTTPS or localhost in a WebRTC-capable browser.");
    return;
  }
  msg("");
  voiceSound.unlock();streamSound.unlock();
  joining = true;picker.setJoining(true);
  $("join").disabled = $("create").disabled = true;
  $("create").textContent = "Joining…";
  const resume = !createOnly && resumeForRoom(history.state,room);
  const call = new RoomCall(room, {
    joined: (info) => {
      if (current === call) uiJoined(room,info.seat);
    },
    notes: list=>{if(current===call)notes.receive(list)},
    capacity:()=>{if(current===call)showRoomSize()},
    music: (url,playback)=>{if(current===call)music.show(url,playback)},
    interior: id => {
      if(current===call)picker.choose(id).catch(e=>{if(current===call)msg(e.message)});
    },
    mood:(value,style)=>{if(current===call){applyNight(value);applyExterior(style)}},
    peer:(id,info)=>{
      if(current!==call)return;
      const g=guestMedia(info,voiceSound,streamSound,$('flat-cameras'));
      guests.set(id,g);renderer()?.actor(info.seat,g.kind);
      call.send(mediaState(),id);
      if(call.tabletPose)call.send(call.tabletPose,id);
      refreshStatus();screenViews();
    },
    clearRemote:info=>{if(current===call)removeGuest(info)},
    connection:(status,info)=>{
      const g=guests.get(info.member);
      if(current===call&&g){g.status=status;refreshStatus()}
    },
    track:(lane,track,info)=>{
      const g=guests.get(info.member);if(current!==call||!g)return;
      g.tracks[lane]=track;watch(g.elements[lane],track);
      const refreshTrack=()=>{if(guests.get(info.member)===g&&g.tracks[lane]===track)screenViews()};
      track.onunmute=refreshTrack;
      if(lane===3){track.onmute=refreshTrack;track.onended=refreshTrack}
      screenViews();
    },
    open:info=>{
      if(current!==call)return;
      call.send(mediaState(),info.member);
      if(call.tabletPose)call.send(call.tabletPose,info.member);
    },
    data:(data,info)=>{
      const g=guests.get(info.member);if(current!==call||!g)return;
      if(data.type==='state'&&Object.hasOwn(names,data.kind)){
        g.kind=data.kind;
        g.state={mic:data.mic===true,camera:data.camera===true,rotation:quarterTurn(data.rotation),
          deviceRotation:quarterTurn(data.deviceRotation),screen:data.screen===true,screenAudio:data.screenAudio===true};
        renderer()?.actor(g.seat,g.kind);screenViews();
      }else if(data.type==='pose'){
        g.pose=data.pose;renderer()?.receivePose(g.seat,g.pose);
      }else if(data.type==='outdoors'&&outdoors.includes(data.style))applyExterior(data.style);
      else if(data.type==='light'&&typeof data.night==='boolean')applyNight(data.night);
    },
    service:ok=>{if(current===call){if(ok)refreshStatus();else stateText('Reconnecting to the room service…')}},
    expired: (text) => {
      if (current === call) end(text);
    },
  }, resume?.ticket);
  current = call;
  try {
    await call.join(picker.selected,music.url,music.playback,createOnly,{capacity:Number($("room-capacity").value),night,exterior},resume?.previousTicket);
    if (resume && current === call) {
      if (resume.mic) void toggle(0);
      if (resume.camera) void toggle(1);
      if (resume.screen) msg("Room updated. Select Share screen to put your stream back on the TV.");
    }
  } catch (e) {
    if (current === call) {
      current = null;
      if(resume && e.status===410) history.replaceState({...history.state,parlorResume:null}, "");
      if(createOnly&&e.status===409){$("join-menu").open=true;$("code").value=room;$("join").focus()}
      msg(niceError(e));
    }
  } finally {
    joining = false;picker.setJoining(false);
    $("create").innerHTML = '<span aria-hidden="true">＋</span> Create a room';
    $("join").disabled = $("create").disabled = false;
  }
}
async function applyCapture(call, lane, track) {
  await call.setTrack(lane, track);
  if (call !== current) {
    track?.stop();
    return;
  }
  localTracks[lane] = track;
  if(lane===1){
    if(track){cameraAngle=savedCameraAngle();rotation.value=String(cameraAngle)}
    watch(localVideo,track);
  }
  if (lane === 2) watch(localScreen, track);
  if (track)
    track.onended = () => {
      if (current === call && localTracks[lane] === track) {
        if (lane === 2) stopShare(call).catch((e) => msg(niceError(e)));
        else applyCapture(call, lane, null).catch((e) => msg(niceError(e)));
      }
    };
  updateLocal();
}
async function stopShare(call) {
  const stream = shareStream;
  shareStream = null;
  for (const t of stream?.getTracks() || []) {
    t.onended = null;
    t.stop();
  }
  await Promise.all([applyCapture(call, 2, null), applyCapture(call, 3, null)]);
}
async function toggle(lane) {
  const call = current;
  if (!call || call.seat < 0) return;
  const btn = [$("mic"), $("camera"), $("share")][lane];
  if (btn.disabled) return;
  btn.disabled = true;
  if(lane===1){cameraBusy=true;devices.disabled=true}
  msg("");
  let captured;
  try {
    if (lane === 2) {
      if (localTracks[2]) await stopShare(call);
      else {
        captured = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 15, max: 30 } },
          audio: true,
        });
        if (current !== call) {
          captured.getTracks().forEach((t) => t.stop());
          return;
        }
        shareStream = captured;
        await applyCapture(call, 2, captured.getVideoTracks()[0]);
        await applyCapture(call, 3, captured.getAudioTracks()[0] || null);
      }
    } else if (localTracks[lane]) {
      const t = localTracks[lane];
      t.onended = null;
      t.stop();
      await applyCapture(call, lane, null);
    } else {
      const wanted =
        lane === 0
          ? {
              audio: { echoCancellation: true, noiseSuppression: true },
              video: false,
            }
          : cameraConstraints(chosenCamera);
      try{captured = await navigator.mediaDevices.getUserMedia(wanted)}
      catch(e){
        if(lane!==1||!chosenCamera||!['OverconstrainedError','NotFoundError'].includes(e.name))throw e;
        captured=await navigator.mediaDevices.getUserMedia(cameraConstraints(''));
        chosenCamera='';saveSetting('camera-device','');
      }
      if (current !== call) {
        captured.getTracks().forEach((t) => t.stop());
        return;
      }
      await applyCapture(call, lane, captured.getTracks()[0]);
      if(lane===1&&current===call){
        cameraAngle=savedCameraAngle();rotation.value=String(cameraAngle);updateLocal();
      }
    }
  } catch (e) {
    captured?.getTracks().forEach((t) => t.stop());
    if (current === call) msg(niceError(e));
  } finally {
    if(lane===1){cameraBusy=false;if(current===call){devices.disabled=false;listCameras()}}
    if (current === call) {
      btn.disabled = false;
      screenViews();
    }
  }
}
$("join-form").addEventListener("submit", (e) => {
  e.preventDefault();
  joinRoom($("code").value.trim().toLowerCase());
});
$("create-form").onsubmit=e=>{
  e.preventDefault();
  const custom=$("custom-code").value.trim().toLowerCase();joinRoom(custom||newRoom(),true);
};
$("leave").onclick = () => end("You left the room.", false);
$("mic").onclick = () => toggle(0);
$("camera").onclick = () => toggle(1);
$("share").onclick = () => toggle(2);
$("retry").onclick = async () => {
  if (!current) return;
  try {
    await current.retry();
  } catch (e) {
    msg(niceError(e));
  }
};
$("copy").onclick = async () => {
  const url = new URL(location.href);
  if (!current) return;
  url.searchParams.set("room", current.room);
  try {
    await navigator.clipboard.writeText(url.toString());
    $("copy").lastElementChild.textContent = "Copied";
    setTimeout(
      () => ($("copy").lastElementChild.textContent = "Copy link"),
      1900,
    );
  } catch {
    msg("Invite link: " + url.toString());
  }
};
$("day").onclick = () => applyNight(false, true);
$("night").onclick = () => applyNight(true, true);
$("reset").onclick = () => (orbitPreview||stage)?.reset();
$("vr").onclick = async () => {
  try {
    await stage?.enterVR();
  } catch (e) {
    msg(niceError(e));
  }
};
$("help").onclick = () => $("guide").showModal();
$("close-guide").onclick = () => $("guide").close();
$("guide").addEventListener("click", (e) => {
  if (e.target === $("guide")) {
    const b = $("guide").getBoundingClientRect();
    if (
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    )
      $("guide").close();
  }
});
$("unmute").onclick = async () => {
  try {
    await Promise.all([voiceSound.unlock(),streamSound.unlock()]);
    for(const g of guests.values())for(const i of [0,3])if(g.elements[i].srcObject&&!g.elements[i].muted)await g.elements[i].play();
    $("unmute").hidden = true;
  } catch (e) {
    msg(niceError(e));
  }
};
window.addEventListener("pagehide", () => {
  if (updateReloading) current?.disconnect();
  else if (current) end("", true);
});
if (matchMedia("(pointer:coarse)").matches)
  $("gesture").textContent = "One finger to orbit · Two to pan or pinch";
const {createInteriorPicker}=await import("./interior-picker.js");
const picker=createInteriorPicker({getStage:()=>stage,getSession:()=>current,notice:msg,onSelect:id=>{orbitPreview?.setRoom(id);notes.interior(id);refreshView();screenViews();$("exterior").disabled=stage?!stage.hasWindows:!["living","sunroom"].includes(id)}});
const invited = new URL(location.href).searchParams.get("room");
if (invited) {
  $('join-menu').open=true;
  $("seat-count").textContent="Room invitation";
  $("code").value = invited.toLowerCase().slice(0, 32);
  $("join").textContent = "Join";
  $("code").setAttribute("aria-label", "Invite room code");
}
if (resumeForRoom(history.state, invited)) void joinRoom(invited);

watchRelease(document.documentElement.dataset.release, async () => {
  if (updateReloading || joining || Date.now() - (history.state?.parlorReloadAt || 0) < 30000) return;
  msg("Parlor has been updated. Refreshing in a moment…");
  await new Promise(resolve => setTimeout(resolve, 1800));
  if (joining) return;
  // Read the live seat at navigation time so an explicit Leave during the notice wins.
  const state = {...history.state, parlorReloadAt:Date.now()};
  if (current?.seat >= 0) {
    state.parlorResume = {room:current.room, previousTicket:current.ticket, ticket:newTicket(),
      mic:Boolean(localTracks[0]), camera:Boolean(localTracks[1]), screen:Boolean(localTracks[2])};
  }
  history.replaceState(state, "");
  updateReloading = true;
  location.reload();
});
try {
  const { createStage } = await import("./stage.js");
  stage = createStage(
    $("surface"),
    (pose) => current?.send({ type: "pose", pose }),
    mode,
    music.toggle,
  );
  notes.bind(stage);
  stage.setRecordClock(()=>music.seconds);
  await picker.choose(picker.selected);
  $("surface").classList.add("live");
  applyNight(night);applyExterior(exterior);
  bindPeople(stage);
  supportsVR = Boolean(
    await navigator.xr?.isSessionSupported("immersive-vr").catch(() => false),
  );
  $("vr").hidden = !supportsVR || !current;
} catch (error) {
  console.warn("3D preview unavailable", error.message);
  $("flat").hidden = false;
  $("flat-label").hidden = true;
  const {createOrbitPreview}=await import('./orbit-preview.js');
  orbitPreview=createOrbitPreview($('surface'),$('gesture'),$('reset'),music.toggle,pose=>current?.send({type:'pose',pose}));
  notes.bind(orbitPreview);
  orbitPreview.setRecordClock(()=>music.seconds);orbitPreview.setMotor(music.playing);
  bindPeople(orbitPreview);
  orbitPreview.setRoom(picker.selected);orbitPreview.setNight(night);orbitPreview.setStyle(exterior);
}
refreshView();
screenViews();
