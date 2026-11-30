import assert from 'node:assert/strict';
import {test} from 'node:test';
import {handleMusicArtwork} from '../core/music-artwork.mjs';
import {musicArtwork} from '../public/client/music-artwork.js';
import {parseMusicLink} from '../public/client/music-link.js';

const request=url=>new Request('https://parlor.example/api/music-artwork?url='+encodeURIComponent(url));

test('artwork endpoint serves a Spotify thumbnail and accepts only provider-owned image URLs',async()=>{
  const link='https://open.spotify.com/track/1234567890123456789012';
  const calls=[];
  const ok=await handleMusicArtwork(request(link),async(url,options)=>{
    calls.push(url);
    assert.equal(options.redirect,'error');
    if(calls.length===1)return Response.json({thumbnail_url:'https://i.scdn.co/image/sleeve'});
    return new Response('cover',{headers:{'Content-Type':'image/jpeg'}});
  });
  assert.equal(ok.status,200);assert.equal(await ok.text(),'cover');assert.equal(calls.length,2);
  assert.equal(new URL(calls[0]).searchParams.get('url'),link);
  let count=0;
  const bad=await handleMusicArtwork(request(link),async()=>{
    count++;return Response.json({thumbnail_url:'https://other.example/picture.png'});
  });
  assert.equal(bad.status,404);assert.equal(count,1);
  const station=await handleMusicArtwork(request('https://station.example.com/live'),()=>assert.fail('station contacted'));
  assert.equal(station.status,400);
});

test('Apple track lookup respects the storefront and individual track on an album link',async()=>{
  const calls=[];
  const response=await handleMusicArtwork(request('https://music.apple.com/gb/album/title/312?i=461'),async url=>{
    calls.push(url);
    return calls.length===1?Response.json({results:[{artworkUrl100:'https://is1-ssl.mzstatic.com/sleeve.jpg'}]})
      :new Response('apple',{headers:{'Content-Type':'image/jpeg'}});
  });
  assert.equal(new URL(calls[0]).searchParams.get('id'),'461');
  assert.equal(new URL(calls[0]).searchParams.get('country'),'gb');
  assert.equal(await response.text(),'apple');
});

test('a late thumbnail cannot replace a newer selection and missing art keeps standby',async t=>{
  const events=[],loads=[];
  const ctx={fillRect(){},drawImage(...args){this.args=args}};
  const document=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>ctx})}});
  t.after(()=>document?Object.defineProperty(globalThis,'document',document):delete globalThis.document);
  const show=musicArtwork(canvas=>events.push(canvas),(src,signal)=>new Promise((resolve,reject)=>loads.push({src,signal,resolve,reject})));
  const first=show(parseMusicLink('https://youtu.be/abcdefghijk'));
  const next=show(parseMusicLink('https://open.spotify.com/album/1234567890123456789012'));
  assert.equal(loads[0].signal.aborted,true);
  const square={naturalWidth:300,naturalHeight:300};
  loads[1].resolve(square);await next;
  assert.equal(events.at(-1).frameVersion,1);
  assert.deepEqual(ctx.args,[square,140,0,360,360]);
  const count=events.length;
  loads[0].resolve({naturalWidth:320,naturalHeight:180});await first;
  assert.equal(events.length,count);
  await show(null);
  assert.equal(events.at(-1),null);
});

test('station cover discovery waits for the listener and resolves the advertised header',async t=>{
  const previous=globalThis.fetch;const calls=[],loads=[];
  globalThis.fetch=async(url,options)=>{
    calls.push([url,options]);return new Response(null,{headers:{'icy-logo':'/cover.png'}});
  };
  t.after(()=>{globalThis.fetch=previous});
  const station=parseMusicLink('https://station.example.com/live');
  const show=musicArtwork(()=>{},async source=>{loads.push(source);throw Error('Test image unavailable')});
  await show(station);
  assert.equal(calls.length,0);
  await show(station,{directAllowed:true});
  assert.equal(calls[0][1].method,'HEAD');assert.deepEqual(loads,['https://station.example.com/cover.png']);
});

test('room audio embedded covers are scoped to the active file and common ID3 and MP4 tags',async()=>{
  const {embeddedCover}=await import('../core/embedded-cover.mjs');
  const {handleRoomAudio}=await import('../core/room-audio.mjs');
  const image=Buffer.from([255,216,255,225,0,16,74,70,73,70,255,217]);
  const payload=Buffer.concat([Buffer.from('\0image/jpeg\0\x03\0','latin1'),image]);
  const frame=Buffer.alloc(10);frame.write('APIC');frame.writeUInt32BE(payload.length,4);
  const id3=Buffer.from([73,68,51,3,0,0,0,0,0,frame.length+payload.length]);
  const mp3=Buffer.concat([id3,frame,payload]);
  function atom(name,data){
    const header=Buffer.alloc(8);header.writeUInt32BE(data.length+8);header.write(name,4);
    return Buffer.concat([header,data]);
  }
  const data=atom('data',Buffer.concat([Buffer.alloc(8),image]));
  const m4a=atom('moov',atom('udta',atom('meta',Buffer.concat([Buffer.alloc(4),atom('ilst',atom('covr',data))]))));
  assert.deepEqual(embeddedCover(m4a,'m4a'),{type:'image/jpeg',bytes:image});
  assert.deepEqual(embeddedCover(mp3,'mp3'),{type:'image/jpeg',bytes:image});
  assert.equal(embeddedCover(mp3.subarray(0,32),'mp3'),null);
  const url='https://parlor.example/api/music-files/abc/'+'a'.repeat(32)+'.mp3?artwork=1';
  let active=true;
  const db={prepare:()=>({bind:()=>({first:()=>active?{bytes:mp3.length}:null})})};
  const bucket={get:async()=>({body:mp3})};
  const cover=await handleRoomAudio(new Request(url),db,bucket);
  assert.equal(cover.headers.get('content-type'),'image/jpeg');
  assert.deepEqual(Buffer.from(await cover.arrayBuffer()),image);
  active=false;
  assert.equal((await handleRoomAudio(new Request(url),db,bucket)).status,404);
});
