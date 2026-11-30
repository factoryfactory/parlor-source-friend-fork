import {PeerLink} from './peer-link.js';
export function newTicket() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
export class RoomCall {
  constructor(room, events, ticket = newTicket()) {
    this.room = room;
    this.events = events;
    this.ticket = ticket;
    this.seat = -1;
    this.since = 0;
    this.interiorRevision = -1;
    this.musicRevision = -1;
    this.notesRevision = -1;
    this.polling = false;
    this.refreshPending = false;
    this.links = new Map();
    this.moodRevision=-1;
    this.tabletPose=null;
    this.closed=false;
    this.tracks=[null,null,null,null];
    this.delay = 650;
  }
  async api(action, extra = {}, keepalive = false) {
    const r = await fetch("/api/room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        room: this.room,
        ticket: this.ticket,
        ...extra,
      }),
      cache: "no-store",
      keepalive,
      signal: AbortSignal.timeout(18000),
    });
    if (!r.ok) {
      let note = "The room service is unavailable.";
      try {
        const details=await r.json();
        this.observeNotes(details);
        note=details.error||note;
      } catch {}
      const e = new Error(note);
      e.status = r.status;
      throw e;
    }
    return r.json();
  }
  async join(interior="living",music="",playback=null,createOnly=false,settings={},previousTicket=null) {
    const action=previousTicket?"resume":"join";
    const fields=previousTicket?{previousTicket}:{...settings,interior,music,playback,createOnly};
    let info;
    try {
      info = await this.api(action,fields);
    } catch (error) {
      if (this.closed || (error.status && error.status < 500)) throw error;
      info = await this.api(action,fields); // A lost response can be retried with the same private ticket.
    }
    if (this.closed) {
      await this.api("leave").catch(() => {});
      return;
    }
    this.seat = info.seat;
    this.member = info.member;
    this.ice = info.iceServers;
    this.observeMood(info);
    this.events.joined(info);
    this.observeInterior(info);
    this.observeMusic(info);
    this.observeNotes(info);
    this.poll();
  }
  observeNotes(state){
    if(this.closed||!Array.isArray(state.notes)||!Number.isSafeInteger(state.notesRevision)||state.notesRevision<=this.notesRevision)return;
    this.notesRevision=state.notesRevision;
    this.events.notes?.(state.notes);
  }
  async writeNote(note,remove=false){
    const result=await this.api(remove?'remove-note':'save-note',note);
    if(this.closed)return;
    this.observeNotes(result);
    this.send({type:'notes-changed',revision:result.notesRevision});
  }
  observeMusic(state) {
    if(this.closed||!Number.isSafeInteger(state.musicRevision)||state.musicRevision<=this.musicRevision)return;
    this.musicRevision=state.musicRevision;this.music=state.music;
    this.playback={playing:Boolean(state.playing),position:state.position||0,trackIndex:state.trackIndex||0,
      received:performance.now(),elapsed:state.playing?Math.max(0,(state.serverTime-state.updated)/1000)||0:0};
    this.events.music?.(this.music,this.playback);
  }
  async changeMusic(music) {
    const state=await this.api("change-music",{music,expectedRevision:this.musicRevision});
    if(this.closed)return;
    this.observeMusic(state);
    this.send({type:"music-changed",revision:state.musicRevision});
    if(this.music!==music)throw Error('Another participant just changed the music. Try your selection again.');
  }
  async playMusic(playing,position,trackIndex) {
    const revision=this.musicRevision;
    const state=await this.api("play-music",{playing,position,trackIndex,expectedRevision:revision});
    if(this.closed)return;
    this.observeMusic(state);
    this.send({type:"music-changed",revision:state.musicRevision});
  }
  observeInterior(state) {
    if (this.closed || !Number.isSafeInteger(state.interiorRevision) ||
        state.interiorRevision <= this.interiorRevision) return;
    this.interiorRevision = state.interiorRevision;
    this.interior = state.interior;
    this.events.interior?.(this.interior);
  }
  async changeInterior(interior) {
    const state = await this.api("change-interior", {interior,expectedRevision:this.interiorRevision});
    if (this.closed) return;
    this.observeInterior(state);
    this.send({type:"interior-changed",revision:state.interiorRevision});
    if (this.interior !== interior)
      throw Error("Another participant just changed the room. Choose again to switch.");
  }
  refreshSettings(revision,observed) {
    if (!Number.isSafeInteger(revision) || revision <= observed || this.closed) return;
    if (this.polling) this.refreshPending = true;
    else { clearTimeout(this.timer); this.poll(); }
  }
  async poll() {
    if (this.closed || this.polling) return;
    this.polling = true;
    let delay = 800;
    try {
      const data = await this.api("poll", { since: this.since,notesRevision:this.notesRevision });
      if (this.closed) return;
      this.observeInterior(data);
      this.observeMusic(data);
      this.observeNotes(data);
      this.observeMood(data);
      this.reconcile(data.peers || (data.peer?[data.peer]:[]));
      if(this.closed)return;
      for(const link of this.links.values())link.fallbackPose(this.tabletPose);
      for (const item of data.signals) {
        if (this.closed) break;
        const link=this.links.get(item.from);
        if(link){
          try {await link.consume(item.value)}
          catch {link.status("failed")}
        }
        this.since = Math.max(this.since, item.id);
      }
      if (this.serviceDown) {
        this.serviceDown = false;
        this.events.service(true);
      }
      this.delay = 650;
      delay =
        this.links.size===0?950:
        Array.from(this.links.values()).every(link=>link.channel?.readyState==="open")?1800:500;
    } catch (e) {
      if (this.closed) return;
      if (e.status === 410) {
        this.events.expired(e.message);
        return;
      }
      this.serviceDown = true;
      this.events.service(false);
      this.delay = Math.min(6500, this.delay * 1.75);
      delay = this.delay;
    } finally {
      this.polling = false;
      if (!this.closed) this.timer = setTimeout(() => this.poll(), this.refreshPending ? 0 : delay);
      this.refreshPending = false;
    }
  }
  receive(data,peer){
    const seen={'interior-changed':this.interiorRevision,'notes-changed':this.notesRevision,'music-changed':this.musicRevision,'mood-changed':this.moodRevision};
    if(Object.hasOwn(seen,data.type))this.refreshSettings(data.revision,seen[data.type]);
    else this.events.data(data,peer);
  }
  observeMood(state){
    if(!Number.isSafeInteger(state.moodRevision)||state.moodRevision<this.moodRevision)return;
    const isHost=state.isHost==null?this.isHost:Boolean(state.isHost);
    if(this.capacity!==state.capacity||this.isHost!==isHost){
      this.capacity=state.capacity;
      this.isHost=isHost;
      this.events.capacity?.();
    }
    if(state.moodRevision===this.moodRevision)return;
    this.moodRevision=state.moodRevision;
    this.events.mood?.(Boolean(state.night),state.exterior);
  }
  async setCapacity(capacity){
    const state=await this.api('set-capacity',{capacity,expectedCapacity:this.capacity});
    if(this.closed)return;
    this.observeMood(state);
    this.send({type:'mood-changed',revision:state.moodRevision});
  }
  async setMood(change){
    const state=await this.api('set-mood',change);
    if(this.closed)return;
    this.observeMood(state);
    this.send({type:'mood-changed',revision:state.moodRevision});
  }
  reconcile(peers){
    const members=new Set(peers.map(peer=>peer.member));
    for(const [member,link] of this.links){
      if(members.has(member))continue;
      this.links.delete(member);
      link.close();
      this.events.clearRemote(link.info);
    }
    for(const peer of peers){
      if(this.links.has(peer.member))continue;
      const link=new PeerLink(this,peer);
      this.links.set(peer.member,link);
      this.events.peer(peer.member,peer);
      // ICE gathering can take seconds. Other pairs can negotiate at the same time.
      if(link.initiator)link.offer().catch(()=>link.status('failed'));
    }
  }
  send(data,to){
    if(data.type==='pose')this.tabletPose=data;
    for(const link of this.links.values()){
      if(!to||to===link.info.member)link.send(data);
    }
  }
  async setTrack(lane,track){
    const previous=this.tracks[lane];
    this.tracks[lane]=track;
    const results=await Promise.allSettled(Array.from(this.links.values(),link=>link.setTrack(lane,track).catch(e=>{if(!link.closed)throw e})));
    const failure=results.find(r=>r.status==='rejected');
    if(failure&&this.tracks[lane]===track){
      this.tracks[lane]=previous;
      await Promise.allSettled(Array.from(this.links.values(),link=>link.setTrack(lane,previous)));
      throw failure.reason;
    }
  }
  async retry(){
    const offline=Array.from(this.links.values()).filter(link=>link.channel?.readyState!=='open' || ['disconnected','failed'].includes(link.pc?.connectionState));
    await Promise.all(offline.map(link=>link.retry()));
  }
  disconnect() {
    this.closed = true;
    clearTimeout(this.timer);
    for(const link of this.links.values())link.close();
    this.links.clear();
  }
  leave(beacon = false) {
    if (this.closed) return;
    this.disconnect();
    if (beacon && navigator.sendBeacon) {
      const body = new Blob(
        [
          JSON.stringify({
            action: "leave",
            room: this.room,
            ticket: this.ticket,
          }),
        ],
        { type: "application/json" },
      );
      navigator.sendBeacon("/api/room", body);
    } else this.api("leave", {}, true).catch(() => {});
  }
}
