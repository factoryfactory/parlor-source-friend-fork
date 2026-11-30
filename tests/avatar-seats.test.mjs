import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../public/vendor/three.module.min.js';
import {deviceModel} from '../public/client/interior.js';
import {planFloor,sunroomFloor} from '../public/client/navigation.js';
import {seatTints,isSeat,modelSpawns,livingSpawns,sunroomSpawns,validTransform,headsetFaces} from '../public/client/avatar-seats.js';

test('The four seats have distinct appearances and placements, including models with two authored spawns',async()=>{
  const plan=JSON.parse(await readFile('public/art/orbit/living-floor.json','utf8'));
  const clear=(x,z)=>planFloor(plan,x,z);
  assert.deepEqual(modelSpawns({...plan,clear}),livingSpawns);
  for(const positions of [sunroomSpawns,livingSpawns])assert.equal(new Set(positions.map(p=>p.join(','))).size,4);
  assert.ok([2,3].every(i=>clear(...livingSpawns[i])&&sunroomFloor(...sunroomSpawns[i])));
  assert.equal(new Set(seatTints).size,4);
  assert.ok([-1,4,1.5,'3'].every(i=>!isSeat(i)));
  for(const seat of [0,1,2,3]){
    assert.ok(isSeat(seat));const model=deviceModel('mobile',seat),tint=new T.Color(seatTints[seat]);
    assert.ok(model.body.children.some(o=>o.material.color.equals(tint)));
    const p=model.g.position;assert.deepEqual([p.x,p.z],sunroomSpawns[seat]);
  }
  const tiny={floor:[2,2],spawns:[],clear:(x,z)=>x*x+z*z<.4};
  const generated=modelSpawns(tiny);assert.ok(generated.every(p=>tiny.clear(...p)));
  assert.equal(new Set(generated.map(p=>p.join(','))).size,4);
});
test('Fallback VR geometry follows each remote head and its two independent controllers',()=>{
  const head={p:[1,1.6,-.7],q:[0,Math.SQRT1_2,0,Math.SQRT1_2]};
  const left={p:[.6,1.1,-.5],q:[0,0,0,1]},right={p:[1.3,1.25,-.4],q:[0,0,0,1]};
  assert.ok(validTransform(head)&&validTransform(left));assert.ok(!validTransform({p:[0,0,0],q:[9,0,0,1]}));
  const faces=headsetFaces({seat:3,head,hands:[left,right]});assert.equal(faces.length,18);
  assert.equal(faces[0].color,seatTints[3]);
  for(const [i,transform] of [head,left,right].entries()){
    const mean=new T.Vector3(),points=faces.slice(i*6,i*6+6).flatMap(f=>f.points);
    for(const p of points)mean.add(new T.Vector3(...p));mean.divideScalar(points.length);
    assert.ok(mean.distanceTo(new T.Vector3(...transform.p))<1e-8);
  }
  assert.equal(headsetFaces({seat:2,x:0,y:1.12,z:0}).length,6);
});
