export function sunroomFloor(x,z) {
  return Math.abs(x)<3.04&&Math.abs(z)<2.46&&
    !(x < -1.8 && z > -.88 && z < 2.42)&&!(x>1.42&&z>.52&&z<1.91)&&
    !(Math.abs(x+.23)<.91&&Math.abs(z-.58)<.64)&&!(z< -1.83&&Math.abs(x-.36)<1.48)&&
    !(x>2.2&&z< -1.17)&&!(x< -2.34&&z< -1.14);
}
export function planFloor(plan,x,z) {
  return Math.abs(x)<plan.floor[0]/2-.12&&Math.abs(z)<plan.floor[1]/2-.12&&
    !plan.obstacles.some(([cx,cz,w,d])=>Math.abs(x-cx)<w/2+.1&&Math.abs(z-cz)<d/2+.1);
}
export function nearbyFloor(x,z,clear) {
  if(clear(x,z))return [x,z];
  for(let radius=.12;radius<2.5;radius+=.12){
    for(let step=0;step<16;step++){
      const a=step*Math.PI/8,xx=x+radius*Math.cos(a),zz=z+radius*Math.sin(a);
      if(clear(xx,zz))return [xx,zz];
    }
  }
  return [x,z];
}

// Top faces available for setting down a device. Dimensions and elevations are metres.
export const livingLandings=[
  {x:0,z:1.15,width:2.24,depth:.64,height:.588},
  {x:0,z:-.13,width:1.55,depth:.84,height:.506},
  {x:-2.23,z:0,width:.78,depth:1.35,height:.518}
];
export const sunroomLandings=[
  {x:-2.43,z:.52,width:2.35,depth:.76,height:.71,yaw:Math.PI*.49},
  {x:2.11,z:1.22,width:.89,depth:.76,height:.71,yaw:-.73*Math.PI},
  {x:-.23,z:.58,width:1.68,depth:1.1088,height:.56,oval:true}
];
export function landingAt(surfaces,x,z){
  let top=null;
  for(const s of surfaces){
    const angle=s.yaw||0,dx=x-s.x,dz=z-s.z;
    const u=2*(dx*Math.cos(angle)-dz*Math.sin(angle))/s.width;
    const v=2*(dx*Math.sin(angle)+dz*Math.cos(angle))/s.depth;
    const inside=s.oval ? u*u+v*v<=1 : Math.abs(u)<=1 && Math.abs(v)<=1;
    if(inside&&(!top||s.height>top.height))top=s;
  }
  return top;
}
export function landingRay(surfaces,pointAt,clear){
  let top=null;
  for(const s of surfaces){
    const p=pointAt(s.height);
    if(p && (!top||s.height>top.height) && landingAt([s],p.x,p.z))top={...p,height:s.height};
  }
  if(top)return top;
  const floor=pointAt(0);
  return floor&&clear(floor.x,floor.z)?{...floor,height:0}:null;
}
export function deviceElevation(surfaceHeight,kind){
  return surfaceHeight>0 ? surfaceHeight+(kind==='mobile'?.335:.215) : 1.12;
}
