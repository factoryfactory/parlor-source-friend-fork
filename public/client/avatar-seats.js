import {nearbyFloor} from './navigation.js';

export const seatTints=['#3b6559','#a65e47','#547b9e','#886387'];
export const isSeat=id=>Number.isInteger(id)&&id>=0&&id<seatTints.length;
export const livingSpawns=[[-1.70,.97],[1.73,.83],[-1.49,-1.38],[1.49,-1.38]];
export const sunroomSpawns=[[-1.94,.46],[1.90,1.08],[-1.49,-1.38],[1.49,-1.38]];

// Respect authored spawns, including GLBs with only the original two. Fill the
// remaining seats on available floor, spaced apart from earlier arrivals.
export function modelSpawns(room){
  const [w,d]=room.floor,out=[];
  for(let i=0;i<seatTints.length;i++){
    if(room.spawns[i]){out.push(room.spawns[i]);continue}
    const sign=i%2?1:-1;
    const start=[Math.round(w*.22*100)/100*sign,Math.round(d*.25*100)/100*(i<2?1:-1)];
    const clear=(x,z)=>room.clear(x,z)&&out.every(p=>Math.hypot(x-p[0],z-p[1])>Math.min(w,d)*.12);
    out.push(nearbyFloor(...start,clear));
  }
  return out;
}

const finiteVec=(v,length)=>Array.isArray(v)&&v.length===length&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<30);
export function validTransform(t){
  return !!t&&finiteVec(t.p,3)&&finiteVec(t.q,4)&&Math.abs(t.q.reduce((sum,n)=>sum+n*n,0)-1)<.12;
}

// A lightweight headset and tracked controllers for both Canvas renderers.
// Points use the same room-space position and quaternion as the WebXR avatar.
export function headsetFaces(device){
  const out=[];
  const {x,y,z}=device;
  const head=device.head||{p:[x,y,z],q:[0,0,0,1]};
  function box(transform,w,h,d,tint){
    const [qx,qy,qz,qw]=transform.q,[x,y,z]=transform.p;
    function point(a,b,c){
      const tx=2*(qy*c-qz*b),ty=2*(qz*a-qx*c),tz=2*(qx*b-qy*a);
      return [x+a+qw*tx+qy*tz-qz*ty,y+b+qw*ty+qz*tx-qx*tz,z+c+qw*tz+qx*ty-qy*tx];
    }
    const corners=[[-w,h,-d],[w,h,-d],[-w,-h,-d],[w,-h,-d],[-w,h,d],[w,h,d],[-w,-h,d],[w,-h,d]].map(p=>point(...p));
    for(const [ids,color] of [[[0,1,2,3],tint],[[4,5,6,7],'#e3dfc7'],[[0,1,4,5],'#e9e4d2'],
      [[0,4,2,6],tint],[[1,5,3,7],tint],[[2,3,6,7],'#677267']])out.push({points:ids.map(i=>corners[i]),color});
  }
  box(head,.175,.09,.109,seatTints[device.seat]);
  for(const hand of device.hands||[])if(hand)box(hand,.035,.07,.04,seatTints[device.seat]);
  return out;
}
