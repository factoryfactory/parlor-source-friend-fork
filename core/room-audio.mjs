import {embeddedCover} from './embedded-cover.mjs';
import {roomAudioLink,maxRoomAudioBytes} from '../public/client/music-link.js';

const audioMimes={mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav'};
const audioStageTTL=10*60*1000;
const musicStateColumns='music,music_revision AS musicRevision,music_playing AS playing,music_position AS position,music_index AS trackIndex,music_updated AS updated';
const audioObjectKey=url=>'room-audio/'+url.slice('/api/music-files/'.length);
const audioFail=(error,status)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}});

function audioType(buffer){
  if(buffer.length<12)return null;
  const view=new DataView(buffer.buffer,buffer.byteOffset,buffer.byteLength);
  const tag=(i)=>String.fromCharCode(...buffer.subarray(i,i+4));
  if(tag(0)==='RIFF'&&tag(8)==='WAVE'){
    const limit=view.getUint32(4,true)+8;
    if(limit>buffer.length)return null;
    let format=false,data=false;
    for(let i=12;i+8<=limit;){
      const bytes=view.getUint32(i+4,true),end=i+8+bytes;
      if(end>limit)return null;
      if(tag(i)==='fmt '&&bytes>=16)format=[1,3,0xfffe].includes(view.getUint16(i+8,true));
      if(tag(i)==='data'&&bytes>0)data=true;
      i=end+(bytes%2);
    }
    return format&&data?'wav':null;
  }
  if(tag(4)==='ftyp'){
    let audio=false,video=false,media=false;
    function boxes(start,limit,layer){
      for(let i=start;i+8<=limit;){
        let n=view.getUint32(i),header=8;
        if(n===1){if(i+16>limit||view.getUint32(i+8)!==0)return false;n=view.getUint32(i+12);header=16}
        if(n===0)n=limit-i;
        if(n<header||n>limit-i)return false;
        const name=tag(i+4),body=i+header,end=i+n;
        if(layer===0&&name==='mdat'&&end>body)media=true;
        if(name===['moov','trak','mdia'][layer]&&!boxes(body,end,layer+1))return false;
        if(layer===3&&name==='hdlr'&&body+12<=end){audio||=tag(body+8)==='soun';video||=tag(body+8)==='vide'}
        i=end;
      }
      return true;
    }
    return boxes(0,buffer.length,0)&&audio&&!video&&media?'m4a':null;
  }
  let i=0;
  if(buffer[0]===73&&buffer[1]===68&&buffer[2]===51){
    if(![2,3,4].includes(buffer[3])||buffer.subarray(6,10).some(b=>b>127))return null;
    i=10+buffer.subarray(6,10).reduce((n,b)=>n*128+b,0);
    if(buffer[3]===4&&(buffer[5]&16))i+=10;
  }
  if(i+4>buffer.length)return null;
  const [sync,b,c]=buffer.subarray(i,i+3);
  if(sync===255&&(b&0xe0)===0xe0&&(b&6)===2&&(b&24)!==8&&(c>>4)>0&&(c>>4)<15&&(c&12)!==12)return 'mp3';
  return null;
}

// Replaced files are never selectable again. A live seat's current music URL
// is the capability used by media elements, including their byte-range reads.
export async function cleanRoomAudio(db,bucket){
  if(!bucket?.delete)return;
  const now=Date.now();
  const stale=await db.prepare('SELECT url FROM room_audio f WHERE (pending=0 OR started<?) AND NOT EXISTS (SELECT 1 FROM seats s WHERE s.room=f.room AND s.music=f.url AND s.seen>=?) ORDER BY started LIMIT 12').bind(now-audioStageTTL,now-120000).all();
  await Promise.all(stale.results.map(async ({url})=>{
    await bucket.delete(audioObjectKey(url));
    await db.prepare('DELETE FROM room_audio WHERE url=?').bind(url).run();
  }));
}
export async function tidyRoomAudio(db,bucket){
  // Storage cleanup gets another opportunity on room joins, leaves and source changes.
  try{await cleanRoomAudio(db,bucket)}catch{}
}

function audioRange(value,size){
  if(!value)return {start:0,end:size-1};
  const match=value.match(/^bytes=(\d*)-(\d*)$/);
  if(!match||(!match[1]&&!match[2]))return null;
  const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
  const end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
  return Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>=start&&start<size?{start,end}:null;
}

export async function handleRoomAudio(request,db,bucket){
  const url=new URL(request.url),file=roomAudioLink(url.pathname);
  const otherOrigin=request.headers.get('origin');
  if((otherOrigin&&otherOrigin!==url.origin)||request.headers.get('sec-fetch-site')==='cross-site')return audioFail('Open this file in its room.',403);
  if(!bucket)return audioFail('Room file storage is unavailable.',503);
  if(file&&['GET','HEAD'].includes(request.method)){
    const row=await db.prepare('SELECT bytes FROM room_audio WHERE url=? AND room=? AND pending=0 AND EXISTS(SELECT 1 FROM seats WHERE room=? AND music=? AND seen>=?)').bind(file.url,file.room,file.room,file.url,Date.now()-120000).first();
    if(!row)return audioFail('This room audio file is no longer available.',404);
    if(url.searchParams.get('artwork')==='1'){
      const fileObject=await bucket.get(audioObjectKey(file.url));
      const cover=fileObject && embeddedCover(new Uint8Array(await new Response(fileObject.body).arrayBuffer()),file.extension);
      if(!cover)return audioFail('This file has no embedded cover image.',404);
      const headers={'Content-Type':cover.type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
        'Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"};
      return new Response(request.method==='HEAD'?null:cover.bytes,{headers});
    }
    const rangeHeader=request.headers.get('range'),slice=audioRange(rangeHeader,row.bytes);
    const headers={'Content-Type':audioMimes[file.extension],'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; sandbox",'Content-Disposition':'inline; filename="room-audio.'+file.extension+'"'};
    if(!slice)return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+row.bytes}});
    const length=slice.end-slice.start+1;headers['Content-Length']=String(length);
    if(rangeHeader)headers['Content-Range']='bytes '+slice.start+'-'+slice.end+'/'+row.bytes;
    const status=rangeHeader?206:200;
    if(request.method==='HEAD')return new Response(null,{status,headers});
    const object=await bucket.get(audioObjectKey(file.url),rangeHeader?{range:{offset:slice.start,length}}:undefined);
    return object?new Response(object.body,{status,headers}):audioFail('Audio file unavailable.',404);
  }
  const match=url.pathname.match(/^\/api\/music-files\/([a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9]))$/);
  if(!match||request.method!=='POST')return audioFail('Audio file unavailable.',404);
  const room=match[1],ticket=request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if(!ticket)return audioFail('Join the room before adding music.',403);
  const rawRev=request.headers.get('x-music-revision'),rev=Number(rawRev);
  if(!rawRev||!Number.isSafeInteger(rev)||rev<0)return audioFail('Refresh the room music before uploading.',400);
  const size=Number(request.headers.get('x-audio-size')||request.headers.get('content-length'));
  if(!Number.isSafeInteger(size)||size<12)return audioFail('Select an MP3, M4A or WAV file.',400);
  if(size>maxRoomAudioBytes)return audioFail('The maximum audio file size is 16 MB.',413);
  const initial=await db.prepare('SELECT music_revision AS rev,member FROM seats WHERE room=? AND ticket=? AND seen>=?').bind(room,ticket,Date.now()-120000).first();
  if(!initial)return audioFail('Join the room before adding music.',403);
  if(initial.rev!==rev)return audioFail('The room music just changed. Choose the file again to replace it.',409);
  const data=new Uint8Array(size);
  let offset=0;
  for await(const chunk of request.body||[]){
    if(offset+chunk.length>size)return audioFail('Audio upload exceeds its declared size.',413);
    data.set(chunk,offset);offset+=chunk.length;
  }
  if(offset!==size)return audioFail('The upload was incomplete.',400);
  const extension=audioType(data);
  if(!extension)return audioFail('Choose a playable MP3, audio-only M4A or WAV file.',415);
  const resource='/api/music-files/'+room+'/'+crypto.randomUUID().replaceAll('-','')+'.'+extension;
  const key=audioObjectKey(resource),now=Date.now();
  const stage=await db.prepare('INSERT INTO room_audio(url,room,bytes,started) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM room_audio WHERE room=? AND pending=1 AND started>=?)').bind(resource,room,size,now,room,now-audioStageTTL).run();
  if(!stage.meta.changes)return audioFail('Another music file is being added. Try again shortly.',409);
  try{
    await bucket.put(key,data,{httpMetadata:{contentType:audioMimes[extension]}});
    const stmt=(sql,...args)=>db.prepare(sql).bind(...args);
    const result=await db.batch([
      stmt('UPDATE seats SET music=?,music_playing=0,music_position=0,music_index=0,music_updated=0,music_revision=music_revision+1 WHERE room=? AND music_revision=? AND EXISTS(SELECT 1 FROM seats WHERE room=? AND ticket=? AND member=? AND seen>=?) AND EXISTS(SELECT 1 FROM room_audio WHERE url=? AND started>=?)',resource,room,rev,room,ticket,initial.member,Date.now()-120000,resource,Date.now()-audioStageTTL),
      stmt('UPDATE room_audio SET pending=0 WHERE url=?',resource),
      stmt('SELECT '+musicStateColumns+' FROM seats WHERE room=? AND ticket=? AND member=? AND seen>=?',room,ticket,initial.member,Date.now()-120000)
    ]);
    await tidyRoomAudio(db,bucket);
    const state=result[2].results[0];
    if(state?.music!==resource)return audioFail('The room or its music changed during the upload. Choose the file again.',409);
    return Response.json({...state,serverTime:Date.now()},{headers:{'Cache-Control':'no-store'}});
  }catch(error){
    await db.prepare('UPDATE room_audio SET pending=0 WHERE url=?').bind(resource).run();
    await tidyRoomAudio(db,bucket);
    throw error;
  }
}
