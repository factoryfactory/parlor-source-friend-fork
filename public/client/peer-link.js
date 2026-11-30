const CH = ['audio','video','video','audio'];
// A single pair owns its transport, ICE queue and reconnect epoch.
export class PeerLink {
  constructor(room,info){
    this.room=room;
    this.info=info;
    this.initiator=room.seat<info.seat;
    this.closed=false;
    this.epoch='';
    this.sendQueue=Promise.resolve();
    this.pendingICE=new Map();
  }
  status(value){if(!this.closed)this.room.events.connection(value,this.info)}
  close(){
    this.closed=true;
    this.reset();
    this.pendingICE.clear();
  }
  fallbackPose(data){
    if(!Number.isFinite(data?.pose?.yaw)||!Number.isFinite(data.pose.pitch)||!Array.isArray(data.pose.position)||this.channel?.readyState==='open')return;
    const encoded=JSON.stringify(data);
    if(encoded===this.sentTabletPose)return;
    this.sentTabletPose=encoded;
    this.signal({type:'presence',data});
  }
  reset() {
    clearTimeout(this.connectTimer);
    const old = this.pc;
    this.pc = null;
    this.channel = null;
    this.epoch = "";
    this.tx = null;
    if (old) {
      old.ontrack =
        old.onicecandidate =
        old.onconnectionstatechange =
        old.ondatachannel =
          null;
      old.close();
    }
    this.sentTabletPose="";
  }
  signal(value) {
    const to = this.info.member,
      stamp = value.epoch;
    const task = async () => {
      if (this.closed || (stamp && stamp !== this.epoch))
        return;
      try {
        await this.room.api("signal", { to, value });
      } catch (e) {
        if (!this.closed && e.status !== 409)
          this.status("failed");
      }
    };
    this.sendQueue = this.sendQueue.then(task, task);
    return this.sendQueue;
  }
  bind(ch, pc) {
    if (this.pc !== pc) return;
    this.channel = ch;
    ch.onopen = () => {
      if (this.pc === pc) {
        this.status("connected");
        this.room.events.open(this.info);
      }
    };
    ch.onclose = () => {
      if (this.pc === pc) this.status("disconnected");
    };
    ch.onmessage = (e) => {
      if (this.pc !== pc || typeof e.data !== "string" || e.data.length > 8000)
        return;
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg && typeof msg === 'object') this.room.receive(msg,this.info);
    };
  }
  make(epoch) {
    this.reset();
    this.epoch = epoch;
    const pc = new RTCPeerConnection({
      iceServers: this.room.ice,
      bundlePolicy: "max-bundle",
    });
    this.pc = pc;
    this.status("connecting");
    this.connectTimer = setTimeout(() => {
      if (this.pc === pc && this.channel?.readyState !== "open")
        this.status("unavailable");
    }, 18000);
    pc.onicecandidate = (e) => {
      if (this.pc === pc && e.candidate)
        this.signal({ type: "ice", epoch, ice: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (this.pc === pc) this.status(pc.connectionState);
    };
    pc.ontrack = (e) => {
      if (this.pc !== pc) return;
      const lane = pc.getTransceivers().indexOf(e.transceiver);
      if (lane >= 0 && lane < 4) this.room.events.track(lane,e.track,this.info);
    };
    pc.ondatachannel = (e) => this.bind(e.channel, pc);
    return pc;
  }
  async applyTracks(pc) {
    const tx = pc.getTransceivers().slice(0, 4);
    this.tx = tx;
    await Promise.all(
      tx.map((t, i) => {
        t.direction = "sendrecv";
        return t.sender.replaceTrack(this.room.tracks[i]);
      }),
    );
  }
  async offer() {
    if (this.closed) return;
    const epoch = crypto.randomUUID(),
      pc = this.make(epoch);
    for (const kind of CH) pc.addTransceiver(kind, { direction: "sendrecv" });
    this.bind(pc.createDataChannel("parlor"), pc);
    await this.applyTracks(pc);
    if (pc !== this.pc) return;
    await pc.setLocalDescription(await pc.createOffer());
    if (this.pc === pc)
      await this.signal({ type: "offer", epoch, sdp: pc.localDescription.sdp });
  }
  async consume(v) {
    if (!v || this.closed) return;
    if (v.type === "presence") {
      if (["light","state","outdoors"].includes(v.data?.type) || (v.data?.type==="pose" && this.channel?.readyState!=="open"))
        this.room.receive(v.data,this.info);
      return;
    }
    if (v.type === "restart") {
      if (this.initiator) await this.offer();
      return;
    }
    if (typeof v.epoch !== "string" || v.epoch.length > 60) return;
    if (v.type === "ice") {
      if (v.epoch === this.epoch && this.pc?.remoteDescription)
        await this.pc.addIceCandidate(v.ice).catch(() => {});
      else {
        if (!this.pendingICE.has(v.epoch)) {
          if (this.pendingICE.size > 3) this.pendingICE.clear();
          this.pendingICE.set(v.epoch, []);
        }
        const pending = this.pendingICE.get(v.epoch);
        if (pending.length < 90) pending.push(v.ice);
      }
      return;
    }
    let pc = this.pc;
    if (v.type === "offer" && !this.initiator) {
      if (v.epoch === this.epoch && pc?.remoteDescription) return;
      pc = this.make(v.epoch);
      await pc.setRemoteDescription({ type: "offer", sdp: v.sdp });
      if (pc !== this.pc) return;
      await this.applyTracks(pc);
      await pc.setLocalDescription(await pc.createAnswer());
      if (pc !== this.pc) return;
      await this.signal({
        type: "answer",
        epoch: v.epoch,
        sdp: pc.localDescription.sdp,
      });
    } else if (
      v.type === "answer" &&
      this.initiator &&
      pc &&
      v.epoch === this.epoch &&
      pc.signalingState === "have-local-offer"
    ) {
      await pc.setRemoteDescription({ type: "answer", sdp: v.sdp });
    } else {
      return;
    }
    for (const ice of this.pendingICE.get(v.epoch) || []) {
      if (this.pc !== pc) break;
      await pc.addIceCandidate(ice).catch(() => {});
    }
    this.pendingICE.delete(v.epoch);
  }
  async setTrack(lane, track) {
    const t = this.tx?.[lane];
    if (t && t.sender.track !== track) await t.sender.replaceTrack(track);
  }
  send(data) {
    const ch = this.channel;
    if (ch?.readyState !== "open") {
      if (!this.closed && ["light","state","outdoors"].includes(data.type))
        this.signal({ type: "presence", data });
      return;
    }
    if (data.type === "pose" && ch.bufferedAmount > 12000) return;
    try {
      ch.send(JSON.stringify(data));
    } catch {}
  }
  async retry() {
    if (this.closed) return;
    if (this.initiator) await this.offer();
    else await this.signal({ type: "restart" });
  }
}
