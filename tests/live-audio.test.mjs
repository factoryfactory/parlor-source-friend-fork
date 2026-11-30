import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseMusicLink} from '../public/client/music-link.js';
import {directAudio} from '../public/client/direct-audio.js';

test('only conventional public HTTPS stream endpoints enter the direct audio player',()=>{
  for(const path of ['/stream','/listen/','/radio/ambient','/channels/live',
    '/station-128-mp3','/station_aac_64k','/stream?quality=high#player']){
    const input='https://station.example.com'+path;
    const stream=parseMusicLink(input);
    assert.equal(stream?.directStream,true,input);
    assert.equal(stream.service,'Audio file');
    assert.equal(stream.host,'station.example.com');
    assert.equal(stream.url,input.split('#')[0]);
  }
  for(const input of ['https://station.example.com/','https://station.example.com/about',
    'https://station.example.com/listen/index.html','https://station.example.com/playlist.m3u',
    'http://station.example.com/stream','https://station.example.com:8123/live',
    'https://user:pass@station.example.com/stream','https://192.168.1.10/stream',
    'https://[::1]/stream','https://radio.local/stream','https://stereo.home.arpa/stream',
    'https://embed.spotify.com/live','https://open.spotify.com/live','https://music.apple.com/radio',
    'https://www.youtube.com/stream','https://youtube-nocookie.com/listen']){
    assert.equal(parseMusicLink(input),null,input);
  }
  assert.equal(parseMusicLink('https://audio.example.com/piano.mp3').directStream,false);
});

test('each listener can attenuate live audio and rejoin the live edge after a pause or interruption',async t=>{
  const media=[],gains=[];
  class Context {
    state='running';
    createMediaElementSource(){return {connect(){},disconnect(){}}}
    createGain(){
      const gain={gain:{value:1},connect(){},disconnect(){}};
      gains.push(gain);return gain;
    }
  }
  function mockGlobal(key,value){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>previous?Object.defineProperty(globalThis,key,previous):delete globalThis[key]);
  }
  mockGlobal('window',{AudioContext:Context});
  mockGlobal('document',{createElement(){
    const audio={currentTime:120,readyState:1,duration:Infinity,paused:true,
      play:async function(){this.paused=false},pause(){this.paused=true},
      get volume(){return 1},set volume(_) {},removeAttribute(name){delete this[name]},load(){}};
    media.push(audio);return audio;
  }});
  const item=parseMusicLink('https://station.example.com/live');
  let interrupted=0;
  const events={blocked(){},playing(){},metadata(){},ended(){assert.fail('a station disconnection must not stop room playback')},
    interrupted(){interrupted++},error(){assert.fail('unexpected file error')}};
  const mine=directAudio(item,events),theirs=directAudio(item,events);
  mine.level(17,false);theirs.level(81,false);
  assert.deepEqual(gains.map(g=>g.gain.value),[.17,.81]);
  mine.level(17,true);
  assert.deepEqual(gains.map(g=>g.gain.value),[0,.81]);
  mine.play();mine.seek(523);assert.equal(media[0].currentTime,120);
  mine.pause();assert.equal(media[0].src,undefined);
  mine.play();assert.equal(media[0].src,item.url);
  media[0].onended();assert.equal(interrupted,1);
  mine.play();
  assert.equal(mine.time,0);
  // Stations that end in .mp3 may reveal their live nature only in metadata.
  const legacy=directAudio(parseMusicLink('https://station.example.com/live.mp3'),events);
  media[2].onloadedmetadata();legacy.seek(900);assert.equal(media[2].currentTime,120);
  legacy.pause();assert.equal(media[2].src,undefined);
  mine.destroy();theirs.destroy();legacy.destroy();
  await Promise.resolve();
});
