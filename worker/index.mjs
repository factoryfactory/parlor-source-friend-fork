import {handleMusicArtwork} from '../core/music-artwork.mjs';
import {handleRoomAudio} from '../core/room-audio.mjs';
import {handleRoom} from '../core/rooms.mjs';
import {handleModel} from '../core/models.mjs';
import {assets} from './built-assets.mjs';
export default {async fetch(request,env){
  const path=new URL(request.url).pathname;
  if(path==='/api/release' && request.method==='GET')return Response.json({release},{headers:{'Cache-Control':'no-store'}});
  if(path==='/api/music-artwork')return handleMusicArtwork(request);
  if(path.startsWith('/api/music-files/'))return handleRoomAudio(request,env.DB,env.BUCKET);
  if(path==='/api/room')return handleRoom(request,env.DB,env);
  if(path==='/api/models'||path.startsWith('/api/models/'))return handleModel(request,env.BUCKET);
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
  const asset=Object.hasOwn(assets,path)?assets[path]:null;if(!asset)return new Response('Page not found',{status:404});
  const [type,data]=asset,headers={'Content-Type':type,'Cache-Control':path==='/'?'no-store':'private,max-age=0,must-revalidate','X-Content-Type-Options':'nosniff'};
  return new Response(request.method==='HEAD'?null:new Blob([Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip')),{headers});
}};
