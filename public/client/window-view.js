import * as T from '../vendor/three.module.min.js';
import {mergeGeometries} from '../vendor/BufferGeometryUtils.js';

// A recessed miniature landscape. Local +Z faces the room. All scenery stays
// inside the window casing even when viewed from above or at a shallow angle.
export function windowView(width, height, depth, harbor = false) {
  const view = new T.Group();
  view.name = harbor ? 'Harbor window' : 'Hills window';
  view.userData.parlorWindow = {width,height,style:harbor?'harbor':'hills'};
  const batches = new Map();
  function pigment(name, day, night, vertexColors = false) {
    const m = new T.MeshBasicMaterial({color: day, vertexColors, side: T.DoubleSide});
    m.name = name;
    m.userData.parlorNightColor = night;
    return m;
  }
  function add(geometry, material, x, y, z) {
    geometry.translate(x, y, z);
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geometry);
  }
  // Continue the sky and the land onto the side returns. This lets an
  // oblique view reach the edge of the opening without a blank vertical strip.
  function returns(material, topLeft, topRight, distance, inset, tint) {
    for(const sign of [-1,1]) {
      const top = sign<0 ? topLeft : topRight;
      const side = new T.PlaneGeometry(depth*distance, top+height/2);
      side.rotateY(-sign*Math.PI/2);
      side.translate(sign*(width/2-inset), (top-height/2)/2, -depth*distance/2);
      if(tint) tint(side);
      add(side,material,0,0,0);
    }
  }
  const sky = pigment('Sky', '#ffffff', '#465078', true);
  const bottomSky = new T.Color('#ffe8bd'), topSky = new T.Color('#8fbdc1');
  function tintSky(g) {
    const colors=[], points=g.attributes.position;
    for(let i=0;i<points.count;i++)
      colors.push(...bottomSky.clone().lerp(topSky,points.getY(i)/height+.5).toArray());
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  }
  const skyGeometry = new T.PlaneGeometry(width, height);
  tintSky(skyGeometry);
  add(skyGeometry, sky, 0, 0, -depth);
  returns(sky,height/2,height/2,1,.0004,tintSky);
  // The tiny inlaid stars match their patch of gradient in daylight.
  const stars = pigment('Evening stars', '#ffffff', '#ffedca', true);
  for (let i=0; i<(harbor ? 23 : 13); i++) {
    const u=((i*61+7)%101)/101, v=.54+((i*43+11)%83)/83*.42;
    const disc=new T.CircleGeometry(height*(.0015+i%3*.0007),8);
    const points=disc.attributes.position, colors=[];
    for(let j=0;j<points.count;j++)
      colors.push(...bottomSky.clone().lerp(topSky,v+points.getY(j)/height).toArray());
    disc.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    add(disc,stars,(u-.5)*width,(v-.5)*height,-depth+.001);
  }
  const sun = pigment('Sun and moon', '#ffe3a0', '#ffedcd');
  add(new T.CircleGeometry(height * (harbor ? .052 : .082), 40), sun,
    width * (harbor ? -.15 : .19), height * (harbor ? .075 : .18), -depth * .98);

  // Each silhouette has its own depth. The uninterrupted harbor spans all three panes.
  function bank(name, day, night, distance, horizon) {
    const outline = new T.Shape();
    outline.moveTo(-width / 2, -height / 2);
    for (let i = 0; i <= 96; i++) {
      const u = i / 96;
      outline.lineTo((u - .5) * width, horizon(u) * height);
    }
    outline.lineTo(width / 2, -height / 2);
    outline.closePath();
    const color = pigment(name, day, night);
    add(new T.ShapeGeometry(outline), color, 0, 0, -depth * distance);
    returns(color, horizon(0)*height, horizon(1)*height, distance, .001+(1-distance)*.003);
    if(name==='Near bank'){
      const bed = new T.PlaneGeometry(width,depth);
      bed.rotateX(-Math.PI/2);
      add(bed,color,0,-height/2+.001,-depth/2);
    }
  }
  const tau = Math.PI * 2;
  bank('Distant hills', '#9db9ab', '#716b83', .77, u =>
    (harbor ? -.10 : -.04) + .060 * Math.sin(tau * (u * 1.7 + .17)) + .023 * Math.cos(tau * u * 3));
  if (harbor) {
    const buildings = pigment('Quayside roofs', '#86a29b', '#535f75');
    const brick = pigment('Waterfront brick', '#a79382', '#685a6a');
    const glazing = pigment('Quayside windows', '#bec7ab', '#edbf82');
    const shore = -.205 * height;
    for (const [u,w,h,terracotta] of [
      [-.39,.046,.045,false],[-.35,.023,.061,false],[-.15,.057,.08,true],
      [-.12,.014,.128,true],[-.079,.061,.054,true],[.12,.042,.045,false],
      [.16,.029,.086,false],[.20,.048,.064,false],[.34,.071,.044,false]
    ]) {
      const x = width * u, roof = height * h, z = -depth * .61;
      add(new T.PlaneGeometry(width * w, roof), terracotta ? brick : buildings, x, shore + roof/2, z);
      if (w > .03) for (const col of [-1, 0, 1]) {
        add(new T.PlaneGeometry(width * .003, height * .008), glazing,
          x + col * width * w * .22, shore + roof * .64, z + .001);
      }
    }
    bank('Harbor water', '#799f9e', '#415a70', .43,
      u => -.205 + .007 * Math.sin(u * tau * 2));
    const ripple = pigment('Tidal reflections', '#acc3b6', '#7f8990');
    for (let i = 0; i < 12; i++) {
      const x = (((i * 7) % 12 + .5) / 12 - .5) * width;
      const y = -height * (.228 + ((i * 5) % 7) * .020);
      add(new T.PlaneGeometry(width * (.018 + i % 3 * .011), height * .0026), ripple, x, y, -depth * .30);
    }
  } else {
    bank('Middle hills', '#7e9e8b', '#545d78', .44,
      u => -.185 + .067 * Math.cos(tau * (1.4 * u + .14)) + .022 * Math.sin(tau * 3.4 * u));
  }
  bank('Near bank', harbor ? '#66897c' : '#5a8278', '#354e58', .10,
    u => (harbor ? -.403 : -.30) + .042 * Math.sin(tau * (1.2 * u - .18)) + .015 * Math.cos(tau * u * 3));

  for (const [material, geometries] of batches) {
    const geometry = mergeGeometries(geometries);
    const layer = new T.Mesh(geometry, material);
    layer.name = material.name;
    view.add(layer);
    for (const g of geometries) g.dispose();
  }
  // Opaque case and returns mask the finite edges of the landscape and close
  // the exterior of the dollhouse. The back face sits behind the painted sky.
  const lining = new T.MeshStandardMaterial({color:'#d2c3a8', roughness:.9});
  function casePart(w,h,d,x,y,z) {
    const piece = new T.Mesh(new T.BoxGeometry(w,h,d), lining);
    piece.name = 'Window lining';
    piece.position.set(x,y,z);
    view.add(piece);
  }
  const t = .026;
  casePart(width+2*t, height+2*t, t, 0, 0, -depth-t/2-.001);
  for (const sign of [-1,1]) {
    casePart(t, height, depth, sign*(width+t)/2, 0, -depth/2);
    casePart(width+2*t, t, depth, 0, sign*(height+t)/2, -depth/2);
  }
  return view;
}

// Night colours travel with the materials in a downloaded or uploaded GLB.
export function windowLighting(root) {
  const colors = new Map();
  root.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      const night = m.userData.parlorNightColor;
      if (typeof night === 'string' && /^#[0-9a-f]{6}$/i.test(night) && m.color && !colors.has(m))
        colors.set(m, [m.color.clone(), new T.Color(night)]);
    }
  });
  return night => {
    for (const [material, palette] of colors) material.color.copy(palette[night ? 1 : 0]);
  };
}
