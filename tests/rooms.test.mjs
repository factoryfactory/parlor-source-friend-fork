import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { localDatabase } from "../core/local-db.mjs";
import { handleRoom } from "../core/rooms.mjs";
const schemaDir = new URL("../drizzle/", import.meta.url);
const sql = readdirSync(schemaDir)
  .filter((k) => k.endsWith(".sql"))
  .sort()
  .map((k) => readFileSync(new URL(k, schemaDir), "utf8"))
  .join("\n");
const tok = () => randomBytes(32).toString("hex");
function setup(t, env = {}) {
  const db = localDatabase(sql);
  t.after(() => db.close());
  return {
    db,
    async call(ticket, action, extra = {}, room = "test-room") {
      const req = new Request("https://room.test/api/room", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://room.test",
        },
        body: JSON.stringify({ ticket, action, room, ...extra }),
      });
      const r = await handleRoom(req, db, env);
      return { status: r.status, ...(await r.json()) };
    },
  };
}
test("concurrent joins cap each room at two and retrying the same ticket preserves identity", async (t) => {
  const { call } = setup(t);
  const ids = [tok(), tok(), tok()];
  const result = await Promise.all(ids.map((k) => call(k, "join")));
  assert.deepEqual(result.map((r) => r.status).sort(), [200, 200, 409]);
  const idx = result.findIndex((x) => x.seat === 0),
    a = result[idx];
  assert.equal((await call(ids[idx], "join")).member, a.member);
  assert.equal((await call(ids[idx], "poll")).peer.seat, 1);
  assert.equal((await call(tok(), "join", {}, "other-room")).seat, 0);
});
test("signaling is addressed to the current guest; leaving and rejoining gives a fresh seat identity", async (t) => {
  const { call } = setup(t);
  const a = tok(),
    b = tok(),
    c = tok();
  const A = await call(a, "join"),
    B = await call(b, "join");
  const v = { type: "offer", epoch: "sample", sdp: "opaque SDP" };
  assert.equal(
    (await call(a, "signal", { to: B.member, value: v })).status,
    200,
  );
  assert.equal((await call(a, "poll")).signals.length, 0);
  const mail = await call(b, "poll");
  assert.equal(mail.signals[0].from, A.member);
  assert.deepEqual(mail.signals[0].value, v);
  assert.equal(
    (await call(b, "poll", { since: mail.signals[0].id })).signals.length,
    0,
  );
  assert.equal(
    (await call(a, "signal", { to: A.member, value: v })).status,
    409,
  );
  assert.equal((await call(b, "leave")).status, 200);
  assert.equal((await call(b, "poll")).status, 410);
  const C = await call(c, "join");
  assert.equal(C.seat, 1);
  assert.notEqual(C.member, B.member);
  assert.equal(
    (await call(a, "signal", { to: B.member, value: v })).status,
    409,
  );
  assert.deepEqual((await call(c, "poll")).signals, []);
});
test("expired seats can be reclaimed, active seats stay occupied and signals never cross rooms", async (t) => {
  const { db, call } = setup(t);
  const a = tok(),
    b = tok(),
    c = tok(),
    other = tok();
  const A = await call(a, "join"),
    B = await call(b, "join");
  const O = await call(other, "join", {}, "another-room");
  assert.equal(
    (await call(b, "signal", { to: O.member, value: { type: "ice" } })).status,
    409,
  );
  db.prepare("UPDATE seats SET seen=? WHERE member=?")
    .bind(Date.now() - 125000, A.member)
    .run();
  assert.equal((await call(a, "poll")).status, 410);
  assert.equal((await call(c, "join")).seat, 0);
  assert.equal((await call(b, "join")).member, B.member);
});
test("TURN credentials are minted per participant when a relay is configured", async (t) => {
  const secret = tok();
  const { call } = setup(t, {
    TURN_URLS: "turn:relay.example:3478,turns:relay.example:5349",
    TURN_SECRET: secret,
  });
  const session = await call(tok(), "join");
  const turn = session.iceServers[1];
  assert.deepEqual(turn.urls, [
    "turn:relay.example:3478",
    "turns:relay.example:5349",
  ]);
  assert.ok(turn.username.endsWith(session.member));
  assert.equal(
    turn.credential,
    createHmac("sha1", secret).update(turn.username).digest("base64"),
  );
});

test("lighting and presence can reach the other seat before a media route exists", async (t) => {
  const { call } = setup(t);
  const host = tok(),
    guest = tok();
  await call(host, "join");
  const other = await call(guest, "join");
  const change = { type: "presence", data: { type: "light", night: true } };
  assert.equal(
    (await call(host, "signal", { to: other.member, value: change })).status,
    200,
  );
  assert.deepEqual((await call(guest, "poll")).signals[0].value, change);
  const outlook={type:"presence",data:{type:"outdoors",style:"alpine"}};
  assert.equal((await call(host,"signal",{to:other.member,value:outlook})).status,200);
  assert.deepEqual((await call(guest,"poll")).signals.at(-1).value,outlook);
  const moved={type:"presence",data:{type:"pose",pose:{position:[.35,1.8],yaw:.72,pitch:-.12,firstPerson:true}}};
  assert.equal((await call(host,"signal",{to:other.member,value:moved})).status,200);
  assert.deepEqual((await call(guest,"poll")).signals.at(-1).value,moved);
  assert.equal(
    (
      await call(host, "signal", {
        to: other.member,
        value: { type: "presence", data: { type: "pose", head: {} } },
      })
    ).status,
    400,
  );
});

test("either occupied seat switches the shared interior in place, including for a replacement guest", async t=>{
  const model='a'.repeat(64);
  const {call}=setup(t,{BUCKET:{head:async key=>key==='rooms/'+model?{}:null}});
  const a=tok(),b=tok(),c=tok();
  const host=await call(a,'join'),guest=await call(b,'join');
  const change=(ticket,interior,expectedRevision)=>call(ticket,'change-interior',{interior,expectedRevision});
  assert.equal((await change(c,'sunroom',0)).status,410);
  assert.equal((await change(a,'unknown',0)).status,400);
  assert.equal((await change(a,'b'.repeat(64),0)).status,404);
  const changed=await change(b,'sunroom',0);
  assert.deepEqual(changed,{status:200,interior:'sunroom',interiorRevision:1});
  assert.deepEqual(await change(b,'sunroom',0),changed);
  const poll=await call(a,'poll');
  assert.equal(poll.interior,'sunroom');assert.equal(poll.peer.member,guest.member);
  assert.equal((await change(a,model,1)).interiorRevision,2);
  assert.equal((await change(b,'living',1)).interior,model);
  const revisit=await call(a,'join');
  assert.equal(revisit.member,host.member);assert.equal(revisit.seat,host.seat);
  await call(b,'leave');
  const incoming=await call(c,'join');
  assert.equal(incoming.interior,model);assert.equal(incoming.interiorRevision,2);
  assert.equal((await change(c,'living',2)).interiorRevision,3);
  assert.equal((await call(a,'poll')).interior,'living');
});

test("the room shares the canonical music link across seat changes",async t=>{
  const {call}=setup(t),a=tok(),b=tok(),c=tok();
  const url='https://open.spotify.com/track/1234567890123456789012';
  const first=await call(a,'join',{music:url+'?si=discard'});
  assert.equal(first.music,url);
  assert.equal((await call(b,'join')).music,url);
  const update=await call(b,'change-music',{music:'https://youtu.be/abcdefghijk?t=30',expectedRevision:0});
  assert.equal(update.status,200);assert.equal(update.music,'https://www.youtube.com/watch?v=abcdefghijk');assert.equal(update.musicRevision,1);assert.equal(update.playing,0);
  assert.equal((await call(a,'poll')).music,update.music);
  assert.equal((await call(a,'change-music',{music:'',expectedRevision:0})).music,update.music);
  assert.equal((await call(a,'change-music',{music:'https://open.spotify.com.example.test/track/123',expectedRevision:1})).status,400);
  await call(a,'leave');assert.equal((await call(c,'join')).music,update.music);
  assert.equal((await call(c,'change-music',{music:'',expectedRevision:1})).music,'');
  assert.equal((await call(b,'poll')).music,'');
});

test('either seat starts and pauses one timeline and a late guest inherits the playhead',async t=>{
  const {call}=setup(t),a=tok(),b=tok(),c=tok();
  const music='https://www.youtube.com/watch?v=abcdefghijk';
  await call(a,'join',{music});
  const update=(who,rev,on,pos)=>call(who,'play-music',{expectedRevision:rev,playing:on,position:pos,trackIndex:0});
  assert.equal((await update(c,0,true,0)).status,410);
  const started=await update(a,0,true,0);
  assert.equal(started.playing,1);assert.ok(started.updated>0);
  const guest=await call(b,'join');
  assert.equal(guest.updated,started.updated);assert.equal(guest.playing,1);
  assert.equal((await update(b,0,false,0)).playing,1);
  const paused=await update(b,1,false,9);assert.equal(paused.playing,0);assert.equal(paused.position,9);
  assert.equal((await call(a,'poll')).position,9);
  assert.equal((await update(a,2,true,9)).playing,1);
  await call(b,'leave');assert.equal((await call(c,'join')).position,9);
  const next=await call(a,'change-music',{music:'',expectedRevision:3});
  assert.equal(next.playing,0);assert.equal(next.updated,0);
  assert.equal((await update(c,4,true,0)).status,400);
});

test('a custom room can be claimed once, retried by its owner, and joined deliberately',async t=>{
  const {call}=setup(t),a=tok(),b=tok();
  const attempts=await Promise.all([a,b].map(k=>call(k,'join',{createOnly:true})));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  const winner=attempts[0].status===200?a:b,guest=winner===a?b:a;
  assert.equal((await call(winner,'join',{createOnly:true})).seat,0);
  assert.match((await call(guest,'join',{createOnly:true})).error,/already in use/);
  assert.equal((await call(guest,'join')).seat,1);
  await call(winner,'leave');await call(guest,'leave');
  assert.equal((await call(guest,'join',{createOnly:true})).seat,0);
});

test('shared notes survive vacant seats, stay in their interior and code, and support retries', async t=>{
  const {call}=setup(t);
  const host=tok(),guest=tok(),replacement=tok();
  await call(host,'join');await call(guest,'join');
  const u=.8731459,v=.793259;
  const note={id:crypto.randomUUID(),interior:'living',u,v,color:'sage',text:'Meet at six',expectedRevision:0};
  assert.equal((await call(replacement,'save-note',note)).status,410);
  for(const edit of [{u:3},{color:'red'},{text:' '},{text:'x'.repeat(501)}])
    assert.equal((await call(host,'save-note',{...note,...edit})).status,400);
  const first=await call(host,'save-note',note);
  assert.equal(first.status,200);assert.equal(first.notes.length,1);assert.equal(first.notesRevision,1);
  assert.equal((await call(host,'save-note',note)).notesRevision,1);
  assert.deepEqual((await call(guest,'poll',{notesRevision:0})).notes,first.notes);
  assert.equal((await call(guest,'poll',{notesRevision:1})).notes,undefined);
  const mine={...note,text:'See you at seven',expectedRevision:1};
  const edited=await call(guest,'save-note',mine);
  assert.equal(edited.status,200);assert.equal(edited.notes[0].text,mine.text);
  const stale=await call(host,'save-note',{...note,text:'Five?',expectedRevision:1});
  assert.equal(stale.status,409);assert.deepEqual(stale.notes,edited.notes);
  await call(host,'change-interior',{interior:'sunroom',expectedRevision:0});
  assert.equal((await call(guest,'save-note',mine)).status,409);
  const other={...note,u:.13352,v:.72984,id:crypto.randomUUID(),interior:'sunroom',text:'Tea?'};
  assert.equal((await call(guest,'save-note',other)).notes.length,2);
  assert.deepEqual((await call(tok(),'join',{},'another-code')).notes,[]);
  await call(host,'leave');await call(guest,'leave');
  assert.equal((await call(replacement,'join',{createOnly:true})).status,409);
  const back=await call(replacement,'join');
  assert.deepEqual(back.notes.map(n=>n.text).sort(),['See you at seven','Tea?']);
  const remove=await call(replacement,'remove-note',{...mine,expectedRevision:2});
  assert.equal(remove.notes.length,1);
  assert.equal((await call(replacement,'remove-note',{...mine,expectedRevision:2})).notesRevision,remove.notesRevision);
  const fresh={...note,id:crypto.randomUUID()};assert.equal((await call(replacement,'save-note',fresh)).status,200);
});

test('two people can place overlapping notes freely and concurrent edits still preserve the other draft', async t=>{
  const {call}=setup(t),a=tok(),b=tok();
  await call(a,'join');await call(b,'join');
  const base={interior:'living',u:.8603419,v:.77209,expectedRevision:0,text:'First',color:'butter'};
  const placed=await Promise.all([a,b].map(ticket=>call(ticket,'save-note',{...base,id:crypto.randomUUID()})));
  assert.deepEqual(placed.map(p=>p.status),[200,200]);
  const snapshot=await call(a,'poll');
  assert.deepEqual(snapshot.notes.map(n=>n.createdRevision),[1,2]);
  assert.deepEqual(snapshot.notes.map(n=>n.wall),['back','back']);
  const posted=placed.find(p=>p.status===200).notes[0];
  const edits=await Promise.all([a,b].map((ticket,i)=>call(ticket,'save-note',{...posted,text:'Edit '+i,expectedRevision:posted.revision})));
  assert.deepEqual(edits.map(p=>p.status).sort(),[200,409]);
  assert.deepEqual(edits[0].notes,edits[1].notes);
  assert.equal(edits[0].notesRevision,3);
  const latest=edits[0].notes.find(n=>n.id===posted.id);
  const moved=await call(a,'save-note',{...latest,expectedRevision:latest.revision,u:.82372846,v:.82613927});
  assert.equal(moved.status,200);
  const movedNote=moved.notes.find(n=>n.id===posted.id);
  assert.equal(movedNote.u,.82372846);
  assert.equal(movedNote.createdRevision,latest.createdRevision);
  assert.equal((await call(b,'save-note',{...latest,expectedRevision:latest.revision,text:'Old spot'})).status,409);
  const retry=await call(a,'save-note',{...movedNote,expectedRevision:latest.revision});
  assert.equal(retry.notesRevision,moved.notesRevision);
  for(const edit of [{wall:'floor',u:.5,v:.5},{u:'0.3',v:.4},{u:.8,v:2}]){
    assert.equal((await call(a,'save-note',{...latest,...edit,expectedRevision:moved.notesRevision})).status,400);
  }
});

test('creator sets two to four human seats and every member has a distinct signaling address',async t=>{
  const {call}=setup(t);
  for(const capacity of [2,3,4]){
    const code='size-'+capacity,host=tok(),ids=Array.from({length:capacity-1},tok);
    const first=await call(host,'join',{createOnly:true,capacity},code);
    assert.equal(first.capacity,capacity);
    const joined=await Promise.all(ids.map(ticket=>call(ticket,'join',{capacity:4},code)));
    assert.deepEqual(joined.map(p=>p.seat).sort(),ids.map((_,i)=>i+1));
    assert.equal((await call(tok(),'join',{capacity:4},code)).status,409);
    const roster=await call(host,'poll',{},code);
    assert.deepEqual(roster.peers.map(p=>p.member).sort(),joined.map(p=>p.member).sort());
    for(const person of joined)assert.equal((await call(host,'signal',{to:person.member,value:{type:'restart'}},code)).status,200);
    for(const id of ids)assert.equal((await call(id,'poll',{},code)).signals.length,1);
    await call(host,'leave',{},code);
    const replacement=await call(tok(),'join',{},code);
    assert.equal(replacement.capacity,capacity);assert.equal(replacement.seat,0);
  }
  assert.equal((await call(tok(),'join',{createOnly:true,capacity:9},'bad-cap')).status,400);
});

test('a room with wall notes retains capacity on return and a newly created empty code takes its new limit',async t=>{
  const {call}=setup(t),code='open-house',a=tok(),b=tok();
  await call(a,'join',{createOnly:true,capacity:4,night:true,exterior:'alpine'},code);
  await call(a,'save-note',{id:crypto.randomUUID(),interior:'living',u:.87071,v:.79892,color:'sage',text:'Welcome',expectedRevision:0},code);
  await call(a,'leave',{},code);
  const back=await call(b,'join',{capacity:2},code);
  assert.equal(back.capacity,4);assert.equal(back.night,1);assert.equal(back.exterior,'alpine');
  await call(b,'set-mood',{exterior:'hills'},code);
  assert.equal((await call(a,'join',{},code)).exterior,'hills');
  const other='empty-parlor';
  await call(a,'leave',{},code);await call(a,'join',{createOnly:true,capacity:3},other);await call(a,'leave',{},other);
  assert.equal((await call(a,'join',{createOnly:true,capacity:4},other)).capacity,4);
});

test('free-placement migration keeps all existing paper, content and deletion revisions',t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const files=readdirSync(schemaDir).filter(f=>f.endsWith('.sql')).sort();
  const apply=f=>db.exec(readFileSync(new URL(f,schemaDir),'utf8'));
  files.filter(f=>f<'0007').forEach(apply);
  db.exec("INSERT INTO wall_notes(room,interior,id,u,v,text,color,revision,removed) VALUES('abc','living','old',.1257,.78921,'Call on Friday','sage',3,0),('abc','sunroom','gone',NULL,NULL,'','sky',4,1)");
  apply('0007_free_wall_notes.sql');
  const n=db.prepare("SELECT * FROM wall_notes WHERE id='old'").get();
  assert.equal(n.wall,'back');assert.equal(n.created_revision||n.revision,3);assert.equal(n.u,.1257);assert.equal(n.text,'Call on Friday');
  assert.equal(db.prepare("SELECT MAX(revision) FROM wall_notes").get()['MAX(revision)'],4);
  assert.equal(db.prepare("SELECT removed FROM wall_notes WHERE id='gone'").get().removed,1);
});

test('Sunroom notes can move freely from the side wall to the back with the same identity',async t=>{
  const {call}=setup(t),user=tok();
  await call(user,'join',{interior:'sunroom'});
  const paper={id:crypto.randomUUID(),interior:'sunroom',wall:'left',u:.135211,v:.683211,text:'Open the blinds',color:'sky',expectedRevision:0};
  const posted=await call(user,'save-note',paper);
  assert.equal(posted.status,200);
  const edit=await call(user,'save-note',{interior:'sunroom',id:paper.id,expectedRevision:1,text:'Open them at eight',color:'sage'});
  assert.equal(edit.notes[0].wall,'left');
  const move=await call(user,'save-note',{...edit.notes[0],expectedRevision:2,wall:'back',u:.127491,v:.714928});
  assert.equal(move.status,200);assert.equal(move.notes[0].id,paper.id);assert.equal(move.notes[0].wall,'back');
  assert.equal(move.notes[0].createdRevision,posted.notes[0].createdRevision);
  const blocked=await call(user,'save-note',{...paper,wall:'left',u:.5,v:.67,expectedRevision:3});
  assert.equal(blocked.status,400);
  assert.equal((await call(user,'poll')).notes[0].wall,'back');
});

test('a release refresh resumes every occupied seat and retains the shared room', async t=>{
  const {call}=setup(t), old=Array.from({length:4},tok), fresh=old.map(tok);
  const original=[];
  for(let i=0;i<4;i++)original.push(await call(old[i],'join',i?{}:{createOnly:true,capacity:4,interior:'sunroom',night:true}));
  const music='https://www.youtube.com/watch?v=M7lc1UVf-VE';
  await call(old[0],'change-music',{music,expectedRevision:0});
  await call(old[0],'play-music',{playing:true,position:21.5,trackIndex:0,expectedRevision:1});
  const before=await call(old[0],'poll');
  await call(old[1],'signal',{to:original[0].member,value:{type:'restart'}});
  const resumed=await Promise.all(fresh.map((ticket,i)=>call(ticket,'resume',{previousTicket:old[i]})));
  for(const [i,state] of resumed.entries()){
    assert.equal(state.status,200);
    assert.equal(state.seat,original[i].seat);
    assert.notEqual(state.member,original[i].member);
    for(const key of ['capacity','interior','night','music','playing','position','updated','musicRevision'])assert.equal(state[key],before[key]);
    assert.equal((await call(fresh[i],'resume',{previousTicket:old[i]})).member,state.member);
    assert.equal((await call(old[i],'leave')).status,410);
  }
  const after=await call(fresh[0],'poll');
  assert.deepEqual(after.signals,[]);
  assert.deepEqual(after.peers.map(p=>p.member),resumed.slice(1).map(p=>p.member));
  assert.equal((await call(tok(),'join')).status,409);
  assert.equal((await call(tok(),'resume',{previousTicket:fresh[1]},'other-room')).status,410);
});

test('refreshing the last participant preserves their room and an expired handoff never creates one',async t=>{
  const {call,db}=setup(t), old=tok(), fresh=tok();
  const joined=await call(old,'join',{createOnly:true,capacity:3,exterior:'harbor'});
  const paper=await call(old,'save-note',{id:crypto.randomUUID(),interior:'living',wall:'back',u:.86,v:.77,text:'Still here',color:'butter',expectedRevision:0});
  const resumed=await call(fresh,'resume',{previousTicket:old});
  assert.equal(resumed.seat,joined.seat);
  assert.equal(resumed.capacity,3);
  assert.equal(resumed.exterior,'harbor');
  assert.deepEqual(resumed.notes,paper.notes);
  db.prepare('UPDATE seats SET seen=? WHERE ticket=?').bind(Date.now()-121000,fresh).run();
  assert.equal((await call(tok(),'resume',{previousTicket:fresh})).status,410);
  assert.equal((await call(tok(),'resume',{previousTicket:tok()},'unused-room')).status,410);
  assert.equal(await db.prepare('SELECT room FROM room_limits WHERE room=?').bind('unused-room').first(),undefined);
});

test('only the active host can resize; counts, high seat numbers and host handoff survive live changes',async t=>{
  const {call,db}=setup(t);
  const [host,a,b,c,d]=Array.from({length:5},tok);
  const size=(ticket,capacity,expectedCapacity)=>call(ticket,'set-capacity',{capacity,expectedCapacity});
  const first=await call(host,'join',{createOnly:true,capacity:2});
  assert.equal(first.isHost,1);
  assert.equal((await call(a,'join')).isHost,0);
  assert.equal((await size(a,4,2)).status,403);
  assert.equal((await size(host,5,2)).status,400);
  assert.equal((await size(host,4,2)).capacity,4);
  assert.equal((await size(host,4,2)).status,200); // Safe repeat after a lost reply.
  assert.equal((await call(a,'poll')).capacity,4);
  assert.equal((await call(b,'join')).seat,2);
  assert.equal((await call(c,'join')).seat,3);
  assert.equal((await size(host,3,4)).status,409);
  await call(a,'leave');await call(b,'leave');
  assert.equal((await size(host,2,4)).capacity,2);
  assert.equal((await call(d,'join')).status,409);
  assert.equal((await call(c,'poll')).isHost,0);
  const fresh=tok();
  assert.equal((await call(fresh,'resume',{previousTicket:host})).isHost,1);
  assert.equal((await size(host,3,2)).status,410);
  assert.equal((await size(fresh,3,2)).capacity,3);
  assert.equal((await call(a,'join')).seat,1);
  await call(fresh,'leave');
  assert.equal((await call(c,'poll')).isHost,1);
  assert.equal((await call(d,'join')).seat,0);
  assert.equal((await size(d,4,3)).status,403);
  assert.equal((await size(c,4,3)).capacity,4);
  db.prepare('UPDATE seats SET seen=0 WHERE ticket=?').bind(c).run();
  assert.equal((await call(a,'poll')).isHost,1);
  assert.equal((await size(a,2,4)).capacity,2);
  assert.equal((await call(b,'join')).status,409);
});

test('a concurrent last-seat admission and shrink cannot exceed the new limit',async t=>{
  const {call}=setup(t),host=tok();
  await call(host,'join',{createOnly:true,capacity:3});
  await call(tok(),'join');
  const [join,resize]=await Promise.all([
    call(tok(),'join'),call(host,'set-capacity',{capacity:2,expectedCapacity:3})
  ]);
  assert.deepEqual([join.status,resize.status].sort(),[200,409]);
  const state=await call(host,'poll');
  assert.ok(state.peers.length+1<=state.capacity);
});
