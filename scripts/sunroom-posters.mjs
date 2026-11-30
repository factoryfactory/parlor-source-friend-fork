// Optional offline tooling. The live Sunroom uses the browser's native canvas.
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Scene} from '../public/vendor/three.module.min.js';
import {furnish} from '../public/client/interior.js';
import {GLTFExporter} from './GLTFExporter.js';

const require = createRequire(import.meta.url);
const {createCanvas} = require('@napi-rs/canvas');
function htmlCanvas() {
  const canvas=createCanvas(1,1);
  // Native canvases expose data(), which the exporter assumes is a pixel array.
  Object.defineProperty(canvas,'data',{value:undefined});
  return canvas;
}
globalThis.document = {createElement: htmlCanvas};
globalThis.HTMLCanvasElement = createCanvas(1,1).constructor;
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(buffer => {this.result=buffer;this.onloadend()});
  }
};
const folder = await mkdtemp(join(tmpdir(), 'parlor-sunroom-'));
try {
  const scene = new Scene(), room = furnish(scene);
  for (const mode of ['day','night']) {
    room.setNight(mode==='night');
    const bytes = await new GLTFExporter().parseAsync(scene,{binary:true});
    await writeFile(join(folder,mode+'.glb'),new Uint8Array(bytes));
  }
  execFileSync('blender',['-b','-P','scripts/posters.py','--',folder],{stdio:'inherit'});
} finally {
  await rm(folder,{recursive:true,force:true});
}
