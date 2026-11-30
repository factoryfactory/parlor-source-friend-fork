import {inspectGLB,maxBytes} from '../public/client/glb-format.js';
export async function handleModel(request,bucket){
  const url=new URL(request.url),path=url.pathname,fail=(error,status)=>Response.json({error},{status});
  if(path==='/api/models'&&request.method==='POST'){
    if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin)return fail('Invalid origin.',403);
    if(request.headers.get('content-type')!=='model/gltf-binary')return fail('GLB required.',415);
    if(Number(request.headers.get('content-length'))>maxBytes)return fail('16 MB limit.',413);
    const chunks=[];let size=0;for await(const chunk of request.body||[]){size+=chunk.byteLength;if(size>maxBytes)return fail('16 MB limit.',413);chunks.push(chunk)}
    const bytes=await new Blob(chunks).arrayBuffer();try{inspectGLB(bytes)}catch(e){return fail(e.message,400)}
    const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    await bucket.put('rooms/'+id,bytes);return Response.json({id});
  }
  const m=path.match(/^\/api\/models\/([a-f0-9]{64})$/);
  if(m&&request.method==='GET'){const obj=await bucket.get('rooms/'+m[1]);if(obj)return new Response(obj.body,{headers:{'Content-Type':'model/gltf-binary','Cache-Control':'private,max-age=86400','X-Content-Type-Options':'nosniff'}})}
  return fail('Room model unavailable.',404);
}
