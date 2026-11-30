import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { RoomCall } from "../public/client/call.js";
const require = createRequire(import.meta.url);
const {
  RTCPeerConnection,
  RTCRtpTransceiver,
  MediaStreamTrack,
  RtpPacket,
  RtpHeader,
} = require("werift");
// Supply the public WebRTC property setter used by browsers.
const proto = RTCRtpTransceiver.prototype,
  dir = Object.getOwnPropertyDescriptor(proto, "direction");
Object.defineProperty(proto, "direction", {
  ...dir,
  set(value) {
    this.setDirection(value);
  },
});
globalThis.RTCPeerConnection = class extends RTCPeerConnection {
  constructor(opts) {
    super({
      ...opts,
      iceServers: [],
      iceUseIpv4: false,
      iceUseIpv6: false,
      iceAdditionalHostAddresses: ["127.0.0.1"],
      iceInterfaceAddresses: { udp4: "127.0.0.1" },
    });
  }
};
const proc = spawn(process.execPath, ["server.mjs"], {
  cwd: fileURLToPath(new URL("../", import.meta.url)),
  env: { ...process.env, PORT: "0", HOST: "127.0.0.1" },
  stdio: ["ignore", "pipe", "inherit"],
});
const output = (await once(proc.stdout, "data"))[0].toString();
const base = output.match(/http:\/\/127\.0\.0\.1:\d+/)[0],
  request = globalThis.fetch;
globalThis.fetch = (url, opts) => request(new URL(url, base), opts);
const waitFor = async (fn, label, ms = 22000) => {
  const start = Date.now();
  while (!fn() && Date.now() - start < ms) await sleep(60);
  assert.ok(fn(), label);
};
const observers=new Map();
function participant(){
  const state={lanes:new Set(),poses:new Map()};
  const call=new RoomCall('loopback-room',{
    joined(){},clearRemote(){},peer(){},service(){},open(){},connection(){},
    expired(err){console.error(err)},
    data(msg,from){if(msg.type==='pose')state.poses.set(from.member,msg.pose.yaw)},
    track(lane,track,from){
      track.onReceiveRtp.subscribe(packet=>{
        const p=packet.payload;
        if(p[3]===0x6b&&p[4]===lane&&p[5]===from.seat)state.lanes.add(from.member+':'+lane);
      });
    }
  });
  observers.set(call,state);
  return call;
}
const all=[],sources=new Map();
let interval,exit=0,seq=0;
function ready(group){
  return group.every(a=>group.every(b=>a===b||a.links.get(b.member)?.channel?.readyState==='open'));
}
function clock(){
  seq++;
  for(const [call,tracks] of sources){
    if(call.closed)continue;
    for(const [lane,tr] of tracks.entries()){
      const header=new RtpHeader({payloadType:tr.kind==='video'?96:111,marker:true,
        sequenceNumber:seq%65536,timestamp:seq*(tr.kind==='audio'?960:1800),ssrc:223456+call.seat*20+lane});
      tr.writeRtp(new RtpPacket(header,Buffer.from([0xf8,0xff,0xfe,0x6b,lane,call.seat])));
    }
  }
}
async function startTracks(call){
  const tracks=['audio','video','video','audio'].map(kind=>new MediaStreamTrack({kind}));
  sources.set(call,tracks);
  await Promise.all(tracks.map((track,lane)=>call.setTrack(lane,track)));
}
function mediaArrived(group){
  return group.every(a=>group.every(b=>a===b||[0,1,2,3].every(lane=>observers.get(a).lanes.has(b.member+':'+lane))));
}
try{
  for(let i=0;i<4;i++){
    const call=participant();all.push(call);
    await call.join('living','',null,i===0,{capacity:4});
  }
  await waitFor(()=>ready(all),'four seats opened six independent WebRTC links',65000);
  await Promise.all(all.map(startTracks));interval=setInterval(clock,20);
  await waitFor(()=>mediaArrived(all),'all four RTP lanes arrived from all three other people',35000);
  for(const call of all)call.send({type:'pose',pose:{yaw:call.seat+.24}});
  await waitFor(()=>all.every(a=>all.every(b=>a===b||observers.get(a).poses.get(b.member)===b.seat+.24)),'every avatar got the right pose');
  const links=all.map(call=>Array.from(call.links.values()).map(l=>l.pc));
  await all[2].changeInterior('sunroom');
  await waitFor(()=>all.every(call=>call.interior==='sunroom'),'all guests switched rooms in place');
  await all[3].changeInterior('living');
  await waitFor(()=>all.every(call=>call.interior==='living'),'all guests returned to the living room');
  for(const [i,call] of all.entries())assert.deepEqual(Array.from(call.links.values()).map(l=>l.pc),links[i]);
  const video='https://www.youtube.com/watch?v=M7lc1UVf-VE';
  await all[1].changeMusic(video);
  await waitFor(()=>all.every(call=>call.music===video),'all four people received the video selection');
  await all[2].playMusic(true,14,0);
  await waitFor(()=>all.every(call=>call.playback?.playing),'one play starts the room clock on all four clients');
  for(const call of all)assert.equal(call.playback.position,14);
  await all[3].playMusic(false,17,0);
  await waitFor(()=>all.every(call=>!call.playback.playing&&call.playback.position===17),'one guest pause reaches the other three');
  await all[1].setMood({night:true});
  await waitFor(()=>all.every(call=>call.moodRevision===1),'room lighting changed for all four people');
  const [host,...remaining]=all;
  host.leave();
  await waitFor(()=>remaining.every(c=>!c.links.has(host.member)),'all remaining guests observed host departure');
  assert.ok(ready(remaining));
  const replacement=participant();all.push(replacement);await replacement.join();
  assert.equal(replacement.seat,0);assert.equal(replacement.capacity,4);
  const group=[...remaining,replacement];
  await waitFor(()=>ready(group),'a replacement connected directly to three existing people',65000);
  await startTracks(replacement);
  for(const call of group)observers.get(call).lanes.clear();
  await waitFor(()=>mediaArrived(group),'all media recovered after a guest took the creator seat',35000);
  const updating=remaining.at(-1);
  updating.disconnect();
  const resumed=participant();all.push(resumed);
  await resumed.join('living','',null,false,{},updating.ticket);
  assert.equal(resumed.seat,updating.seat);
  assert.notEqual(resumed.member,updating.member);
  assert.equal(resumed.playback.position,17);
  const refreshed=group.map(c=>c===updating?resumed:c);
  await waitFor(()=>ready(refreshed),'refreshed seat negotiated with all other peers',65000);
  await startTracks(resumed);
  for(const c of refreshed)observers.get(c).lanes.clear();
  await waitFor(()=>mediaArrived(refreshed),'all four RTP lanes recovered after a page update',35000);
  console.log('PASS: update handoff in a full room, four simultaneous participants, six WebRTC connections, every voice/camera/screen/audio lane, shared interior, lighting, YouTube transport and host replacement');
}catch(e){console.error(e.stack);exit=1}
clearInterval(interval);
for(const tracks of sources.values())for(const t of tracks)t.stop();
for(const c of all)c.leave();
await sleep(180);proc.kill();process.exit(exit);
