import {seatTints,sunroomSpawns} from './avatar-seats.js';
import * as T from "../vendor/three.module.min.js";
import { RoundedBoxGeometry } from "../vendor/RoundedBoxGeometry.js";
import { mergeGeometries } from "../vendor/BufferGeometryUtils.js";

import {decks, recordRadius, recordPhase} from './vinyl-art.js';
import {windowView, windowLighting} from "./window-view.js";

const palette = new Map();
const mat = (value) => {
  if (typeof value !== "string") return value;
  if (!palette.has(value))
    palette.set(
      value,
      new T.MeshStandardMaterial({ color: value, roughness: 0.84 }),
    );
  return palette.get(value);
};
function mesh(group, geometry, material, x, y, z) {
  const obj = new T.Mesh(geometry, mat(material));
  obj.position.set(x, y, z);
  obj.castShadow = true;
  obj.receiveShadow = true;
  group.add(obj);
  return obj;
}
function box(g, w, h, d, c, x, y, z, r = 0) {
  const geo = r
    ? new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d, 2 * r) / 2)
    : new T.BoxGeometry(w, h, d);
  return mesh(g, geo, c, x, y, z);
}
function cylinder(g, top, bottom, h, c, x, y, z, sides = 20) {
  return mesh(g, new T.CylinderGeometry(top, bottom, h, sides), c, x, y, z);
}
function ball(g, x, y, z, rx, ry, rz, c) {
  const o = mesh(g, new T.SphereGeometry(1, 14, 10), c, x, y, z);
  o.scale.set(rx, ry, rz);
  return o;
}
function rod(g, a, b, r, c) {
  const p = new T.Vector3(...a),
    q = new T.Vector3(...b),
    mid = p.clone().add(q).multiplyScalar(0.5);
  const o = cylinder(g, r, r, p.distanceTo(q), c, mid.x, mid.y, mid.z, 9);
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), q.sub(p).normalize());
  return o;
}
function canvasMap(w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d"), w, h);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
function panel(g, w, h, c, x, y, z, rot = 0) {
  const o = mesh(g, new T.PlaneGeometry(w, h), c, x, y, z);
  o.rotation.y = rot;
  o.castShadow = false;
  return o;
}
function random(seed) {
  return () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
function groundMap() {
  const rand = random(54);
  return canvasMap(1024, 900, (c, w, h) => {
    c.fillStyle = "#84573b";
    c.fillRect(0, 0, w, h);
    const plank = 50;
    for (let y = 0; y < h; y += plank) {
      let x = -Math.floor(rand() * 250);
      while (x < w) {
        const len = 170 + Math.floor(rand() * 230),
          v = Math.floor(rand() * 23);
        c.fillStyle =
          "rgb(" + (193 + v) + "," + (142 + v) + "," + (95 + v) + ")";
        c.fillRect(x + 1, y + 1, len - 2, plank - 2);
        for (let k = 0; k < 22; k++) {
          const gy = y + 3 + rand() * (plank - 6);
          c.strokeStyle = "rgba(90,48,20," + (0.03 + rand() * 0.095) + ")";
          c.lineWidth = rand() * 1.5 + 0.4;
          c.beginPath();
          c.moveTo(x + 2, gy);
          c.bezierCurveTo(
            x + len * 0.33,
            gy + rand() * 7,
            x + len * 0.65,
            gy - rand() * 6,
            x + len - 2,
            gy + rand() * 3,
          );
          c.stroke();
        }
        x += len;
      }
    }
  });
}
function rugMap() {
  return canvasMap(720, 530, (c, w, h) => {
    c.fillStyle = "#e6c79b";
    c.fillRect(0, 0, w, h);
    for (const [n, col, lw] of [
      [12, "#ab553e", 4],
      [24, "#385a50", 7],
      [39, "#b77953", 2],
    ]) {
      c.strokeStyle = col;
      c.lineWidth = lw;
      c.strokeRect(n, n, w - 2 * n, h - 2 * n);
    }
    c.save();
    c.beginPath();
    c.rect(44, 44, w - 88, h - 88);
    c.clip();
    for (let row = -1; row < 5; row++)
      for (let col = -2; col < 7; col++) {
        const x = 60 + col * 126 + (row % 2) * 63,
          y = 78 + row * 108;
        for (const [r, color] of [
          [54, "#ae614d"],
          [39, "#e9d3a7"],
          [23, "#527467"],
          [10, "#e5b679"],
        ]) {
          c.fillStyle = color;
          c.beginPath();
          c.moveTo(x, y - r);
          c.lineTo(x + r * 1.1, y);
          c.lineTo(x, y + r);
          c.lineTo(x - r * 1.1, y);
          c.closePath();
          c.fill();
        }
      }
    c.restore();
    c.fillStyle = "rgba(255,248,220,.13)";
    for (let i = 0; i < h; i += 3) c.fillRect(0, i, w, 1);
  });
}
function graphic(kind) {
  return canvasMap(
    512,
    kind === "standby" ? 290 : 620,
    (c, w, h) => {
      const fill = (color, x, y, ww, hh) => {
        c.fillStyle = color;
        c.fillRect(x, y, ww, hh);
      };
      const disc = (color, x, y, r) => {
        c.fillStyle = color;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      };
      if (kind === "standby") {
        fill("#243f37", 0, 0, w, h);
        for (let i = 5; i >= 0; i--) {
          c.strokeStyle = [
            "#d9cda6",
            "#e2b27d",
            "#d99a68",
            "#ac7056",
            "#739482",
            "#4e7165",
          ][i];
          c.lineWidth = 10;
          c.beginPath();
          c.arc(w * 0.77, h * 0.83, 44 + i * 20, Math.PI, Math.PI * 2);
          c.stroke();
        }
        fill("#f1deba", 35, 211, 58, 3);
        c.font = "26px Georgia";
        c.fillStyle = "#efddbb";
        c.fillText("Parlor", 35, 190);
        return;
      }
      if (kind === "arches") {
        fill("#e9dcb9", 0, 0, w, h);
        for (let i = 0; i < 5; i++) {
          c.strokeStyle = [
            "#426f62",
            "#dd9a62",
            "#a74b39",
            "#526f62",
            "#d6ae70",
          ][i];
          c.lineWidth = 26;
          c.beginPath();
          c.moveTo(50 + i * 32, 540);
          c.lineTo(50 + i * 32, 285);
          c.arc(256, 285, 206 - i * 32, Math.PI, 0);
          c.lineTo(462 - i * 32, 540);
          c.stroke();
        }
        disc("#b14b33", 347, 118, 54);
        return;
      }
      fill("#d4dfce", 0, 0, w, h);
      disc("#eb9c54", 340, 180, 93);
      for (let j = 0; j < 4; j++) {
        c.fillStyle = ["#8da78d", "#537e6b", "#e9c389", "#a65740"][j];
        c.beginPath();
        c.moveTo(0, h);
        c.lineTo(0, 245 + 60 * j);
        c.bezierCurveTo(160, 210 + 115 * j, 320, 420 + 70 * j, w, 280 + 60 * j);
        c.lineTo(w, h);
        c.fill();
      }
    },
  );
}
function mapped(tex, lit = true) {
  return lit
    ? new T.MeshStandardMaterial({ map: tex, roughness: 1 })
    : new T.MeshBasicMaterial({ map: tex });
}
function framePrint(g, x, y, w, h, which) {
  box(g, w + 0.1, h + 0.1, 0.065, "#77593f", x, y, -2.61);
  box(g, w + 0.052, h + 0.052, 0.07, "#f6ead3", x, y, -2.565);
  panel(g, w, h, mapped(graphic(which)), x, y, -2.522);
}
function plant(g, x, y, z, s, seed = 5) {
  const p = new T.Group();
  p.position.set(x, y, z);
  p.scale.setScalar(s);
  g.add(p);
  cylinder(p, 0.24, 0.18, 0.42, "#b66e4f", 0, 0.21, 0);
  cylinder(p, 0.251, 0.252, 0.065, "#cf8760", 0, 0.384, 0);
  cylinder(p, 0.21, 0.21, 0.012, "#4d4130", 0, 0.424, 0);
  const rng = random(seed);
  for (let i = 0; i < 10; i++) {
    const a = i * 2.399 + rng() * 0.65,
      r = 0.22 + rng() * 0.3,
      h = 0.72 + rng() * 0.83;
    const top = [Math.sin(a) * r, h, Math.cos(a) * r];
    rod(p, [0, 0.42, 0], top, 0.012, "#5b734b");
    const leaf = ball(
      p,
      top[0],
      h + 0.06,
      top[2],
      0.116,
      0.26,
      0.037,
      ["#446e51", "#77945b", "#638755", "#3d6553"][i % 4],
    );
    leaf.rotation.order = "YXZ";
    leaf.rotation.y = a;
    leaf.rotation.x = 0.82;
  }
}
function coffeeMug(g, x, y, z, size = 1) {
  cylinder(
    g,
    0.073 * size,
    0.06 * size,
    0.12 * size,
    "#e9d4af",
    x,
    y + 0.06 * size,
    z,
    16,
  );
  cylinder(
    g,
    0.058 * size,
    0.058 * size,
    0.003,
    "#4e3f33",
    x,
    y + 0.122 * size,
    z,
    16,
  );
  const handle = mesh(
    g,
    new T.TorusGeometry(0.041 * size, 0.011 * size, 8, 14),
    "#e9d4af",
    x + 0.071 * size,
    y + 0.071 * size,
    z,
  );
  handle.rotation.y = 0.2;
}
function chair(g, x, z, yaw, single) {
  const o = new T.Group();
  g.add(o);
  o.position.set(x, 0, z);
  o.rotation.y = yaw;
  const w = single ? 1.13 : 2.62;
  const fabric = single ? "#7e9479" : "#c77850",
    cush = single ? "#91a184" : "#d98a5d",
    trim = single ? "#647e68" : "#b46848";
  for (const xx of [-w * 0.39, w * 0.39])
    for (const zz of [-0.36, 0.36])
      box(o, 0.1, 0.28, 0.1, "#67432d", xx, 0.15, zz, 0.014).rotation.z =
        xx > 0 ? -0.09 : 0.09;
  box(o, w, 0.3, 1.05, trim, 0, 0.4, 0, 0.11);
  box(o, w - 0.08, 0.56, 0.23, fabric, 0, 0.75, -0.43, 0.1).rotation.x = -0.09;
  const seats = single ? 1 : 2;
  for (let i = 0; i < seats; i++) {
    const xx = single ? 0 : ((i - 0.5) * (w - 0.46)) / 2;
    box(o, (w - 0.4) / seats - 0.022, 0.22, 0.76, cush, xx, 0.6, 0.052, 0.083);
    box(
      o,
      (w - 0.43) / seats - 0.018,
      0.48,
      0.2,
      fabric,
      xx,
      0.91,
      -0.31,
      0.075,
    ).rotation.x = -0.12;
  }
  for (const sign of [-1, 1])
    box(o, 0.2, 0.46, 0.98, fabric, sign * (w / 2 - 0.1), 0.68, 0.016, 0.083);
  if (!single) {
    const pillow = box(
      o,
      0.4,
      0.43,
      0.155,
      "#edc97f",
      -0.79,
      0.87,
      -0.07,
      0.078,
    );
    pillow.rotation.set(-0.23, 0.19, -0.22);
    const pad = box(o, 0.39, 0.4, 0.15, "#466f63", 0.66, 0.85, -0.08, 0.073);
    pad.rotation.set(-0.25, -0.1, 0.16);
  }
}
function flatten(root) {
  root.updateWorldMatrix(true, true);
  const byMaterial = new Map(),
    old = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const key = o.material.uuid + o.castShadow;
    if (!byMaterial.has(key))
      byMaterial.set(key, {
        list: [],
        material: o.material,
        shadow: o.castShadow,
      });
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    byMaterial.get(key).list.push(geo);
    old.add(o.geometry);
  });
  root.clear();
  for (const v of byMaterial.values()) {
    const merged = mergeGeometries(v.list);
    for (const geom of v.list) geom.dispose();
    const out = new T.Mesh(merged, v.material);
    out.castShadow = v.shadow;
    out.receiveShadow = true;
    root.add(out);
  }
  for (const geo of old) geo.dispose();
}

// Dimensions in metres. Both built-in rooms use this stage and the same cabinet.
export const sunroomDimensions = Object.freeze({
  width: 6.76, depth: 5.52, height: 3.18, plinthWidth: 6.98, plinthDepth: 5.76
});
export function mediaConsole() {
  const cabinet = new T.Group();
  cabinet.name = 'Centered console';
  for (const x of [-1.03, 1.03])
    for (const z of [-0.17, 0.22])
      box(cabinet, .075, .23, .075, '#674f38', x, .15, z, .012);
  box(cabinet, 2.58, .56, .57, '#946b48', 0, .55, 0, .032);
  for (let i = 0; i < 30; i++)
    box(cabinet, .042, .43, .034, i % 4 === 0 ? '#ac7f52' : '#b78c61',
      -1.18 + i*.081, .54, .294, .009);
  box(cabinet, 2.68, .072, .65, '#ba9066', 0, .854, 0, .016);
  return cabinet;
}

// Pack the fine label ink into one vertex-coloured surface so the GLB also
// carries the original vinyl artwork in viewers without Parlor's scripts.
function recordInk(){
  const shapes=[];
  function ink(geometry,tint,elevation){
    const g=geometry.toNonIndexed(),c=new T.Color(tint),rgb=[];
    g.scale(recordRadius,recordRadius,1);g.translate(0,0,elevation);
    for(let i=0;i<g.attributes.position.count;i++)rgb.push(c.r,c.g,c.b);
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));shapes.push(g);
  }
  const circle=(r,c,h)=>ink(new T.CircleGeometry(r,64),c,h);
  circle(1,'#34403b',0);
  for(let r=.4;r<.97;r+=.063)ink(new T.RingGeometry(r-.0045,r+.0045,64),'#4c5850',.00013);
  circle(.38,'#dfad70',.0002);
  const patch=new T.Shape();
  patch.absarc(0,0,.38,-.6,1.6,false);patch.closePath();
  ink(new T.ShapeGeometry(patch,24),'#a66545',.00032);
  ink(new T.PlaneGeometry(.27,.092).translate(-.135,.104,0),'#fff0c8',.00045);
  circle(.045,'#26382e',.0006);
  ink(new T.RingGeometry(.7465,.7935,20,1,-2.7,.7),'#869087',.00027);
  return mergeGeometries(shapes);
}
export function turntableModel({x,y,z}){
  const turntable=new T.Group();
  turntable.name='Turntable';turntable.userData.parlorTurntable=true;
  turntable.position.set(x,y,z);
  box(turntable,.66,.085,.42,'#ac865d',0,.0425,0,.02);
  const record=cylinder(turntable,recordRadius,recordRadius,.013,'#36403b',-.04,.0935,0,48);
  record.name='Platter';record.userData.parlorPlatter=true;
  const label=new T.Mesh(recordInk(),new T.MeshStandardMaterial({vertexColors:true,roughness:1}));
  label.rotation.x=-Math.PI/2;label.position.y=.0075;record.add(label);
  cylinder(turntable,.006,.006,.01,'#d5c6a5',-.04,.105,0,12);
  rod(turntable,[.247,.1045,-.11],[.12,.1165,.04],.009,'#e0d6b7');
  return {turntable,setRecordTime(seconds){record.rotation.y=-recordPhase(seconds)}};
}
export function furnish(scene) {
  const {width,depth,height,plinthWidth,plinthDepth}=sunroomDimensions;
  const room = new T.Group();
  scene.add(room);
  box(room, plinthWidth, 0.29, plinthDepth, "#715744", 0, -0.17, 0, 0.05);
  box(room, 6.85, 0.1, 5.63, "#b2855e", 0, -0.041, 0, 0.025);
  const floor = mesh(
    room,
    new T.PlaneGeometry(width, depth),
    mapped(groundMap()),
    0,
    0.018,
    0,
  );
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  const wall = "#e0d8b9",
    left = "#e2cdb1";
  const backWall = new T.Group(), windowWall = new T.Group();
  backWall.userData.parlorWall='back';windowWall.userData.parlorWall='left';
  box(backWall, 6.95, height, 0.14, wall, 0, 1.59, -2.73);
  box(backWall, 6.87, 0.083, 0.16, "#eae0c8", 0, 3.19, -2.73);
  box(windowWall, 0.17, 0.083, 5.62, "#ecddc3", -3.4, 3.19, 0);
  box(backWall, 6.78, 0.155, 0.07, "#b6a68a", 0, 0.11, -2.625);
  box(windowWall, 0.07, 0.155, 5.49, "#b6a68a", -3.29, 0.11, 0);
  const xr = -3.23,
    wy = 1.99,
    wz = 0.04,
    ww = 2.1,
    wh = 1.37;
  // Four plaster sections leave a real opening around the recessed landscape.
  const sill = wy - wh/2, lintel = wy + wh/2, end = 5.58/2;
  box(windowWall, .15, sill, 5.58, left, -3.4, sill/2, 0);
  box(windowWall, .15, height-lintel, 5.58, left, -3.4, (height+lintel)/2, 0);
  for (const sign of [-1,1]) {
    const edge = wz + sign * ww/2;
    box(windowWall, .15, wh, end-sign*edge, left, -3.4, wy, (sign*end+edge)/2);
  }
  const landscape = windowView(ww, wh, .226);
  landscape.position.set(xr, wy, wz);
  landscape.rotation.y = Math.PI/2;
  for (const v of [-1, 1]) {
    box(
      windowWall,
      0.12,
      0.085,
      ww + 0.12,
      "#f1e5c8",
      xr + 0.025,
      wy + (v * wh) / 2,
      wz,
    );
    box(
      windowWall,
      0.12,
      wh + 0.09,
      0.085,
      "#f1e5c8",
      xr + 0.025,
      wy,
      wz + (v * ww) / 2,
    );
  }
  box(windowWall, 0.09, wh, 0.054, "#e9dfc9", xr + 0.06, wy, wz);
  box(windowWall, 0.08, 0.045, ww, "#e9dfc9", xr + 0.06, wy + 0.16, wz);
  box(
    windowWall,
    0.29,
    0.07,
    ww + 0.28,
    "#b4875d",
    xr + 0.09,
    wy - wh / 2 - 0.06,
    wz,
  );
  const rug = mesh(
    room,
    new T.PlaneGeometry(3.58, 2.67),
    mapped(rugMap()),
    0.12,
    0.039,
    0.48,
  );
  rug.rotation.x = -Math.PI / 2;
  rug.castShadow = false;
  for (const edge of [-1, 1])
    for (let i = 0; i < 37; i++)
      box(
        room,
        0.045,
        0.009,
        0.1,
        "#ddd0ad",
        -1.6 + i * 0.095,
        0.043,
        0.48 + edge * 1.37,
      );
  chair(room, -2.48, 0.52, Math.PI * 0.49, false);
  chair(room, 2.15, 1.25, -0.73 * Math.PI, true);
  // Asymmetrical oval coffee table with one turned pedestal and stacked sleeves.
  cylinder(room, 0.39, 0.45, 0.1, "#694630", -0.23, 0.11, 0.58).scale.z = 0.72;
  cylinder(room, 0.19, 0.26, 0.34, "#a57246", -0.23, 0.3, 0.58).scale.z = 0.83;
  const table = cylinder(
    room,
    0.84,
    0.82,
    0.1,
    "#c09367",
    -0.23,
    0.51,
    0.58,
    48,
  );
  table.scale.z = 0.66;
  box(
    room,
    0.43,
    0.044,
    0.29,
    "#97543e",
    -0.34,
    0.587,
    0.62,
    0.013,
  ).rotation.y = 0.21;
  box(
    room,
    0.37,
    0.036,
    0.25,
    "#d7cfa8",
    -0.33,
    0.623,
    0.61,
    0.011,
  ).rotation.y = 0.1;
  coffeeMug(room, 0.11, 0.56, 0.38, 1.14);
  // Back wall with a working display, timber console, prints and a turntable.
  const cabinet=mediaConsole();
  cabinet.position.set(.36,0,-2.22);
  room.add(cabinet);
  const casing = box(scene, 1.97, 1.12, 0.087, "#323d37", 0.43, 1.88, -2.585, 0.065);
  const standby = mapped(graphic("standby"), false);
  const tv = panel(scene, 1.86, 1.035, standby, 0.43, 1.88, -2.534);
  framePrint(backWall, -1.61, 1.98, 0.68, 0.84, "arches");
  framePrint(backWall, 2.34, 2.01, 0.72, 0.94, "hills");
  const {turntable,setRecordTime}=turntableModel(decks.sunroom);
  scene.add(turntable);
  plant(room, 1.34, 0.89, -2.17, 0.34, 90);
  plant(room, 2.76, 0.022, -1.75, 0.97, 43);
  // End table, reading lamp, books, floating shelves and wall garland.
  cylinder(room, 0.39, 0.37, 0.065, "#b88a5c", -2.48, 0.62, 2.13);
  for (const dx of [-0.19, 0.19])
    for (const dz of [-0.15, 0.15])
      box(room, 0.048, 0.61, 0.048, "#79593f", -2.48 + dx, 0.32, 2.13 + dz);
  box(room, 0.38, 0.05, 0.29, "#33675e", -2.43, 0.68, 2.12, 0.009).rotation.y =
    0.22;
  coffeeMug(room, -2.56, 0.66, 2.26);
  cylinder(room, 0.22, 0.25, 0.06, "#716448", -2.75, 0.07, -1.65);
  cylinder(room, 0.021, 0.025, 1.28, "#a68a58", -2.75, 0.72, -1.65);
  const shade = new T.MeshStandardMaterial({
    color: "#f3d6a7",
    emissive: "#ffc181",
    emissiveIntensity: 0.08,
    roughness: 0.86,
  });
  cylinder(room, 0.19, 0.35, 0.39, shade, -2.75, 1.59, -1.65, 28);
  for (const [y, z] of [
    [1.83, -1.82],
    [1.31, -1.88],
  ]) {
    box(windowWall, 0.34, 0.061, 1.17, "#b18b64", -3.12, y, z);
    for (let i = 0; i < 5; i++)
      box(
        windowWall,
        0.19,
        0.2 + (i % 3) * 0.05,
        0.063,
        ["#a95e45", "#497364", "#e2bc83", "#e9d6ad", "#6e8a7b"][i],
        -3.08,
        y + 0.141,
        z - 0.4 + i * 0.086,
      ).rotation.x = i === 4 ? 0.2 : 0;
    ball(windowWall, -3.06, y + 0.14, z + 0.32, 0.095, 0.117, 0.089, "#c58960");
  }
  plant(room, -2.9, 0.022, 2.54, 0.48, 62);
  const glow = new T.MeshStandardMaterial({
    color: "#ffe4ad",
    emissive: "#ffb755",
    emissiveIntensity: 0.15,
  });
  let prev;
  for (let i = 0; i <= 12; i++) {
    const x = -3.21 + i * 0.54,
      y = 2.99 - Math.sin((i * Math.PI) / 6) ** 2 * 0.16;
    if (prev) rod(backWall, prev, [x, y, -2.48], 0.009, "#71694f");
    prev = [x, y, -2.48];
    if (i % 2) {
      rod(backWall, [x, y, -2.48], [x, y - 0.061, -2.48], 0.009, "#79694c");
      ball(backWall, x, y - 0.1, -2.48, 0.049, 0.059, 0.049, glow);
    }
  }
  for(const wallGroup of [backWall,windowWall]){flatten(wallGroup);scene.add(wallGroup)}
  windowWall.add(landscape);
  const setWindowNight = windowLighting(landscape);
  flatten(room);
  return {
    group:scene, turntable, tvBacks:[casing],
    setRecordTime,
    tv,
    standby,
    setNight(on) {
      setWindowNight(on);
      shade.emissiveIntensity = on ? 0.95 : 0.08;
      glow.emissiveIntensity = on ? 2.6 : 0.15;
    },
  };
}
export const seatPositions=sunroomSpawns.map(([x,z],i)=>[x,i===0?1.11:1.12,z]);
export function deviceModel(kind, seat) {
  const g = new T.Group(),
    tint = seatTints[seat],
    off = mat("#c7dbc5");
  let screen;
  if (kind === "vr") {
    box(g, 0.35, 0.18, 0.21, "#e3dfc7", 0, 0, 0, 0.063);
    box(g, 0.32, 0.13, 0.052, tint, 0, -0.004, -0.102, 0.032);
    const band = mesh(
      g,
      new T.TorusGeometry(0.124, 0.018, 10, 32),
      tint,
      0,
      0.02,
      0.043,
    );
    band.rotation.x = Math.PI / 2;
  } else if (kind === "mobile") {
    box(g, 0.375, 0.67, 0.043, tint, 0, 0, 0, 0.05);
    screen = panel(g, 0.326, 0.55, off, 0, 0.003, 0.023);
    ball(g, 0, 0.302, 0.025, 0.013, 0.013, 0.008, "#213a34");
  } else {
    box(g, 0.72, 0.47, 0.04, tint, 0, 0.04, 0, 0.024);
    screen = panel(g, 0.654, 0.365, off, 0, 0.05, 0.022);
    box(g, 0.78, 0.038, 0.44, tint, 0, -0.195, 0.19, 0.019);
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 9; i++)
        box(
          g,
          0.047,
          0.007,
          0.035,
          "#a7b8a7",
          (i - 4) * 0.064,
          -0.172,
          0.066 + row * 0.047,
          0.002,
        );
    box(g, 0.18, 0.005, 0.07, "#96a693", 0, -0.172, 0.302, 0.007);
  }
  const [x, y, z] = seatPositions[seat];
  g.position.set(x, y, z);
  g.rotation.y = [.72,-.33,1.95,-1.95][seat];
  // Device roll is cosmetic. The root always retains the tracked or
  // navigated pose, even when the physical device turns upside down.
  const body=new T.Group();
  body.add(...g.children.slice());g.add(body);
  return { g, body, screen, off };
}
export function controllerModel(color) {
  const g = new T.Group();
  const grip = box(g, 0.066, 0.13, 0.074, color, 0, -0.015, 0, 0.027);
  grip.rotation.x = -0.25;
  const ring = mesh(
    g,
    new T.TorusGeometry(0.061, 0.012, 8, 20),
    color,
    0,
    0.041,
    -0.05,
  );
  ring.rotation.x = 0.64;
  return g;
}
