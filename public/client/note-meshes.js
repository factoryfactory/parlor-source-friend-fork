import * as T from '../vendor/three.module.min.js';
import {visibilityAt} from './cutaway.js';
import {noteSurfaces,noteArt} from './note-objects.js';
import {noteRooms,noteRayTargets} from './note-layout.js';

// Intersect only a visible plaster mesh at its painted plane. Registered wall
// groups also contain trim and artwork, so ancestry alone is insufficient.
export function meshWallTarget(room,ray,closest){
  const {origin,direction}=ray,targets=noteRayTargets(room,origin,direction);
  if(!targets.length)return null;
  const hit=closest();if(!hit)return null;
  let wall;
  for(let o=hit.object;o;o=o.parent)if(o.userData.parlorWall)wall=o.userData.parlorWall;
  for(const {action,distance,axis} of targets){
    const gap=(hit.distance-distance)*Math.abs(direction[axis]);
    if(wall===action.wall&&gap>=-.001&&gap<=.014)return action;
  }
  return null;
}

export function noteMeshes(){
  const group=new T.Group();group.name='Room stationery';
  let roomId,signature;
  const wallMeshes={back:[],left:[]},fade={back:1,left:1};
  function set(room,notes){
    const key=JSON.stringify([room,notes.map(n=>[n.id,n.wall,n.createdRevision,n.revision,n.u,n.v,n.color,n.text])]);
    if(key===signature)return;
    signature=key;roomId=room;wallMeshes.back=[];wallMeshes.left=[];
    for(const o of group.children){o.geometry.dispose();o.material.map.dispose();o.material.dispose()}
    group.clear();
    for(const face of noteSurfaces(room,notes)){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(face.points.flat(),3));
      geo.setAttribute('uv',new T.Float32BufferAttribute([0,1,1,1,0,0,1,0],2));
      geo.setIndex([0,2,1,1,2,3]);geo.computeVertexNormals();
      const texture=new T.CanvasTexture(noteArt(face));texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
      const onWall=face.kind==='note';
      const mat=new T.MeshStandardMaterial({map:texture,roughness:.94,transparent:onWall,alphaTest:.025,side:onWall?T.DoubleSide:T.FrontSide});
      const mesh=new T.Mesh(geo,mat);mesh.userData.noteAction=face.action;mesh.receiveShadow=true;
      if(onWall){
        wallMeshes[face.wall].push(mesh);mat.opacity=fade[face.wall];mesh.visible=mat.opacity>.005;
        mesh.renderOrder=face.layer+1;
      }
      group.add(mesh);
    }
    group.updateMatrixWorld(true);
  }
  function update(eye,dt){
    for(const wall of ['back','left']){
      if(!wallMeshes[wall].length)continue;
      const r=noteRooms[roomId],distance=wall==='back'?eye.z-r.wallZ:eye.x-r.wallX;
      const target=visibilityAt(distance);
      fade[wall]+=(target-fade[wall])*(1-Math.exp(-12*Math.min(dt,.1)));
      if(Math.abs(fade[wall]-target)<.001)fade[wall]=target;
      for(const mesh of wallMeshes[wall]){mesh.visible=fade[wall]>.005;mesh.material.opacity=fade[wall]}
    }
  }
  return {group,set,update};
}
