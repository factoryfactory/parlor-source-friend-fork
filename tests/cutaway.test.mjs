import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../public/vendor/three.module.min.js';
import {createPanoramas} from '../public/client/panorama.js';
import {createCutaway} from '../public/client/cutaway.js';
import {readRoom} from '../public/client/model-room.js';
import {furnish} from '../public/client/interior.js';

function settle(controller,point,playing=true){
  for(let i=0;i<90;i++)controller.update(point,1/60,playing);
}
function checkRoom(room){
  // A 70 CSS-pixel swipe changes yaw by .42 at the actual orbit sensitivity.
  // Measure the motion relative to the frame, in visible window widths.
  const panoramas=createPanoramas(room.group,()=>new T.Texture());
  const portal=room.group.getObjectByName('Panorama sky');
  const shore=room.group.getObjectByName('Panorama near');
  const cameraAt=yaw=>new T.Vector3(12.35*Math.cos(.43)*Math.sin(yaw),
    1.1+12.35*Math.sin(.43),12.35*Math.cos(.43)*Math.cos(yaw));
  function samples(yaw){
    panoramas.update(cameraAt(yaw));
    return [portal,shore].map(o=>{
      const uv=o.geometry.attributes.uv;
      return {center:uv.getX(76),width:Math.abs(uv.getX(84)-uv.getX(68))};
    });
  }
  const initial=samples(.59),rotated=samples(1.01);
  const travel=initial.map((v,i)=>{const delta=v.center-rotated[i].center;return Math.abs(delta-Math.round(delta))/v.width});
  assert.ok(travel[0]>.35 && travel[1]>.10 && travel[0]>travel[1]*1.7,JSON.stringify(travel));
  assert.deepEqual(samples(.59),initial);
  panoramas.setNight(true);assert.deepEqual(samples(1.01),rotated);
  panoramas.setStyle('alpine');assert.deepEqual(samples(.59),initial);
  panoramas.dispose();assert.equal(room.group.getObjectByName('Panorama sky'),undefined);
  const controller=createCutaway(room.group,room.tv,room.tvBacks),window=[],back=[];
  room.group.traverse(o=>{
    if(o.userData.parlorWall==='left')o.traverse(child=>{if(child.isMesh)window.push(child)});
    if(o.userData.parlorWall==='back')o.traverse(child=>{if(child.isMesh)back.push(child)});
  });
  assert.ok(back.length&&window.length);
  // Keep a sightline fixed on one spot on the opening and move the observer.
  // At normal incidence the disc is visible. At an angle it moves past that spot.
  const disc=window.find(o=>o.material.name==='Sun and moon');
  const sky=window.find(o=>o.material.name==='Sky');
  const framePoint=new T.Box3().setFromObject(disc).getCenter(new T.Vector3());
  framePoint.x=disc.parent.getWorldPosition(new T.Vector3()).x;
  function sightline(zOffset) {
    const camera=framePoint.clone().add(new T.Vector3(4,0,zOffset));
    const ray=new T.Raycaster(camera,framePoint.clone().sub(camera).normalize());
    return ray.intersectObjects(window,false)[0]?.object;
  }
  assert.equal(sightline(0),disc);
  assert.equal(sightline(3.1),sky);
  const day=sky.material.color.clone();
  room.setNight(true);
  controller.update(new T.Vector3(5,5,8),1/60,false);
  assert.equal(sky.material.color.getHexString(),'465078');
  room.setNight(false);
  controller.update(new T.Vector3(5,5,8),1/60,false);
  assert.ok(sky.material.color.equals(day));
  const texture=new T.Texture(),original=room.tv.material;
  room.tv.material=new T.MeshBasicMaterial({map:texture});
  room.setSharing?.(true);
  const front=new T.Vector3(5,5,8),behind=new T.Vector3(2,3,-9),left=new T.Vector3(-9,3,4);
  settle(controller,front);
  controller.update(behind,1/60,true);
  assert.ok(back[0].material.opacity>0&&back[0].material.opacity<1,'fade takes multiple frames');
  settle(controller,behind);
  assert.ok(back.every(o=>!o.material.visible));assert.ok(window.every(o=>o.material.visible));
  const rear=room.tv.children.find(o=>o.geometry===room.tv.geometry);
  assert.ok(rear.visible);assert.equal(rear.material.map,texture);
  assert.equal(rear.getWorldDirection(new T.Vector3()).dot(room.tv.getWorldDirection(new T.Vector3())),-1);
  assert.ok(room.tvBacks.every(o=>!o.material.visible));
  settle(controller,left);
  assert.ok(window.every(o=>!o.material.visible));assert.ok(back.every(o=>o.material.visible));assert.ok(!rear.visible);
  settle(controller,behind,false);assert.ok(!rear.visible);
  settle(controller,front,false);assert.ok(window.every(o=>o.material.visible));
  controller.dispose();assert.ok(!room.tv.children.includes(rear));room.tv.material.dispose();room.tv.material=original;
}
test('living room cutaway works from all sides and leaves its shared screen readable',async()=>{
  const bytes=await readFile('public/models/champagne.glb');
  const room=await readRoom(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));checkRoom(room);room.dispose();
});
test('Sunroom walls, mounted furnishings and TV transition as separate assemblies',()=>{
  // The scene uses canvas-painted artwork. Only mesh behaviour is under test.
  const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]||(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  try{checkRoom(furnish(new T.Group()))}finally{delete globalThis.document}
});
test('rotated uploaded wall groups fade without changing a shared furniture material',()=>{
  const root=new T.Group(),wall=new T.Group();wall.name='Wall_01';wall.position.set(2,0,0);wall.rotation.y=Math.PI/2;
  const material=new T.MeshStandardMaterial(),panel=new T.Mesh(new T.BoxGeometry(4,2,.1),material);
  wall.add(panel);root.add(wall);const trim=panel.clone();trim.scale.set(.8,.04,1.2);wall.add(trim);
  const chair=new T.Mesh(new T.BoxGeometry(.5,.5,.5),material);root.add(chair);
  const tv=new T.Mesh(new T.PlaneGeometry(1,.6),material);root.add(tv);
  const controller=createCutaway(root,tv);settle(controller,new T.Vector3(6,2,0),false);
  assert.equal(panel.material.visible,false);assert.equal(trim.material.visible,false);
  assert.equal(chair.material.visible,true);controller.dispose();assert.equal(panel.material,material);
});

test('window markers use one outdoor world on adjacent panes and perpendicular walls',()=>{
  const room=new T.Group();
  for(const [x,z,yaw] of [[-1,-2,0],[1,-2,0],[-2,0,Math.PI/2]]){
    const marker=new T.Group();marker.userData.parlorWindow={width:2,height:1};
    marker.position.set(x,1.5,z);marker.rotation.y=yaw;room.add(marker);
  }
  const pane=new T.Mesh(new T.BoxGeometry(.01,1,2),new T.MeshStandardMaterial());
  pane.name='Window_Pane';pane.position.set(2,1.5,0);room.add(pane);
  const nodes=room.children.slice(),original=pane.material,urls=[];
  const ctl=createPanoramas(room,url=>{urls.push(url);return new T.Texture()});
  ctl.setStyle('alpine');ctl.setNight(true);
  ctl.update(new T.Vector3(0,1.5,0));
  const skies=nodes.map(o=>o.getObjectByName('Panorama sky'));
  assert.ok(skies.every(Boolean));
  const U=(i,n)=>skies[i].geometry.attributes.uv.getX(n);
  const turns=(a,b)=>Math.abs((a-b)-Math.round(a-b));
  assert.ok(turns(U(0,84),U(1,68))<.00001,'a shared window edge samples the same longitude');
  assert.ok(Math.abs(turns(U(2,76),U(3,76))-.5)<.001,'opposite walls see opposite directions');
  assert.ok(urls.some(url=>url.includes('alpine-night-sky')));
  ctl.dispose();assert.equal(pane.material,original);
});
