// Bake both authored scenes into a small indexed mesh for the Canvas2D renderer.
// Run with the optional @napi-rs/canvas dependency used by sunroom-posters.mjs.
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import * as T from '../public/vendor/three.module.min.js';
import {furnish} from '../public/client/interior.js';
import {readRoom} from '../public/client/model-room.js';
import {createPanoramas} from '../public/client/panorama.js';
const {createCanvas}=createRequire(import.meta.url)('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};
const root=new URL('../public/art/walk/',import.meta.url);
await mkdir(root,{recursive:true});
const bytes=await readFile(new URL('../public/models/champagne.glb',import.meta.url));
const living=await readRoom(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const sunroom=furnish(new T.Group());
for(const [name,room] of [['sunroom',sunroom],['living',living]]){
  createPanoramas(room.group,()=>new T.Texture());
  room.group.updateMatrixWorld(true);
  const textureSlots=new Map(),textures=[],positions=[],uvs=[],indices=[],day=[],night=[],slots=[],vertexLookup=new Map(),panes=[];
  const tmp=new T.Vector3(),normal=new T.Vector3(),l=new T.Vector3(),p=new T.Vector3();
  const daySun=new T.Vector3(-.35,.83,.55).normalize();
  const lights=room.lights||[[-2.73,1.49,-1.61],[1.3,2.55,-1.8]];
  const clamps=v=>Math.min(255,Math.max(0,Math.round(v)));
  const pack=(r,g,b)=> (clamps(r)|(clamps(g)<<8)|(clamps(b)<<16)|0xff000000)>>>0;
  const shade=(m,n,point,vert,dim)=>{
    const color=m.color.clone().multiply(vert).convertLinearToSRGB();
    const emissive=m.emissive?.clone().convertLinearToSRGB()||new T.Color(0);
    const key=Math.max(0,n.dot(daySun)),hemi=(n.y+1)/2;
    let f=dim ? .23+.09*hemi+.08*key : .62+.22*hemi+.24*key;
    let lamp=0;
    if(dim)for(const coords of lights){
      l.fromArray(coords).sub(point);const dist2=l.lengthSq();
      const dot=Math.max(0,n.dot(l.normalize()));
      lamp+=(.19+.64*dot)/(1+dist2*.3);
    }
    if(m.isMeshBasicMaterial){f=dim ? .72 : 1;lamp=0}
    if(m.name==='LampGlow' || emissive.r>.5 && emissive.g>.1)lamp+=dim ? .28 : .035;
    return pack(255*color.r*(f+lamp),255*color.g*(f+lamp*.72),255*color.b*(f+(dim ? .08 : 0)+lamp*.47));
  };
  let screen;
  const tvGeo=room.tv.geometry;tvGeo.computeBoundingBox();
  const t=tvGeo.boundingBox,z=t.max.z+.002;
  screen=[[t.min.x,t.max.y,z],[t.max.x,t.max.y,z],[t.min.x,t.min.y,z],[t.max.x,t.min.y,z]].map(v=>tmp.fromArray(v).applyMatrix4(room.tv.matrixWorld).toArray());
  const deckMeshes=new Set();
  room.turntable?.traverse(o=>deckMeshes.add(o));
  room.group.traverseVisible(o=>{
    if(!o.isMesh||!o.material?.visible)return;
    const g=o.geometry,m=o.material;
    if(o.name.startsWith('Panorama ')){
      if(o.name==='Panorama sky'){
        g.computeBoundingBox();const b=g.boundingBox;
        panes.push([[b.min.x,b.max.y,0],[b.max.x,b.max.y,0],[b.min.x,b.min.y,0]].map(q=>tmp.fromArray(q).applyMatrix4(o.matrixWorld).toArray()));
      }
      return;
    }
    const pos=g.attributes.position,uv=g.attributes.uv,nrm=g.attributes.normal,vc=g.attributes.color;
    const nm=new T.Matrix3().getNormalMatrix(o.matrixWorld);
    let tex=0;
    if(m.map?.image){
      if(!textureSlots.has(m.map)){textures.push(m.map.image);textureSlots.set(m.map,textures.length)}
      tex=textureSlots.get(m.map);
    }
    const local=new Uint32Array(pos.count),groups=new Map(),rep=[];
    // Cluster redundant bevel points per source mesh. Thin boards, blinds and
    // art retain separate faces; topological seams keep their texture UVs.
    for(let j=0;j<pos.count;j++){
      tmp.fromBufferAttribute(pos,j).applyMatrix4(o.matrixWorld);
      normal.fromBufferAttribute(nrm,j).applyMatrix3(nm).normalize();
      const u=tex?uv?.getX(j)||0:0,v=tex?uv?.getY(j)||0:0;
      const ix=Math.round(tmp.x*38),iy=Math.round(tmp.y*38),iz=Math.round(tmp.z*38);
      const tag=[ix,iy,iz,Math.round(normal.x*1.4),Math.round(normal.y*1.4),Math.round(normal.z*1.4),Math.round(u*1024),Math.round(v*1024)].join('/');
      let k=groups.get(tag);
      if(k===undefined){
        k=rep.length;groups.set(tag,k);
        const q=[Math.round(tmp.x*4096),Math.round(tmp.y*4096),Math.round(tmp.z*4096)],quv=[Math.round(u*4096),Math.round(v*4096)];
        const key=q.join(',')+';'+quv.join(',');
        let id=vertexLookup.get(key);
        if(id===undefined){id=positions.length/3;vertexLookup.set(key,id);positions.push(...q);uvs.push(...quv)}
        rep.push(id);
      }
      local[j]=rep[k];
    }
    const n=g.index?.count||pos.count;
    for(let j=0;j<n;j+=3){
      const a=g.index?.getX(j)??j,b=g.index?.getX(j+1)??j+1,c=g.index?.getX(j+2)??j+2;
      const A=local[a],B=local[b],C=local[c];
      if(A===B||A===C||B===C)continue;
      p.set(0,0,0);normal.set(0,0,0);const color=new T.Color(0,0,0);
      for(const i of [a,b,c]){
        p.add(tmp.fromBufferAttribute(pos,i));
        normal.add(tmp.fromBufferAttribute(nrm,i));
        if(vc){color.r+=vc.getX(i)/3;color.g+=vc.getY(i)/3;color.b+=vc.getZ(i)/3}
      }
      if(!vc)color.setRGB(1,1,1);
      p.multiplyScalar(1/3).applyMatrix4(o.matrixWorld);normal.applyMatrix3(nm).normalize();
      indices.push(A,B,C);day.push(shade(m,normal,p,color,false));night.push(shade(m,normal,p,color,true));slots.push(tex|(deckMeshes.has(o)?128:0));
    }
  });
  const n=positions.length/3,f=indices.length/3;
  if(n>65535)throw Error('Walk mesh exceeds 16-bit index format');
  const chunks=[],add=a=>{chunks.push(Buffer.from(a.buffer,a.byteOffset,a.byteLength));const pad=(4-a.byteLength%4)%4;if(pad)chunks.push(Buffer.alloc(pad))};
  add(new Uint32Array([0x31574c50,n,f]));add(new Int16Array(positions));add(new Int16Array(uvs));add(new Uint16Array(indices));add(new Uint32Array(day));add(new Uint32Array(night));add(new Uint8Array(slots));
  await writeFile(new URL(name+'.bin',root),Buffer.concat(chunks));
  if(textures.length){
    const sheet=createCanvas(256,256*textures.length),ctx=sheet.getContext('2d');
    textures.forEach((image,i)=>ctx.drawImage(image,0,i*256,256,256));
    await writeFile(new URL(name+'-maps.webp',root),await sheet.encode('webp',88));
  }
  await writeFile(new URL(name+'.json',root),JSON.stringify({screen,panes,maps:textures.length}));
  console.log(name,n,'vertices',f,'triangles',textures.length,'material maps');
}
