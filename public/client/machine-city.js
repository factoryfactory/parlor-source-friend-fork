// The skyline wraps through one turn. A single moving texture is shared by
// every window, so a machine seen through adjacent panes never appears twice.
const cityWidth=2400,cityHeight=400;
const rooftops=[[72,214],[256,232],[404,191],[579,224],[758,202],[952,211],[1091,205],[1201,229],[1352,193],[1533,208],[1745,227],[1926,201],[2100,222],[2287,190]];
const walkers=[[122,237,.76],[435,231,.55],[735,244,.91],[997,228,.52],
  [1157,275,.93],[1500,248,.74],[1835,235,.87],[2140,231,.59],[2353,242,.79]];

export function cityInMotion(){
  return !globalThis.document?.hidden && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
export const cityFrame=()=>cityInMotion()?Math.floor(Date.now()/110):0;

function ellipse(c,x,y,rx,ry,color){
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,2*Math.PI);c.fillStyle=color;c.fill();
}
function plate(c,points,color){
  c.beginPath();c.moveTo(points[0],points[1]);
  for(let j=2;j<points.length;j+=2)c.lineTo(points[j],points[j+1]);
  c.closePath();c.fillStyle=color;c.fill();
}
function strut(c,x0,y0,x1,y1,top,bottom,color){
  const len=Math.hypot(x1-x0,y1-y0),dx=(y1-y0)/len,dy=(x0-x1)/len;
  plate(c,[x0+dx*top,y0+dy*top,x1+dx*bottom,y1+dy*bottom,
    x1-dx*bottom,y1-dy*bottom,x0-dx*top,y0-dy*top],color);
}
function machine(c,x,floor,scale,t,index,night){
  const step=t*.97+index*1.23;
  c.save();c.translate(x+11*Math.sin(step*.23),floor);c.scale(scale,scale);
  const bob=1.8*Math.sin(step*2);
  const hull=night?'#23313a':'#35484a',edge=night?'#647676':'#758b82',trim=night?'#c68e64':'#c59c71';
  const knee=(sx,ky,fx)=>{ // Distinct knee and ankle phases keep each foot planted for half a stride.
    const beat=step+fx*.067;
    const kx=sx+5*Math.sin(beat),toe=fx+6*Math.sin(beat-.46),fy=-3*Math.max(0,Math.cos(beat));
    strut(c,0,-103+bob,kx,ky,4.7,2.8,hull);
    strut(c,1,-103+bob,kx,ky,1.3,.7,edge);
    ellipse(c,kx,ky,3.1,3.1,hull);ellipse(c,kx,ky,1.5,1.5,trim);
    strut(c,kx,ky,toe,fy,2.4,.8,hull);
    strut(c,kx-1,ky+4,toe-3,fy-12,.8,.5,edge);
    plate(c,[toe-2,fy-4,toe+1,fy-2,toe+7,fy+1,toe-6,fy+1],hull);
  };
  knee(5,-69,16);knee(-31,-66,-51);knee(36,-75,55);
  c.translate(0,bob);
  // Teal optics and a shared scanning sweep identify the machines across the city.
  const sweep=42*Math.sin(t*.58)+16*Math.cos(index*1.4);
  const lensX=5+2*Math.sin(step*.48),lensY=-117;
  const beam=c.createLinearGradient(0,lensY,sweep,0);
  beam.addColorStop(0,night?'rgba(152,250,221,.75)':'rgba(192,249,216,.72)');
  beam.addColorStop(1,night?'rgba(126,232,219,.18)':'rgba(249,218,166,.22)');
  plate(c,[lensX-2,lensY,lensX+2,lensY,sweep+14,-7,sweep-13,-7],beam);
  plate(c,[-7,-119,9,-119,7,-103,2,-96,-4,-101],hull);
  strut(c,-3,-113,-2,-103,1,1,trim);
  const armor=c.createLinearGradient(-20,-139,18,-122);
  armor.addColorStop(0,edge);armor.addColorStop(.40,night?'#677779':'#8c9b8d');armor.addColorStop(.52,hull);armor.addColorStop(1,night?'#172434':'#293840');
  c.beginPath();c.moveTo(-24,-126);c.bezierCurveTo(-20,-132,-12,-141,-3,-142);
  c.bezierCurveTo(5,-141,13,-135,18,-132);c.lineTo(24,-127);c.lineTo(19,-121);
  c.quadraticCurveTo(2,-114,-16,-121);c.closePath();c.fillStyle=armor;c.fill();
  plate(c,[-21,-125,17,-128,22,-126,16,-121,-13,-119],hull);
  strut(c,-14,-121,14,-124,1.1,1.2,night?'#8cf2dc':'#a8ebcb');
  ellipse(c,lensX,-120,3.5,2.5,night?'#cbfff0':'#efffcf');
  strut(c,-12,-135,-15,-147,1,.45,hull);
  c.restore();
}
function smoke(c,x,roof,t,i,night){
  for(let k=0;k<7;k++){
    const u=(t*.10+i*.21+k/7)%1,dx=u*u*(24+6*Math.sin(i)) + 4*Math.sin(6*u+i);
    const y=roof-10-u*(67+13*Math.sin(i)),r=3+u*16;
    c.globalAlpha=(.3+.31*Math.sin(Math.PI*u))*(1-u);
    ellipse(c,x+dx,y,r*1.2,r*.8,night?'#4b4354':'#706373');
  }
  c.globalAlpha=1;
}
function flame(c,x,y,w,h,lean,color){
  c.beginPath();c.moveTo(x-w,y);c.quadraticCurveTo(x-w*1.1,y-h*.43,x-w*.40+lean*.35,y-h*.66);
  c.quadraticCurveTo(x+lean*.4,y-h*.81,x+lean,y-h);
  c.bezierCurveTo(x+w*.25+lean,y-h*.61,x+w*1.28,y-h*.33,x+w,y);
  c.quadraticCurveTo(x+w*.1,y+4,x-w,y);c.fillStyle=color;c.fill();
}
function fire(c,x,y,t,i,night){
  const h=16+5*Math.sin(i*2)+3.2*Math.sin(t*2.3+i)+2*Math.cos(t+i),l=5+4*Math.sin(t*2.1+i);
  const band=c.createRadialGradient(x,y-2,0,x,y-2,24);
  band.addColorStop(0,'rgba(255,178,84,.55)');band.addColorStop(.5,'rgba(249,132,66,.15)');
  band.addColorStop(1,'rgba(249,119,65,0)');ellipse(c,x,y-2,24,24,band);
  for(let j=-1;j<=1;j++){
    const ht=(j===0?h*1.45:h*.74)+2*Math.sin(t*3.5+i+j*2);
    flame(c,x+j*5,y+Math.abs(j)*1.6,5.2,ht,l+1.7*j,night?'#ee824d':'#de7748');
    flame(c,x+j*5+1,y+1.5+Math.abs(j)*1.6,3.0,ht*.66,l*.7,night?'#ffc46b':'#ffba67');
  }
  flame(c,x+1,y+2,2.6,h*.57,l*.35,'#ffdf96');
  for(let k=0;k<4;k++){
    const u=(t*.32+i*.29+k/4)%1;
    c.globalAlpha=.88*(1-u);
    ellipse(c,x+Math.sin(i+u*13)*5+u*7,y-6-u*(h+14),.8,1.1,'#ffcb7b');
  }
  c.globalAlpha=1;
  // Breaks in a damaged facade expose hot floors below the roofline.
  for(let k=0;k<3;k++){
    c.globalAlpha=.65+.28*Math.sin(.9*t+i+k);
    const edge=x+4-k*2,y0=y+8+k*7;
    plate(c,[edge-7,y0,edge-1,y0-1,edge+4,y0,edge+7,y0-2,edge+5,y0+2,edge-6,y0+2],
      k===0?'#ffb86e':'#de825a');
  }
  c.globalAlpha=1;
}
function drones(c,t,night){
  for(let i=0;i<21;i++){
    const x=((i+.19)*cityWidth/21+18*Math.sin(t*.18+i))%cityWidth;
    const y=71+13*Math.sin(i*3+t*.23),s=.6+.19*Math.sin(i*.54);
    for(const wrap of [x,x-cityWidth]){
      c.save();c.translate(wrap,y);c.scale(s,s);
      plate(c,[-10,-2,-3,-1,0,-4,4,-1,10,-2,4,2,0,3,-5,1],night?'#354553':'#5c6266');
      ellipse(c,1,2.6,1.4,.8,'#a6edcd');c.restore();
    }
  }
}
export function createCityLayer(night,background,width=1600){
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=Math.round(width/6);
  const ctx=canvas.getContext('2d',{willReadFrequently:width<=1024});
  let last=-1,readout;
  function update(frame=cityFrame()){
    if(last===frame)return false;
    last=frame;readout=null;
    const t=frame*.11;
    ctx.setTransform(width/cityWidth,0,0,canvas.height/cityHeight,0,0);
    ctx.clearRect(0,0,cityWidth,cityHeight);
    rooftops.forEach(([x,y],i)=>smoke(ctx,x,y,t,i,night));
    walkers.forEach(([x,y,s],i)=>{
      machine(ctx,x,y,s,t,i,night);
      if(x>cityWidth-100)machine(ctx,x-cityWidth,y,s,t,i,night);
    });
    drones(ctx,t,night);
    ctx.drawImage(background,0,0,cityWidth,cityHeight);
    rooftops.forEach(([x,y],i)=>fire(ctx,x,y,t,i,night));
    return true;
  }
  update();
  return {canvas,update,pixels(){
    update();
    return readout??=ctx.getImageData(0,0,canvas.width,canvas.height);
  }};
}
