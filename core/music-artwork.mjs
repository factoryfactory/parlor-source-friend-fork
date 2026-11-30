import {parseMusicLink} from '../public/client/music-link.js';

// Only the providers recognized by the room may be contacted by the server.
// Direct radio and file links stay on the listener's device.
async function artworkBytes(response, limit) {
  if (!response.ok || !response.body) throw Error('Artwork unavailable');
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) throw Error('Artwork too large');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return new Blob(chunks);
}

async function applePlaylistCover(selection, request) {
  const response = await request(selection.url);
  if (!response.ok || !response.body) return null;
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let head = '';
  try {
    while (head.length < 512 * 1024) {
      const {done, value} = await reader.read();
      if (done) break;
      head += decoder.decode(value, {stream:true});
      const tag = head.match(/<meta\b[^>]*\bproperty=["']og:image["'][^>]*>/i)?.[0];
      if (tag) return tag.match(/\bcontent=["']([^"']+)["']/i)?.[1]?.replaceAll('&amp;', '&');
      if (/<\/head>/i.test(head)) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return null;
}

async function providerCover(item, request) {
  if (item.service === 'YouTube' && item.id) return 'https://i.ytimg.com/vi/' + item.id + '/mqdefault.jpg';
  let endpoint;
  if (item.service !== 'Apple Music') {
    endpoint = new URL(item.service==='Spotify' ? 'https://open.spotify.com/oembed' : 'https://www.youtube.com/oembed');
    endpoint.searchParams.set('url', item.url);
  } else {
    const resource = new URL(item.url);
    const [,country,kind] = resource.pathname.split('/');
    if (kind === 'playlist') return applePlaylistCover(item,request);
    endpoint = new URL('https://itunes.apple.com/lookup');
    endpoint.searchParams.set('id',resource.searchParams.get('i') || resource.pathname.split('/').pop());
    endpoint.searchParams.set('country',country);
  }
  const metadata = await artworkBytes(await request(endpoint.href),128 * 1024);
  const data = JSON.parse(await metadata.text());
  return item.service === 'Apple Music' ? data.results?.[0]?.artworkUrl100 : data.thumbnail_url;
}

export async function handleMusicArtwork(request, fetchProvider = fetch) {
  const headers = {'Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
  if (request.method !== 'GET') return new Response(null,{status:405,headers:{Allow:'GET'}});
  const item = parseMusicLink(new URL(request.url).searchParams.get('url'));
  if (!item || item.service === 'Audio file') return new Response(null,{status:400});
  const signal = AbortSignal.timeout(7000);
  const get = url => fetchProvider(url,{redirect:'error',signal});
  try {
    const cover = new URL(await providerCover(item,get));
    const domains = {'YouTube':/^i\.ytimg\.com$/, 'Spotify':/(^|\.)(scdn\.co|spotifycdn\.com)$/, 'Apple Music':/(^|\.)mzstatic\.com$/};
    if (cover.protocol !== 'https:' || cover.port || cover.username || cover.password || !domains[item.service].test(cover.hostname)) throw Error('No provider cover');
    const image = await get(cover.href);
    const type = image.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!['image/jpeg','image/png','image/webp','image/avif'].includes(type)) throw Error('No cover image');
    return new Response(await artworkBytes(image, 4 * 1024 * 1024),{headers:{...headers,'Content-Type':type}});
  } catch {
    return new Response(null,{status:404,headers:{...headers,'Cache-Control':'private, max-age=60'}});
  }
}
