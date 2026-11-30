export function storedSetting(key,fallback,maximum=100) {
  try {
    const value=JSON.parse(localStorage.getItem('parlor-'+key));
    if(typeof value===typeof fallback && (typeof value!=='number'||(Number.isFinite(value)&&value>=0&&value<=maximum)))return value;
  }catch{}
  return fallback;
}
export function saveSetting(key,value) {
  try { localStorage.setItem('parlor-'+key,JSON.stringify(value)); } catch {}
}

let playbackContext;
export function localAudioContext() {
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)return null;
  if(!playbackContext||playbackContext.state==='closed')playbackContext=new Audio();
  return playbackContext;
}

// Route incoming audio to the listener's speakers. Each lane owns a gain and
// never changes a MediaStreamTrack or a sender on the peer connection.
export function streamOutput(element,name,onBlocked=()=>{}) {
  let context,gain,source,track=null,enabled=false;
  let volume=storedSetting(name+'-volume',100), muted=storedSetting(name+'-muted',false);
  function connect(){
    source?.disconnect();source=null;
    if(context&&track){
      try {
        source=context.createMediaStreamSource(new MediaStream([track]));
        source.connect(gain);
      } catch {source=null}
    }
  }
  function apply(){
    const audible=enabled&&!muted&&volume>0;
    if(gain)gain.gain.value=audible?volume/100:0;
    element.volume=source?1:volume/100;
    element.muted=Boolean(source)||!audible;
    if(!source&&audible&&track&&element.srcObject&&element.paused){
      element.play().catch(()=>{if(!element.muted&&track)onBlocked()});
    }
  }
  function unlock(){
    try{
      if(!context){
        context=localAudioContext();
        if(context){
          gain=context.createGain();gain.connect(context.destination);
          connect();apply();
        }
      }
      if(context&&context.state!=='running')return context.resume().catch(()=>{});
    }catch{context=null;source?.disconnect();gain?.disconnect();gain=source=null;apply()}
  }
  return {unlock,dispose(){enabled=false;track=null;source?.disconnect();gain?.disconnect();source=gain=context=null;apply()},get volume(){return volume},get muted(){return muted},
    setVolume(v){volume=Math.max(0,Math.min(100,v));saveSetting(name+'-volume',volume);apply()},
    setMuted(value){muted=value;saveSetting(name+'-muted',muted);apply()},
    update(next,on){enabled=on;if(next!==track){track=next;connect()}apply()},
    get suspended(){return source&&enabled&&!muted&&volume>0&&context.state!=='running'}};
}
