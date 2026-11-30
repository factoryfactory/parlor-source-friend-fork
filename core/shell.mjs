import {wallNotePanel,notePlacement} from './notes-ui.mjs';
const paths = {
  sun: '<circle cx="12" cy="12" r="3.5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20.5 14.5A8.7 8.7 0 0 1 9.5 3.5a8.7 8.7 0 1 0 11 11Z"/>',
  orbit:
    '<circle cx="12" cy="12" r="2.5"/><ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-30 12 12)"/>',
  reset: '<path d="M3 10a9 9 0 1 1 1 7m-1-13v6h6"/>',
  users:
    '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m0-15a3 3 0 0 1 0 6m3 3a5 5 0 0 1 3 4v2"/>',
  desk: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v3m-4 0h8"/>',
  phone:
    '<rect x="6.5" y="2" width="11" height="20" rx="2.5"/><path d="M11 18.6h2"/>',
  vr: '<path d="M5 6h14c1.2 0 2 1 2.4 2.2l1 7.1c.2 1.5-.8 2.7-2.3 2.7h-3.5c-2.6 0-2.6-2.8-4.6-2.8S10 18 7.4 18H3.9c-1.5 0-2.5-1.2-2.3-2.7l1-7.1C3 7 3.8 6 5 6Z"/><path d="M6 11h3m6 0h3"/>',
  key: '<circle cx="8" cy="9" r="4"/><path d="m10.9 12 8.6 8.6 2-2-2-2 1-1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.3 8.8a2.8 2.8 0 0 1 5.4.7c0 2-2.7 2.2-2.7 4.3m0 3h.01"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-3 0h6"/>',
  camera:
    '<rect x="2" y="5.5" width="14" height="13" rx="2"/><path d="m16 10 6-3v10l-6-3"/>',
  screen:
    '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8m-4-14v7m-3-4 3-3 3 3"/>',
  leave: '<path d="M2 14c4-6 16-6 20 0l-2 4-5-2v-2a12 12 0 0 0-6 0v2l-5 2Z"/>',
  link: '<path d="m9 15 6-6m-5-2 2-2a5 5 0 1 1 7 7l-2 2m-3 3-2 2a5 5 0 1 1-7-7l2-2"/>',
  expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zm12 0c2 1 2 5 0 6m3-9c4 3 4 9 0 12"/>',
  x: '<path d="m5 5 14 14m0-14L5 19"/>',
  box: '<path d="m12 2 9 5v10l-9 5-9-5V7zm0 10 9-5M3 7l9 5v10"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/>',
};
const icon = (key) =>
  '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
  paths[key] +
  "</svg>";
const tool = (id, ico, label) =>
  '<button id="' +
  id +
  '" class="media" type="button" aria-pressed="false">' +
  icon(ico) +
  "<span>" +
  label +
  "</span></button>";
const rotationOptions='<option value="0">0° (upright)</option><option value="90">90° (right)</option><option value="180">180°</option><option value="270">270° (left)</option>';
const musicMix = prefix => `
  <div class="local-level music-mix${prefix?'':' music-mix-primary'}">
    <label class="music-mix-label" for="${prefix}music-volume">${icon('sound')} Music volume for me</label>
    <output id="${prefix}music-level" for="${prefix}music-volume">75%</output>
    <input id="${prefix}music-volume" type="range" min="0" max="100" value="75" aria-describedby="${prefix}provider-volume">
    <label id="${prefix}music-mute-row" class="local-check"><input id="${prefix}music-mute" type="checkbox"><span id="${prefix}music-mute-label">Mute music for me</span></label>
    <small id="${prefix}provider-volume" hidden></small>
    <a id="${prefix}spotify-open" class="music-external-link" target="_blank" rel="noopener noreferrer" hidden>Listen in Spotify</a>
    <button id="${prefix}spotify-return" class="quiet music-return" type="button" hidden>Return to room player</button>
    <button id="${prefix}music-file-alternate" type="button" class="quiet choose-music-file" hidden>Use an audio file</button>
  </div>`;
const capacityOptions=[2,3,4].map(n=>`<option value="${n}">${n} people</option>`).join('');
export const shell = [
  '<div class="frame"><header class="mast"><a class="brand" href="/" aria-label="Parlor home"><img src="/mark.svg" width="37" height="37" alt="">Parlor</a><button class="help quiet" id="help">' +
    icon("help") +
    "Room guide</button></header>",
  '<main class="layout"><section class="stage" aria-label="Interactive 3D room preview"><div class="open-sky" aria-hidden="true"></div><div id="surface" data-interior="living" aria-label="3D room. Drag to orbit and look up. Drag with two fingers or Shift-drag to pan. Pinch to zoom." tabindex="0"></div>',
  `<div class="stage-top"><span class="tag" id="viewtag">${icon('box')}Room preview</span>
    <div class="stage-actions"><details id="view-menu" class="view-menu">
      <summary class="tag">${icon('orbit')}View</summary>
      <div class="view-options"><label for="perspective">Perspective</label>
        <select id="perspective"><option value="third">Third person</option><option value="first">First person</option></select>
        <div class="light-pick" role="group" aria-label="Room lighting"><button id="day" aria-pressed="true">${icon('sun')}Day</button><button id="night" aria-pressed="false">${icon('moon')}Night</button></div>
        <button class="quiet" id="reset" type="button">${icon('reset')}Reset view</button>
      </div></details>
      <button class="reset" id="fullscreen" type="button" title="Full screen" aria-label="Full screen" aria-pressed="false">${icon('expand')}</button>
    </div></div>
    <div class="stage-bottom"><span class="orbit-hint">${icon('orbit')}<span id="gesture">Drag to orbit · Shift-drag to pan</span></span></div>`,
  notePlacement,
  '<div id="self-tile" hidden><canvas id="own-preview" aria-label="Your camera preview"></canvas><button id="minimize-self" type="button" aria-label="Minimize self-view" title="Minimize self-view">−</button></div><button id="restore-self" class="quiet" type="button" hidden>Show self-view</button><div id="flat" class="flat" hidden><div id="flat-cameras"></div><div id="flat-artwork" role="img" aria-label="Room music artwork" hidden></div><video id="flat-screen" autoplay playsinline muted hidden></video><span id="flat-label">2D call view</span></div></section>',
  '<aside class="side"><div class="intro"><div class="seats">' +
    icon("users") +
    '<span id="seat-count">2-person room</span></div><h1><span id="room-title">The Living Room</span><span class="period">.</span></h1><p class="lede">Take a seat in a shared 3D room. Join friends from your computer, phone, or VR headset.</p></div>',
  `<div id="lobby"><form id="create-form">
    <button id="create" class="primary wide">${icon('plus')}Create a room</button>
    <details class="panel code-options"><summary>Creation options</summary>
      <label class="room-capacity" for="room-capacity">Room size<select id="room-capacity">${capacityOptions}</select></label>
      <label for="custom-code">Custom room code</label><input id="custom-code" type="text" maxlength="32" placeholder="e.g. sunday-parlor" autocapitalize="none" autocomplete="off" spellcheck="false">
    </details></form>
    <details class="panel" id="join-menu"><summary>Join with a room code</summary><form id="join-form"><label for="code">Room code</label><div class="code-row"><input id="code" name="code" type="text" maxlength="32" placeholder="Enter a room code" autocapitalize="none" autocomplete="off" autocorrect="off" spellcheck="false" required><button class="join" id="join">Join</button></div></form></details></div>`,
  '<div id="session" hidden><div class="statusline" role="status"><span class="statusdot"></span><span id="status">Taking a seat…</span></div>',
  '<div class="controls">' +
    tool("mic", "mic", "Mic") +
    tool("camera", "camera", "Camera") +
    tool("share", "screen", "Screen") +
    '</div><div class="call-actions"><button class="quiet" id="vr" hidden>' +
    icon("vr") +
    'Enter VR</button><button class="leave" id="leave">' +
    icon("leave") +
    'Leave room</button></div><button class="audio-unlock quiet" id="unmute" hidden>' +
    icon("sound") +
    'Play call audio</button><button class="quiet" id="retry" hidden>Reconnect call</button>',
  '<details class="panel" id="people-menu"><summary>People and invites</summary><div class="invite-box"><div><small>Room code</small><strong id="active-code"></strong></div><button class="copy" id="copy" title="Copy invite link">' +
    icon("link") +
    '<span>Copy link</span></button></div><div class="peerline" id="peer-info"></div><label id="host-capacity-row" class="room-capacity" for="host-capacity" hidden>Room size<select id="host-capacity">'+capacityOptions+'</select></label><small id="capacity-status" role="status"></small></details>',
  '<details id="local-settings"><summary>My view and sound</summary><div class="camera-choices"><label for="camera-device">Camera source</label><select id="camera-device"><option value="">System default</option></select><label for="camera-rotation">Camera feed rotation</label><select id="camera-rotation">'+rotationOptions+'</select><label for="device-rotation">Device roll</label><select id="device-rotation">'+rotationOptions+'</select><label for="self-mode">Self-view</label><select id="self-mode"><option value="shown">Visible</option><option value="small">Minimized</option><option value="hidden">Hidden</option></select></div><label class="local-check"><input type="checkbox" id="follow-tablet"> Move my view with my tablet</label>'+musicMix('local-')+'<div class="local-level"><label for="voice-volume">Guest voice volume</label><output id="voice-level" for="voice-volume">100%</output><input id="voice-volume" type="range" min="0" max="100" value="100"><label class="local-check"><input id="voice-mute" type="checkbox"> Mute guest voice for me</label></div><div class="local-level"><label for="stream-volume">Shared screen volume</label><output id="stream-level" for="stream-volume">100%</output><input id="stream-volume" type="range" min="0" max="100" value="100"><label class="local-check"><input id="stream-mute" type="checkbox"> Mute shared screen for me</label></div></details>',
  '</div>',
  '<div class="settings-list">',
  '<details class="panel"><summary>Room appearance</summary>',
  '<div id="room-setup" class="interior-picker"><label for="interior">Room interior</label><select id="interior"><option value="living">The Living Room</option><option value="sunroom">The Sunroom</option></select><div class="model-actions"><button type="button" id="upload-model">Upload a room</button><a href="/models/champagne.glb" download="Champagne-Living-Room.glb">Download living room</a></div><input type="file" id="model-file" accept=".glb,model/gltf-binary" hidden><small id="model-state" role="status">Self-contained GLB · up to 16 MB</small></div>',
  '<div class="interior-picker exterior-picker"><label for="exterior">Window view</label><select id="exterior"><option value="auto">Room default</option><option value="harbor">Harbor</option><option value="hills">Rolling hills</option><option value="alpine">Alpine lake</option><option value="uprising">Machine uprising</option></select></div>',
  '</details>',
  '<details id="music-panel"><summary>Room music<span id="music-service"></span></summary><form id="music-form"><label for="music-url">Music link</label><div class="music-row"><input type="url" id="music-url" maxlength="2048" placeholder="Paste a music link" required><button class="join" type="submit">Set link</button></div><small class="music-source-hint">Spotify, YouTube, Apple Music, audio file or live audio stream link</small></form><div class="music-file-picker"><button type="button" class="quiet" id="choose-music-file">Choose audio file</button><input hidden type="file" id="music-file" accept=".mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/wav"><small>Share an MP3, M4A or WAV with the room · 16 MB max</small><small role="status" id="music-file-status"></small></div><div class="music-actions"><button type="button" id="music-toggle" class="quiet" hidden>Play music</button><a id="music-open" target="_blank" rel="noopener noreferrer" hidden></a><button type="button" id="music-clear" hidden>Remove</button></div><div id="music-player"></div><button type="button" class="quiet" id="music-listen" hidden>Enable music on this device</button><small id="music-status" role="status"></small>'+musicMix('')+'</details>',
  wallNotePanel,
  '<details class="panel" id="youtube-panel" open><summary>YouTube player</summary><div id="youtube-player"></div></details><small id="youtube-status" role="status"></small><button id="youtube-listen" class="quiet" type="button" hidden>Enable YouTube sound</button>',
  `<details id="shared-screen-mix" class="panel" hidden><summary>Shared screen audio</summary><div class="local-level">
    <label class="music-mix-label" for="tv-stream-volume">${icon('screen')} Shared screen volume for me</label>
    <output id="tv-stream-level" for="tv-stream-volume">100%</output>
    <input id="tv-stream-volume" type="range" min="0" max="100" value="100">
    <label class="local-check"><input id="tv-stream-mute" type="checkbox"> Mute shared screen for me</label>
  </div></details>`,
  '</div>',
  '<p id="notice" role="status" aria-live="polite" hidden></p><div class="platforms" aria-label="Supported platforms"><span>' +
    icon("desk") +
    "Desktop</span><span>" +
    icon("phone") +
    "Mobile</span><span>" +
    icon("vr") +
    "VR</span></div></aside></main>",
  '<footer><span>Parlor <span class="footsep">/</span> Spatial calls</span><a href="/parlor-source.zip" download>' +
    icon("download") +
    "Get the source</a></footer></div>",
  '<dialog id="guide"><div class="dialogtop"><span class="seats">Parlor</span><button class="reset" id="close-guide" aria-label="Close guide">' +
    icon("x") +
    "</button></div><h2>Room guide</h2><dl><dt>Meet someone</dt><dd>Create a room and copy its invite link, or join with the same code as a friend. Choose two to four people under Creation options. During a call the host can change Room size under People and invites. If the host leaves, the longest-present guest becomes host.</dd><dt>Look around</dt><dd>Open View and choose First person to look from your tablet. Drag to turn, tap a floor or furniture surface to move, or use W, A, S and D. In Third person, drag to orbit. Drag upward or press the up arrow to look toward the sky. Drag with two fingers, swipe on a trackpad, or Shift-drag with a mouse to pan. Walls fade as you move behind them. Scroll, pinch, or use + and − to zoom. Tap the floor, sofa or table to place your device. Switching perspective preserves its position and heading. In My view and sound you can have the overview follow a move.</dd><dt>Change interiors</dt><dd>Any participant can use Room interior or Upload a room during a call. Everyone moves together with the same room code and active screen share.</dd><dt>Window views</dt><dd>Choose a landscape and rotate the room. All windows look out onto the same 360° surroundings. The selection is shared during a call. For an uploaded GLB, a flat mesh named WindowPane marks each rectangular opening.</dd><dt>Talk and share</dt><dd>Turn on your mic or camera after joining. Under My view and sound, choose a camera, set Camera feed rotation to straighten the picture for everyone, or hide your own preview. Device roll independently turns your in-room device around its screen axis. On supported browsers, share a window to put it on the wall display.</dd><dt>Wall notes</dt><dd>Tap the paper pad on the coffee table, write your note, and choose Place on wall. Tap the back or left wall where you want it. With a keyboard, use the arrows to aim and Enter to post. Open a posted note to edit it or choose Move on wall to reposition it. Join the same room code and interior to find it again.</dd><dt>Room music</dt><dd>Under Room music, paste a music or live audio stream link, or choose an MP3, M4A or WAV from your device to share with the room. Any participant can start or pause the room turntable. For YouTube, one person can press Play for everyone. If your browser asks, use Enable YouTube sound or Join YouTube playback to catch up. Music artwork appears on the TV when available. Sharing a screen takes over the TV until sharing ends. Use Music volume for me in Room music to adjust your own music. My view and sound also has the music, voice and shared screen controls. Changes apply only to your device. Direct audio files support separate music volume on mobile as well. With a Spotify link, Mute Spotify for me silences your room player. Listen in Spotify opens the selection independently. On desktop, use Spotify’s own volume slider. Pause Spotify before choosing Return to room player. Apple Music may ask each listener to tap Play.</dd><dt>Visit in VR</dt><dd>Join from a WebXR headset, enable your microphone, then select Enter VR. Aim a controller at open floor and pull the trigger to move. Nudge a thumbstick sideways to turn.</dd></dl></dialog>",
].join("");
