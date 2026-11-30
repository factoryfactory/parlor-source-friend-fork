import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../public/vendor/three.module.min.js';
import {furnish} from '../public/client/interior.js';
import {readRoom} from '../public/client/model-room.js';
import {noteRooms,validNotePoint,wallPoint} from '../public/client/note-layout.js';
import {noteSurfaces,facesViewer} from '../public/client/note-objects.js';
import {noteMeshes,meshWallTarget} from '../public/client/note-meshes.js';

const note={id:'first',u:.7054321,v:.6298765,text:'Tea at five',color:'sky',createdRevision:2,revision:8};
const dummyContext=new Proxy({measureText:text=>({width:String(text).length*11})},{get:(o,k)=>o[k]||(()=>{})});
const fakeDocument=()=>({createElement:()=>({getContext:()=>dummyContext})});
function shoot(room,id,wall,u,v,dist=1) {
 const direction=new T.Vector3(wall==='left'?-1:0,0,wall==='back'?-1:0);
 const origin=new T.Vector3(...wallPoint(id,wall,u,v)).addScaledVector(direction,-dist);
 const ray=new T.Raycaster(origin,direction);
 return meshWallTarget(id,ray.ray,()=>ray.intersectObject(room.group,true).find(h=>h.object.visible&&h.object.material.visible));
}

test('Free wall rays keep continuous coordinates, reject the TV, glass and occlusion, and select both Sunroom walls',async()=>{
 globalThis.document=fakeDocument();
 try{
   const bytes=await readFile('public/models/champagne.glb');
   const living=await readRoom(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)),sunroom=furnish(new T.Group());
   for(const [room,id,u] of [[living,'living',.7156328],[sunroom,'sunroom',.3685553]]){
     room.group.updateMatrixWorld(true);
     for(const v of [.606789,.607889,.656981]){
       const hit=shoot(room,id,'back',u,v);assert.equal(hit?.wall,'back');
       assert.ok(Math.abs(hit.u-u)<1e-7&&Math.abs(hit.v-v)<1e-7);
     }
     assert.equal(shoot(room,id,'back',.54,.60),null);
     assert.equal(shoot(room,id,'left',.5,.6),null);
     assert.ok(!validNotePoint(id,'back',.0001,.7));
     const p=wallPoint(id,'back',u,.607889),blocker=new T.Mesh(new T.BoxGeometry(.2,.2,.05),new T.MeshBasicMaterial());
     blocker.position.fromArray(p);blocker.position.z+=.25;room.group.add(blocker);room.group.updateMatrixWorld(true);
     assert.equal(shoot(room,id,'back',u,.607889),null);
   }
   const left=shoot(sunroom,'sunroom','left',.181234,.749876);
   assert.ok(left);assert.equal(left.wall,'left');assert.ok(Math.abs(left.u-.181234)<1e-7);
   assert.ok(!validNotePoint('living','left',.82,.71));
   living.dispose();
 }finally{delete globalThis.document}
});
test('Overlapping paper keeps creation order across edits and fades on its own support wall',()=>{
 globalThis.document=fakeDocument();
 try{
   const papers=noteMeshes(),room='sunroom';
   const a={...note,u:.3685553},b={...a,id:'later',createdRevision:3,revision:3},side={...a,id:'side',wall:'left',u:.181234,v:.749876};
   const faces=noteSurfaces(room,[b,side,a],true);
   assert.equal(faces.filter(f=>f.kind==='note').length,3);
   assert.equal(faces.some(f=>f.kind==='target'),false);
   const back=faces.filter(f=>f.wall==='back');assert.deepEqual(back.map(f=>f.note.id),['first','later']);
   assert.ok(back[1].points[0][2]>back[0].points[0][2]);
   assert.equal(facesViewer(back[1],{x:0,y:1,z:-4}),false);
   papers.set(room,[b,side,a],true);
   const p=new T.Vector3(...wallPoint(room,'back',a.u,a.v));p.z+=.5;
   const hit=new T.Raycaster(p,new T.Vector3(0,0,-1)).intersectObject(papers.group,true)[0];
   assert.equal(hit.object.userData.noteAction.id,'later');
   for(let i=0;i<20;i++)papers.update({x:0,z:-4},.1);
   assert.equal(hit.object.visible,false);
   assert.equal(papers.group.children.find(m=>m.userData.noteAction.id==='side').visible,true);
   const pad=noteRooms[room].pad,aim=new T.Raycaster(new T.Vector3(pad.x,2,pad.z),new T.Vector3(0,-1,0));
   assert.equal(aim.intersectObject(papers.group,true)[0].object.userData.noteAction.type,'pad');
   papers.set('custom',[],false);assert.equal(papers.group.children.length,0);
 }finally{delete globalThis.document}
});
