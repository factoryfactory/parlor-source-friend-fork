import {test} from 'node:test';
import assert from 'node:assert/strict';
import {youtubeRoom} from '../public/client/youtube-room.js';
import {parseMusicLink} from '../public/client/music-link.js';

const video=parseMusicLink('https://www.youtube.com/watch?v=abcdefghijk');

test('one room command starts both YouTube players, including a late player or a device requiring sound activation',async t=>{
  const oldDoc=Object.getOwnPropertyDescriptor(globalThis,'document');
  const oldLocation=Object.getOwnPropertyDescriptor(globalThis,'location');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({})}});
  Object.defineProperty(globalThis,'location',{configurable:true,value:{origin:'https://parlor.example.com'}});
  t.after(()=>{
    for(const seat of seats)seat.control.destroy();
    if(oldDoc)Object.defineProperty(globalThis,'document',oldDoc);else delete globalThis.document;
    if(oldLocation)Object.defineProperty(globalThis,'location',oldLocation);else delete globalThis.location;
  });
  let selected=video,room={playing:false,trackIndex:0},clock=0;
  const seats=[],roomCommands=[];
  function broadcast(playing,position,index){
    roomCommands.push([playing,position,index]);
    room={playing,trackIndex:index};clock=position;
    for(const seat of seats)seat.control.show(selected);
  }
  function join(){
    const seat={gain:47,muted:false,instances:[],notice:[]};
    class Player {
      constructor(frame,options){this.frame=frame;this.events=options.events;this.position=0;this.calls=[];this.state=-1;seat.instances.push(this)}
      emit(code){this.state=code;this.events.onStateChange({data:code})}
      getCurrentTime(){return this.position}
      getPlayerState(){return this.state}
      setVolume(value){this.level=value}
      mute(){this.silent=true}
      unMute(){this.silent=false}
      playVideo(){this.calls.push('play')}
      pauseVideo(){this.calls.push('pause')}
      seekTo(second){this.position=second}
      cueVideoById({videoId}){this.cued=videoId;this.position=0}
      destroy(){this.destroyed=true}
    }
    seat.control=youtubeRoom({mount:{replaceChildren(){}},load:async()=>({Player}),state:()=>room,
      seconds:()=>clock,volume:()=>seat.gain,muted:()=>seat.muted,volumeWritable:true,
      transport:broadcast,notify:(...args)=>{seat.notice=args},leader:()=>seats[0]===seat});
    seats.push(seat);seat.control.show(selected);return seat;
  }
  const host=join(),guest=join();
  await Promise.resolve();
  const [h]=host.instances,[g]=guest.instances;
  h.events.onReady();
  assert.match(h.frame.allow,/autoplay/);
  assert.equal(new URL(h.frame.src).searchParams.get('origin'),location.origin);
  assert.deepEqual(h.calls,[]); // ready at selection, silent until someone starts it
  h.emit(1); // the ordinary Play button inside the host's iframe
  assert.deepEqual(roomCommands,[[true,0,0]]);
  clock=8;g.events.onReady();assert.deepEqual(g.calls,['play']);assert.equal(g.position,8);
  g.events.onAutoplayBlocked();assert.equal(g.silent,true);assert.equal(g.calls.at(-1),'play');
  g.emit(1);assert.equal(guest.notice[1],'Enable YouTube sound');
  guest.gain=23;guest.control.activate();
  assert.equal(g.silent,false);assert.equal(g.level,23);assert.equal(h.level,47);
  assert.equal(roomCommands.length,1);
  g.emit(2);h.emit(2);assert.deepEqual(roomCommands,[[true,0,0],[false,8,0]]);
  assert.equal(h.calls.at(-1),'pause');

  const next=parseMusicLink('https://youtu.be/lmnopqrstuv');
  selected=next;clock=0;
  for(const seat of seats)seat.control.show(next);
  assert.equal(host.instances.length,1);assert.equal(guest.instances.length,1);
  assert.equal(h.cued,next.id);
  // Play can be requested while the replacement video is still cueing.
  broadcast(true,0,0);clock=4;
  h.emit(5);g.emit(5);
  assert.equal(g.position,4);assert.equal(g.calls.at(-1),'play');
  g.events.onAutoplayBlocked();g.events.onAutoplayBlocked();
  assert.equal(guest.notice[1],'Join YouTube playback');
  clock=19;guest.control.activate();assert.equal(g.position,19);
  assert.equal(g.level,23);assert.equal(roomCommands.length,3);
  g.emit(1);guest.muted=true;guest.control.localGain(true);assert.equal(g.silent,true);
  assert.equal(g.calls.at(-1),'play');
  assert.equal(roomCommands.length,3);

  const live=parseMusicLink('https://www.youtube.com/live/M7lc1UVf-VE');
  assert.equal(parseMusicLink(live.url).live,true);
  selected=live;clock=120;
  for(const seat of seats)seat.control.show(live);
  g.emit(5);assert.equal(g.position,0); // leave the station at the live edge
});
