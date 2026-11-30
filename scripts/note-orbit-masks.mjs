// The orbit posters have no live depth buffer. Sample the original room mesh at
// each atlas angle in wall UV space, so notes can be posted anywhere on plaster
// and still disappear behind the television, lamps, foliage and other furniture.
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import * as T from '../public/vendor/three.module.min.js';
import {readRoom} from '../public/client/model-room.js';
import {furnish} from '../public/client/interior.js';
import {noteGeometry} from '../public/client/note-objects.js';
import {wallFace} from '../public/client/note-layout.js';
const {createCanvas}=createRequire(import.meta.url)('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};
const bytes=await readFile(new URL('../public/models/champagne.glb',import.meta.url));
const rooms={living:await readRoom(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)),sunroom:furnish(new T.Group())};
const width=896,height=736,scale=width/9.55,depth=new Float32Array(width*height);
const radius=Math.hypot(5.9,9.8),baseYaw=Math.atan2(5.9,9.8),tilt=Math.atan2(7.4-1.13,radius);
const st=Math.sin(tilt),ct=Math.cos(tilt);
const padSize=32,wallWidth=640,wallHeight=320;

// Lengths of alternating hidden/visible runs, starting with hidden. The walls
// have large open patches; a run-length mask keeps all forty poses compact.
function encode(bits,count){
  if(count===0||count===bits.length)return count===0?0:1;
  const bytes=[];
  function length(value){
    while(value>=128){bytes.push((value&127)|128);value>>>=7}
    bytes.push(value);
  }
  let state=0,run=0;
  for(const bit of bits){
    if(bit!==state){length(run);run=0;state=bit}
    run++;
  }
  length(run);
  return Buffer.from(bytes).toString('base64');
}
function raster(a,b,c){
  const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  if(Math.abs(area)<.01)return;
  const minX=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0])-.5)),maxX=Math.min(width-1,Math.floor(Math.max(a[0],b[0],c[0])-.5));
  const minY=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1])-.5)),maxY=Math.min(height-1,Math.floor(Math.max(a[1],b[1],c[1])-.5));
  const bx=(c[1]-a[1])/area,by=(a[0]-c[0])/area,cx=(a[1]-b[1])/area,cy=(b[0]-a[0])/area;
  for(let y=minY;y<=maxY;y++){
    let v=bx*(minX+.5-a[0])+by*(y+.5-a[1]),w=cx*(minX+.5-a[0])+cy*(y+.5-a[1]);
    for(let x=minX;x<=maxX;x++,v+=bx,w+=cx){
      if(v<0||w<0||v+w>1)continue;
      const z=a[2]+v*(b[2]-a[2])+w*(c[2]-a[2]),i=y*width+x;
      if(z>depth[i])depth[i]=z;
    }
  }
}
for(const [id,room] of Object.entries(rooms)){
  const meshes=[],surfaces=noteGeometry(id),frames=[];
  room.group.updateMatrixWorld(true);
  const vec=new T.Vector3();
  room.group.traverseVisible(o=>{
    if(!o.isMesh||!o.material?.visible||o.material.opacity<.3)return;
    let wall;
    for(let node=o;node;node=node.parent)if(node.userData.parlorWall)wall=node.userData.parlorWall;
    const geo=o.geometry,verts=Array.from({length:geo.attributes.position.count},(_,i)=>vec.fromBufferAttribute(geo.attributes.position,i).applyMatrix4(o.matrixWorld).toArray());
    meshes.push({wall,verts,idx:geo.index?.array});
  });
  for(let frame=0;frame<40;frame++){
    depth.fill(-Infinity);
    const yaw=baseYaw+frame*2*Math.PI/40,sy=Math.sin(yaw),cy=Math.cos(yaw);
    function project([x,y,z]){
      const dz=x*sy+z*cy;
      return [width/2+scale*(x*cy-z*sy),height/2+scale*(dz*st-(y-1.13)*ct),dz*ct+(y-1.13)*st];
    }
    for(const {wall,verts,idx} of meshes){
      if((wall==='back'&&radius*cy< -2.7)||(wall==='left'&&radius*sy< -3.25))continue;
      const p=verts.map(project),len=idx?.length||p.length;
      for(let i=0;i<len;i+=3)raster(p[idx?idx[i]:i],p[idx?idx[i+1]:i+1],p[idx?idx[i+2]:i+2]);
    }
    function sampleSurface(points,w,h){
      const [a,b,c]=points.map(project);
      const du=b.map((x,i)=>x-a[i]),dv=c.map((x,i)=>x-a[i]),det=du[0]*dv[1]-du[1]*dv[0];
      if(det<=.05)return 0;
      const dzdx=(du[2]*dv[1]-dv[2]*du[1])/det,dzdy=(du[0]*dv[2]-dv[0]*du[2])/det;
      const bits=new Uint8Array(w*h);let count=0;
      for(let v=0;v<h;v++)for(let u=0;u<w;u++){
        const s=(u+.5)/w,t=(v+.5)/h,x=a[0]+du[0]*s+dv[0]*t,y=a[1]+du[1]*s+dv[1]*t;
        const ix=Math.floor(x),iy=Math.floor(y);
        if(ix<0||iy<0||ix>=width||iy>=height)continue;
        const z=a[2]+du[2]*s+dv[2]*t+dzdx*(ix+.5-x)+dzdy*(iy+.5-y);
        if(z+.003>=depth[iy*width+ix]){bits[v*w+u]=1;count++}
      }
      return encode(bits,count);
    }
    const walls={};
    for(const wall of ['back','left']){
      const hidden=wall==='back'?radius*cy< -2.7:radius*sy< -3.25;
      walls[wall]=hidden?0:sampleSurface(wallFace(id,wall),wallWidth,wallHeight);
    }
    frames.push({pad:surfaces.map(({points})=>sampleSurface(points,padSize,padSize)),walls});
  }
  await writeFile(new URL('../public/art/orbit/'+id+'-paper.json',import.meta.url),JSON.stringify({padSize,wallWidth,wallHeight,frames}));
  console.log(id,frames.length,'frames',surfaces.length,'surfaces');
}
