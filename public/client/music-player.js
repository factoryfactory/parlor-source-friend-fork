import {storedSetting,saveSetting} from './local-settings.js';
import {directAudio,writableMediaVolume} from './direct-audio.js';
import {musicArtwork} from './music-artwork.js';
import {youtubeRoom} from './youtube-room.js';
import {parseMusicLink} from './music-link.js';

const apis=new Map();
function loadAPI(service) {
  if(service==='YouTube'&&typeof window.YT?.Player==='function')return Promise.resolve(window.YT);
  if(apis.has(service))return apis.get(service);
  const spotify=service==='Spotify';
  const callback=spotify?'onSpotifyIframeApiReady':'onYouTubeIframeAPIReady';
  const script=document.createElement('script');
  const task=new Promise((resolve,reject)=>{
    let settled=false;
    const fail=()=>{
      if(settled)return;
      settled=true;clearTimeout(timer);script.remove();apis.delete(service);reject(Error('Player controls unavailable.'));
    };
    const timer=setTimeout(fail,10000);
    window[callback]=api=>{
      if(settled)return;
      if(!spotify&&typeof window.YT?.Player!=='function'){fail();return}
      settled=true;clearTimeout(timer);resolve(spotify?api:window.YT);
    };
    script.onerror=fail;
    script.src=spotify?'https://open.spotify.com/embed/iframe-api/v1':'https://www.youtube.com/iframe_api';
    document.head.append(script);
  });
  apis.set(service,task);
  return task;
}

export function playhead(state) {
  return Math.max(0,state.position+(state.playing?state.elapsed+(performance.now()-state.received)/1000:0));
}
const stopped=()=>({playing:false,position:0,trackIndex:0,received:performance.now(),elapsed:0});

export function createMusicPlayer(getSession,onMotor,onArtwork) {
  const artwork=onArtwork && musicArtwork(onArtwork);
  const el=id=>document.getElementById(id);
  const input=el('music-url'),panel=el('music-panel'),mount=el('music-player');
  const status=el('music-status'),toggleButton=el('music-toggle'),listen=el('music-listen'),external=el('music-open');
  const fileInput=el('music-file');
  const mixes=['','local-'].map(prefix=>{
    const chooseFile=el(prefix+'music-file-alternate');
    chooseFile.onclick=()=>{panel.open=true;fileInput?.click()};
    return {volume:el(prefix+'music-volume'),level:el(prefix+'music-level'),
      mute:el(prefix+'music-mute'),muteLabel:el(prefix+'music-mute-label'),muteRow:el(prefix+'music-mute-row'),
      hint:el(prefix+'provider-volume'),openSpotify:el(prefix+'spotify-open'),returnSpotify:el(prefix+'spotify-return'),chooseFile};
  });
  let volume=storedSetting('music-volume',75),muted=storedSetting('music-muted',false);
  let item=null,state=stopped(),player=null,ready=false,job=null,generation=0,writing=false;
  let native=false,finishReported=false,playIndex=0;
  const volumeWritable=writableMediaVolume();
  const nav=globalThis.navigator;
  const appleMobile=/iPhone|iPad|iPod/i.test(nav?.userAgent??'')||(nav?.platform==='MacIntel'&&nav.maxTouchPoints>1);
  let direct=null,fileAllowed=false,youtube=null;
  const quickListen=el('youtube-listen'),youtubeStatus=el('youtube-status');
  // The external player is controlled by Spotify. This choice lasts for the
  // current room's Spotify selections and is independent of the saved mute.
  let outsideSpotify=false,handoffRoom=null;
  function stopSpotify(controller){
    if(!controller)return;
    try{controller.pause()}catch{}
    try{controller.destroy()}catch{}
  }
  function clear(){
    generation++;youtube?.destroy();youtube=null;quickListen.hidden=true;youtubeStatus.textContent='';direct?.destroy();direct=null;fileAllowed=false;
    if(item?.service==='Spotify')stopSpotify(player);else player?.destroy();
    mount.replaceChildren();player=null;ready=native=false;job=null;
    listen.hidden=true;listen.textContent='Enable music on this device';finishReported=false;playIndex=0;
  }
  function controls(){
    const file=item?.service==='Audio file',isYouTube=item?.service==='YouTube',spotify=item?.service==='Spotify';
    const adjustable=!item||(file
      ? (direct?.supportsGain??Boolean(window.AudioContext||window.webkitAudioContext||volumeWritable))
      : isYouTube&&volumeWritable&&youtube?.connected!==false);
    toggleButton.hidden=external.hidden=el('music-clear').hidden=!item;
    for(const mix of mixes){
      mix.volume.value=volume;
      mix.volume.hidden=!adjustable;mix.volume.disabled=!adjustable;
      mix.volume.dataset.external=String(!adjustable);
      mix.volume.style.setProperty('--music-fill',volume+'%');
      mix.volume.setAttribute('aria-valuetext',adjustable?(muted?'Muted':volume+'%'):'Use player or device volume');
      mix.mute.checked=muted;
      mix.muteLabel.textContent=spotify?'Mute Spotify for me':'Mute music for me';
      mix.muteRow.hidden=spotify&&outsideSpotify;
      mix.level.textContent=spotify&&outsideSpotify?'Spotify player':muted?'Muted':adjustable?volume+'%':spotify?'Room player':'Device volume';
      mix.hint.hidden=adjustable;
      mix.chooseFile.hidden=adjustable||!fileInput||file||spotify;
      mix.openSpotify.hidden=!spotify;
      if(spotify)mix.openSpotify.href=item.url;
      else mix.openSpotify.removeAttribute('href');
      mix.returnSpotify.hidden=!(spotify&&outsideSpotify);
      if(!adjustable){
        if(spotify)mix.hint.textContent=outsideSpotify
          ?'Spotify controls playback separately. Pause it before returning to the room player.'
          :appleMobile
            ?'Spotify on this device uses hardware volume. For quieter music in the Spotify Premium app, choose Playback → Volume level → Quiet.'
            :'For a separate volume slider on desktop, open this selection in Spotify. You control playback there.';
        else if(isYouTube&&youtube?.connected===false)mix.hint.textContent='Reconnect the shared YouTube player to use its controls.';
        else if(file)mix.hint.textContent='This browser uses your device volume for this audio.';
        else mix.hint.textContent=item.service+' uses player or device volume here. An audio file gives you a separate music level.';
      }
    }
    toggleButton.textContent=state.playing?'Pause for everyone':'Play for everyone';
    toggleButton.setAttribute('aria-pressed',String(state.playing));toggleButton.disabled=writing;
    if(!getSession())toggleButton.textContent=state.playing?'Pause music':'Play music';
    panel.dataset.playing=String(state.playing);
  }
  function gain(){
    if(direct){direct.level(volume,muted);return}
    youtube?.localGain(true);
  }
  function transport(playing,position,index) {
    if(!item||writing)return;
    const session=getSession();
    if(!session){apply(item.url,{playing,position,trackIndex:index,elapsed:0,received:performance.now()});return}
    const url=item.url,previous=state;
    writing=true;
    if(youtube){
      // Deliver the initiating click to the existing iframe before waiting for
      // the room server. The server response still wins any concurrent edit.
      apply(url,{playing,position,trackIndex:index,received:performance.now(),elapsed:0});
    }
    controls();
    session.playMusic(playing,position,index).catch(e=>{
      if(getSession()!==session||item?.url!==url)return;
      if(youtube)apply(url,session.playback??previous);
      status.textContent=e.message;
    }).finally(()=>{writing=false;controls()});
  }
  function cue(){
    const seconds=playhead(state);
    if(direct){
      gain();direct.seek(seconds);
      if(state.playing)direct.play();else direct.pause();
      return;
    }
    if(!ready||!player)return;
    if(item.service==='Spotify'){
      if(!state.playing||muted){player.pause();return}
      // Spotify documents seek for podcast episodes. Songs use the listener’s own eligible stream.
      if(item.uri.startsWith('spotify:episode:')&&seconds>1)player.seek(seconds);
      player.resume();
    }
  }
  function activation(action){
    quickListen.hidden=listen.hidden=!action;
    if(action)quickListen.textContent=listen.textContent=action;
  }
  function nativePlayer(){
    native=true;controls();
    activation(null);
    if(!state.playing||muted){mount.replaceChildren();return}
    if(!panel.open){
      quickListen.hidden=false;quickListen.textContent='Open '+item.service+' player';
    }
    if(mount.children.length)return;
    const frame=document.createElement('iframe');
    frame.src=item.embed;frame.title=item.service+' player';frame.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';
    frame.referrerPolicy='strict-origin-when-cross-origin';mount.append(frame);
    status.textContent='Tap Play in the '+item.service+' player to hear the room selection.';
  }
  function listenHere(explicit=false){
    if(!state.playing||!item||(item.service==='Spotify'&&(outsideSpotify||muted)))return;
    if(explicit)panel.open=true;
    if(item.service==='Audio file'){
      // A peer can share a source. Each listener chooses whether to contact its host.
      if(explicit||item.roomFile===true)fileAllowed=true;
      if(!fileAllowed){
        activation('Listen to '+item.host);status.textContent='Enable music on this device to listen from '+item.host+'.';return;
      }
      artwork?.(item,{directAllowed:fileAllowed});
      if(!direct){
        direct=directAudio(item,{
          metadata:()=>direct?.seek(playhead(state)),
          playing:()=>{activation(null);status.textContent=''},
          blocked:()=>{activation('Enable music on this device');status.textContent='Tap Enable music on this device to start playback.'},
          interrupted:()=>{activation('Reconnect to station');status.textContent='The station disconnected. Reconnect to listen live.'},
          error:()=>{activation(null);status.textContent='This audio could not play. Its format must be supported and its host must allow cross-origin playback.'},
          ended:()=>{if(state.playing&&!finishReported&&(getSession()?.seat===0||!getSession())){finishReported=true;transport(false,0,0)}}
        });
        controls();
      }
      cue();return;
    }
    if(native){nativePlayer();return}
    if(ready){cue();return}
    if(job)return;
    const ticket=generation,selected=item;
    if(selected.service==='Apple Music'){nativePlayer();return}
    status.textContent='Opening '+selected.service+'…';
    activation('Enable music on this device');
    job=loadAPI(selected.service).then(api=>{
      if(ticket!==generation||!state.playing)return;
      const slot=document.createElement('div');mount.replaceChildren(slot);
      api.createController(slot,{uri:selected.uri,width:'100%',height:152},controller=>{
        if(ticket!==generation){stopSpotify(controller);return}
        player=controller;
        controller.addListener('ready',()=>{
          if(ticket!==generation)return;
          ready=true;status.textContent='If your browser needs a tap, choose Enable music on this device.';
          cue();
        });
        controller.addListener('playback_update',e=>{
          if(ticket!==generation)return;
          const track=/^spotify:(track|episode):([A-Za-z0-9]{22})$/.exec(e.data.playingURI);
          if(track)artwork?.(parseMusicLink('https://open.spotify.com/'+track[1]+'/'+track[2]));
          if(!e.data.isPaused&&(muted||!state.playing)){controller.pause();return}
          if(!e.data.isPaused){activation(null);status.textContent=''}
          else if(state.playing&&!muted)activation('Enable music on this device');
        });
      });
    }).catch(()=>{if(ticket===generation){nativePlayer();controls()}});
  }
  function apply(url,next=stopped()){
    const selection=parseMusicLink(url),changed=selection?.url!==item?.url;
    if(selection?.service!=='Spotify'||handoffRoom!==(getSession()?.room??null))outsideSpotify=false;
    if(changed){
      if(!(youtube&&selection?.service==='YouTube'))clear();
      item=selection;artwork?.(item);input.value=item?.roomFile?'':item?.url||'';
      el('music-service').textContent=item?' · '+(item.directStream?'Live audio':item.roomFile?'Room audio file':item.service):'';
      if(item){external.href=item.url;external.textContent=item.directStream?'Open audio stream':item.service==='Audio file'?'Open audio file':'Open in '+item.service;mount.dataset.service=item.service}
      else external.removeAttribute('href');
    }
    state=next;playIndex=state.trackIndex;finishReported=false;
    onMotor(state.playing);controls();
    if(!item){status.textContent='';return}
    if(item.service==='YouTube'){
      if(!youtube)youtube=youtubeRoom({
        mount:el('youtube-player'),load:()=>loadAPI('YouTube'),state:()=>state,seconds:()=>playhead(state),
        volume:()=>volume,muted:()=>muted,volumeWritable,transport,
        onVideoId:id=>artwork?.(item,{videoId:id}),
        leader:()=>{
          const call=getSession();
          return !call||![...(call.links?.values()??[])].some(link=>link.info.seat<call.seat);
        },
        notify:(message,action)=>{
          youtubeStatus.textContent=message;status.textContent='';
          quickListen.hidden=listen.hidden=!action;
          if(action)quickListen.textContent=listen.textContent=action;
          controls();
        }
      });
      youtube.show(item);return;
    }
    if(item.service==='Spotify'&&(outsideSpotify||muted)){
      activation(null);status.textContent=outsideSpotify?'Room player silenced. Control this selection in Spotify.':'Spotify is muted on this device.';
      return;
    }
    if(state.playing){
      if(muted&&item.service!=='Audio file'){if(native)nativePlayer();else cue();status.textContent='Music is muted on this device.'}
      else listenHere();
    }else{
      if(native||(!ready&&job))clear();else cue();
      activation(null);
      status.textContent=changed?'Ready to play.':'Room music paused.';
    }
  }
  async function save(url){
    const session=getSession();
    try{if(session){await session.changeMusic(url)}else if(url!==item?.url)apply(url)}catch(e){status.textContent=e.message}
  }
  function toggle(){
    if(!item){panel.open=true;input.focus();return}
    if(item.service==='Audio file'&&!state.playing)fileAllowed=true;
    const time=direct&&state.playing?direct.time:undefined;
    transport(!state.playing,Number.isFinite(time)?time:playhead(state),playIndex);
  }
  el('music-form').onsubmit=e=>{
    e.preventDefault();const link=parseMusicLink(input.value);
    if(link)save(link.url);else status.textContent='Paste a Spotify, YouTube, Apple Music, direct audio file or live audio stream link.';
  };
  el('music-clear').onclick=()=>save('');
  toggleButton.onclick=toggle;
  function handoffSpotify(){
    if(item?.service!=='Spotify')return;
    outsideSpotify=true;handoffRoom=getSession()?.room??null;
    clear();apply(item.url,state);
    // Leave default anchor navigation intact, including the native app link.
  }
  external.onclick=handoffSpotify;
  external.onauxclick=e=>{if(e.button===1)handoffSpotify()};
  quickListen.onclick=listen.onclick=()=>{if(youtube)youtube.activate();else listenHere(true)};
  for(const mix of mixes){
    mix.openSpotify.onclick=handoffSpotify;
    mix.openSpotify.onauxclick=external.onauxclick;
    mix.returnSpotify.onclick=()=>{
      outsideSpotify=false;apply(item?.url,state);
    };
    mix.volume.oninput=()=>{
      if(mix.volume.disabled)return;
      volume=Number(mix.volume.value);saveSetting('music-volume',volume);
      if(muted&&volume>0){muted=false;saveSetting('music-muted',false)}
      gain();controls();
      if(direct?.needsGesture&&state.playing&&!muted&&volume>0)direct.play();
    };
    mix.mute.onchange=()=>{
      muted=mix.mute.checked;saveSetting('music-muted',muted);controls();
      if(!item)return;
      if(item.service==='Spotify'){
        if(muted)clear();
        apply(item.url,state);
      }else if(direct){
        gain();
        if(direct.needsGesture&&state.playing&&!muted)direct.play();
      }else if(youtube)youtube.localGain(true);
      else if(native)nativePlayer();
      else if(state.playing&&!muted)listenHere();else cue();
    };
  }
  controls();
  return {show:apply,toggle,get url(){return item?.url||''},get playing(){return state.playing},
    get seconds(){return playhead(state)},get playback(){return {playing:state.playing,position:playhead(state),trackIndex:playIndex}},reset(){clear();apply('');input.value=''}};
}
