import {createCityLayer} from './machine-city.js';
import {layers,landscapeUV} from './outdoors.js';

export function loadImage(src){
  return new Promise((resolve,reject)=>{
    const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Could not load the room view.'));img.src=src;
  });
}
export async function loadScenery(style,night){
  let city;
  const sheets=await Promise.all(layers.map(async({name})=>{
    const img=await loadImage('/art/panorama/'+style+'-'+(night?'night':'day')+'-'+name+'.webp');
    if(style==='uprising'&&name==='middle'){city=createCityLayer(night,img,1024);return city.pixels()}
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0);return ctx.getImageData(0,0,c.width,c.height);
  }));
  if(city)sheets.city=city;
  return sheets;
}

// Draw behind the rendered frame. Its window openings have true alpha, so
// mullions, furniture and plants occlude the outdoor view at every angle.
export function paintOpening(ctx,opening,textures){
  if(!opening)return;
  if(textures.city)textures[2]=textures.city.pixels();
  const w=ctx.canvas.width,h=ctx.canvas.height;
  const [a,b,c]=opening.screen.map(([u,v])=>[u*w,v*h]);
  const bx=b[0]-a[0],by=b[1]-a[1],cx=c[0]-a[0],cy=c[1]-a[1],det=bx*cy-by*cx;
  if(Math.abs(det)<1)return;
  const left=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0],b[0]+cx)));
  const right=Math.min(w,Math.ceil(Math.max(a[0],b[0],c[0],b[0]+cx)));
  const top=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1],b[1]+cy)));
  const bottom=Math.min(h,Math.ceil(Math.max(a[1],b[1],c[1],b[1]+cy)));
  if(right<=left||bottom<=top)return;
  const [origin,across,up]=opening.points,e=opening.eye;
  const image=ctx.createImageData(right-left,bottom-top),out=image.data;
  const p={},ray={},uv={};
  for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
    const xx=x+.5-a[0], yy=y+.5-a[1],u=(xx*cy-yy*cx)/det,v=(bx*yy-by*xx)/det;
    if(u<0||u>1||v<0||v>1)continue;
    p.x=origin[0]+u*(across[0]-origin[0])+v*(up[0]-origin[0]);
    p.y=origin[1]+u*(across[1]-origin[1])+v*(up[1]-origin[1]);
    p.z=origin[2]+u*(across[2]-origin[2])+v*(up[2]-origin[2]);
    ray.x=p.x-e[0];ray.y=p.y-e[1];ray.z=p.z-e[2];
    const dest=4*((y-top)*image.width+x-left);
    for(let i=0;i<textures.length;i++){
      landscapeUV(p,ray,layers[i].radius,uv);
      const tex=textures[i],tx=Math.floor((uv.x-Math.floor(uv.x))*tex.width),ty=Math.floor((1-uv.y)*tex.height);
      const src=(ty*tex.width+tx)*4,alpha=tex.data[src+3]/255;
      if(alpha>0)for(let k=0;k<3;k++)out[dest+k]+=alpha*(tex.data[src+k]-out[dest+k]);
    }
    out[dest+3]=255;
  }
  ctx.putImageData(image,left,top);
}
