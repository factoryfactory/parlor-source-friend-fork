import {maxRoomAudioBytes} from './music-link.js';

export function bindRoomAudio(session,enter){
  const input=document.getElementById('music-file'),button=document.getElementById('choose-music-file');
  const notice=document.getElementById('music-file-status');
  button.onclick=()=>input.click();
  input.onchange=async()=>{
    const file=input.files?.[0];input.value='';
    if(!file||input.disabled)return;
    if(file.size>maxRoomAudioBytes||file.size===0){notice.textContent='Choose a file between 1 byte and 16 MB.';return}
    let call=session();
    button.disabled=input.disabled=true;
    try{
      if(!call||call.seat<0){
        await enter();call=session();
        if(!call||call.seat<0)throw Error('Join a room to share the file.');
      }
      notice.textContent='Adding audio to the room…';
      const response=await fetch('/api/music-files/'+call.room,{
        method:'POST',headers:{'Authorization':'Bearer '+call.ticket,'Content-Type':'application/octet-stream',
          'X-Music-Revision':String(call.musicRevision),'X-Audio-Size':String(file.size)},body:file,
        signal:AbortSignal.timeout(120000)
      });
      const result=await response.json();
      if(session()!==call)return;
      if(!response.ok)throw Error(result.error||'The upload could not be completed.');
      call.observeMusic(result);call.send({type:'music-changed',revision:result.musicRevision});
      notice.textContent='Audio ready. Tap the turntable to play.';
    }catch(e){
      if(!call||session()===call)notice.textContent=e.name==='TimeoutError'?'The upload timed out. Try again.':e.message;
    }finally{
      if(call&&session()!==call)notice.textContent='';
      input.disabled=button.disabled=false;
    }
  };
}
