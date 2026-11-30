import http from "node:http";
import {handleMusicArtwork} from "./core/music-artwork.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFile, stat, readdir } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { handleRoom } from "./core/rooms.mjs";
import { localDatabase } from "./core/local-db.mjs";
import { renderPage } from "./core/html.mjs";
import { randomUUID } from "node:crypto";

import { handleModel } from "./core/models.mjs";
import {handleRoomAudio,tidyRoomAudio} from "./core/room-audio.mjs";
import {tmpdir} from "node:os";
import {rmSync} from "node:fs";
import { mkdir,writeFile,mkdtemp,rm } from "node:fs/promises";

const root = path.dirname(fileURLToPath(import.meta.url)),
  publicDir = path.join(root, "public");
const release = randomUUID();
const html = renderPage(release);
const migration = (await readdir(path.join(root, "drizzle")))
  .filter((x) => x.endsWith(".sql"))
  .sort();
const db = localDatabase(
  (
    await Promise.all(
      migration.map((x) => readFile(path.join(root, "drizzle", x), "utf8")),
    )
  ).join("\n"),
);
const allowedOrigin = process.env.PUBLIC_ORIGIN
  ? new URL(process.env.PUBLIC_ORIGIN).origin
  : null;
const host = process.env.HOST || "127.0.0.1",
  port = Number(process.env.PORT || (process.argv.includes("--port") ? process.argv[process.argv.indexOf("--port")+1] : 3000));
const types = {
  ".glb":"model/gltf-binary",
  ".webp":"image/webp",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".zip": "application/zip",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};
const storage=path.join(root,'.local-models');
const audioDir=await mkdtemp(path.join(tmpdir(),'parlor-room-audio-'));
process.on('exit',()=>rmSync(audioDir,{recursive:true,force:true}));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>process.exit(0));
const objectFile=key=>path.join(key.startsWith('room-audio/')?audioDir:storage,path.basename(key));
const bucket={
  async head(key){try{return await stat(objectFile(key))}catch(e){if(e.code==='ENOENT')return null;throw e}},
  async put(key,bytes){const file=objectFile(key);await mkdir(path.dirname(file),{recursive:true});await writeFile(file,new Uint8Array(bytes))},
  async get(key,options){
    try{
      const bytes=await readFile(objectFile(key)),range=options?.range;
      return {body:range?bytes.subarray(range.offset,range.offset+range.length):bytes};
    }catch(e){if(e.code==='ENOENT')return null;throw e}
  },
  async delete(key){await rm(objectFile(key),{force:true})}
};
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, allowedOrigin || "http://" + req.headers.host);
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (url.pathname === "/api/release" && req.method === "GET") {
      res.writeHead(200, {"Content-Type":"application/json", "Cache-Control":"no-store"});
      res.end(JSON.stringify({release}));
      return;
    }
    if(url.pathname==='/api/music-artwork'){
      const reply=await handleMusicArtwork(new Request(url,{method:req.method}));
      res.writeHead(reply.status,Object.fromEntries(reply.headers));
      res.end(Buffer.from(await reply.arrayBuffer()));return;
    }
    const roomFile=url.pathname.startsWith('/api/music-files/');
    if(roomFile||url.pathname==='/api/models'||url.pathname.startsWith('/api/models/')){
      const opts={method:req.method,headers:req.headers};
      if(req.method==='POST'){opts.body=req;opts.duplex='half'}
      const request=new Request(url,opts);
      const reply=roomFile?await handleRoomAudio(request,db,bucket):await handleModel(request,bucket);
      res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));return;
    }
    if (url.pathname === "/api/room") {
      if (req.method !== "POST") {
        res.writeHead(405, { Allow: "POST" });
        res.end();
        return;
      }
      let size = 0;
      const parts = [];
      for await (const part of req) {
        size += part.length;
        if (size > 90000) {
          res.writeHead(413);
          res.end();
          return;
        }
        parts.push(part);
      }
      const reply = await handleRoom(
        new Request(url, {
          method: "POST",
          headers: req.headers,
          body: Buffer.concat(parts),
        }),
        db,
        {...process.env,BUCKET:bucket},
      );
      res.writeHead(reply.status, Object.fromEntries(reply.headers));
      res.end(await reply.text());
      return;
    }
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405, { Allow: "GET, HEAD" });
      res.end();
      return;
    }
    if (url.pathname === "/") {
      res.writeHead(200, {
        "Content-Type": types[".html"],
        "Cache-Control": "no-store",
      });
      res.end(req.method === "HEAD" ? undefined : html);
      return;
    }
    let file;
    if (url.pathname === "/README.md") file = path.join(root, "README.md");
    else {
      file = path.resolve(publicDir, "." + decodeURIComponent(url.pathname));
      if (!file.startsWith(publicDir + path.sep)) {
        res.writeHead(404);
        res.end();
        return;
      }
    }
    const meta = await stat(file);
    if (!meta.isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    const headers = {
      "Content-Type": types[path.extname(file)] || "application/octet-stream",
      "Content-Length": meta.size,
      "Cache-Control": "no-cache",
    };
    if (file.endsWith(".zip"))
      headers["Content-Disposition"] =
        'attachment; filename="parlor-source.zip"';
    res.writeHead(200, headers);
    if (req.method === "HEAD") res.end();
    else
      createReadStream(file)
        .on("error", () => res.destroy())
        .pipe(res);
  } catch (e) {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(
      e.code === "ENOENT" || e.code === "ENOTDIR"
        ? 404
        : e instanceof URIError
          ? 400
          : 500,
    );
    res.end();
  }
});
const gc = setInterval(() => {db.prune(Date.now());tidyRoomAudio(db,bucket)}, 60000);
gc.unref();
server.listen(port, host, () =>
  console.log(
    "Parlor is listening at http://" + host + ":" + server.address().port,
  ),
);
