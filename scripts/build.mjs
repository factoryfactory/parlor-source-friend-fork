import {readFile,writeFile,mkdir,readdir,cp} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {extname} from 'node:path';
import {renderPage} from '../core/html.mjs';
import {randomUUID} from 'node:crypto';
const release=randomUUID();
const assets={};
const types={'.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2','.glb':'model/gltf-binary','.zip':'application/zip','.txt':'text/plain'};
function add(path,type,bytes){assets[path]=[type,gzipSync(bytes,{level:9}).toString('base64')]}
async function collect(dir){for(const ent of await readdir(dir,{withFileTypes:true})){const path=dir+'/'+ent.name;if(ent.isDirectory())await collect(path);else add(path.slice(6),types[extname(path)]||'application/octet-stream',await readFile(path))}}
execFileSync('python',['-c',`from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
roots=['public','scripts','core','drizzle','worker','tests','server.mjs','package.json','README.md']
with ZipFile('public/parlor-source.zip','w',ZIP_DEFLATED) as out:
 for root in map(Path,roots):
  for f in (root.rglob('*') if root.is_dir() else [root]):
   if f.is_file() and f.name not in ['parlor-source.zip','built-assets.mjs']:out.write(f,'parlor/'+str(f))`]);
await collect('public');add('/','text/html; charset=utf-8',renderPage(release));
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});await cp('.openai/hosting.json','dist/.openai/hosting.json');
const modules=[];for(const f of ['public/client/glb-format.js','public/client/music-link.js','core/models.mjs','core/music-artwork.mjs','core/embedded-cover.mjs','core/room-audio.mjs','public/client/note-layout.js','core/wall-notes.mjs','core/rooms.mjs','worker/index.mjs'])modules.push((await readFile(f,'utf8')).replace(/^import .*?;\n/gm,'').replace(/export (const|async function|function) /g,'$1 '));
await writeFile('dist/server/index.js','const release='+JSON.stringify(release)+';\nconst assets='+JSON.stringify(assets)+';\n'+modules.join('\n'));
