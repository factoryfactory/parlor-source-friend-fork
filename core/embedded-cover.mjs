// Read embedded raster pictures only. Linked ID3 pictures never trigger a fetch.
export function embeddedCover(audio, extension) {
  const view=new DataView(audio.buffer,audio.byteOffset,audio.byteLength);
  const tag=(at,length)=>String.fromCharCode(...audio.subarray(at,at+length));
  const safeSize=at=>audio.subarray(at,at+4).reduce((n,b)=>n*128+(b&127),0);
  function image(start,end) {
    if(start+8>end || end>audio.length)return null;
    const type=audio[start]===255 && audio[start+1]===216 && audio[start+2]===255 ? 'image/jpeg'
      : tag(start,8)==='\x89PNG\r\n\x1a\n' ? 'image/png'
      : tag(start,4)==='RIFF' && tag(start+8,4)==='WEBP' ? 'image/webp' : null;
    return type ? {type,bytes:audio.subarray(start,end)} : null;
  }
  function id3(start,limit) {
    if(start+10>limit || tag(start,3)!=='ID3')return null;
    const version=audio[start+3],flags=audio[start+5],old=version===2;
    if(version<2||version>4||(flags&128)||(old&&(flags&64)))return null;
    const end=Math.min(limit,start+10+safeSize(start+6));
    let at=start+10,other=null;
    if(flags&64){
      if(at+4>end)return null;
      at+=version===4?safeSize(at):4+view.getUint32(at);
    }
    const header=old?6:10;
    while(at+header<=end){
      const id=tag(at,old?3:4),payload=at+header;
      const size=old?audio[at+3]*65536+audio[at+4]*256+audio[at+5]
        :version===4?safeSize(at+4):view.getUint32(at+4);
      if(!size || size>end-payload)break;
      const frameEnd=payload+size;
      if((id==='PIC'||id==='APIC') && (old||!audio[at+9])){
        const encoding=audio[payload];
        let kindAt=old?payload+4:payload+1;
        if(!old){
          while(kindAt<frameEnd&&audio[kindAt])kindAt++;
          kindAt++;
        }
        const kind=audio[kindAt];
        let pos=kindAt+1;
        const unit=(encoding===1||encoding===2)?2:1;
        while(pos+unit<=frameEnd){
          if(audio[pos]===0 && (unit===1||audio[pos+1]===0)){pos+=unit;break}
          pos+=unit;
        }
        const found=image(pos,frameEnd);
        if(found&&kind===3)return found;
        other??=found;
      }
      at=frameEnd;
    }
    return other;
  }
  function mp4(start,end,path,depth=0) {
    for(let at=start;at+8<=end;){
      const kind=tag(at+4,4);
      let size=view.getUint32(at),body=at+8;
      if(size===1){
        if(at+16>end||view.getUint32(at+8)!==0)return null;
        size=view.getUint32(at+12);body+=8;
      } else if(size===0)size=end-at;
      if(size<body-at||size>end-at)return null;
      if(kind===path[depth]){
        if(depth===path.length-1)return image(body+8,at+size);
        const found=mp4(body+(kind==='meta'?4:0),at+size,path,depth+1);
        if(found)return found;
      }
      at+=size;
    }
    return null;
  }
  if(extension==='mp3')return id3(0,audio.length);
  if(extension==='m4a')return mp4(0,audio.length,['moov','udta','meta','ilst','covr','data'])
    ||mp4(0,audio.length,['moov','meta','ilst','covr','data']);
  if(extension==='wav' && tag(0,4)==='RIFF'){
    for(let at=12;at+8<=audio.length;){
      const size=view.getUint32(at+4,true),end=at+8+size;
      if(end>audio.length)break;
      if(tag(at,4).toLowerCase()==='id3 ')return id3(at+8,end);
      at=end+size%2;
    }
  }
  return null;
}
