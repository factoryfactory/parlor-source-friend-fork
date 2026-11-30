import {noteRooms,wallFace,validNotePoint} from './note-layout.js';
import {noteSurfaces,noteArt} from './note-objects.js';

const masks=new Map();
function loadMasks(id){
  if(!masks.has(id))masks.set(id,fetch('/art/orbit/'+id+'-paper.json').then(r=>{
    if(!r.ok)throw Error('Note masks unavailable');return r.json();
  }).catch(e=>{masks.delete(id);throw e}));
  return masks.get(id);
}
function decode(raw,width,height){
  if(typeof raw==='number')return raw;
  const bytes=atob(raw),pixels=new Uint8Array(width*height);
  let start=0,state=0,i=0;
  while(i<bytes.length){
    let length=0,shift=0,byte;
    do{byte=bytes.charCodeAt(i++);length+=(byte&127)*2**shift;shift+=7}while(byte&128);
    if(state)pixels.fill(1,start,start+length);
    start+=length;state^=1;
  }
  return {width,height,pixels};
}
function covers(mask,u,t){
  if(u<0||u>=1||t<0||t>=1)return false;
  if(typeof mask==='number')return mask===1;
  return mask.pixels[Math.floor(t*mask.height)*mask.width+Math.floor(u*mask.width)]===1;
}
function projection(points,project){
  const [a,b,c]=points.map(p=>project(...p));
  const ex=b[0]-a[0],ey=b[1]-a[1],fx=c[0]-a[0],fy=c[1]-a[1],det=ex*fy-ey*fx;
  if(det<=.02)return null;
  return {ex,ey,fx,fy,a,uv(x,y){
    const dx=x-a[0],dy=y-a[1];
    return [(dx*fy-dy*fx)/det,(dy*ex-dx*ey)/det];
  }};
}
// UVs are measured in the wall surface itself. They are independent of camera
// angle, canvas pixel density and the small depth offset separating stacked notes.
function noteUVs(points,wall){
  const [a,b,c]=wall;
  const right=b.map((n,i)=>n-a[i]),down=c.map((n,i)=>n-a[i]);
  function along(p,axis){
    return axis.reduce((sum,n,i)=>sum+(p[i]-a[i])*n,0)/axis.reduce((sum,n)=>sum+n*n,0);
  }
  const [p,q,r]=points.map(pt=>[along(pt,right),along(pt,down)]);
  return (u,t)=>[p[0]+(q[0]-p[0])*u+(r[0]-p[0])*t,p[1]+(q[1]-p[1])*u+(r[1]-p[1])*t];
}
function clippedArt(source,inside){
  const size=48,mask=document.createElement('canvas');
  mask.width=mask.height=size;
  const mc=mask.getContext('2d'),pixels=mc.createImageData(size,size);
  let count=0;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    if(!inside((x+.5)/size,(y+.5)/size))continue;
    pixels.data[(y*size+x)*4+3]=255;count++;
  }
  if(!count)return null;if(count===size*size)return source;
  mc.putImageData(pixels,0,0);
  const image=document.createElement('canvas');image.width=image.height=192;
  const ctx=image.getContext('2d');
  ctx.drawImage(source,0,0,192,192);ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0,192,192);
  return image;
}

export function createOrbitPaper(refresh){
  let room,signature,data,faces=[],paintOrder=[],placing=false,frameId=-1,frameMasks;
  let hits=[],wallHits=[],wallQuads={},cached=new WeakMap();
  const art=new WeakMap();
  function set(id,notes,nextPlacing){
    placing=Boolean(nextPlacing);
    const key=JSON.stringify([id,notes]);if(key===signature)return;
    signature=key;
    if(id!==room){
      room=id;data=null;frameId=-1;frameMasks=null;wallQuads={};
      if(noteRooms[id]){
        for(const wall of ['back','left'])wallQuads[wall]=wallFace(id,wall);
        loadMasks(id).then(d=>{if(room===id){data=d;refresh()}}).catch(()=>{});
      }
    }
    faces=noteSurfaces(id,notes);
    // The pad stands on the coffee table in front of both walls.
    paintOrder=[...faces.filter(f=>f.kind==='note'),...faces.filter(f=>f.kind!=='note')];
    cached=new WeakMap();hits=[];wallHits=[];
  }
  function draw(ctx,project,frame,night){
    hits=[];wallHits=[];
    if(!data)return;
    if(frameId!==frame){
      frameId=frame;const raw=data.frames[frame];
      frameMasks={pad:raw.pad.map(m=>decode(m,data.padSize,data.padSize)),walls:{}};
      for(const wall of ['back','left'])frameMasks.walls[wall]=decode(raw.walls[wall],data.wallWidth,data.wallHeight);
    }
    for(const [wall,points] of Object.entries(wallQuads)){
      const plane=projection(points,project),mask=frameMasks.walls[wall];
      if(plane&&mask)wallHits.push({wall,plane,mask});
    }
    for(const face of paintOrder){
      const wall=face.kind==='note'?(face.wall||'back'):null;
      const mask=wall?frameMasks.walls[wall]:frameMasks.pad[face.index];
      if(!mask)continue;
      // Depth ordering is explicit here. Project directly onto the baked
      // paper plane, without the tiny anti-z-fighting offset used by 3D.
      const points=wall?face.points.map(([x,y,z])=>wall==='back'?[x,y,wallQuads.back[0][2]]:[wallQuads.left[0][0],y,z]):face.points;
      const plane=projection(points,project);if(!plane)continue;
      let entry=cached.get(face);
      if(!entry||entry.frame!==frame){
        let source=art.get(face);if(!source){source=noteArt(face);art.set(face,source)}
        const uv=wall?noteUVs(face.points,wallQuads[wall]):null;
        const inside=uv?(u,t)=>covers(mask,...uv(u,t)):(u,t)=>covers(mask,u,t);
        entry={frame,inside,source:mask===1?source:clippedArt(source,inside)};
        cached.set(face,entry);
      }
      if(!entry.source)continue;
      const {ex,ey,fx,fy,a}=plane;
      ctx.save();ctx.transform(ex,ey,fx,fy,...a);
      if(night)ctx.filter='brightness(.71) saturate(.84)';
      ctx.drawImage(entry.source,0,0,1,1);ctx.restore();
      hits.push({plane,inside:entry.inside,action:face.action});
    }
  }
  function contains(hit,x,y){
    const [u,t]=hit.plane.uv(x,y);
    return u>=0&&u<1&&t>=0&&t<1&&hit.inside(u,t);
  }
  function targetAt(x,y){
    if(hits.some(h=>h.action.type==='pad'&&contains(h,x,y)))return null;
    for(const {wall,plane,mask} of wallHits){
      const [u,t]=plane.uv(x,y),v=1-t;
      if(covers(mask,u,t)&&validNotePoint(room,wall,u,v))return {type:'place',wall,u,v};
    }
    return null;
  }
  function hit(x,y){
    if(placing)return targetAt(x,y);
    for(let i=hits.length-1;i>=0;i--)if(contains(hits[i],x,y))return hits[i].action;
    return null;
  }
  return {set,draw,hit,targetAt,get ready(){return !!data&&faces.length>0},get faces(){return faces}};
}
