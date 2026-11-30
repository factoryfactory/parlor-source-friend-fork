import {cameraPicture} from './camera-picture.js';
import {streamOutput,storedSetting,saveSetting,localAudioContext} from './local-settings.js';

export function receivingScreenAudio(guest,presenter) {
  const track=guest.tracks[3];
  return Boolean(guest.seat===presenter && guest.state.screen && guest.state.screenAudio &&
    track && track.readyState==='live' && !track.muted);
}

export function listeningMix(name,onBlocked,...mirrorNames) {
  const controls=[name,...mirrorNames].map(id=>({
    slider:document.getElementById(id+'-volume'),
    level:document.getElementById(id+'-level'),
    mute:document.getElementById(id+'-mute')
  }));
  const outputs=new Set();
  let volume=storedSetting(name+'-volume',100),muted=storedSetting(name+'-muted',false);
  function display(){
    for(const {slider,level,mute} of controls){
      slider.value=volume;
      slider.disabled=muted && name!=='stream';
      mute.checked=muted;
      level.textContent=muted?'Muted':volume+'%';
    }
  }
  async function unlock(){
    try{const ctx=localAudioContext();if(ctx?.state==='suspended')await ctx.resume()}catch{}
    await Promise.all(Array.from(outputs,o=>o.unlock()));
  }
  function setMuted(value){
    muted=value;saveSetting(name+'-muted',muted);
    for(const out of outputs)out.setMuted(muted);
  }
  for(const {slider,mute} of controls){
    slider.oninput=()=>{
      volume=Number(slider.value);saveSetting(name+'-volume',volume);
      for(const out of outputs)out.setVolume(volume);
      if(name==='stream' && muted && volume>0)setMuted(false);
      unlock();display();
    };
    mute.onchange=()=>{setMuted(mute.checked);unlock();display()};
  }
  display();
  return {unlock,
    attach(el){const out=streamOutput(el,name,onBlocked);outputs.add(out);out.unlock();return out},
    release(out){outputs.delete(out);out.dispose()}
  };
}

export function guestMedia(info,voices,streams,flat){
  const elements=['audio','video','video','audio'].map(tag=>{
    const el=document.createElement(tag);
    el.autoplay=true;el.playsInline=true;el.muted=true;el.hidden=true;
    document.body.append(el);return el;
  });
  const flatCamera=document.createElement('video');
  flatCamera.autoplay=flatCamera.playsInline=flatCamera.muted=flatCamera.hidden=true;
  flat.append(flatCamera);
  const picture=cameraPicture(elements[1]);
  const voice=voices.attach(elements[0]),screenSound=streams.attach(elements[3]);
  return {...info,elements,tracks:[null,null,null,null],state:{},pose:null,kind:'desktop',status:'connecting',
    picture,voice,screenSound,flatCamera,
    close(){
      picture.update(false);voices.release(voice);streams.release(screenSound);
      for(const el of [...elements,flatCamera]){el.pause();el.srcObject=null;el.remove()}
    }
  };
}
