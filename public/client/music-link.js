export const maxRoomAudioBytes=16*1024*1024;
export function roomAudioLink(value){
  if(typeof value!=='string')return null;
  const match=value.match(/^\/api\/music-files\/([a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9]))\/([a-f0-9]{32})\.(mp3|m4a|wav)$/);
  if(!match)return null;
  return {service:'Audio file',url:value,room:match[1],extension:match[3],host:'Parlor',roomFile:true};
}

function liveAudioPath(path) {
  // Conventional Icecast mounts, including named stations that advertise a
  // bitrate/codec. A station's homepage and playlist files are not audio.
  const endpoint=/\/(?:listen|live|stream|radio)(?:\/[a-z0-9_-]+)?\/?$/i;
  const namedMount=/\/[a-z0-9_-]+[-_](?:\d{2,3}k?[-_](?:mp3|aac|ogg|opus)|(?:mp3|aac|ogg|opus)[-_]\d{2,3}k?)\/?$/i;
  return endpoint.test(path)||namedMount.test(path);
}
// Return only recognized music resources; strip tracking and unrelated query fields.
export function parseMusicLink(input) {
  if(typeof input!=='string'||input.length>2048)return null;
  const file=roomAudioLink(input);if(file)return file;
  let u;
  try { u=new URL(input.trim()); } catch { return null; }
  if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
  const host=u.hostname, path=u.pathname;
  if(path.startsWith('/api/music-files/'))return null;
  if(host==='open.spotify.com'){
    const m=path.match(/^\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{22})\/?$/);
    if(m)return {service:'Spotify',url:'https://open.spotify.com/'+m[1]+'/'+m[2],uri:'spotify:'+m[1]+':'+m[2],embed:'https://open.spotify.com/embed/'+m[1]+'/'+m[2]};
  }
  if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be'].includes(host)){
    const id=host==='youtu.be'?path.slice(1):path==='/watch'?u.searchParams.get('v'):path.match(/^\/(?:shorts|live|embed)\/([\w-]+)\/?$/)?.[1];
    const list=u.searchParams.get('list');
    if(id&&!/^[\w-]{11}$/.test(id))return null;
    const playlist=(id||path==='/playlist')&&list&&/^[\w-]{2,100}$/.test(list)?list:null;
    if(id||playlist){
      const live=path.startsWith('/live/');
      const canonical=new URL(live?'/live/'+id:id?'/watch':'/playlist','https://www.youtube.com');
      if(id&&!live)canonical.searchParams.set('v',id);
      if(playlist)canonical.searchParams.set('list',playlist);
      const url=canonical.href;
      return {service:'YouTube',url,id,playlist,live,embed:'https://www.youtube.com/embed/'+(id||'videoseries')+(playlist?'?list='+playlist:'')};
    }
  }
  if(host==='music.apple.com'){
    const m=path.match(/^\/([a-z]{2})\/(album|song|playlist)\/(?:[^/]+\/)?([a-zA-Z0-9.-]+)\/?$/);
    if(!m||!(m[2]==='playlist'?/^pl\.[\w-]+$/:/^\d+$/).test(m[3]))return null;
    const url=new URL('https://music.apple.com'+path.replace(/\/$/,''));
    const song=u.searchParams.get('i');
    if(m[2]==='album'&&song&&/^\d+$/.test(song))url.searchParams.set('i',song);
    return {service:'Apple Music',url:url.href,embed:url.href.replace('music.apple.com','embed.music.apple.com')};
  }
  // Peers must enable external audio locally. The room stores the link
  // without contacting the destination.
  if(!/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(host)||
    /(^|\.)(localhost|local|internal|home|home\.arpa|lan|test|invalid|onion)$/i.test(host)||
    /(^|\.)(spotify\.com|spotify\.link|youtube\.com|youtu\.be|youtube-nocookie\.com|music\.apple\.com)$/i.test(host))return null;
  const filePath=/\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i.test(path);
  const directStream=!filePath&&liveAudioPath(path);
  if(!filePath&&!directStream)return null;
  u.hash='';
  return {service:'Audio file',url:u.href,host,directStream};
}
