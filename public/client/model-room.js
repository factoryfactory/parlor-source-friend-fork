import {recordPhase} from './vinyl-art.js';
import {planFloor} from './navigation.js';
import * as T from '../vendor/three.module.min.js';
import {GLTFLoader} from '../vendor/GLTFLoader.js';
import {windowLighting} from './window-view.js';
import {inspectGLB} from './glb-format.js';
const tuple=(p,n)=>Array.isArray(p)&&p.length===n&&p.every(Number.isFinite);
export async function readRoom(bytes){
  inspectGLB(bytes);
  const {scene:root}=await new GLTFLoader().parseAsync(bytes,'');
  const bounds=new T.Box3().setFromObject(root),size=bounds.getSize(new T.Vector3());
  if(![size.x,size.y,size.z].every(n=>Number.isFinite(n)&&n>.02))throw Error('The room needs a usable floor and height.');
  const spec=root.userData.parlor||{},authored=tuple(spec.floor,2)&&spec.floor.every(n=>n>.2&&n<12),holder=new T.Group();
  if(!authored){const f=Math.min(6.8/size.x,5.4/size.z,3.7/size.y),mid=bounds.getCenter(new T.Vector3());holder.scale.setScalar(f);holder.position.set(-mid.x*f,-bounds.min.y*f,-mid.z*f)}
  holder.add(root);holder.updateMatrixWorld(true);
  const floor=authored?spec.floor:[size.x*holder.scale.x,size.z*holder.scale.z];
  const tuples=(ps,n)=>Array.isArray(ps)?ps.filter(p=>tuple(p,n)):[];
  const lights=tuples(spec.lights,3),spawns=tuples(spec.spawns,2),obstacles=tuples(spec.obstacles,4),glow=[];
  const landings=Array.isArray(spec.landings)?spec.landings.filter(s=>s &&
    [s.x,s.z,s.width,s.depth,s.height,s.yaw||0].every(Number.isFinite) &&
    s.width>0 && s.depth>0 && s.height>0 && s.height<5):[];
  const setWindowNight=windowLighting(root);
  let screen;const tvBacks=[];
  root.traverse(o=>{if(o.isLight)o.visible=false;if(!o.isMesh)return;o.receiveShadow=true;o.castShadow=!o.material?.transparent&&!o.material?.userData?.parlorNightColor;
    if(o.userData.parlorTVBack===true||/^tv[ _-]?(back|bezel|casing|chassis|frame)([._0-9-]|$)/i.test(o.name))tvBacks.push(o);
    if(!screen&&/^tv[ _-]?screen$/i.test(o.name)&&o.geometry.attributes.uv)screen=o;
    for(const m of [].concat(o.material))if(m.name==='LampGlow')glow.push(m);
  });
  let turntable,platter;
  root.traverse(o=>{if(!turntable&&o.userData.parlorTurntable===true)turntable=o});
  turntable?.traverse(o=>{if(!platter&&o.userData.parlorPlatter===true)platter=o});
  const platterAngle=platter?.rotation.y||0;
  function setRecordTime(seconds){if(platter)platter.rotation.y=platterAngle-recordPhase(seconds)}
  if(!landings.length){
    root.traverse(o=>{
      if(!o.isMesh||!/(?:seat[ _-]?cushion|table[ _-]?(?:slab|top)|^ottoman$|^sofa[ _-]?seat$)/i.test(o.name))return;
      const box=new T.Box3().setFromObject(o),size=box.getSize(new T.Vector3()),mid=box.getCenter(new T.Vector3());
      if(size.x>.12 && size.z>.12 && box.max.y>.1 && box.max.y<2.5)
        landings.push({x:mid.x,z:mid.z,width:size.x,depth:size.z,height:box.max.y});
    });
  }
  const group=new T.Group(),standby=new T.MeshBasicMaterial({color:0x252825});group.add(holder);
  let tv,aspect=16/9;
  if(screen){screen.geometry.computeBoundingBox();const b=screen.geometry.boundingBox,s=b.getSize(new T.Vector3());
    if(s.x>.001&&s.y>.001&&s.z<Math.min(s.x,s.y)*.08){tv=new T.Mesh(new T.PlaneGeometry(s.x,s.y),standby);tv.position.copy(b.getCenter(new T.Vector3()));tv.position.z=b.max.z+.001;screen.add(tv);tvBacks.push(screen);const scale=screen.getWorldScale(new T.Vector3());aspect=s.x*scale.x/(s.y*scale.y)}}
  if(!tv){const w=Math.min(floor[0]*.43,1.8),h=w*9/16;const frame=new T.Mesh(new T.BoxGeometry(w+.05,h+.05,.06),new T.MeshStandardMaterial({color:0x222222}));
    frame.position.set(0,Math.min(1.3,size.y*holder.scale.y*.56),-floor[1]/2+.16);group.add(frame);tvBacks.push(frame);tv=new T.Mesh(new T.PlaneGeometry(w,h),standby);tv.position.z=.032;frame.add(tv)}
  // A full-sized dark mat keeps the illustrated standby card out of the letterbox bars.
  let videoMatte;
  if(screen?.userData.parlorArtwork && tv.parent===screen){
    videoMatte=new T.Mesh(tv.geometry,standby);
    videoMatte.position.copy(tv.position);
    videoMatte.position.z-=.00045;
    videoMatte.visible=false;screen.add(videoMatte);tvBacks.push(videoMatte);
    tv.visible=false;
  }
  function setSharing(active){
    if(videoMatte){tv.visible=active;videoMatte.visible=active}
  }
  function dispose(){tv.material=standby;const geos=new Set(),mats=new Set(),maps=new Set();group.traverse(o=>{if(o.geometry)geos.add(o.geometry);if(o.material)for(const m of [].concat(o.material))mats.add(m)});for(const m of mats){for(const v of Object.values(m))if(v?.isTexture)maps.add(v);m.dispose()}for(const g of geos)g.dispose();for(const t of maps)t.dispose()}
  return {landings,group,tv,tvBacks,turntable,setRecordTime,setSharing,standby,aspect,lights,floor,spawns,dispose,clear(x,z){return planFloor({floor,obstacles},x,z)},setNight(on){setWindowNight(on);for(const m of glow)m.emissiveIntensity=on?2:.12}};
}
