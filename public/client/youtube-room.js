// Keep one official iframe per listener so changing songs can reuse the
// browser's playback permission. The room owns the timeline; gain stays local.
export function youtubeRoom({mount,load,state,seconds,volume,muted,volumeWritable,transport,notify,leader,onVideoId}) {
  let item=null,player=null,ready=false,loading=false,failed=false,generation=0;
  let readyTimer,driftTimer,startTimer,command=null,lastState=-1,policy='normal',awaitingCue=false;
  let lastSeek=-Infinity,wantedIndex=null,frame=null;

  function report(){
    if(failed)notify('YouTube’s shared player could not connect.','Reconnect YouTube');
    else if(!ready)notify('Connecting to YouTube…');
    else if(state().playing&&policy==='silent'&&!muted()&&volume()>0)notify('The video is following the room with sound off.','Enable YouTube sound');
    else if(state().playing&&policy==='blocked')notify('Your browser needs a tap to join at the room’s current position.','Join YouTube playback');
    else notify('');
  }
  function gain(){
    if(!ready)return;
    if(volumeWritable)player.setVolume(volume());
    if(muted()||volume()===0||policy!=='normal')player.mute();
    else player.unMute();
  }
  function index(){return item?.playlist?Math.max(0,player?.getPlaylistIndex?.()||0):0}
  function updateArtwork(){
    if (!onVideoId || awaitingCue || !item?.playlist) return;
    const id=player?.getPlaylist?.()?.[state().trackIndex];
    if (id) onVideoId(id);
  }
  function time(){return player?.getCurrentTime?.()||0}
  function align(){
    if(!ready||!state().playing||awaitingCue||item.live||player.getVideoData?.()?.isLive)return;
    if(item.playlist&&index()!==state().trackIndex)return;
    const target=seconds();
    if(Math.abs(time()-target)>1.5&&performance.now()-lastSeek>8000){
      lastSeek=performance.now();player.seekTo(target,true);
    }
  }
  function checkStart(){
    clearTimeout(startTimer);
    startTimer=setTimeout(()=>{
      if(!ready||!state().playing||lastState===1)return;
      if(player.getPlayerState?.()===3){
        notify('Waiting for YouTube to buffer on this device.','Retry playback');
      }else if(policy!=='blocked')blocked();
    },4500);
    startTimer.unref?.();
  }

  function follow(){
    if(!ready||awaitingCue)return;
    updateArtwork();
    if(!state().playing){
      clearTimeout(startTimer);
      if(command==='play'||lastState===1||lastState===3||player.getPlayerState?.()===1){command='pause';player.pauseVideo()}
      report();return;
    }
    gain();
    if((player.getPlayerState?.()??lastState)===1&&(!item.playlist||index()===state().trackIndex)){command=null;align();report();return}
    command='play';
    if(item.playlist&&index()!==state().trackIndex){wantedIndex=state().trackIndex;player.playVideoAt(wantedIndex)}
    else {align();player.playVideo()}
    report();checkStart();
  }
  function blocked(){
    if(!state().playing)return;
    if(policy==='normal'){
      // A remote gesture cannot unlock this device's sound. Try to keep its
      // picture in sync and leave its saved volume and mute preference intact.
      policy='silent';player.mute();align();player.playVideo();checkStart();
    }else policy='blocked';
    report();
  }
  function changed(code){
    const previous=lastState;lastState=code;
    if(code===5&&awaitingCue){awaitingCue=false;follow();return}
    if(awaitingCue)return;
    const room=state();
    updateArtwork();
    if(code===1){
      clearTimeout(startTimer);
      if(!room.playing&&(command==='pause'||(document.activeElement&&document.activeElement!==frame))){command='pause';player.pauseVideo();return}
      if(wantedIndex!==null&&wantedIndex!==index())return;
      wantedIndex=null;
      if(policy==='blocked')policy='silent';
      command=null;
      if(!room.playing){transport(true,time(),index());return}
      if(item.playlist&&index()!==room.trackIndex){
        if(leader())transport(true,time(),index());
        return;
      }
      align();gain();report();
    }else if(code===2){
      if(command==='pause'){command=null;return}
      if(room.playing&&previous===1&&command!=='play'&&!document.hidden&&(!document.activeElement||document.activeElement===frame)){
        transport(false,time(),index());
      }
    }else if(code===0&&room.playing&&leader()){
      const list=player.getPlaylist?.();
      if(!list?.length||index()===list.length-1)transport(false,0,0);
    }
  }
  function disposePlayer(){
    generation++;clearTimeout(readyTimer);clearTimeout(startTimer);clearInterval(driftTimer);
    ready=loading=awaitingCue=false;command=null;lastState=-1;wantedIndex=null;lastSeek=-Infinity;frame=null;
    player?.destroy();player=null;mount.replaceChildren();
  }
  function connect(){
    if(loading||ready||!item)return;
    const ticket=++generation;
    loading=true;failed=false;report();
    function fail(){
      if(ticket!==generation)return;
      disposePlayer();failed=true;report();
    }
    load().then(api=>{
      if(ticket!==generation)return;
      frame=document.createElement('iframe');
      const src=new URL(item.embed);
      src.searchParams.set('enablejsapi','1');
      src.searchParams.set('origin',location.origin);
      src.searchParams.set('playsinline','1');
      frame.title='YouTube room player';
      frame.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';
      frame.referrerPolicy='strict-origin-when-cross-origin';
      frame.src=src.href;mount.replaceChildren(frame);
      const embedded=item.url;
      readyTimer=setTimeout(fail,15000);
      readyTimer.unref?.();
      player=new api.Player(frame,{events:{
        onReady:()=>{
          if(ticket!==generation)return;
          clearTimeout(readyTimer);ready=true;loading=false;
          if(embedded===item.url){gain();follow()}else cueSelection();
          driftTimer=setInterval(()=>{
            if(!document.hidden&&lastState===1&&state().playing)align();
          },4000);
          driftTimer.unref?.();
        },
        onStateChange:event=>{if(ticket===generation&&ready)changed(event.data)},
        onAutoplayBlocked:()=>{if(ticket===generation&&ready)blocked()},
        onError:()=>{
          if(ticket!==generation)return;
          clearTimeout(startTimer);
          notify('YouTube could not play this selection. Choose another video or open it in YouTube.');
        }
      }});
    }).catch(fail);
  }
  function cueSelection(){
    command=null;lastState=-1;lastSeek=-Infinity;wantedIndex=null;awaitingCue=true;clearTimeout(startTimer);
    if(item.playlist)player.cuePlaylist({listType:'playlist',list:item.playlist,index:state().trackIndex});
    else player.cueVideoById({videoId:item.id});
  }
  function onVisible(){if(!document.hidden&&state().playing)follow()}
  document.addEventListener?.('visibilitychange',onVisible);
  return {
    show(next){
      const changed=item?.url!==next.url;item=next;
      if(changed&&ready){cueSelection();return}
      if(changed||(!loading&&!ready&&!failed))connect();
      if(ready)follow();else report();
    },
    activate(){
      if(!ready){if(!loading)connect();return}
      policy='normal';lastSeek=-Infinity;follow();
    },
    localGain(gesture=false){
      if(gesture&&state().playing&&!muted()&&volume()>0&&policy!=='normal'){
        policy='normal';follow();
      }else {gain();report()}
    },
    get connected(){return !failed},
    destroy(){document.removeEventListener?.('visibilitychange',onVisible);disposePlayer();item=null}
  };
}
