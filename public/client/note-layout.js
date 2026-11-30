export const wallWidth=6.76,wallDepth=5.52,wallHeight=3.18;
export const paperWidth=.37,paperHeight=.34;
export const noteRooms={
  sunroom:{wallZ:-2.652,wallX:-3.317,pad:{x:.15,y:.56,z:.82,angle:-.17}},
  living:{wallZ:-2.752,wallX:-3.178,pad:{x:.17,y:.506,z:-.17,angle:.13}}
};
export const noteColors={butter:'#ffe997',sage:'#c6d8a9',peach:'#ffbe9e',sky:'#b9dce6'};

// u increases to the right as seen from inside the room; v increases upward.
// A small separation from the plaster gives the paper a stable depth.
export function wallPoint(room,wall,u,v,lift=0){
  const r=noteRooms[room];
  return wall==='left'?[r.wallX+lift,v*wallHeight,(.5-u)*wallDepth]:
    [(u-.5)*wallWidth,v*wallHeight,r.wallZ+lift];
}
export function wallFace(room,wall){
  return [[0,1],[1,1],[0,0],[1,0]].map(([u,v])=>wallPoint(room,wall,u,v));
}
// Horizontal coordinates below are measured across the back wall (+X) or
// across the left wall (-Z). The exclusion rectangles describe fixed fittings.
const fittings={
  living:{back:[[-.985,.985,1.32,2.44],[-2.045,-1.435,1.555,2.345],[-1.34,1.34,0,.855]]},
  sunroom:{back:[[-.555,1.415,1.32,2.44],[-2.0,-1.22,1.51,2.45],[1.93,2.75,1.49,2.53],[-.98,1.70,0,.89]],
    left:[[-1.15,1.07,1.258,2.725],[-1.23,1.15,1.20,1.29],[1.295,2.465,1.27,1.62],[1.235,2.405,1.79,2.14]]}
};
export function validNotePoint(room,wall,u,v){
  wall??='back';
  if(!Object.hasOwn(noteRooms,room)||!['back','left'].includes(wall)||!Number.isFinite(u)||!Number.isFinite(v))return false;
  // The Living Room's full-height window has only a 0.18 m header and 0.22 m sill.
  if(room==='living'&&wall==='left')return false;
  const width=wall==='back'?wallWidth:wallDepth,x=(u-.5)*width,y=v*wallHeight;
  const angle=.038*Math.sin(u*37+v*8),co=Math.cos(angle),si=Math.abs(Math.sin(angle));
  const halfX=(co*paperWidth+si*paperHeight)/2,halfY=(co*paperHeight+si*paperWidth)/2;
  const l=x-halfX,r=x+halfX,b=y-halfY,t=y+halfY;
  const base=room==='sunroom' ? .192 : .12,cap=room==='sunroom' ? 3.148 : wallHeight;
  if(l< -width/2||r>width/2||b<base||t>cap)return false;
  return !fittings[room][wall].some(([x0,x1,y0,y1])=>l<x1&&r>x0&&b<y1&&t>y0);
}
// The closest positive intersection of a forward ray with actual paper planes.
// A renderer compares its visible scene depth before accepting this candidate.
export function noteRayTargets(room,origin,direction){
  if(!Object.hasOwn(noteRooms,room))return [];
  const result=[],r=noteRooms[room];
  for(const wall of ['back','left']){
    const axis=wall==='left'?'x':'z',plane=wall==='left'?r.wallX:r.wallZ;
    if(direction[axis]>=-.00001||origin[axis]<=plane)continue;
    const distance=(plane-origin[axis])/direction[axis];
    const u=wall==='left' ? .5-(origin.z+distance*direction.z)/wallDepth:.5+(origin.x+distance*direction.x)/wallWidth;
    const v=(origin.y+distance*direction.y)/wallHeight;
    if(validNotePoint(room,wall,u,v))result.push({distance,axis,action:{type:'place',wall,u,v}});
  }
  return result.sort((a,b)=>a.distance-b.distance);
}
