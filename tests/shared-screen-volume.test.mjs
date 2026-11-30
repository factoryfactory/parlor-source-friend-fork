import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shell} from '../core/shell.mjs';
import {listeningMix,receivingScreenAudio} from '../public/client/guest-media.js';

test('the shared TV mixer is shown for an incoming, active presenter audio track',()=>{
  assert.match(shell, /id="shared-screen-mix"[^>]* hidden>/);
  const guest={seat:2,state:{screen:true,screenAudio:true},tracks:[]};
  assert.equal(receivingScreenAudio(guest,2),false);
  const track={readyState:'live',muted:true};
  guest.tracks[3]=track;
  assert.equal(receivingScreenAudio(guest,2),false);
  track.muted=false;
  assert.equal(receivingScreenAudio(guest,2),true);
  assert.equal(receivingScreenAudio(guest,1),false);
  guest.state.screenAudio=false;
  assert.equal(receivingScreenAudio(guest,2),false);
  guest.state.screenAudio=true;track.readyState='ended';
  assert.equal(receivingScreenAudio(guest,2),false);
  track.readyState='live';guest.state.screen=false;
  assert.equal(receivingScreenAudio(guest,2),false);
});

test('either shared screen mixer changes the same local audio output and both readouts',t=>{
  const nodes=new Map(),saved=new Map();
  for(const id of ['stream','tv-stream','voice']){
    for(const field of ['volume','level','mute'])nodes.set(id+'-'+field,{});
  }
  function install(name,value){
    const original=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>original?Object.defineProperty(globalThis,name,original):delete globalThis[name]);
  }
  install('document',{getElementById:id=>nodes.get(id)});
  install('window',{});
  install('localStorage',{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)});
  const screen=listeningMix('stream',undefined,'tv-stream'),voice=listeningMix('voice');
  const screenElement={},voiceElement={};
  const screenOut=screen.attach(screenElement),voiceOut=voice.attach(voiceElement);
  const remoteTrack={enabled:true};
  screenOut.update(remoteTrack,true);voiceOut.update({enabled:true},true);
  const primary=nodes.get('tv-stream-volume');
  primary.value='23';primary.oninput();
  assert.equal(nodes.get('stream-level').textContent,'23%');
  assert.equal(screenElement.volume,.23);
  const mute=nodes.get('stream-mute');
  mute.checked=true;mute.onchange();
  assert.equal(nodes.get('tv-stream-mute').checked,true);
  assert.equal(nodes.get('tv-stream-level').textContent,'Muted');
  assert.equal(screenElement.muted,true);
  assert.equal(primary.disabled,false);
  const detail=nodes.get('stream-volume');
  detail.value='42';detail.oninput();
  assert.equal(nodes.get('tv-stream-level').textContent,'42%');
  assert.equal(screenElement.volume,.42);
  assert.equal(screenElement.muted,false);
  assert.equal(voiceElement.volume,1);
  assert.equal(voiceElement.muted,false);
  assert.equal(remoteTrack.enabled,true);
  assert.equal(screen.attach({}).volume,42);
  assert.equal(saved.get('parlor-stream-volume'),'42');
});
