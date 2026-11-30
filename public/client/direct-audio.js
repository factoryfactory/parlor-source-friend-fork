import {localAudioContext} from './local-settings.js';

export function writableMediaVolume() {
  try {
    const probe=document.createElement('audio');
    // Recent iPads permit per-element levels even with a desktop-style UA.
    // Older engines without the selector can still expose a read-only volume.
    if(globalThis.CSS?.supports('selector(:volume-locked)')&&probe.matches(':volume-locked'))return false;
    probe.volume=.4;
    return Math.abs(probe.volume-.4)<.01;
  } catch {return false}
}

// Files follow the room clock. Broadcasts follow the station's live edge.
// Each listener has their own gain for either source.
export function directAudio(item,events) {
  const media=document.createElement('audio');
  media.crossOrigin='anonymous';
  media.preload='none';
  let source,gain,context,disposed=false;
  let level=75,muted=false,attempt=0;
  let live=Boolean(item.directStream),reconnect=false;
  try {
    context=localAudioContext();
    if(context){
      gain=context.createGain();source=context.createMediaElementSource(media);
      source.connect(gain);gain.connect(context.destination);
    }
  } catch {source?.disconnect();gain?.disconnect();gain=context=null}
  function levelChanged(value,silent){
    level=value;muted=silent;
    if(gain)gain.gain.value=muted?0:level/100;
    else media.volume=level/100;
    media.muted=muted||level===0;
  }
  media.onloadedmetadata=()=>{
    if(disposed)return;
    if(media.duration===Infinity)live=true;
    events.metadata();
  };
  function interrupted(){
    if(disposed)return;
    if(live&&events.interrupted){reconnect=true;events.interrupted()}
    else events.error();
  }
  media.onended=()=>{if(!disposed){if(live)interrupted();else events.ended()}};
  media.onerror=interrupted;
  media.src=item.url;
  return {
    supportsGain:Boolean(gain)||writableMediaVolume(),
    level:levelChanged,
    seek(seconds){
      if(!live&&media.readyState>=1&&Number.isFinite(media.duration)&&Number.isFinite(seconds)&&Math.abs(media.currentTime-seconds)>1.25){
        try {media.currentTime=Math.min(media.duration,seconds)}catch{}
      }
    },
    get needsGesture(){return !media.ended&&(media.paused||Boolean(context&&context.state!=='running'))},
    play(){
      const generation=++attempt;
      if(reconnect){reconnect=false;media.src=item.url}
      // Both calls run inside the local gesture when a listener enables audio.
      const suspended=context&&context.state!=='running';
      if(suspended)events.blocked();  // resume() may stay pending until the next tap.
      const unlock=suspended?context.resume():Promise.resolve();
      Promise.all([unlock,media.play()]).then(()=>{
        if(!disposed&&generation===attempt)events.playing();
      }).catch(error=>{
        if(!disposed&&generation===attempt&&error.name!=='AbortError'){
          if(error.name==='NotAllowedError')events.blocked();else interrupted();
        }
      });
    },
    get time(){return live?0:media.currentTime},
    pause(){
      attempt++;media.pause();
      if(live&&!reconnect){
        reconnect=true;media.removeAttribute('src');media.load();
      }
    },
    destroy(){
      disposed=true;attempt++;media.pause();source?.disconnect();gain?.disconnect();
      media.removeAttribute('src');media.load();
    }
  };
}
