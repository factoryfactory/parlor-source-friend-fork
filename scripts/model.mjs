import * as T from '../public/vendor/three.module.min.js';
import {RoundedBoxGeometry} from '../public/vendor/RoundedBoxGeometry.js';
import {mergeGeometries} from '../public/vendor/BufferGeometryUtils.js';
import {GLTFExporter} from './GLTFExporter.js';
import {sunroomDimensions,mediaConsole,turntableModel} from '../public/client/interior.js';
import {livingLandings} from '../public/client/navigation.js';
import {decks} from '../public/client/vinyl-art.js';
import {windowView} from '../public/client/window-view.js';
import {writeFile} from 'node:fs/promises';
globalThis.FileReader=class {readAsArrayBuffer(b){b.arrayBuffer().then(buf=>{this.result=buf;this.onloadend()})}};
const room=new T.Scene(),colors=new Map();
function material(c){if(typeof c!=='string')return c;if(!colors.has(c))colors.set(c,new T.MeshStandardMaterial({color:c,roughness:.75}));return colors.get(c)}
function mesh(n,g,c,x,y,z){const o=new T.Mesh(g,material(c));o.name=n;o.position.set(x,y,z);room.add(o);return o}
function box(n,x,y,z,w,h,d,c,r=0){return mesh(n,r?new RoundedBoxGeometry(w,h,d,2,Math.min(r,w/2,h/2,d/2)):new T.BoxGeometry(w,h,d),c,x,y,z)}
function cyl(n,x,y,z,rt,rb,h,c){return mesh(n,new T.CylinderGeometry(rt,rb,h,28),c,x,y,z)}
function oval(n,x,y,z,a,b,d,c){const o=mesh(n,new T.SphereGeometry(1,20,14),c,x,y,z);o.scale.set(a,b,d);return o}
function rod(n,a,b,r,c){const p=new T.Vector3(...a),q=new T.Vector3(...b),v=q.clone().sub(p),o=cyl(n,...p.lerp(q,.5).toArray(),r,r,v.length(),c);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return o}
const {width:W,depth:D,height:H,plinthWidth,plinthDepth}=sunroomDimensions;
const L=-W/2,B=-D/2;
const wall='#e6dcc8',trim='#f0e4ca',wood='#a9815f',gray='#babbb0',bronze='#4c453a',walnut='#765138';
box('Oak plinth',0,-.160,0,plinthWidth,.29,plinthDepth,wood,.051);
for(let row=0;row<17;row++){let x=L;for(let j=0;x<W/2-.001;j++){const len=Math.min(W/2-x,j===0?.65+(row%3)*.41:1.77);box('Oak board',x+len/2,-.008,B+(row+.5)*D/17,len-.003,.016,D/17-.003,['#c59e79','#c8a480','#c49c77','#ceaa86'][(row+j)%4]);x+=len}}
box('Back wall',0,H/2,B-.05,W+.1,H,.10,wall);box('Straight baseboard',0,.06,B+.008,W,.12,.016,trim);
// Seat the entire recess on the oak plinth and finish its cut edges with the frame.
const windowX=L+.178, frameX=L+.044;
box('Window header',frameX,H-.09,0,.30,.18,D,wall);
box('Window sill',frameX,.11,0,.30,.22,D,trim);
for(let k=0;k<=3;k++){
  const end=k===0||k===3;
  box('Window post',end?frameX:windowX,H/2,B+k*D/3,end?.30:.07,H-.32,.052,trim);
}
for(let k=0;k<3;k++){
  const z=B+(k+.5)*D/3;
  for(let j=0;j<12;j++)box('Blind',windowX+.015,H-1.17+j*.086,z,.071,.030,D/3-.038,trim);
}
const landscape = windowView(D-.052, H-.40, .256, true);
landscape.position.set(windowX, (H+.04)/2, 0);
landscape.rotation.y = Math.PI/2;
for(let k=0;k<3;k++)box('Window rail',windowX+.012,1.28,B+(k+.5)*D/3,.074,.044,D/3-.04,trim);
const rw=4.72,rd=3.41,rx=.30,rz=.12;
box('Rectangular rug',rx,.011,rz,rw,.022,rd,'#cebaa1');
const geo=new T.PlaneGeometry(rw,rd,120,72);geo.rotateX(-Math.PI/2);const pos=geo.attributes.position,cols=[];
for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i),v=.5+.5*Math.cos(5.6*z+1.6*Math.sin(x*1.6+z*.62)+2.35*Math.sin(.72*x));pos.setY(i,.006*v);const c=new T.Color('#cbbba3').lerp(new T.Color('#f0dfc2'),v**.48);cols.push(c.r,c.g,c.b)}
geo.computeVertexNormals();geo.setAttribute('color',new T.Float32BufferAttribute(cols,3));mesh('Carved wool',geo,new T.MeshStandardMaterial({vertexColors:true,roughness:1}),rx,.0221,rz);
const sw=2.62,sz=1.23;
const baseSofaWidth=7.95*.3048;
const sofaStart=room.children.length;
for(const s of [-1,1]){const x=s*(baseSofaWidth-.07)/4;box('Sofa base',x,.29,sz,baseSofaWidth/2-.014,.31,.93,gray,.076);box('Sofa back',x,.59,sz+.36,baseSofaWidth/2-.014,.62,.24,gray,.105);box('Seat cushion',x,.483,sz-.083,baseSofaWidth/2-.105,.21,.68,'#d0ccc4',.076);box('Arm',s*(baseSofaWidth/2-.07),.54,sz,.17,.44,.92,gray,.083);box('Pillow',s*.63,.73,sz+.18,.49,.37,.17,s<0?'#688674':'#c58d69',.083).rotation.set(.16,s*.09,s*.09);for(const z of [-.34,.34])cyl('Sofa leg',s*(baseSofaWidth/2-.14),.087,sz+z,.021,.014,.12,bronze)}
const sofaScale=sw/baseSofaWidth;
for(const o of room.children.slice(sofaStart)){
  o.position.x*=sofaScale;o.position.y=(o.position.y-.027)*sofaScale+.028;
  o.position.z=sz+(o.position.z-sz)*sofaScale;o.scale.multiplyScalar(sofaScale);
}
box('Ottoman',-2.23,.363,0,.78,.31,1.35,'#c8c4bc',.078);
for(const x of [-2.54,-1.92])for(const z of [-.59,.59]){const floor=x>-2.4?.028:0;cyl('Ottoman foot',x,(.21+floor)/2,z,.024,.016,.21-floor,bronze)}
const tableZ=-.13;
box('Table slab',0,.465,tableZ,1.55,.082,.84,'#bb9169',.032);
for(const x of [-.51,.51])box('Table support',x,.226,tableZ,.10,.396,.66,'#aa7749',.012);
cyl('Coaster',.49,.512,tableZ+.10,.05,.05,.012,'#878078');
const cz=B+.017+.325;
const cabinet=mediaConsole();
cabinet.position.set(0,-.035,cz); // Sunroom feet begin 35 mm above its origin.
room.add(cabinet,turntableModel(decks.living).turntable);
const consoleTop=.890+cabinet.position.y;
const tw=1.86,th=tw*9/16,tz=B+.075,tvHeight=1.88;
box('TV bezel',0,tvHeight,tz,1.97,1.12,.087,'#323d37',.055);
mesh('TVScreen',new T.PlaneGeometry(tw,th),'#292b29',0,tvHeight,tz+.045);
// A flat, ink-colour illustration framed just clear of the fig canopy.
const px=-1.74,py=1.95,pz=B+.057;
box('Print frame',px,py,pz,.61,.79,.057,'#9e7450',.012);
box('Print paper',px,py,pz+.033,.55,.73,.015,'#eddfbe');
const disc=mesh('Print sun',new T.CircleGeometry(.068,32),'#c97c54',px+.077,py+.119,pz+.044);
function ribbon(name,cx,cy,z,r,stroke,c){
  const g=new T.RingGeometry(r-stroke,r,40,1,0,Math.PI);
  mesh(name,g,c,cx,cy,z);
}
for(let j=0;j<4;j++){
  const r=.17-j*.033,c=['#67887a','#d69a67','#ac6b4f','#d5b382'][j];
  ribbon('Print arch',px,py-.012,pz+.045,r,.021,c);
  for(const sign of [-1,1])box('Print stripe',px+sign*(r-.0105),py-.113,pz+.045,.021,.202,.001,c);
}
// The screen's artwork is in a single shallow UV-mapped mesh. A live share overlays it.
const screen=room.getObjectByName('TVScreen'),art=[];
function ink(g,c){const rgb=new T.Color(c),p=g.attributes.position;g.setAttribute('color',new T.Float32BufferAttribute(Array.from({length:p.count},()=>rgb.toArray()).flat(),3));art.push(g.index?g.toNonIndexed():g)}
ink(new T.PlaneGeometry(tw,th),'#24473e');
for(let j=0;j<6;j++){const r=.135+j*.053;const g=new T.RingGeometry(r,r+.023,48,1,0,Math.PI);g.translate(.398,-.31,.0002);ink(g,['#dbbd8e','#dcaa77','#ca8c62','#ae735c','#809782','#547769'][j])}
screen.geometry.dispose();screen.geometry=mergeGeometries(art);screen.material=new T.MeshBasicMaterial({vertexColors:true});screen.userData.parlorArtwork=true;
box('Book cloth',-.31,.522,tableZ+.02,.27,.031,.185,'#ad7259',.008).rotation.y=-.12;
box('Book linen',-.303,.547,tableZ+.017,.245,.022,.166,'#d6c7a4',.006).rotation.y=-.08;
const glow=new T.MeshStandardMaterial({name:'LampGlow',color:'#fff0c9',emissive:'#ffcc89',emissiveIntensity:.12}),brass=new T.MeshStandardMaterial({color:'#c9a253',metalness:.55,roughness:.31});
function lampStem(x,z,h,base,stemRadius){
  cyl('Weighted foot',x,.036,z,base-.012,base,.072,bronze);
  cyl('Foot collar',x,.081,z,.047,.055,.024,brass);
  rod('Lamp stem',[x,.092,z],[x,h,z],stemRadius,bronze);
}
function groupParts(name,start){
  const group=new T.Group();group.name=name;
  group.add(...room.children.slice(start));room.add(group);
}
const lx=1.96,lz=B+.42,champagneHeight=1.70;
let start=room.children.length;
lampStem(lx,lz,champagneHeight,.202,.019);
// A broad, low glass canopy keeps the profile of the table-lamp reference.
const glassProfile=[[.001,-.064],[.166,-.064],[.205,-.056],[.225,-.036],[.23,-.006],
  [.226,.021],[.209,.043],[.176,.058],[.108,.065],[.001,.066]];
mesh('Champagne canopy',new T.LatheGeometry(glassProfile.map(p=>new T.Vector2(...p)),48),
  new T.MeshPhysicalMaterial({color:'#d3aa72',transparent:true,opacity:.55,roughness:.16,depthWrite:false,side:T.DoubleSide}),
  lx,champagneHeight,lz);
cyl('Diffuser',lx,champagneHeight-.017,lz,.137,.134,.043,glow);
cyl('Brass gallery',lx,champagneHeight+.014,lz,.149,.149,.027,brass);
cyl('Crown',lx,champagneHeight+.076,lz,.045,.058,.027,brass);
groupParts('Champagne floor lamp',start);
start=room.children.length;
const arcX=-2.75,arcZ=1.51,shadeX=-2.37,shadeZ=.34,shadeY=1.695,shadeR=.222;
lampStem(arcX,arcZ,.92,.214,.019);
const arc=new T.CubicBezierCurve3(new T.Vector3(arcX,.92,arcZ),new T.Vector3(arcX,1.91,arcZ),
  new T.Vector3(shadeX,2.15,shadeZ),new T.Vector3(shadeX,shadeY+shadeR+.025,shadeZ));
mesh('Arc',new T.TubeGeometry(arc,40,.016,10,false),bronze,0,0,0);
cyl('Arc ferrule',shadeX,shadeY+shadeR+.013,shadeZ,.026,.031,.037,brass);
mesh('Gold shade',new T.SphereGeometry(shadeR,40,18,0,2*Math.PI,0,Math.PI/2),brass,shadeX,shadeY,shadeZ);
cyl('Arc diffuser',shadeX,shadeY,shadeZ,shadeR-.003,shadeR-.003,.011,glow);
groupParts('Arched floor lamp',start);
function plant(x,z,fig){const h=fig?.52:.43,r=fig?.255:.223,profile=[[.75,0],[.91,.05],[1,.36],[.96,.77],[.8,.97],[.73,1],[.68,.93]].map(([a,b])=>new T.Vector2(a*r,b*h));mesh('Sand planter',new T.LatheGeometry(profile,32),'#c6ab87',x,0,z);cyl('Soil',x,h*.92,z,r*.71,r*.71,.02,'#513d2d');if(fig)rod('Fig trunk',[x,h*.86,z],[x,1.56,z],.018,walnut);
for(let i=0;i<(fig?13:18);i++){const a=i*2.4,r=.18+.14*Math.sin(i*7)**2,base=fig?.83+i*.034:h*.91,m=[x+r*Math.cos(a),fig?base+.24:.77+.27*Math.sin(.59*i)**2,z+r*Math.sin(a)];rod('Branch',[x,base,z],m,fig?.009:.005,fig?walnut:'#778249');const b=oval('Leaf',...m,fig?.125:.077,fig?.19:.17,.017,['#4f6e52','#748b62','#879269'][i%3]);b.rotation.order='YXZ';b.rotation.y=Math.PI/2-a;b.rotation.x=fig?.65:1.05;if(!fig){const v=b.clone();v.material=material('#bdc69b');v.scale.x*=.08;v.position.y+=.012;room.add(v)}}}
plant(-2.55,B+.57,true);plant(2.79,B+.60,false);
cyl('Console pot',-.98,consoleTop+.067,cz,.082,.068,.134,'#d5bf9d');for(let i=0;i<7;i++)oval('Small leaves',-.98+.06*Math.cos(i),consoleTop+.182+.019*Math.sin(i*4),cz+.045*Math.sin(i),.05,.06,.04,'#73844b');
box('Tray',.18,consoleTop+.018,cz,.33,.036,.12,'#c7aa81',.011);for(let i=0;i<3;i++)oval('Moss',.105+i*.074,consoleTop+.047,cz,.041,.028,.04,'#82905f');
room.userData.parlor={floor:[W,D],landings:livingLandings,lights:[[shadeX,shadeY-.05,shadeZ],[lx,champagneHeight-.09,lz]],obstacles:[[0,sz,sw,1.04],[0,tableZ,1.55,.84],[-2.23,0,.78,1.35],[0,cz,2.68,.65],[-2.55,B+.57,.57,.57],[2.79,B+.60,.55,.55],[lx,lz,.404,.404],[arcX,arcZ,.428,.428]],spawns:[[-1.70,.97],[1.73,.83]]};
const backWall=new T.Group(),windowWall=new T.Group();
backWall.name='Rear architecture';windowWall.name='Window wall';backWall.userData.parlorWall='back';windowWall.userData.parlorWall='left';
for(const o of [...room.children]){
  if(o.name==='Back wall'||o.name==='Straight baseboard'||o.name.startsWith('Print '))backWall.add(o);
  else if(o.name.startsWith('Window ')&&o.name!=='Window ottoman'||o.name==='Blind')windowWall.add(o);
}
windowWall.add(landscape);
room.add(backWall,windowWall);
const keep=['TVScreen','TV bezel','Back wall','Straight baseboard','Rectangular rug','Carved wool','Centered console','Ottoman'];const batches=new Map();
room.updateMatrixWorld(true);for(const o of [...room.children]){if(!o.isMesh||keep.includes(o.name))continue;const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();g.applyMatrix4(o.matrixWorld);if(!batches.has(o.material))batches.set(o.material,[]);batches.get(o.material).push(g);room.remove(o)}
for(const [m,list] of batches)mesh('Furnishings',mergeGeometries(list),m,0,0,0);
await writeFile('public/models/champagne.glb',new Uint8Array(await new GLTFExporter().parseAsync(room,{binary:true})));
