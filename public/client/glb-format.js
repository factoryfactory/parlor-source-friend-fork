export const maxBytes=16*1024*1024;
export function inspectGLB(bytes){
  if(bytes.byteLength>maxBytes||bytes.byteLength<24)throw Error('Choose a GLB file under 16 MB.');
  const v=new DataView(bytes),length=v.getUint32(12,true);
  if(v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==bytes.byteLength||v.getUint32(16,true)!==0x4e4f534a||length>bytes.byteLength-20||length>4194304)throw Error('Choose a valid glTF 2.0 binary file.');
  const j=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,length)));
  if(!j.meshes?.length||!j.scenes?.length||j.asset?.version!=='2.0')throw Error('The file needs a 3D scene.');
  if(j.images?.some(i=>i.uri)||j.buffers?.some(b=>b.uri))throw Error('Embed all textures and mesh data in the GLB.');
  if(j.nodes?.length>10000||j.accessors?.some(a=>a.count>1500000))throw Error('Simplify the room before uploading.');
  return j;
}
