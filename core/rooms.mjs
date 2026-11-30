import {tidyRoomAudio} from './room-audio.mjs';
import {noteSnapshot,noteResponse,writeWallNote} from './wall-notes.mjs';
import {parseMusicLink} from '../public/client/music-link.js';
const LEASE = 120_000;
const SIGNAL_LIFE = 150_000;
const ROOM = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/;
const TICKET = /^[a-f0-9]{64}$/;
const validInterior = id => typeof id === 'string' && /^(living|sunroom|[a-f0-9]{64})$/.test(id);
const MEMBER = /^[a-f0-9-]{36}$/;
const response = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
const fail = (error, code) => response({ error }, code);

async function iceServers(env, member) {
  const servers = [{ urls: "stun:stun.l.google.com:19302" }];
  const urls = (env.TURN_URLS || "")
    .split(",")
    .map((v) => v.trim())
    .filter((v) => /^turns?:/i.test(v));
  if (!urls.length || !env.TURN_SECRET) return servers;
  const username = Math.floor(Date.now() / 1000 + 3600) + ":" + member;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(env.TURN_SECRET),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(username),
  );
  servers.push({
    urls,
    username,
    credential: btoa(String.fromCharCode(...new Uint8Array(signature))),
  });
  return servers;
}

// A single INSERT selects a vacant seat and claims it atomically, including on D1.
// The bearer ticket stays on the owning page. Only the unrelated member ID is revealed.
export async function handleRoom(request, db, env = {}) {
  if (request.method !== "POST")
    return fail("Use POST for room requests.", 405);
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    return fail("This origin cannot change the room.", 403);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return fail("JSON required.", 415);
  if (Number(request.headers.get("content-length")) > 90_000)
    return fail("Request too large.", 413);
  const text = await request.text();
  if (text.length > 90_000) return fail("Request too large.", 413);
  let input;
  try {
    input = JSON.parse(text);
  } catch {
    return fail("Invalid JSON.", 400);
  }
  if (!input || typeof input !== "object")
    return fail("Invalid room request.", 400);
  const { action, room, ticket } = input;
  if (typeof room !== "string" || !ROOM.test(room))
    return fail("Use 3–32 letters, digits or hyphens for the room code.", 400);
  if (typeof ticket !== "string" || !TICKET.test(ticket))
    return fail("Invalid session ticket.", 400);

  const now = Date.now(),
    cutoff = now - LEASE;
  const musicFields="music,music_revision AS musicRevision,music_playing AS playing,music_position AS position,music_index AS trackIndex,music_updated AS updated";
  const settingsFields="capacity,night,exterior,mood_revision AS moodRevision";
  const isExterior=value=>['auto','harbor','hills','alpine','uprising'].includes(value);
  const stmt = (sql, ...args) => db.prepare(sql).bind(...args);
  // The first still-occupied membership hosts. Resume rotates credentials in place,
  // so it keeps admission order even when another person later reuses seat zero.
  const hostTicket = "(SELECT ticket FROM seats WHERE room=? AND seen>=? ORDER BY rowid LIMIT 1)";
  const roomSettings = () => stmt("SELECT "+settingsFields+", ?="+hostTicket+" AS isHost FROM room_limits WHERE room=?",
    ticket,room,cutoff,room);
  if (action === "resume") {
    const previous=input.previousTicket;
    if(typeof previous!=="string" || !TICKET.test(previous) || ticket===previous)
      return fail("Invalid update handoff.",400);
    // Rotate the peer identity in the occupied slot. An old page's delayed leave or
    // signaling request cannot affect the replacement. Retrying the new ticket is safe.
    const result=await db.batch([
      stmt("UPDATE seats SET member=?,ticket=?,seen=? WHERE room=? AND ticket=? AND seen>=? AND NOT EXISTS (SELECT 1 FROM seats WHERE ticket=?)",
        crypto.randomUUID(),ticket,now,room,previous,cutoff,ticket),
      stmt("SELECT seat,member,interior,interior_revision AS interiorRevision,"+musicFields+" FROM seats WHERE room=? AND ticket=? AND seen>=?",room,ticket,cutoff),
      roomSettings(),
      ...noteSnapshot(stmt,room)
    ]);
    const me=result[1].results[0];
    if(!me)return fail("Your seat expired while Parlor was updating. Select Join to enter again.",410);
    return response({...me,...result[2].results[0],...noteResponse(result),serverTime:Date.now(),iceServers:await iceServers(env,me.member)});
  }
  if (action === "join") {
    const capacity=input.createOnly===true?(input.capacity??2):2;
    if(!Number.isInteger(capacity)||capacity<2||capacity>4)return fail('Choose a room size of two, three or four people.',400);
    const interior=input.interior || 'living';
    if(!validInterior(interior))return fail('Unknown interior.',400);
    const initialLink=parseMusicLink(input.music);
    if(initialLink?.roomFile)return fail('Join the room to access its current audio file.',400);
    const music=input.music ? initialLink?.url : '';
    if(music===undefined)return fail('Unsupported music link.',400);
    const initial=input.playback,playing=Boolean(music&&initial?.playing===true);
    const position=music&&Number.isFinite(initial?.position)?Math.max(0,Math.min(604800,initial.position)):0;
    const trackIndex=music&&Number.isSafeInteger(initial?.trackIndex)?Math.max(0,Math.min(10000,initial.trackIndex)):0;
    const newMember = crypto.randomUUID();
    const joined = await db.batch([
      stmt("DELETE FROM seats WHERE seen < ?", cutoff),
      stmt("DELETE FROM signals WHERE sent < ?", now - SIGNAL_LIFE),
      stmt("DELETE FROM room_limits WHERE room=? AND NOT EXISTS (SELECT 1 FROM seats WHERE room=?) AND NOT EXISTS (SELECT 1 FROM wall_notes WHERE room=? AND removed=0)",room,room,room),
      stmt("INSERT OR IGNORE INTO room_limits(room,capacity,night,exterior) VALUES(?,?,?,?)",room,capacity,Number(input.night===true),isExterior(input.exterior)?input.exterior:'auto'),
      stmt(
        "INSERT OR IGNORE INTO seats(room,seat,member,ticket,seen,interior,interior_revision,music,music_revision,music_playing,music_position,music_index,music_updated) SELECT ?, slot, ?, ?, ?, COALESCE((SELECT interior FROM seats WHERE room=? LIMIT 1),?), COALESCE((SELECT interior_revision FROM seats WHERE room=? LIMIT 1),0),COALESCE((SELECT music FROM seats WHERE room=? LIMIT 1),?),COALESCE((SELECT music_revision FROM seats WHERE room=? LIMIT 1),0),COALESCE((SELECT music_playing FROM seats WHERE room=? LIMIT 1),?),COALESCE((SELECT music_position FROM seats WHERE room=? LIMIT 1),?),COALESCE((SELECT music_index FROM seats WHERE room=? LIMIT 1),?),COALESCE((SELECT music_updated FROM seats WHERE room=? LIMIT 1),?) FROM (SELECT 0 AS slot UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3) WHERE (SELECT count(*) FROM seats WHERE room=?)<(SELECT capacity FROM room_limits WHERE room=?) AND NOT EXISTS (SELECT 1 FROM seats WHERE room=? AND seat=slot) AND (?=0 OR (NOT EXISTS (SELECT 1 FROM seats WHERE room=?) AND NOT EXISTS (SELECT 1 FROM wall_notes WHERE room=? AND removed=0))) ORDER BY slot LIMIT 1",
        room,
        newMember,
        ticket,
        now,
        room,
        interior,
        room,room,music,room,room,Number(playing),room,position,room,trackIndex,room,playing?now:0,
        room,room,room,Number(input.createOnly===true),room,room,
      ),
      stmt(
        "UPDATE seats SET seen=? WHERE room=? AND ticket=?",
        now,
        room,
        ticket,
      ),
      stmt("SELECT seat,member,interior,interior_revision AS interiorRevision," + musicFields + " FROM seats WHERE room=? AND ticket=?",room,ticket),
      roomSettings(),
      ...noteSnapshot(stmt,room),
    ]);
    const me = joined[6].results[0];
    if (!me)
      return fail(
        input.createOnly===true?"That code is already in use. Choose another code or select Join.":"This room is full. Try again when someone leaves.",
        409,
      );
    await tidyRoomAudio(db,env.BUCKET);
    const notes=noteResponse(joined);
    return response({ ...me,...joined[7].results[0],...notes, serverTime:Date.now(), iceServers: await iceServers(env, me.member) });
  }

  const me = await stmt(
    "SELECT seat,member,interior,interior_revision AS interiorRevision," + musicFields + " FROM seats WHERE room=? AND ticket=? AND seen>=?",
    room,
    ticket,
    cutoff,
  ).first();
  if (!me)
    return fail("Your room session expired. Rejoin to take a seat.", 410);
  if(action==='set-capacity'){
    const {capacity,expectedCapacity}=input;
    if(![2,3,4].includes(capacity)||![2,3,4].includes(expectedCapacity))
      return fail('Choose a room size of two, three or four people.',400);
    const [,snapshot]=await db.batch([
      stmt("UPDATE room_limits SET capacity=?,mood_revision=mood_revision+1 WHERE room=? AND capacity=? AND capacity<>? AND ?="+hostTicket+
        " AND (SELECT count(*) FROM seats WHERE room=? AND seen>=?)<=?",
        capacity,room,expectedCapacity,capacity,ticket,room,cutoff,room,cutoff,capacity),
      roomSettings()
    ]);
    const state=snapshot.results[0];
    if(!state?.isHost)return fail('Only the room host can change its size.',403);
    if(state.capacity!==capacity)return fail(state.capacity===expectedCapacity
      ?'The room size must include everyone currently here.':'Room size changed. Choose again.',409);
    return response(state);
  }
  if(action==='set-mood'){
    const column=typeof input.night==='boolean'?'night':isExterior(input.exterior)?'exterior':null;
    if(!column)return fail('Unknown room setting.',400);
    const value=column==='night'?Number(input.night):input.exterior;
    const rows=await db.batch([
      stmt("UPDATE room_limits SET "+column+"=?,mood_revision=mood_revision+1 WHERE room=? AND "+column+"<>? AND EXISTS (SELECT 1 FROM seats WHERE room=? AND member=? AND ticket=? AND seen>=?)",value,room,value,room,me.member,ticket,cutoff),
      stmt("SELECT "+settingsFields+" FROM room_limits JOIN seats USING(room) WHERE room=? AND member=? AND ticket=?",room,me.member,ticket)
    ]);
    return rows[1].results.length?response(rows[1].results[0]):fail("Your room session expired.",410);
  }
  if(action==='save-note'||action==='remove-note')return writeWallNote(db,stmt,input,me,cutoff);
  if(action==='change-music'){
    const parsed=parseMusicLink(input.music);
    if(parsed?.roomFile){
      if(parsed.room!==room||parsed.url!==me.music)return fail('Choose a file to share it in this room.',400);
      return response({...me,serverTime:Date.now()});
    }
    const link=input.music===''?'':parsed?.url;
    if(link===undefined||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0)
      return fail('Choose a Spotify, YouTube, Apple Music or direct audio link.',400);
    const liveSince=Date.now()-LEASE;
    const results=await db.batch([
      stmt("UPDATE seats SET music=?,music_playing=0,music_position=0,music_index=0,music_updated=0,music_revision=music_revision+1 WHERE room=? AND music_revision=? AND music<>? AND EXISTS (SELECT 1 FROM seats a WHERE a.room=? AND a.member=? AND a.ticket=? AND a.seen>=?)",
        link,room,input.expectedRevision,link,room,me.member,ticket,liveSince),
      stmt("SELECT " + musicFields + " FROM seats WHERE room=? AND ticket=? AND member=? AND seen>=?",room,ticket,me.member,liveSince)
    ]);
    if(me.music.startsWith('/api/music-files/'))await tidyRoomAudio(db,env.BUCKET);
    return results[1].results[0]?response(results[1].results[0]):fail('Your room session expired.',410);
  }
  if(action==='play-music'){
    const {playing,position,trackIndex,expectedRevision}=input;
    if(!me.music||typeof playing!=='boolean'||!Number.isFinite(position)||position<0||position>604800||
      !Number.isSafeInteger(trackIndex)||trackIndex<0||trackIndex>10000||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)
      return fail('Invalid music playback update.',400);
    const result=await db.batch([
      stmt("UPDATE seats SET music_playing=?,music_position=?,music_index=?,music_updated=?,music_revision=music_revision+1 WHERE room=? AND music_revision=? AND EXISTS (SELECT 1 FROM seats a WHERE a.room=? AND a.member=? AND a.ticket=? AND a.seen>=?)",
        Number(playing),position,trackIndex,now,room,expectedRevision,room,me.member,ticket,cutoff),
      stmt("SELECT "+musicFields+" FROM seats WHERE room=? AND ticket=? AND member=? AND seen>=?",room,ticket,me.member,cutoff)
    ]);
    const state=result[1].results[0];
    return state?response({...state,serverTime:Date.now()}):fail('Your room session expired.',410);
  }
  if (action === "change-interior") {
    const {interior, expectedRevision} = input;
    if (!validInterior(interior) || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
      return fail("Invalid interior selection.", 400);
    if (interior !== me.interior && interior.length === 64 &&
        !(await env.BUCKET.head('rooms/' + interior)))
      return fail("This uploaded room is unavailable.", 404);

    // Commit all occupied seats together. A retried or delayed request cannot reverse a newer selection.
    const liveSince=Date.now()-LEASE;
    const result=await db.batch([
      stmt("UPDATE seats SET interior=?,interior_revision=interior_revision+1 WHERE room=? AND interior_revision=? AND interior<>? AND EXISTS (SELECT 1 FROM seats participant WHERE participant.room=? AND participant.ticket=? AND participant.member=? AND participant.seen>=?)",
        interior,room,expectedRevision,interior,room,ticket,me.member,liveSince),
      stmt("SELECT interior,interior_revision AS interiorRevision FROM seats WHERE room=? AND ticket=? AND member=? AND seen>=?",
        room,ticket,me.member,liveSince),
    ]);
    const state=result[1].results[0];
    return state ? response(state) : fail("Your room session expired.", 410);
  }
  if (action === "leave") {
    await db.batch([
      stmt("DELETE FROM seats WHERE room=? AND ticket=?", room, ticket),
      stmt("DELETE FROM room_limits WHERE room=? AND NOT EXISTS (SELECT 1 FROM seats WHERE room=?) AND NOT EXISTS (SELECT 1 FROM wall_notes WHERE room=? AND removed=0)",room,room,room),
      stmt(
        "DELETE FROM signals WHERE room=? AND (sender=? OR recipient=?)",
        room,
        me.member,
        me.member,
      ),
    ]);
    if(me.music.startsWith('/api/music-files/'))await tidyRoomAudio(db,env.BUCKET);
    return response({ left: true });
  }

  if (action === "poll") {
    const since = Number(input.since ?? 0);
    const knownNotes=Number.isSafeInteger(input.notesRevision)?input.notesRevision:-1;
    if (!Number.isSafeInteger(since) || since < 0)
      return fail("Invalid inbox position.", 400);
    const results = await db.batch([
      stmt(
        "UPDATE seats SET seen=? WHERE room=? AND ticket=?",
        now,
        room,
        ticket,
      ),
      stmt(
        "SELECT member,seat FROM seats WHERE room=? AND member<>? AND seen>=? ORDER BY seat",
        room,
        me.member,
        cutoff,
      ),
      stmt(
        "SELECT id,sender,body FROM signals WHERE room=? AND recipient=? AND id>? AND sent>=? ORDER BY id LIMIT 128",
        room,
        me.member,
        since,
        now - SIGNAL_LIFE,
      ),
      stmt(
        "DELETE FROM signals WHERE room=? AND recipient=? AND id<=?",
        room,
        me.member,
        since,
      ),
      stmt("SELECT interior,interior_revision AS interiorRevision," + musicFields + " FROM seats WHERE room=? AND ticket=?",room,ticket),
      roomSettings(),
      ...noteSnapshot(stmt,room,knownNotes),
    ]);
    if(!results[4].results.length)return fail("Your room session expired. Rejoin to take a seat.",410);
    return response({
      ...results[4].results[0],...results[5].results[0],...noteResponse(results,knownNotes),serverTime:Date.now(),
      peers: results[1].results,
      peer: results[1].results[0] || null,
      signals: results[2].results.map((s) => ({
        id: s.id,
        from: s.sender,
        value: JSON.parse(s.body),
      })),
    });
  }
  if (action === "signal") {
    const { to, value } = input;
    if (
      typeof to !== "string" ||
      !MEMBER.test(to) ||
      !value ||
      typeof value !== "object" ||
      !["offer", "answer", "ice", "restart", "presence"].includes(value.type)
    )
      return fail("Invalid signal.", 400);
    if (
      value.type === "presence" &&
      (!value.data ||
        !(["light","state","outdoors"].includes(value.data.type) ||
          (value.data.type==="pose" && Number.isFinite(value.data.pose?.yaw) &&
           Number.isFinite(value.data.pose.pitch) && Array.isArray(value.data.pose.position) &&
           value.data.pose.position.length===2 && value.data.pose.position.every(n=>Number.isFinite(n)&&Math.abs(n)<30))) ||
        JSON.stringify(value.data).length > 320)
    )
      return fail("Invalid room update.", 400);
    const body = JSON.stringify(value);
    if (body.length > 80_000) return fail("Signal too large.", 413);
    // Membership for both endpoints is checked in the write itself, even during a seat change.
    const inserted = await stmt(
      "INSERT INTO signals(room,sender,recipient,body,sent) SELECT ?,a.member,b.member,?,? FROM seats a JOIN seats b ON a.room=b.room AND a.seat<>b.seat WHERE a.room=? AND a.ticket=? AND b.member=? AND a.seen>=? AND b.seen>=?",
      room,
      body,
      now,
      room,
      ticket,
      to,
      cutoff,
      cutoff,
    ).run();
    if (!inserted.meta.changes) return fail("The other person has left.", 409);
    return response({ sent: true });
  }
  return fail("Unknown room action.", 400);
}
