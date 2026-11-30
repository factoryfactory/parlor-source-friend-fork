import {noteColors,noteRooms,paperWidth,paperHeight,wallWidth,wallDepth,wallHeight,wallPoint} from './note-layout.js';

// Quads run top-left, top-right, bottom-left, bottom-right in texture space.
export function noteGeometry(room){
  const config=noteRooms[room];
  if(!config)return [];
  const {x,y,z,angle}=config.pad,c=Math.cos(angle),s=Math.sin(angle);
  const local=(a,h,b)=>[x+c*a+s*b,y+h,z-s*a+c*b];
  const w=.18,d=.145,h=.045;
  const corners=(height)=>[local(-w,height,-d),local(w,height,-d),local(-w,height,d),local(w,height,d)];
  const top=corners(h),bottom=corners(.002);
  const pad={type:'pad'};
  const faces=[[0,1],[1,3],[3,2],[2,0]].map(([a,b])=>({points:[top[b],top[a],bottom[b],bottom[a]],kind:'edge',action:pad}));
  faces.push({points:top,kind:'pad',action:pad});
  return faces.map((f,i)=>({...f,index:i}));
}
export function noteSurfaces(room,notes=[]){
  const faces=noteGeometry(room);
  if(!faces.length)return faces;
  // Creation order stays fixed when either participant edits the text/colour.
  const ordered=notes.filter(n=>Number.isFinite(n.u)&&Number.isFinite(n.v)&&
    (n.wall==null||n.wall==='back'||n.wall==='left')).slice().sort((a,b)=>
    (a.createdRevision||0)-(b.createdRevision||0)||(a.id<b.id?-1:a.id>b.id?1:0));
  for(const [i,note] of ordered.entries()){
    const wall=note.wall??'back',width=wall==='back'?wallWidth:wallDepth;
    const angle=.038*Math.sin(note.u*37+note.v*8),c=Math.cos(angle),s=Math.sin(angle);
    // Allocate thin, distinct depth layers within 4 mm of the painted wall.
    const lift=.004*(i+1)/(ordered.length+1);
    const point=(x,y)=>wallPoint(room,wall,note.u+(c*x-s*y)/width,note.v+(s*x+c*y)/wallHeight,lift);
    const points=[[-1,1],[1,1],[-1,-1],[1,-1]].map(([x,y])=>point(x*paperWidth/2,y*paperHeight/2));
    faces.push({wall,kind:'note',note,points,layer:i,action:{type:'open',id:note.id}});
  }
  return faces;
}

const stock=new Map();
function sheet(){const c=document.createElement('canvas');c.width=256;c.height=256;return c}
export function noteArt(face){
  const kind=face.kind;
  if(stock.has(kind))return stock.get(kind);
  const canvas=sheet(),ctx=canvas.getContext('2d');
  if(kind==='edge'){
    ctx.fillStyle='#dcc680';ctx.fillRect(0,0,256,256);
    for(const y of [34,66,99,136,174,205]){ctx.fillStyle='#eadba0';ctx.fillRect(0,y,256,10)}
    ctx.fillStyle='#8a805b';ctx.fillRect(0,228,256,28);
  }else{
    const paper=kind==='pad'?noteColors.butter:(noteColors[face.note.color]||noteColors.butter);
    ctx.fillStyle=paper;ctx.fillRect(0,0,256,256);
    ctx.fillStyle='rgba(117,88,45,.095)';ctx.fillRect(0,0,256,28);
    if(kind==='pad'){
      // A letterpress pencil mark makes the writing pad recognizable at room scale.
      ctx.save();ctx.translate(125,135);ctx.rotate(-.78);
      ctx.fillStyle='#3e6054';ctx.fillRect(-45,-12,88,24);
      ctx.fillStyle='#e8a665';ctx.fillRect(35,-12,13,24);
      ctx.beginPath();ctx.moveTo(-66,0);ctx.lineTo(-45,-12);ctx.lineTo(-45,12);ctx.closePath();ctx.fillStyle='#b68c62';ctx.fill();
      ctx.beginPath();ctx.moveTo(-66,0);ctx.lineTo(-58,-5);ctx.lineTo(-58,5);ctx.closePath();ctx.fillStyle='#354b40';ctx.fill();ctx.restore();
      ctx.fillStyle='#b69d62';ctx.fillRect(65,188,116,5);
    }else{
      ctx.font='italic 25px Georgia, serif';ctx.fillStyle='#394638';ctx.textBaseline='top';
      const chars=Array.from(String(face.note.text||''));let line='',row=0;
      for(const ch of chars){
        if(ch==='\n'||ctx.measureText(line+ch).width>210){
          ctx.fillText(line,21,46+row*34);if(++row===5)break;
          line=ch==='\n'?'':ch;
        }else line+=ch;
      }
      if(row<5)ctx.fillText(line,21,46+row*34);
    }
    ctx.fillStyle='rgba(104,82,42,.18)';ctx.beginPath();ctx.moveTo(256,194);ctx.lineTo(193,256);ctx.lineTo(256,256);ctx.closePath();ctx.fill();
    ctx.fillStyle='#fff3cf';ctx.beginPath();ctx.moveTo(256,194);ctx.lineTo(202,250);ctx.lineTo(204,203);ctx.closePath();ctx.fill();
  }
  if(kind!=='note')stock.set(kind,canvas);
  return canvas;
}

export function facesViewer(face,eye){
  const [a,b,c]=face.points,dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],ex=c[0]-a[0],ey=c[1]-a[1],ez=c[2]-a[2];
  return (ez*dy-ey*dz)*(a[0]-eye.x)+(ex*dz-ez*dx)*(a[1]-eye.y)+(ey*dx-ex*dy)*(a[2]-eye.z)>0;
}
