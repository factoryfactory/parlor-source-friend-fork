import * as T from '../vendor/three.module.min.js';

const up = new T.Vector3(0, 1, 0);
const clamp = T.MathUtils.clamp;
const sides = {back:[0,0,1], front:[0,0,-1], left:[1,0,0], right:[-1,0,0]};

// Positive distance is inside the room. Ease across the plane to avoid popping at grazing angles.
export function visibilityAt(distance) {
  return T.MathUtils.smoothstep(distance, -.34, .20);
}
function smoothed(current, target, dt) {
  const next = T.MathUtils.lerp(current, target, 1-Math.exp(-12*Math.min(dt,.1)));
  return Math.abs(next-target)<.001 ? target : next;
}
function wallTag(o) {
  const tag=o.userData.parlorWall;
  if(tag===true || Object.hasOwn(sides,tag) || (Array.isArray(tag)&&tag.length===3&&tag.every(Number.isFinite)))return tag;
  const name=o.name.replace(/([a-z])([A-Z])/g,'$1_$2').toLowerCase();
  return /(^|[\W_])wall([\W_0-9]|$)/.test(name) ? true : null;
}
function wallPlane(node,tag,interior) {
  const box=new T.Box3().setFromObject(node), point=box.getCenter(new T.Vector3());
  let normal;
  if(tag!==true){
    normal=new T.Vector3().fromArray(Array.isArray(tag)?tag:sides[tag])
      .applyNormalMatrix(new T.Matrix3().getNormalMatrix(node.matrixWorld));
  }else{
    // Infer the wall's thin horizontal axis in node space, including rotated imported wall groups.
    const localBox=new T.Box3(),inverse=node.matrixWorld.clone().invert();
    node.traverse(o=>{
      if(!o.isMesh)return;
      o.geometry.computeBoundingBox();
      localBox.union(o.geometry.boundingBox.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,o.matrixWorld)));
    });
    const size=localBox.getSize(new T.Vector3());
    const worldUp=up.clone().transformDirection(inverse);
    const axes=['x','y','z'].sort((a,b)=>size[a]-size[b]);
    const axis=axes.find(k=>Math.abs(worldUp[k])<.8)||axes[0];
    normal=new T.Vector3();normal[axis]=1;
    normal.applyNormalMatrix(new T.Matrix3().getNormalMatrix(node.matrixWorld));
    if(normal.dot(interior.clone().sub(point))<0)normal.negate();
  }
  return new T.Plane().setFromNormalAndCoplanarPoint(normal,point);
}

// Each wall owns its fading materials. A frame, blind and pane can share one wall group.
function coating(meshes) {
  const copies=new Map(),bindings=[];
  function fork(original){
    if(!copies.has(original))copies.set(original,original.clone());
    return copies.get(original);
  }
  for(const mesh of meshes){
    const original=mesh.material;
    bindings.push([mesh,original]);
    mesh.material=Array.isArray(original)?original.map(fork):fork(original);
  }
  function apply(weight){
    for(const [base,m] of copies){
      m.opacity=base.opacity*weight;
      m.visible=base.visible && weight>.002;
      const transparent=base.transparent||weight<.999;
      if(m.transparent!==transparent){m.transparent=transparent;m.needsUpdate=true}
      m.depthWrite=base.depthWrite&&weight>=.999;
      if(m.map!==base.map){m.map=base.map;m.needsUpdate=true}
      if(base.userData.parlorNightColor && base.color)m.color.copy(base.color);
      if(base.emissive)m.emissiveIntensity=base.emissiveIntensity;
    }
  }
  return {apply,dispose(){for(const [mesh,m] of bindings)mesh.material=m;for(const m of copies.values())m.dispose()}};
}
export function createCutaway(root,tv,tvBacks=[]) {
  root.updateWorldMatrix(true,true);
  const interior=new T.Box3().setFromObject(root).getCenter(new T.Vector3());
  const tvSet=new Set(tvBacks);
  const walls=[];
  function visit(o,current){
    if(o===tv)return;
    const tag=current ? null : wallTag(o);
    if(tag){current={plane:wallPlane(o,tag,interior),meshes:[],weight:1};walls.push(current)}
    if(o.isMesh&&current&&!tvSet.has(o))current.meshes.push(o);
    for(const child of o.children)visit(child,current);
  }
  visit(root,null);
  for(const wall of walls)wall.coat=coating(wall.meshes);
  const shell=coating(tvBacks),normal=new T.Vector3(),position=new T.Vector3(),offset=new T.Vector3();
  const rearMaterial=new T.MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false});
  const rear=new T.Mesh(tv.geometry,rearMaterial);
  rear.rotation.y=Math.PI; // A second front-facing plane keeps text readable from the rear.
  rear.visible=false;rear.renderOrder=4;tv.add(rear);
  let rearWeight=0;
  return {
    update(cameraPosition,dt,streaming){
      for(const w of walls){
        w.weight=smoothed(w.weight,visibilityAt(w.plane.distanceToPoint(cameraPosition)),dt);
        w.coat.apply(w.weight);
      }
      tv.getWorldPosition(position);tv.getWorldDirection(normal);
      const distance=normal.dot(offset.subVectors(cameraPosition,position));
      rearWeight=smoothed(rearWeight,1-visibilityAt(distance),dt);
      shell.apply(1-rearWeight*(streaming?1:.78));
      rear.visible=Boolean(streaming&&rearWeight>.002);
      if(rear.visible){
        const map=tv.material.map;
        if(rearMaterial.map!==map){rearMaterial.map=map;rearMaterial.needsUpdate=true}
        rearMaterial.opacity=rearWeight*.93;
      }
    },
    dispose(){
      for(const w of walls)w.coat.dispose();
      shell.dispose();tv.remove(rear);rearMaterial.dispose();
    }
  };
}
