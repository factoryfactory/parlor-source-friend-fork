import {readFileSync} from 'node:fs';
import {layers,landscapeUV} from '../public/client/outdoors.js';
const {points,eyes}=JSON.parse(readFileSync(0,'utf8'));
console.log(JSON.stringify(eyes.map(eye=>layers.map(({name,radius})=>{
  let anchor;
  const uv=points.map(([x,y,z])=>{
    const coord=landscapeUV({x,y,z},{x:x-eye[0],y:y-eye[1],z:z-eye[2]},radius,{});
    anchor??=coord.x;return [coord.x+Math.round(anchor-coord.x),coord.y];
  });
  return {name,uv};
}))));
