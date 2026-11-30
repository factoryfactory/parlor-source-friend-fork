// Browser audio elements do not expose station response headers. Ask the station
// only after this listener has chosen to connect to the external audio source.
async function stationArtwork(item, signal) {
  const response = await fetch(item.url,{method:'HEAD',mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',signal});
  if (!response.ok) return null;
  const link = response.headers.get('link')?.match(/<([^>]+)>\s*;\s*rel\s*=\s*["']?(?:icon|artwork|cover)["']?(?=\s*[,;]|$)/i)?.[1];
  const advertised = response.headers.get('icy-logo') || link;
  if (!advertised) return null;
  const url = new URL(advertised,response.url || item.url);
  return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
}

function loadCover(source, signal) {
  return new Promise((resolve,reject) => {
    const image = new Image();
    const stop = () => { image.removeAttribute('src'); reject(new DOMException('Aborted','AbortError')) };
    signal.addEventListener('abort',stop,{once:true});
    function done(fn,value) {
      signal.removeEventListener('abort',stop);
      image.onload=image.onerror=null;
      fn(value);
    }
    image.onload = () => done(resolve,image);
    image.onerror = () => done(reject,Error('Artwork unavailable'));
    image.crossOrigin='anonymous';
    image.referrerPolicy='no-referrer';
    image.src=source;
  });
}

export function musicArtwork(paint, load=loadCover) {
  let key='', pending;
  return async function show(item, {videoId=item?.id, directAllowed=false}={}) {
    let selection=item;
    if (item?.service==='YouTube') {
      selection=/^[\w-]{11}$/.test(videoId || '') ? {...item,id:videoId,url:'https://www.youtube.com/watch?v='+videoId} : item;
    } else if (item?.service==='Audio file' && !directAllowed && !item.roomFile) {
      selection=null;
    }
    const next=selection?.url || '';
    if(next===key)return;
    key=next;pending?.abort();
    paint(null);
    if(!selection)return;
    const controller=new AbortController();pending=controller;
    try {
      const source=selection.roomFile ? selection.url+'?artwork=1' : selection.service==='Audio file' ? await stationArtwork(selection,controller.signal)
        : '/api/music-artwork?url='+encodeURIComponent(selection.url);
      if (!source || controller.signal.aborted) return;
      let image;
      if (selection.service==='YouTube' && selection.id) {
        try { image=await load('https://i.ytimg.com/vi/'+selection.id+'/mqdefault.jpg',controller.signal) }
        catch { if(controller.signal.aborted)return }
      }
      image??=await load(source,controller.signal);
      if (controller.signal.aborted || !image.naturalWidth || !image.naturalHeight) return;
      const canvas=document.createElement('canvas');canvas.width=640;canvas.height=360;
      const ctx=canvas.getContext('2d');
      const scale=Math.min(canvas.width/image.naturalWidth,canvas.height/image.naturalHeight);
      const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
      ctx.fillStyle='#151719';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
      canvas.frameVersion=1;
      paint(canvas);
    } catch { /* Missing or unavailable artwork leaves the room's standby picture. */ }
  };
}
