import {seatTints,headsetFaces} from './avatar-seats.js';
// Perspective fallback for built-in rooms. The buffers are baked from the same
// metre-scale meshes, UVs and materials used in WebGL (scripts/first-person-assets.mjs).
import {deviceFace} from './camera-picture.js';
import {noteRayTargets,noteRooms} from './note-layout.js';
import {noteArt,facesViewer} from './note-objects.js';
import {loadImage} from './orbit-window.js';
import {createCityLayer} from './machine-city.js';
import {landscapeUV,layers,outdoors} from './outdoors.js';
import {decks,recordArtwork,recordCenter,recordPhase,recordRadius} from './vinyl-art.js';

const near=.035,white=0xffffffff,cache=new Map();
const color=(r,g,b)=>(r|(g<<8)|(b<<16)|0xff000000)>>>0;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const vertex=()=>({cx:0,cy:0,depth:0,x:0,y:0,w:0,u:0,v:0,code:0});

function cameraBasis(view,width,height){
  const focal=height/(2*Math.tan(clamp(view.fov||65,25,120)*Math.PI/360));
  return {x:view.x||0,y:view.y??1.6,z:view.z||0,sy:Math.sin(view.yaw||0),cy:Math.cos(view.yaw||0),
    sp:Math.sin(view.pitch||0),cp:Math.cos(view.pitch||0),f:focal,w:width,h:height};
}
function sightline(b,px,py){
  const right=(px-b.w/2)/b.f,up=(b.h/2-py)/b.f,flat=b.cp-up*b.sp;
  return {x:right*b.cy-flat*b.sy,y:b.sp+up*b.cp,z:-right*b.sy-flat*b.cy};
}
export function walkFloorPoint(ctx,view,px,py){
  const b=cameraBasis(view,ctx.canvas.width,ctx.canvas.height),ray=sightline(b,px,py);
  if(ray.y>=-.015)return null;
  const t=-b.y/ray.y;
  return {x:b.x+t*ray.x,z:b.z+t*ray.z};
}
function project(p,b){
  const d=p.depth;
  p.w=1/Math.max(d,near);
  p.x=b.w/2+p.cx*p.w*b.f;p.y=b.h/2-p.cy*p.w*b.f;
  // The side tests use the homogeneous coordinates, including behind the eye.
  const sx=p.cx*b.f,sy=p.cy*b.f,wx=d*b.w/2,wy=d*b.h/2;
  p.code=(d<near?1:0)|(sx< -wx?2:0)|(sx>wx?4:0)|(sy< -wy?8:0)|(sy>wy?16:0);
  return p;
}
function transform(p,b,x,y,z){
  const dx=x-b.x,dy=y-b.y,dz=z-b.z,flat=-dx*b.sy-dz*b.cy;
  p.cx=dx*b.cy-dz*b.sy;p.cy=dy*b.cp-flat*b.sp;p.depth=flat*b.cp+dy*b.sp;
  return project(p,b);
}
function texture(source,width,height=width){
  const c=document.createElement('canvas');c.width=width;c.height=height;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,0,width,height);
  return {w:width,h:height,pixels:new Uint32Array(ctx.getImageData(0,0,width,height).data.buffer)};
}
function unpack(buf){
  const header=new Uint32Array(buf,0,3),n=header[1],f=header[2];
  if(header[0]!==0x31574c50)throw Error('Invalid first-person mesh.');
  let at=12;
  const take=(Type,length)=>{const a=new Type(buf,at,length);at=(at+a.byteLength+3)&~3;return a};
  const xyz=Float32Array.from(take(Int16Array,n*3),v=>v/4096);
  const uv=take(Int16Array,n*2),idx=take(Uint16Array,f*3),day=take(Uint32Array,f),night=take(Uint32Array,f),slots=take(Uint8Array,f);
  return {xyz,uv,idx,day,night,slots,n,f};
}
const fetched=async(url,format)=>{
  const r=await fetch(url);
  if(!r.ok)throw Error('First-person room assets could not load.');
  return r[format]();
};
export function prepareFallbackWalk(id){
  if(!['living','sunroom'].includes(id))return Promise.reject(Error('This room needs WebGL for first person.'));
  if(!cache.has(id)){
    const base='/art/walk/'+id;
    cache.set(id,Promise.all([fetched(base+'.bin','arrayBuffer'),fetched(base+'.json','json')]).then(async ([buf,meta])=>{
      const maps=[null];
      if(meta.maps){
        const sheet=texture(await loadImage(base+'-maps.webp'),256,256*meta.maps);
        for(let i=0;i<meta.maps;i++)maps.push({w:256,h:256,pixels:sheet.pixels.subarray(i*65536,(i+1)*65536)});
      }
      return makeDraw(id,unpack(buf),meta,maps);
    }).catch(e=>{cache.delete(id);throw e}));
  }
  return cache.get(id);
}
function makeDraw(id,mesh,meta,maps){
  const surface=document.createElement('canvas'),out=surface.getContext('2d');
  let image,pixels,zbuf,actionMask,b,actionIndex=0;
  const paperMaps=new WeakMap();let visibleActions=[];
  const verts=Array.from({length:mesh.n},(_,i)=>{
    const v=vertex();v.u=mesh.uv[2*i]/4096;v.v=1-mesh.uv[2*i+1]/4096;return v;
  });
  const clipped=[vertex(),vertex()],poly=[];
  function raster(a,c,d,col,tex){
    const area=(c.x-a.x)*(d.y-a.y)-(c.y-a.y)*(d.x-a.x);
    if(Math.abs(area)<.07)return;
    const minX=clamp(Math.ceil(Math.min(a.x,c.x,d.x)-.5),0,b.w),maxX=clamp(Math.floor(Math.max(a.x,c.x,d.x)-.5),-1,b.w-1);
    const minY=clamp(Math.ceil(Math.min(a.y,c.y,d.y)-.5),0,b.h),maxY=clamp(Math.floor(Math.max(a.y,c.y,d.y)-.5),-1,b.h-1);
    const dAx=(c.y-d.y)/area,dAy=(d.x-c.x)/area,dCx=(d.y-a.y)/area,dCy=(a.x-d.x)/area;
    let rowA=1+dAx*(minX+.5-a.x)+dAy*(minY+.5-a.y),rowC=dCx*(minX+.5-a.x)+dCy*(minY+.5-a.y);
    const red=col&255,green=(col>>>8)&255,blue=(col>>>16)&255;
    const au=a.u*a.w,cu=c.u*c.w,du=d.u*d.w,av=a.v*a.w,cv=c.v*c.w,dv=d.v*d.w;
    for(let y=minY;y<=maxY;y++,rowA+=dAy,rowC+=dCy){
      let wa=rowA,wc=rowC,at=y*b.w+minX;
      for(let x=minX;x<=maxX;x++,at++,wa+=dAx,wc+=dCx){
        const wd=1-wa-wc;
        if(wa<-.00001||wc<-.00001||wd<-.00001)continue;
        const inv=wa*a.w+wc*c.w+wd*d.w;
        if(inv<=zbuf[at])continue;
        let fill=col;
        if(tex){
          const u=(wa*au+wc*cu+wd*du)/inv,v=(wa*av+wc*cv+wd*dv)/inv;
          const tx=tex.repeat?Math.floor((u-Math.floor(u))*tex.w):clamp(Math.floor(u*tex.w),0,tex.w-1);
          const pix=tex.pixels[clamp(Math.floor(v*tex.h),0,tex.h-1)*tex.w+tx];
          const alpha=pix>>>24;
          if(tex.blend&&alpha>3&&alpha<255){
            const back=pixels[at],a=alpha/255;
            pixels[at]=color((back&255)*(1-a)+(pix&255)*a,(back>>>8&255)*(1-a)+(pix>>>8&255)*a,(back>>>16&255)*(1-a)+(pix>>>16&255)*a);
            zbuf[at]=inv;actionMask[at]=actionIndex;continue;
          }
          if(alpha<100)continue;
          fill=col===white?pix:color(((pix&255)*red/255)|0,(((pix>>>8)&255)*green/255)|0,(((pix>>>16)&255)*blue/255)|0);
        }
        pixels[at]=fill;zbuf[at]=inv;actionMask[at]=actionIndex;
      }
    }
  }
  function triangle(a,c,d,col,tex){
    if(a.code&c.code&d.code)return;
    if(!((a.code|c.code|d.code)&1)){raster(a,c,d,col,tex);return}
    // Clip across the near plane before perspective division. This keeps
    // walls and floors continuous while walking right up to them.
    poly.length=0;let used=0;
    const clipEdge=(prev,cur)=>{
      if((prev.depth>=near)!==(cur.depth>=near)){
        const t=(near-prev.depth)/(cur.depth-prev.depth),p=clipped[used++];
        p.cx=prev.cx+(cur.cx-prev.cx)*t;p.cy=prev.cy+(cur.cy-prev.cy)*t;p.depth=near;
        p.u=prev.u+(cur.u-prev.u)*t;p.v=prev.v+(cur.v-prev.v)*t;poly.push(project(p,b));
      }
      if(cur.depth>=near)poly.push(cur);
    };
    clipEdge(d,a);clipEdge(a,c);clipEdge(c,d);
    for(let i=1;i+1<poly.length;i++)raster(poly[0],poly[i],poly[i+1],col,tex);
  }
  const quadVerts=Array.from({length:4},vertex);
  function quad(points,col,tex,uvs=[[0,0],[1,0],[0,1],[1,1]]){
    for(let i=0;i<4;i++){
      const q=quadVerts[i];q.u=uvs[i][0];q.v=uvs[i][1];transform(q,b,...points[i]);
    }
    triangle(quadVerts[0],quadVerts[1],quadVerts[2],col,tex);
    triangle(quadVerts[2],quadVerts[1],quadVerts[3],col,tex);
  }
  const videoMaps=new WeakMap();
  function videoMap(video){
    const canvas=video?.frameVersion!==undefined;
    if(!video||(canvas?!video.frameVersion:video.readyState<2||!video.videoWidth))return null;
    const width=canvas?video.width:video.videoWidth,height=canvas?video.height:video.videoHeight;
    const stamp=canvas?video.frameVersion:video.currentTime;
    const scale=Math.min(1,384/Math.max(width,height));
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
    let entry=videoMaps.get(video);
    if(!entry || entry.tex.w!==w || entry.tex.h!==h){
      const c=document.createElement('canvas');c.width=w;c.height=h;
      entry={ctx:c.getContext('2d',{willReadFrequently:true}),tex:{w,h,pixels:null},time:-1};
      videoMaps.set(video,entry);
    }
    if(entry.time!==stamp){
      entry.time=stamp;
      try{
        entry.ctx.drawImage(video,0,0,w,h);
        entry.tex.pixels=new Uint32Array(entry.ctx.getImageData(0,0,w,h).data.buffer);
      }catch{entry.tex.pixels=null}
    }
    return entry.tex.pixels?entry.tex:null;
  }
  const deck=decks[id],label=texture(recordArtwork(),128);
  const landscapes=new Map();
  function scenery(style,night,invalidate){
    const selected=style!=='auto'&&outdoors.includes(style)?style:id==='sunroom'?'hills':'harbor';
    const k=selected+'-'+(night?'night':'day');
    if(!landscapes.has(k)){
      landscapes.set(k,null);
      Promise.all(layers.map(async l=>{
        const sheet=await loadImage('/art/panorama/'+k+'-'+l.name+'.webp');
        if(selected==='uprising'&&l.name==='middle'){
          const city=createCityLayer(night,sheet,1024),data=city.pixels();
          return {city,w:data.width,h:data.height,repeat:true,blend:true,pixels:new Uint32Array(data.data.buffer)};
        }
        const t=texture(sheet,1024,192);
        t.repeat=true;return t;
      })).then(t=>{landscapes.set(k,t);invalidate?.()}).catch(()=>landscapes.delete(k));
    }
    const maps=landscapes.get(k),moving=maps?.[2];
    if(moving?.city&&moving.city.update())moving.pixels=new Uint32Array(moving.city.pixels().data.buffer);
    return maps;
  }
  function windows(maps,night){
    for(const [tl,tr,bl] of meta.panes){
      const point=(u,v,offset)=>tl.map((p,k)=>p+(tr[k]-p)*u+(bl[k]-p)*v+(k===0?offset:0));
      if(!maps){quad([tl,tr,bl,point(1,1,0)],night?0xff705856:0xffccd4c1);continue}
      // Sample shared world coordinates at a small grid across the aperture.
      for(let level=0;level<4;level++)for(let ix=0;ix<8;ix++)for(let iy=0;iy<3;iy++){
        const u=ix/8,v=iy/3;
        const points=[[u,v],[u+1/8,v],[u,v+1/3],[u+1/8,v+1/3]].map(([x,y])=>point(x,y,level*.001));
        let anchor;
        const uvs=points.map(([x,y,z])=>{
          const uv=landscapeUV({x,y,z},{x:x-b.x,y:y-b.y,z:z-b.z},layers[level].radius,{});
          anchor??=uv.x;return [uv.x+Math.round(anchor-uv.x),1-uv.y];
        });
        quad(points,white,maps[level],uvs);
      }
    }
  }
  const avatarColors=new Map();
  function avatarColor(hex){
    if(!avatarColors.has(hex)){
      const rgb=parseInt(hex.slice(1),16);avatarColors.set(hex,color(rgb>>>16,(rgb>>>8)&255,rgb&255));
    }
    return avatarColors.get(hex);
  }
  function device(d){
    if(d.kind==='vr'){
      for(const f of headsetFaces(d))quad(f.points,avatarColor(f.color));
      return;
    }
    const {x,y,z}=d,model=deviceFace(d.kind,d.yaw,d.pitch||0,d.turn);
    const corner=(dx,dy,front)=>{
      const [xx,yy,zz]=model.point(dx,dy,front);
      return [x+xx,y+yy,z+zz];
    };
    const face=(w,h,center,depth)=>[corner(-w/2,center+h/2,depth),corner(w/2,center+h/2,depth),
      corner(-w/2,center-h/2,depth),corner(w/2,center-h/2,depth)];
    quad(face(model.width,model.height,model.bodyY,0),avatarColor(seatTints[d.seat]||seatTints[0]));
    const [nx,ny,nz]=model.point(0,0,1);
    if((b.x-x)*nx+(b.y-y)*ny+(b.z-z)*nz>0){
      const feed=videoMap(d.video);
      quad(face(model.screenWidth,model.screenHeight,model.screenY,.003),feed?white:0xffb9d0bb,feed);
    }
  }
  function drawTV(tex){
    const [tl,tr,bl]=meta.screen,dist=(a,c)=>Math.hypot(...a.map((n,i)=>n-c[i]));
    const screenRatio=dist(tl,tr)/dist(tl,bl),videoRatio=tex.w/tex.h;
    const dx=(1-Math.min(1,videoRatio/screenRatio))/2,dy=(1-Math.min(1,screenRatio/videoRatio))/2;
    const lerp=(u,v)=>tl.map((n,i)=>n+(tr[i]-n)*u+(bl[i]-n)*v);
    // Matte strips share edges with the picture to avoid coplanar depth ties.
    if(dx>.001){
      quad([tl,lerp(dx,0),bl,lerp(dx,1)],0xff111111);
      quad([lerp(1-dx,0),tr,lerp(1-dx,1),meta.screen[3]],0xff111111);
    }else if(dy>.001){
      quad([tl,tr,lerp(0,dy),lerp(1,dy)],0xff111111);
      quad([lerp(0,1-dy),lerp(1,1-dy),bl,meta.screen[3]],0xff111111);
    }
    quad([lerp(dx,dy),lerp(1-dx,dy),lerp(dx,1-dy),lerp(1-dx,1-dy)],white,tex);
  }
  function draw(ctx,view){
    const width=ctx.canvas.width,height=ctx.canvas.height;
    if(!width||!height)return;
    const scale=Math.min(1,Math.sqrt(150000/(width*height)),640/width);
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
    if(surface.width!==w||surface.height!==h||!image){
      surface.width=w;surface.height=h;image=out.createImageData(w,h);pixels=new Uint32Array(image.data.buffer);zbuf=new Float32Array(w*h);actionMask=new Uint8Array(w*h);
    }
    b=cameraBasis(view,w,h);zbuf.fill(0);actionMask.fill(0);
    const night=view.night===true;
    for(let y=0;y<h;y++){
      const vertical=(h/2-y)/b.f*b.cp+b.sp,t=clamp(vertical,0,1);
      const shade=night?color(62-t*29,69-t*23,83-t*18):color(227-t*81,226-t*39,199-t*6);
      pixels.fill(shade,y*w,(y+1)*w);
    }
    const xyz=mesh.xyz;
    for(let i=0;i<verts.length;i++)transform(verts[i],b,xyz[i*3],xyz[i*3+1],xyz[i*3+2]);
    const shades=night?mesh.night:mesh.day,idx=mesh.idx;
    for(let i=0,k=0;i<mesh.f;i++,k+=3){
      const slot=mesh.slots[i];actionIndex=slot>>>7;
      triangle(verts[idx[k]],verts[idx[k+1]],verts[idx[k+2]],shades[i],maps[slot&127]);
    }
    actionIndex=0;
    windows(scenery(view.exterior,night,view.invalidate),night);
    const screen=videoMap(view.screen);
    if(screen)drawTV(screen);
    if(Number.isFinite(view.recordTime)){
      const {x,y,z}=recordCenter(deck),radius=recordRadius,a=recordPhase(view.recordTime),c=Math.cos(a),s=Math.sin(a);
      const points=[[-1,-1],[1,-1],[-1,1],[1,1]].map(([u,v])=>[x+radius*(u*c-v*s),y+.002,z+radius*(u*s+v*c)]);
      actionIndex=1;quad(points,night?0xff9ba1b9:white,label);actionIndex=0;
    }
    visibleActions=[null,null];
    for(const face of view.paper||[]){
      if(!facesViewer(face,b))continue;
      let map=paperMaps.get(face);
      if(!map){map=texture(noteArt(face),192);paperMaps.set(face,map)}
      actionIndex=visibleActions.length;visibleActions.push(face.action);
      quad(face.points,night?0xffa2b9cf:white,map);
    }
    actionIndex=0;
    for(const d of view.devices||[])device(d);
    out.putImageData(image,0,0);ctx.drawImage(surface,0,0,width,height);
  }
  function actionAt(ctx,x,y){
    if(!actionMask)return 0;
    const px=Math.floor(x*surface.width/ctx.canvas.width),py=Math.floor(y*surface.height/ctx.canvas.height);
    return px>=0&&px<surface.width&&py>=0&&py<surface.height?actionMask[py*surface.width+px]:0;
  }
  draw.hitTurntable=(ctx,x,y)=>actionAt(ctx,x,y)===1;
  draw.noteAt=(ctx,x,y)=>visibleActions[actionAt(ctx,x,y)];
  draw.wallAt=(ctx,x,y)=>{
    if(!b||!zbuf)return null;
    const sx=x*b.w/ctx.canvas.width,sy=y*b.h/ctx.canvas.height,px=Math.floor(sx),py=Math.floor(sy);
    if(px<0||px>=b.w||py<0||py>=b.h)return null;
    const at=py*b.w+px,depth=1/zbuf[at];
    if(!Number.isFinite(depth))return null;
    const sampleRay=sightline(b,px+.5,py+.5),tag=actionMask[at];
    if(tag===1||(visibleActions[tag]&&visibleActions[tag].type!=='open'))return null;
    for(const {action,axis} of noteRayTargets(id,b,sightline(b,sx,sy))){
      const plane=axis==='z'?noteRooms[id].wallZ:noteRooms[id].wallX;
      const surface=b[axis]+sampleRay[axis]*depth;
      // Actual plaster lies 8 mm behind the paper plane. Existing paper can
      // be up to 4 mm in front; a nearer TV, participant or plant blocks it.
      const front=visibleActions[tag]?.type==='open' ? .0045 : .001;
      if(surface>=plane-.014&&surface<=plane+front)return action;
    }
    return null;
  };
  return draw;
}
