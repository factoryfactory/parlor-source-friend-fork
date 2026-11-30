// Metres in each built-in room. y is the console surface beneath the deck.
export const decks={
  sunroom:{x:-.31,y:.8935,z:-2.13,tvX:.43,tvRear:-2.629},
  living:{x:.83,y:.855,z:-2.39,tvX:0,tvRear:-2.729}
};
export const recordRadius=.157;
export const recordCenter=deck=>({x:deck.x-.04,y:deck.y+.101,z:deck.z});

export const recordPhase = seconds => (seconds % 1.8) * (2*Math.PI/1.8);

let cover;
export function recordArtwork() {
  if(cover)return cover;
  const canvas=document.createElement('canvas');
  const size=256;
  canvas.width=canvas.height=size;
  const c=canvas.getContext('2d');
  c.translate(size/2,size/2);
  c.scale(size/2,size/2);
  function disc(radius,color){
    c.beginPath();c.arc(0,0,radius,0,2*Math.PI);c.fillStyle=color;c.fill();
  }
  disc(1,'#34403b');
  c.strokeStyle='#4c5850';c.lineWidth=.009;
  for(let r=.4;r<.97;r+=.063){
    c.beginPath();c.arc(0,0,r,0,2*Math.PI);c.stroke();
  }
  // A stamped gold sleeve label and an off-centre cream mark carry the motion
  // even at overview scale, where the grooves resolve to only a few pixels.
  disc(.38,'#dfad70');
  c.beginPath();c.arc(0,0,.38,-1.6,.6);c.closePath();c.fillStyle='#a66545';c.fill();
  c.fillStyle='#fff0c8';c.fillRect(-.27,-.15,.27,.092);
  disc(.045,'#26382e');
  c.beginPath();c.arc(0,0,.77,2.0,2.7);c.lineWidth=.047;c.strokeStyle='#869087';c.stroke();
  cover=canvas;
  return cover;
}

function trace(ctx,project,points){
  points.forEach((p,i)=>{const [x,y]=project(...p);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)});
  ctx.closePath();
}
function rearPanels(deck,yaw){
  const direction=Math.cos(yaw);
  if(direction>=0)return [];
  const panel=(x1,x2,y1,y2,z)=>[[x1,y1,z],[x2,y1,z],[x2,y2,z],[x1,y2,z]];
  const panels=[panel(deck.tvX-.985,deck.tvX+.985,1.32,2.44,deck.tvRear)];
  if(direction*Math.hypot(5.9,9.8)>=-2.7)panels.push(panel(-3.4,3.4,0,3.18,-2.70));
  return panels;
}
export function hitOrbitDeck(ctx,project,deck,yaw,px,py,slop){
  for(const panel of rearPanels(deck,yaw)){
    ctx.beginPath();trace(ctx,project,panel);if(ctx.isPointInPath(px,py))return false;
  }
  // Include the plinth's visible edges when viewed nearly edge-on.
  const corners=(h)=>[[-.33,-.21],[.33,-.21],[.33,.21],[-.33,.21]].map(([x,z])=>[deck.x+x,deck.y+h,deck.z+z]);
  const top=corners(.10),base=corners(0);
  const faces=[top,...top.map((p,i)=>[p,top[(i+1)%4],base[(i+1)%4],base[i]])];
  ctx.save();ctx.lineWidth=2*slop;
  const hit=faces.some(face=>{
    ctx.beginPath();trace(ctx,project,face);return ctx.isPointInPath(px,py)||ctx.isPointInStroke(px,py);
  });
  ctx.restore();return hit;
}

export function drawOrbitRecord(ctx,project,elapsedSeconds,night,yaw,deck){
  const {x,y,z}=recordCenter(deck),radius=recordRadius;
  const [cx,cy]=project(x,y,z),[xx,xy]=project(x+radius,y,z),[zx,zy]=project(x,y,z+radius);
  ctx.save();
  for(const panel of rearPanels(deck,yaw)){
    ctx.beginPath();ctx.rect(0,0,ctx.canvas.width,ctx.canvas.height);trace(ctx,project,panel);ctx.clip('evenodd');
  }
  ctx.transform(xx-cx,xy-cy,zx-cx,zy-cy,cx,cy);
  ctx.rotate(recordPhase(elapsedSeconds));
  ctx.globalAlpha=night ? .72 : .91;
  ctx.drawImage(recordArtwork(),-1,-1,2,2);
  ctx.restore();
}
