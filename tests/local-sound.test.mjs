import {test} from 'node:test';
import {shell} from '../core/shell.mjs';
import assert from 'node:assert/strict';
import {streamOutput} from '../public/client/local-settings.js';
import {writableMediaVolume} from '../public/client/direct-audio.js';
import {createMusicPlayer} from '../public/client/music-player.js';
import {parseMusicLink} from '../public/client/music-link.js';

test('guest voice, shared screen and music have independent local gain and mute',async t=>{
  const saved=new Map(),gains=[],sources=[],players=[];
  class SoundContext {
    state='running';
    createGain(){const gain={gain:{value:1},connect(){},disconnect(){}};gains.push(gain);return gain}
    createMediaStreamSource(stream){
      const source={stream,connect(){},disconnect(){}};sources.push(source);return source;
    }
    createMediaElementSource(){return {connect(){},disconnect(){}}}
  }
  class Stream {constructor(tracks){this.tracks=tracks}}
  let nodes=new Map();
  const node=()=>({value:'',checked:false,hidden:false,children:[],dataset:{},style:{setProperty(){}},
    setAttribute(){},removeAttribute(){},addEventListener(){},append(){},after(sibling){this.next=sibling},replaceChildren(){}});
  const define=(key,value)=>{
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>previous?Object.defineProperty(globalThis,key,previous):delete globalThis[key]);
  };
  define('localStorage',{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)});
  define('window',{AudioContext:SoundContext,YT:{Player:class {}}});define('MediaStream',Stream);
  define('navigator',{userAgent:'iPhone',platform:'iPhone',maxTouchPoints:5});
  define('document',{
    getElementById:id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)},
    createElement(tag){
      if(tag==='button')return node();
      assert.equal(tag,'audio');
      const audio={...node(),currentTime:0,get volume(){return 1},set volume(value){},readyState:1,duration:120,play:async()=>{},pause(){},load(){}};
      players.push(audio);return audio;
    }
  });
  const v={muted:true},s={muted:true},voice=streamOutput(v,'voice'),tv=streamOutput(s,'stream');
  voice.unlock();tv.unlock();
  const micTrack={enabled:true},tvTrack={enabled:true};
  voice.update(micTrack,true);tv.update(tvTrack,true);
  voice.setVolume(21);tv.setVolume(83);voice.setMuted(true);
  assert.deepEqual(gains.map(g=>g.gain.value),[0,.83]);
  assert.deepEqual(sources.map(s=>s.stream.tracks),[[micTrack],[tvTrack]]);
  assert.equal(v.muted,true);assert.equal(s.muted,true);  // no duplicate raw output
  tv.setMuted(true);voice.setMuted(false);
  assert.deepEqual(gains.map(g=>g.gain.value),[.21,0]);
  assert.equal(streamOutput({},'stream').muted,true);
  assert.equal(streamOutput({},'voice').volume,21);
  assert.equal(tvTrack.enabled,true);assert.equal(micTrack.enabled,true);

  const sent=[];
  function seatPlayer(seat){
    const session={seat,playMusic:(...args)=>{sent.push(args);return Promise.resolve()}};
    return createMusicPlayer(()=>session,()=>{});
  }
  const hostNodes=nodes,host=seatPlayer(0);
  const guestNodes=new Map();nodes=guestNodes;
  const guest=seatPlayer(1);
  const now={position:7,elapsed:0,received:performance.now(),trackIndex:0,playing:true};
  const file='https://audio.example.com/piano.mp3';
  // Before a source is set, with Room music closed, choose a local mix in each seat.
  const level=(id,value)=>{nodes.get(id).value=value;nodes.get(id).oninput()};
  const mute=(id,on)=>{nodes.get(id).checked=on;nodes.get(id).onchange()};
  assert.equal(nodes.get('local-music-volume').hidden,false);
  level('local-music-volume',62);
  assert.equal(nodes.get('music-level').textContent,'62%');
  nodes=hostNodes;
  assert.equal(nodes.get('music-level').textContent,'75%');
  level('local-music-volume',34);
  host.show(file,now);
  assert.equal(players.filter(p=>p.src).length,0); // no file request on a peer's command
  nodes.get('music-listen').onclick();
  const hostAudio=players.at(-1);
  assert.equal(hostAudio.src,file);assert.equal(hostAudio.crossOrigin,'anonymous');
  nodes=guestNodes;guest.show(file,now);nodes.get('music-listen').onclick();
  const guestAudio=players.at(-1);
  assert.deepEqual(gains.map(g=>g.gain.value),[.21,0,.34,.62]);
  mute('local-music-mute',true);
  assert.equal(nodes.get('music-mute').checked,true);assert.equal(guestAudio.muted,true);
  assert.equal(hostAudio.muted,false);assert.deepEqual(gains.map(g=>g.gain.value),[.21,0,.34,0]);
  assert.equal(nodes.get('music-volume').disabled,false);level('music-volume',19);
  assert.equal(guestAudio.muted,false);assert.equal(nodes.get('local-music-mute').checked,false);
  assert.equal(nodes.get('local-music-level').textContent,'19%');
  assert.deepEqual(gains.map(g=>g.gain.value),[.21,0,.34,.19]);
  nodes=hostNodes;
  assert.equal(nodes.get('music-level').textContent,'34%');
  assert.equal(nodes.get('local-music-mute').checked,false);
  assert.equal(host.playing,true);assert.equal(guest.playing,true);assert.deepEqual(sent,[]);

  const roomFile='/api/music-files/sunday-parlor/0123456789abcdef0123456789abcdef.mp3';
  host.show(roomFile,now);assert.equal(players.at(-1).src,roomFile);
  const hostedGain=gains.at(-1);assert.equal(hostedGain.gain.value,.34);
  level('music-volume',28);assert.equal(hostedGain.gain.value,.28);
  mute('music-mute',true);assert.equal(hostedGain.gain.value,0);assert.equal(host.playing,true);
  assert.deepEqual(sent,[]);
  host.show('https://open.spotify.com/track/1234567890123456789012');
  assert.equal(nodes.get('music-volume').hidden,true);assert.equal(nodes.get('local-music-volume').disabled,true);
  let picks=0;nodes.get('music-file').click=()=>picks++;
  const alternate=nodes.get('local-music-file-alternate');
  assert.equal(alternate.hidden,true);assert.equal(nodes.get('local-spotify-open').hidden,false);
  assert.equal(nodes.get('local-provider-volume').hidden,false);assert.equal(nodes.get('music-mute').checked,true);
  host.show('https://www.youtube.com/watch?v=abcdefghijk');
  assert.equal(alternate.hidden,false);alternate.onclick();assert.equal(picks,1);
  assert.equal(nodes.get('music-volume').hidden,true);assert.equal(nodes.get('music-volume').disabled,true);
  mute('music-mute',false);assert.equal(nodes.get('music-volume').disabled,true);
  assert.equal(nodes.get('music-level').textContent,'Device volume');assert.match(nodes.get('provider-volume').textContent,/device/);
  host.reset();guest.reset();assert.deepEqual(sent,[]);
  voice.update(null,false);tv.update(null,false);
  assert.equal(micTrack.enabled,true);assert.equal(tvTrack.enabled,true);
});

test('capable iPad YouTube playback retains its real gain while playing, muted and dragging',async t=>{
  const nodes=new Map(),saved=new Map(),calls=[],sent=[];
  const node=()=>({dataset:{},style:{setProperty(){}},children:[],after(){},setAttribute(){},removeAttribute(){},
    addEventListener(){},append(x){this.children.push(x)},replaceChildren(...list){this.children=list},remove(){}});
  const patched=(key,value)=>{
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
  };
  let events,locked=false;
  class Player {
    constructor(_,options){events=options.events}
    setVolume(v){calls.push(['volume',v])}
    mute(){calls.push(['mute'])} unMute(){calls.push(['unmute'])}
    playVideo(){calls.push(['play'])} pauseVideo(){calls.push(['pause'])} getCurrentTime(){return 0} destroy(){}
  }
  patched('window',{});
  patched('CSS',{supports:()=>true});
  patched('navigator',{platform:'MacIntel',maxTouchPoints:5,userAgent:'iPad'});
  patched('location',{origin:'https://parlor.example.com'});
  patched('localStorage',{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)});
  patched('document',{
    head:{append(script){queueMicrotask(()=>script.onerror())}},
    getElementById(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)},
    createElement(){return {...node(),volume:1,matches:()=>locked}}
  });
  assert.equal(writableMediaVolume(),true);
  locked=true;assert.equal(writableMediaVolume(),false);locked=false;
  const music=createMusicPlayer(()=>({send:x=>sent.push(x),playMusic:x=>sent.push(x)}),()=>{});
  music.show('https://www.youtube.com/watch?v=abcdefghijk',{playing:true,position:0,elapsed:0,received:performance.now(),trackIndex:0});
  // Reconnect the shared player without sending a second room command.
  await new Promise(resolve=>setImmediate(resolve));
  const slider=nodes.get('music-volume'),mute=nodes.get('local-music-mute');
  assert.equal(slider.hidden,true);
  assert.match(nodes.get('music-listen').textContent,/Reconnect YouTube/);
  window.YT={Player};nodes.get('music-listen').onclick();await Promise.resolve();events.onReady();
  assert.equal(slider.hidden,false);assert.equal(slider.disabled,false);
  slider.value='43';slider.oninput();
  events.onStateChange({data:1});
  assert.deepEqual(calls.slice(-2),[['volume',43],['unmute']]);
  mute.checked=true;mute.onchange();assert.deepEqual(calls.at(-1),['mute']);assert.equal(slider.disabled,false);
  slider.value='22';slider.oninput();assert.deepEqual(calls.slice(-2),[['volume',22],['unmute']]);
  assert.equal(nodes.get('local-music-level').textContent,'22%');assert.equal(mute.checked,false);
  locked=true;
  const phone=createMusicPlayer(()=>({send:x=>sent.push(x),playMusic:x=>sent.push(x)}),()=>{});
  phone.show('https://www.youtube.com/watch?v=abcdefghijk',{playing:true,position:0,elapsed:0,received:performance.now(),trackIndex:0});
  await Promise.resolve();events.onReady();
  mute.checked=true;mute.onchange();assert.equal(slider.hidden,true);assert.deepEqual(calls.at(-1),['mute']);
  assert.equal(phone.playing,true);
  mute.checked=false;mute.onchange();assert.deepEqual(calls.at(-1),['unmute']);
  assert.deepEqual(sent,[]);
});

test('Spotify mute and external listening silence this seat across player loads, transport and track changes',async t=>{
  const node=()=>({dataset:{},style:{setProperty(){}},children:[],addEventListener(){},setAttribute(){},
    removeAttribute(name){delete this[name]},remove(){},append(child){this.children.push(child)},
    replaceChildren(...children){this.children=children}});
  const patch=(key,value)=>{
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
  };
  let nodes=new Map(),pendingScript;
  const saved=new Map(),sent=[],pendingControllers=[];
  patch('window',{});
  patch('localStorage',{getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)});
  patch('document',{
    getElementById(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)},
    createElement:node,head:{append(script){pendingScript=script}}
  });
  const track='https://open.spotify.com/track/1234567890123456789012';
  const album='https://open.spotify.com/album/9876543210987654321098';
  const playing={playing:true,position:0,elapsed:0,received:performance.now(),trackIndex:0};
  const paused={...playing,playing:false};
  const hostSession={room:'first-room',playMusic:(...args)=>sent.push(args)};
  const hostNodes=nodes,host=createMusicPlayer(()=>hostSession,()=>{});
  const hostMount=nodes.get('music-player');
  const click=(id)=>nodes.get(id).onclick();
  const mute=(id,on)=>{const input=nodes.get(id);input.checked=on;input.onchange()};
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  // Even a basic iframe without a functioning SDK is removed on local mute.
  host.show(track,playing);pendingScript.onerror();await settle();
  assert.equal(hostMount.children[0].src,'https://open.spotify.com/embed/track/1234567890123456789012');
  assert.equal(nodes.get('music-mute-label').textContent,'Mute Spotify for me');
  mute('music-mute',true);assert.equal(hostMount.children.length,0);
  host.show(track,playing);assert.equal(hostMount.children.length,0);
  assert.equal(nodes.get('local-music-mute').checked,true);
  // Mute before the API resolves: nothing may be mounted after that choice.
  mute('local-music-mute',false);mute('music-mute',true);
  window.onSpotifyIframeApiReady({createController(slot,options,done){pendingControllers.push({options,done})}});
  await settle();assert.equal(pendingControllers.length,0);
  // Handoff from an already-muted room player preserves that mute on return.
  click('local-spotify-open');assert.equal(nodes.get('spotify-return').hidden,false);
  assert.equal(nodes.get('music-mute-row').hidden,true);
  click('spotify-return');assert.equal(nodes.get('music-mute').checked,true);
  assert.equal(hostMount.children.length,0);
  mute('music-mute',false);await settle();
  assert.equal(pendingControllers.length,1);assert.equal(hostMount.children.length,1);
  // The room panel's Open link follows the same path as the main music mix.
  click('music-open');assert.equal(hostMount.children.length,0);
  const makeController=()=>({resumed:0,paused:0,destroyed:0,events:{},pause(){this.paused++},
    resume(){this.resumed++},destroy(){this.destroyed++},addListener(name,callback){this.events[name]=callback}});
  const late=makeController();
  pendingControllers.shift().done(late);assert.equal(late.destroyed,1);assert.equal(late.resumed,0);
  host.show(track,paused);host.show(album,playing);await settle();
  assert.equal(hostMount.children.length,0);assert.equal(pendingControllers.length,0);
  assert.equal(nodes.get('local-spotify-open').href,album);
  assert.equal(nodes.get('local-spotify-return').hidden,false);
  const guestNodes=new Map();nodes=guestNodes;
  const guest=createMusicPlayer(()=>({room:'first-room',playMusic:(...args)=>sent.push(args)}),()=>{});
  guest.show(album,playing);await settle();
  const liveGuest=makeController();
  pendingControllers.shift().done(liveGuest);liveGuest.events.ready();
  assert.equal(liveGuest.resumed,1);assert.equal(nodes.get('spotify-return').hidden,true);
  nodes=hostNodes;host.show(album,paused);click('local-spotify-return');await settle();
  assert.equal(hostMount.children.length,0);assert.equal(pendingControllers.length,0);
  host.show(album,playing);await settle();
  const liveHost=makeController();
  pendingControllers.shift().done(liveHost);liveHost.events.ready();
  assert.equal(liveHost.resumed,1);assert.equal(liveGuest.paused,0);
  mute('local-music-mute',true);
  assert.equal(liveHost.paused,1);assert.equal(liveHost.destroyed,1);assert.equal(liveGuest.destroyed,0);
  liveHost.events.ready();assert.equal(liveHost.resumed,1);
  mute('music-mute',false);await settle();click('spotify-open');
  host.reset();hostSession.room='second-room';host.show(track,paused);
  assert.equal(nodes.get('spotify-return').hidden,true);assert.equal(nodes.get('music-mute-row').hidden,false);
  assert.equal(nodes.get('music-mute').checked,false);assert.deepEqual(sent,[]);
});

test('the shared music menu and personal settings each expose local volume',()=>{
  const sidebar=shell.slice(shell.indexOf('<details id="music-panel"')).split('</details>')[0];
  assert.match(sidebar,/<input id="music-volume" type="range"/);
  assert.match(sidebar,/<input id="music-mute" type="checkbox"/);
  assert.equal((shell.match(/id="music-volume"/g)||[]).length,1);
  const personal=shell.slice(shell.indexOf('<details id="local-settings"')).split('</details>')[0];
  assert.match(personal,/<input id="local-music-volume" type="range"/);
});

test('direct music links retain playback parameters and reject private or non-audio targets',()=>{
  assert.equal(parseMusicLink('https://audio.example.com/music/tune.m4a?version=4#chapter').url,'https://audio.example.com/music/tune.m4a?version=4');
  for(const value of ['https://localhost/foo.mp3','https://10.1.2.3/a.wav','https://[::1]/a.mp3','https://audio.local/a.mp3','https://bad.example.com/data.html','https://bad.example.com:444/file.mp3','http://radio.example.com/a.mp3','https://open.spotify.com/foo.mp3']){
    assert.equal(parseMusicLink(value),null,value);
  }
});
