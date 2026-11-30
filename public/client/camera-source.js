export function cameraConstraints(id){
  return {audio:false,video:{
    ...(id?{deviceId:{exact:id}}:{facingMode:{ideal:'user'}}),
    width:{ideal:640},height:{ideal:480},frameRate:{ideal:20}
  }};
}

export async function replaceCamera({id,previous,active,apply,mediaDevices}){
  const capture=async source=>(await mediaDevices.getUserMedia(cameraConstraints(source))).getVideoTracks()[0];
  let next;
  try{
    try{next=await capture(id)}
    catch(error){
      if(!active()||!['NotReadableError','AbortError'].includes(error.name))throw error;
      // Some mobile devices require releasing one physical camera to open another.
      const oldId=previous.getSettings?.().deviceId;
      previous.onended=null;previous.stop();
      try{next=await capture(id)}
      catch(switchError){
        if(active()){
          let restored=null;
          try{restored=await capture(oldId)}catch{}
          if(active())await apply(restored);else restored?.stop();
        }
        throw switchError;
      }
    }
    if(!active()){next.stop();return}
    await apply(next);
    previous.onended=null;previous.stop();
  }catch(error){
    next?.stop();throw error;
  }
}
