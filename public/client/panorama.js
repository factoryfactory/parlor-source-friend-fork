import * as T from '../vendor/three.module.min.js';
import {createCityLayer} from './machine-city.js';
import {layers,landscapeUV,outdoors} from './outdoors.js';

function paneDescription(node) {
  const marker=node.userData.parlorWindow||node.userData.parlorPanorama;
  const legacy=/^Harbor[ _]window$/i.test(node.name)&&node.children.some(o=>o.material?.name==='Sky');
  const named=/^(?:Parlor[ _-]?Window|Window(?:[ _-]?(?:Pane|Glass))?)(?:[._ -]*\d+)?$/i.test(node.name);
  if(!marker&&!legacy&&!named)return null;
  const style=outdoors.slice(1).includes(marker?.style)?marker.style:legacy?'harbor':'hills';
  if([marker?.width,marker?.height].every(n=>Number.isFinite(n)&&n>0&&n<100))
    return {style,width:marker.width,height:marker.height};
  const proxy=node.isMesh?node:legacy?node.children.find(o=>o.material?.name==='Sky'):null;
  if(!proxy?.geometry)return null;
  proxy.geometry.computeBoundingBox();
  const b=proxy.geometry.boundingBox,s=b.getSize(new T.Vector3()),center=b.getCenter(new T.Vector3());
  if(legacy)return {style,width:s.x,height:s.y};
  const normalAxis=['x','y','z'].sort((a,b)=>s[a]-s[b])[0];
  const axes=normalAxis==='x'?['z','y']:normalAxis==='y'?['x','z']:['x','y'];
  if(s[normalAxis]>.12*Math.min(s[axes[0]],s[axes[1]])||s[axes[0]]<=0||s[axes[1]]<=0)return null;
  return {style,width:s[axes[0]],height:s[axes[1]],center,normalAxis};
}

export function createPanoramas(root, loadTexture = url => new T.TextureLoader().load(url)) {
  const panes=[], textures=new Map(),marked=[];
  root.traverse(node=>{const spec=paneDescription(node);if(spec)marked.push([node,spec])});
  const middle=new T.Box3().setFromObject(root).getCenter(new T.Vector3());
  for(const [node,spec] of marked){
    const originals=node.children.filter(o=>o.visible&&o.material?.userData?.parlorNightColor);
    originals.forEach(o=>{o.visible=false});
    const aperture=new T.Group();
    if(spec.center)aperture.position.copy(spec.center);
    if(spec.normalAxis==='x')aperture.rotation.y=Math.PI/2;
    if(spec.normalAxis==='y')aperture.rotation.x=-Math.PI/2;
    node.add(aperture);
    aperture.updateWorldMatrix(true,false);
    const toRoom=middle.clone().sub(aperture.getWorldPosition(new T.Vector3()));
    if(aperture.getWorldDirection(new T.Vector3()).dot(toRoom)<0)aperture.rotateY(Math.PI);
    // Replace the marker's own surface only. Its frame and children stay in place.
    const proxyMaterial=node.isMesh?node.material:null;
    if(proxyMaterial)node.material=new T.MeshBasicMaterial({visible:false});
    const surfaces=layers.map(({name},i)=>{
      const geometry=new T.PlaneGeometry(spec.width,spec.height,16,8);
      const material=new T.MeshBasicMaterial({alphaTest:i===2 ? .015 : (i ? .4 : 0),transparent:i===2,side:T.FrontSide});
      const mesh=new T.Mesh(geometry,material);
      mesh.name='Panorama '+name;
      mesh.position.z=-.014+i*.003;
      aperture.add(mesh);
      return {mesh,material,geometry};
    });
    aperture.updateWorldMatrix(true,false);
    const vertices=surfaces[0].geometry.attributes.position;
    const points=Array.from({length:vertices.count},(_,i)=>
      new T.Vector3().fromBufferAttribute(vertices,i).applyMatrix4(aperture.matrixWorld));
    panes.push({node,aperture,spec,surfaces,points,originals,proxyMaterial});
  }
  const radiusScale=panes.reduce((scale,pane)=>pane.points.reduce((r,p)=>Math.max(r,Math.hypot(p.x,p.z)/(layers[3].radius-.2)),scale),1);
  const roomDefault=panes[0]?.spec.style||'hills';
  let chosen='auto',night=false;
  const animated=new Map();
  const lastEye=new T.Vector3(Infinity,Infinity,Infinity),ray=new T.Vector3(),uv={x:0,y:0};
  function maps(){
    for(const {surfaces} of panes)surfaces.forEach(({material},i)=>{
      const style=chosen==='auto'?roomDefault:chosen;
      const url='/art/panorama/'+style+'-'+(night?'night':'day')+'-'+layers[i].name+'.webp';
      if(!textures.has(url)){
        const map=loadTexture(url);map.colorSpace=T.SRGBColorSpace;map.wrapS=T.RepeatWrapping;
        textures.set(url,map);
      }
      const map=style==='uprising'&&i===2&&animated.has(night)?animated.get(night).map:textures.get(url);
      if(material.map!==map){material.map=map;material.needsUpdate=true}
    });
  }
  function animateCity(){
    if((chosen==='auto'?roomDefault:chosen)!=='uprising'||!panes.length)return;
    let city=animated.get(night);
    if(!city){
      const source=textures.get('/art/panorama/uprising-'+(night?'night':'day')+'-middle.webp')?.image;
      if(!source?.width)return;
      const painter=createCityLayer(night,source);
      const map=new T.CanvasTexture(painter.canvas);
      map.colorSpace=T.SRGBColorSpace;map.wrapS=T.RepeatWrapping;
      map.generateMipmaps=false;map.minFilter=T.LinearFilter;
      city={painter,map};animated.set(night,city);maps();
    }
    if(city.painter.update())city.map.needsUpdate=true;
  }
  maps();
  return {
    get available(){return panes.length>0},
    setStyle(value){if(outdoors.includes(value)){chosen=value;maps()}},
    setNight(value){night=value;maps()},
    update(eye){
      animateCity();
      if(lastEye.distanceToSquared(eye)<1e-12)return;
      lastEye.copy(eye);
      for(const {surfaces,points} of panes)surfaces.forEach(({geometry},layer)=>{
        const attr=geometry.attributes.uv;
        let anchor;
        for(let i=0;i<points.length;i++){
          const p=points[i];ray.subVectors(p,eye);
          landscapeUV(p,ray,layers[layer].radius*radiusScale,uv);
          anchor??=uv.x;
          attr.setXY(i,uv.x+Math.round(anchor-uv.x),uv.y);
        }
        attr.needsUpdate=true;
      });
    },
    dispose(){
      for(const {node,aperture,surfaces,originals,proxyMaterial} of panes){
        originals.forEach(o=>{o.visible=true});
        if(proxyMaterial){node.material.dispose();node.material=proxyMaterial}
        for(const {geometry,material} of surfaces){geometry.dispose();material.dispose()}
        aperture.removeFromParent();
      }
      for(const {map} of animated.values())map.dispose();
      for(const map of textures.values())map.dispose();
    }
  };
}
