# Parlor · The Living Room

Choose **The Living Room**, **The Sunroom**, or **Upload a room** before creating a meeting. Joining by code loads the interior chosen by the first participant. All participants use the same Day and Night controls and the original Screen sharing button. Browsers without WebGL can still join the 2D call.

The living room is a 6.76 × 5.52 m cutaway with the same 3.18 m wall height as the Sunroom. Its TV and cabinet sit on the back wall centerline. Both rooms use the same 2.68 m wide timber cabinet. The 4.72 × 3.41 m sculpted wool rectangle extends toward the right edge; its height relief does not change its footprint.

Use **Room interior** or **Upload a room** before or during a call. Any participant can change the shared interior. The call keeps its invite code, media tracks and lighting, and a new guest sees the latest selection.

**Upload format.** Use a self-contained glTF 2.0 binary (.glb) under 16 MB, with embedded textures and standard, uncompressed meshes. For an integrated TV, name a UV-mapped, flat local XY screen mesh **TVScreen**, facing local +Z. Ordinary node transforms are supported. Without a compatible surface Parlor adds a display near the back of the model. Unannotated rooms are centered and scaled to the stage. The included model demonstrates optional scene extras under `parlor` for metric floor dimensions, two lamp positions, rectangular movement obstacles and participant spawn positions. Host uploads are stored on the server, and the picker remembers their names in the uploading browser.

Drag, swipe or use the left and right arrow keys to orbit either room through 360°. Pinch, scroll or press + to move in close. Moving behind a wall fades it and its attached trim. Moving behind an active TV shows a correctly oriented rear view of the shared video.

**Walls in uploaded rooms.** Export each wall as a separate mesh or group. Include its glass, blinds, trim and wall art as children. A node named `Wall`, `Wall_Back` or `WindowWall` is detected from its thin axis. For explicit control, set glTF node extras `parlorWall` to an inward normal in node-local coordinates, for example `[0,0,1]` for a rear wall. The strings `back`, `front`, `left` and `right` also work (local +Z, −Z, +X and −X respectively). Name a TV casing mesh `TVBezel` or give it the boolean extra `parlorTVBack`. A room exported as a single unmarked mesh needs separate wall nodes for individual fades.

Parlor supplies three shared 360° environments: Harbor, Rolling hills and Alpine lake. Select **Window view** in the lobby or during a call. Every opening samples the same landscape in room coordinates. Distant hills, waterfronts and foreground features sit at different virtual distances and shift as the viewer moves.

**Windows in an uploaded GLB.** Add one empty node at each rectangular opening and set its glTF extras to `{"parlorWindow":{"width":2.1,"height":1.37}}` using model-local units. Its local XY plane covers the opening. Orient local +Z into the room. Dimensions can also be inferred from a flat rectangular mesh named `WindowPane`, `WindowGlass` or `ParlorWindow`; numbered suffixes are supported. A flat mesh may instead set `parlorWindow: true`. Parent the marker to its wall for cutaways. An optional `style` of `harbor`, `hills`, `alpine` or `uprising` sets the room default. The first opening supplies the room-wide default. The viewer can use the same exterior with any marked room. Empty architectural holes by themselves do not designate a window. The included GLB also has a shallow static landscape for standalone viewers.

Use **Download living room** to export the included GLB. Run `node scripts/model.mjs` to regenerate it, and `blender -b -P scripts/posters.py` to render its day/night previews. With the optional Node package `@napi-rs/canvas` and Blender installed, `node scripts/sunroom-posters.mjs` renders both Sunroom previews from the live scene geometry.

For devices without WebGL, each built-in room has a 40-angle drag preview in both lighting modes. To regenerate the artwork, run `python scripts/panoramas.py` before rendering. To rebuild the orbit previews, point `PARLOR_ORBIT_FRAMES` at an existing temporary folder while running the two poster commands above, then run `python scripts/orbit-atlas.py <folder>`.

## Run it

Install Node.js 22.13 or newer. Extract the ZIP and run the following command from the folder containing `server.mjs`. All runtime JavaScript, models, fonts, and textures needed to show the room are included.

```sh
node server.mjs
```

Open **http://localhost:3000**. Optionally enter a name under **Choose a custom room code**. Click **Create a room**, copy the invite link and open it in a second tab. Click **Join** in that tab. Participants can see each other’s devices and switch the room between day and night. In the interactive 3D view, click or tap the floor, sofa or coffee table to place your device. Use the view selector to switch between a third-person overview and the view from your tablet. In first person, drag to turn and tap open floor or use W/A/S/D to move. Switching perspective keeps your avatar’s position and heading. Whenever your camera is on, its preview floats over the room. Under **My view and sound**, select a webcam, adjust **Camera feed rotation** for the video and **Device roll** for the avatar independently, and minimize or hide your self-view. The upper-right fullscreen button expands the viewport. My view and sound also lets you follow your tablet as you move it. Drag upward to look at the sky. Move two fingers together or Shift-drag to pan, and pinch to zoom. Start with both microphones muted when testing on one computer.

Room music accepts Spotify, YouTube, Apple Music, direct HTTPS audio links, and common live radio stream URLs such as a station’s `/stream` endpoint. When you paste a direct feed, each listener can enable playback from the displayed host. The feed must serve audio the browser can play and allow cross-origin access. Live stations resume at the current broadcast. You can also choose an MP3, M4A or WAV up to 16 MiB. Its playback link expires when the room empties or someone replaces the file.

The TV shows available music artwork. An active screen share takes priority, and the current artwork returns when sharing ends. Tap the turntable or use **Play for everyone** for shared playback. For a direct audio feed, uploaded file, or supported YouTube player, **Music volume for me** adjusts the level on your device. If someone is sending music through the TV, a **Shared screen volume** slider appears as soon as their audio arrives.

With a YouTube link, either person can press **Play for everyone**, tap the turntable, or use the embedded player’s Play and Pause controls. Each player follows the room’s playback position when joining or recovering from buffering. Some browsers allow the picture to start muted and show **Enable YouTube sound**. If the browser also blocks muted playback, **Join YouTube playback** starts this device at the room’s current position.

With a Spotify link, **Mute Spotify for me** silences the room player on your device. To adjust Spotify by ear on desktop, choose **Listen in Spotify** and use the speaker slider in the lower right of Spotify’s player. Once you switch, Spotify handles play, pause and volume for your copy of the selection. To follow the turntable again, pause the external player and choose **Return to room player**. On iPhone, the Spotify app uses device volume. Premium subscribers can choose **Quiet** under **Settings and privacy → Playback** with audio normalization enabled to bring down the music level in Spotify.

In **Creation options**, the creator chooses 2, 3 or 4 people, including themselves. During a call, the host can change **Room size** under **People and invites**. The new limit must accommodate everyone present. If the host leaves or their seat expires, the longest-present guest becomes host. Joining an unused code directly creates a two-person room. Each pair of participants has a direct WebRTC connection for its media and avatar updates. A person entering a vacated seat gets a fresh identity. Closing the page releases a seat on a best-effort basis. A seat whose client stops checking in expires after two minutes.

**Published updates.** Open tabs check for a release every ten seconds and when returning to the foreground. On a new release, Parlor briefly announces the update, reloads, and reconnects an active guest to their seat. The room keeps its interior, notes, lighting and music position. Microphones and cameras that were on are requested again. Anyone sharing their screen must use **Share screen** to select it again. A tab opened before automatic updates were introduced needs one manual refresh.


## Use it with a friend or headset

1. Run the server behind an HTTPS reverse proxy. Set `PUBLIC_ORIGIN` to the exact public origin so the server can validate browser requests. This setting matters when the proxy terminates TLS. On Linux, for example, run `PUBLIC_ORIGIN=https://room.example.com node server.mjs`.
2. Point the proxy at `http://127.0.0.1:3000`. Set `PORT` to change the port or `HOST` to change the listening address. An existing nginx HTTPS virtual host can use the location below.
3. Open the public address, create a room, and send the invite URL to the other person. A localhost link points each visitor to their own device.
4. Enable mic or camera when ready. Screen capture needs a supporting browser and permission to share the chosen tab, window, or display. Shared audio availability depends on that selection and the browser.
5. In an immersive WebXR browser, join first, enable your microphone, then use **Enter VR**. Aim a controller at an open part of the floor and pull the trigger to teleport. Nudge a thumbstick sideways to turn. Use the headset’s system control to leave immersive mode.

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

### Relay for restrictive networks

The default configuration requests STUN from Google for address discovery. Direct WebRTC connections depend on the two networks. For calls across restrictive NATs or firewalls, supply your own TURN relay. Parlor can mint one-hour credentials for a coturn server configured with `use-auth-secret` and a matching `static-auth-secret`. Set the two values below on the application server. Keep the shared secret in your process environment or service manager.

| Setting | Example or meaning |
| --- | --- |
| `TURN_URLS` | `turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349?transport=tcp` |
| `TURN_SECRET` | The shared secret configured on the TURN server |
| `PUBLIC_ORIGIN` | The HTTPS origin participants actually visit |

Opening a room works before the media path connects. If both participants can see the shared lighting change but the app reports **media unavailable**, the signaling path works. A TURN relay gives WebRTC another path for the call. **Reconnect call** starts a fresh negotiation.

## Change the room or the calling behavior

| File | Edit here to change |
| --- | --- |
| `public/client/interior.js` | Furniture, artwork, device models and positions. The interior is built from Three.js geometry; there is no model download service. |
| `public/client/stage.js` | Camera orbit, video surfaces, VR tracking, lighting and teleportable floor area. |
| `public/art/` | Day and night stills rendered from the same geometry for first paint and devices without WebGL. |
| `public/client/call.js` | WebRTC negotiation, the four media lanes, the data channel and reconnect behavior. |
| `public/client/main.js` | Room UI, media capture and permissions. |
| `core/rooms.mjs` | Admission, lease expiry, signaling delivery and short-lived relay credentials. |
| `server.mjs` | Standalone Node server. It keeps room signaling state in memory using SQLite. |

The source includes the third-party licenses in `public/vendor/`. The app uses Three.js r180, DM Sans and Instrument Serif. The Sunroom furniture, graphic prints and code were created for this version. Project-specific inspection notes and primary source links are in **REVERSE-ENGINEERING.md**.

Run the regression checks with `node --test tests/rooms.test.mjs`. They cover configurable admission limits, concurrent joins, room isolation, departed participants, stale session expiry, and TURN credential generation.

For a local WebRTC transport test, install the optional test dependency with `npm install --no-save werift@0.22.9` in the extracted project and run `npm run test:rtc`. It starts a temporary server, connects four peers over loopback, checks data messages and synthetic RTP on all four media lanes between all six pairs, then replaces the original host while the remaining peers stay connected. A physical headset and camera are needed to assess headset tracking and webcam quality.

### Wall notes

Tap the paper pad on either built-in room’s coffee table to write a note, choose **Place on wall**, then tap the back or left wall at the desired point. Keyboard users can aim with the arrow keys, hold Shift for smaller steps, and press Enter to post. Cancel or Escape returns to the draft. **Wall notes** lists the room’s posted notes. Any participant can edit the text and paper color or choose **Move on wall** and tap another point. If two people edit at once, the second writer can review the newer text before saving. Notes are stored by room code and interior on the hosted site. Use **Join** with that code to return to them, even after everyone has left.
