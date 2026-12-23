# Voice and video calls

> Calls can also run on your own Jitsi Meet server, branded as SampConnect: see [jitsi.md](jitsi.md).
> Every call you make, get or miss is listed in Calls (call history): see [call-history.md](call-history.md).

Calls run entirely on infrastructure you host. There is no third-party media, signalling, STUN or TURN service.

## How it works

| Piece                                                              | Role                                                                                                                                                                                                                       |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **LiveKit server** (`livekit` in `docker-compose.yml`, Apache-2.0) | Self-hosted SFU. Carries audio, video and screen share (WebRTC, DTLS-SRTP). Has a built-in TURN server for clients behind NAT.                                                                                             |
| **API** (`apps/api/src/calls`)                                     | Owns the call record in MongoDB (`calls` collection), checks conversation membership, rings invitees over Socket.IO and push, issues 10-minute join tokens scoped to one room, posts the call card into the chat.          |
| **Web** (`livekit-client`)                                         | Call buttons in the conversation header, incoming call card with ringtone, call stage (grid, active speaker, screen share, raise hand, mute, camera), minimized pill so the chat stays usable, call cards in the timeline. |

A conversation has at most one live call (unique partial index). Starting a call while one is live joins it.
Rooms are created by the API and `auto_create` is off, so a leftover token cannot reopen an ended call.
Room names embed the tenant id, so a token can never reach another tenant's call.

The call record is kept in step with the SFU in three ways: REST join/leave from clients, signed LiveKit webhooks
(`POST /v1/calls/livekit/webhook`, verified against the API secret and a SHA-256 of the body), and a sweeper
that every 10 s expires unanswered rings (`CALL_RING_TIMEOUT_SECONDS`, default 45) and reconciles live calls
with the SFU's participant list, so a closed tab or crashed phone never leaves a call "live".

A call ends when nobody is left in it, when the caller is alone and every invitee declined or missed it,
or when the caller or a conversation owner/moderator ends it for everyone. The chat card then shows
"Video call ended · 12m 03s", "Missed voice call" or "Voice call declined".

## API

| Method | Path                                            | Notes                                                                                                                  |
| ------ | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| GET    | `/v1/calls/config`                              | `{ enabled, provider, ringTimeoutSeconds }`. Clients hide or disable call buttons when `enabled` is false.             |
| GET    | `/v1/calls/active`                              | Live calls in the caller's conversations.                                                                              |
| POST   | `/v1/conversations/:id/calls`                   | `{ media: 'audio' \| 'video' }`. Starts (or joins the live) call. Returns `{ call, join: { url, token, expiresAt } }`. |
| GET    | `/v1/conversations/:id/calls/active`            | `{ call }` or `{ call: null }`.                                                                                        |
| GET    | `/v1/calls/:callId`                             | Call record. Non-members get 404.                                                                                      |
| POST   | `/v1/calls/:callId/join`                        | Returns `{ call, join }`. 409 if the call ended.                                                                       |
| POST   | `/v1/calls/:callId/leave` · `/decline` · `/end` | `end` is for the caller or conversation owner/moderator.                                                               |

Socket events: `call:ringing` `{ call, callerId, conversationId, media, expiresAt }` to each invitee,
`call:updated` and `call:ended` (a `Call`) to the conversation room. Push data for a ringing call is
`{ type: 'call', callId, conversationId, media, callerId, expiresAt }`. Call cards are `messageType: 'system'`
messages whose `metadata.call` is `CallSystemMetadata` (`status`: started, ended, missed, declined); the card
is updated in place when the call ends, so it syncs like any edit.

## Configuration you must provide

Connect the API to the media server in **Integrations → Calls (LiveKit)**: public URL, API URL,
API key and secret (stored encrypted), with **Test connection**. Platform operators set the
default for everyone; an organization can bring its own server (calls and meetings work;
recording needs the platform server, see `integrations.md`). Saving takes effect at once on
every API node. The env variables below still work as a fallback and are what the bundled
LiveKit container reads.

| Variable              | Where                                                               | Example                                                                                                                |
| --------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `LIVEKIT_API_SECRET`  | `environment/api.env`, `livekit.env` (`LIVEKIT_KEYS`), `egress.env` | `openssl rand -base64 48` (32+ chars)                                                                                  |
| `LIVEKIT_API_KEY`     | the same three files                                                | `sampledge` (default)                                                                                                  |
| `LIVEKIT_PUBLIC_URL`  | API                                                                 | Optional. Defaults to `PUBLIC_WEB_URL` as `wss://`; the gateway serves signalling at `/rtc` on the same domain         |
| `node_ip`             | `environment/livekit.env`                                           | The server's public IP (VPS) or LAN IP (on-premises). Never `127.0.0.1`: egress fails with "Start signal not received" |
| `NEXT_PUBLIC_RTC_URL` | web build                                                           | Only for a call server on another address; added to the page's Content-Security-Policy                                 |

Signalling needs no port of its own: it is `wss://<your domain>/rtc`, through your TLS proxy and the
`samp-connect` gateway like the rest of the site. Media needs these ports on the server:
TCP 7881 (media over TCP), UDP 7882 (media), UDP 3478 (TURN) and UDP 30000–30100 (TURN relay, for
callers behind strict NAT). All media of every call shares the one UDP port (ICE/UDP mux) instead of a
port range, and the relay range sits below 32768, clear of the ports operating systems hand out to
other programs.

`docker-compose.yml` and `docker-compose.prod.yml` publish these ports on the `livekit`
container, so open them in the server firewall
and calls connect. They must arrive with the caller's own address: a UDP proxy such as an Nginx Proxy
Manager stream breaks the connection (tested), so don't add one. To change a port, see "Call media"
in [deploy.md](deploy.md) (the number in `.env` and in `environment/livekit.env` must match).

Browsers only allow camera and microphone on `https://` (or `localhost`), so production needs TLS on both
the web app and the SFU URL. For networks that block UDP entirely, enable LiveKit's TURN/TLS on 443 with your
certificate (`turn.tls_port`, `turn.domain`, `turn.cert_file`, `turn.key_file`).

Without a media server (Integrations or `LIVEKIT_*`) the API runs normally, `GET /v1/calls/config`
reports `enabled: false`, and the call buttons are disabled with an explanation.

## When calls don't connect

Calls never hang silently. If a call can't connect, the call screen says why in plain words and offers
**Test calls** (web: Settings → Calls and ringtones → Test calls; phone: More → Ringtones and calls →
Test calls). The test runs every step a real call takes and shows what failed, with the fix for admins:

| Check                 | What it proves                                                                              | Typical fix                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Call server           | An engine is configured (Integrations or env) and not switched off by a saved, disabled row | Integrations → Calls: fill in or switch on, or delete the stale row so env applies                         |
| Call server address   | `wss://`, your own domain, no `:7880`, not a private IP                                     | Use `wss://<your domain>` (the API also strips a pasted `https://` or `/rtc`)                              |
| API ↔ call server     | The API can reach LiveKit and the key/secret match                                          | Same key and secret in `environment/api.env`, `livekit.env` and Integrations                               |
| Signalling            | `https://<domain>/rtc/validate` reaches LiveKit through your proxy                          | Nginx Proxy Manager: switch on **Websockets Support** for the host                                         |
| Camera and microphone | The browser or phone allows them                                                            | Allow in the browser's site settings / phone settings                                                      |
| Media path            | Audio/video actually flows; shows UDP, TCP or relay and the server IP the device used       | Open TCP 7881, UDP 7882, UDP 3478, UDP 30000-30100 in the firewall and cloud security group; set `node_ip` |
| TURN relay            | Callers behind strict NAT can still connect                                                 | Open UDP 3478 and 30000-30100                                                                              |

`GET /v1/me/call-diagnostics` runs the server-side checks; `POST /v1/me/call-diagnostics/session` gives a
5-minute token for a throwaway room (`sc_<tenant>_diag-…`, at most 2 people) used by the media test.
Both are under `/v1/me`, so they work in personal (SampConnect Network) accounts too.

## Ringtones and the incoming call screen

What the caller sees and hears (Calling…/Ringing…, busy, declined, not answered, offline,
unreachable, voice announcements, call waiting, calling privacy) is in
[call-status.md](call-status.md).

SampConnect has its own ringtones, synthesised from scratch by `scripts/make-ringtones.mjs`
(no samples or third-party audio; `node scripts/make-ringtones.mjs --encode` regenerates the MP3s in
`apps/web/public/sounds` and `apps/mobile/assets/sounds`, plus `sampconnect_ring.wav` for phone
notifications): Signature (the SampConnect tone), Aurora, Pulse, Horizon, Crystal, Ensemble,
Constellation, Boardroom, Classic and Lumen; missed-call sounds Soft, Echo and Droplet; and cues for
calling (ringback), connected and ended.

Each person picks a ringtone for voice, video, group voice, group video and business (work) calls,
a missed-call sound, volume, vibration, "mute incoming calls" and the calling tone, with preview and
**Restore defaults** (`GET`/`PUT /v1/me/call-sounds`, `CallSoundPrefs` in contracts). The choice
syncs to all their devices (`meetings:changed` area `call_sounds`) and is queued offline on the phone.

The incoming call takes the whole screen: caller photo and name, headline, voice/video and
Work/Personal labels, animated SampConnect logo, pulse rings, Accept (or "Voice only" for video),
Decline, and Silence. `call:ringing` carries `caller`, `group`, `kind` and `quiet` (Do not disturb:
shown without sound). In the background, the web shows a notification with Answer/Decline and
flashes the tab title; phones get a high-priority push on the `calls` channel (category
`incoming_call`, Answer/Decline actions, SampConnect ringtone). A missed call shows a notice with
**Call back** and a `call.missed` push.

## Built now and planned

Built: 1:1 and group voice/video calls in any conversation, ringing with timeout, decline, join from chat,
screen share (with tab audio), raise hand, mute/camera, active speaker, end for everyone, call history cards,
incoming-call push data, reconnect handling, multi-replica safe sweeper.

Also built: scheduled meetings (`meetings.md`), external guests with a lobby (`guests.md`) and recordings
(`recordings.md`), chat inside calls (`guests.md`) and live captions (below). Mobile call screen
(`@livekit/react-native`, needs an Expo dev build). On the phone, **Flip** switches between the
front and back camera mid-call (the preview is mirrored only for the front camera), and **Audio**
chooses where the call plays: speaker, earpiece, wired headset or Bluetooth on Android; phone or
speaker on iPhone, plus the system picker for Bluetooth and AirPlay. Video calls start on the speaker
and voice calls on the earpiece; a connected headset or Bluetooth device is used first. Background
blur stays web-only.

## Live captions

Anyone in a call (members and admitted guests) can press the captions button to see live captions.
Captions use the organization's own speech-to-text server, the same one saved in Integrations as
**Speech-to-text server** for recording transcripts (`ai.md`). Without one, the button is hidden.

How it works, with nothing leaving your servers and nothing stored:

1. Turning captions on sets the participant attribute `captions: "1"`. Everyone else sees a notice that
   speech is being transcribed.
2. While anyone has captions on, each person's app records its own microphone in 4-second clips and
   skips clips that are silent (so muted or quiet people send nothing).
3. Each clip goes to `POST /v1/calls/:callId/captions` (members, must be in the live call) or
   `POST /v1/guest/:token/captions` (admitted guests) as raw audio (`audio/webm`, `ogg`, `mp4`, `mpeg`,
   `wav`, `aac`, up to 512 KB). The API forwards it to the speech-to-text server and returns `{ text }`.
   Rate limit: 40 clips a minute per person. 503 when no server is set up.
4. The speaker's app shares `{ id, name, text }` with the call on the LiveKit data channel (reliable,
   topic `captions`). Lines show with the speaker's name for 9 seconds.

When the last person turns captions off, clips stop. `GET /v1/calls/config` has `captionsEnabled`, and the
guest join state has `captions`, so apps know whether to show the button. A server like Speaches
(faster-whisper) on a small GPU keeps captions about 4 to 6 seconds behind speech; on CPU use a small
model.

On mobile, the **Captions** button in a call does the same: it sets the `captions` attribute and shows
everyone's caption lines over the controls, with the speaker's name. Sending your own speech needs
MediaRecorder, which the web build has but the native WebRTC module does not yet, so a phone shows
everyone else's captions and says "your own speech isn't captioned from this phone yet" (planned).

**Phones and the live transcript.** An app that can't send clips sets `capsend: "0"`. The first web
app in the call that can (sorted by identity) then also clips that person's incoming microphone track
and sends it as `POST /v1/calls/:callId/captions?for=<identity>`; the API checks that identity is in the
live call and shares the line under that person's name. Caption lines are not stored, except while a
recording with a transcript is live: then each line is kept, encrypted, as the call's live transcript
(docs/call-records.md → Live transcript). Packets may carry `speaker` (identity) and `at` (ms).

## Devices and backgrounds

The settings button in a call (members and guests) picks the microphone, camera and speaker, and the
background. Switching happens mid-call without dropping. Devices are saved on that device (browser
storage) and used for the next call; a guest's lobby preview uses the saved camera too.
Speaker choice shows only in browsers that can route audio (Chrome, Edge).

Background effects run entirely in the browser: MediaPipe selfie segmentation (Apache 2.0) over WebGL,
through `@livekit/track-processors`. The model (`public/vision/selfie_segmenter.tflite`, 250 KB) is in
the repository and the WebAssembly runtime is copied from `node_modules` into `public/vision` when the
web app builds (`scripts/copy-vision-assets.mjs`), so nothing loads from a CDN. The web CSP allows
`'wasm-unsafe-eval'` for this, which permits compiling WebAssembly only. Blur stays on when the camera
is turned off and on again. Browsers without WebGL or insertable streams show "Not supported".

### Backgrounds

Choices: none, blur, 24 prebuilt photo backgrounds (12 offices such as a modern office, boardroom,
glass meeting room, library study and skyline office, and 12 luxury homes such as a luxury living
room, penthouse view, fireplace lounge, villa terrace and bookshelf wall), your own images, the
company library and the company background.

- **Prebuilt images** are real photos (CC0, credited in `apps/web/public/backgrounds/CREDITS.md`)
  shipped with the web app (`apps/web/public/backgrounds`, 1280x720 plus 320x180 thumbnails, about
  4 MB in total). The list is `CALL_BACKGROUND_PRESETS` in the contracts. Choices saved with the
  older drawn backgrounds are mapped to the closest photo (`LEGACY_CALL_BACKGROUND_PRESETS`).
- **Your own images**: up to 12 per person (PNG, JPEG or WebP, shrunk in the browser to at most
  1920x1080, 2 MB each), stored with your account and shown under **Yours** with a remove button.
  They are served from unguessable links like profile photos.
- **Company library**: admins upload up to 40 backgrounds in **Administration → Calls** that everyone
  in the organization can pick (shown under **Company**); one of them can be the default.
- **Company background**: drawn in the browser from Branding (logo, colors and organization name),
  so changing Branding updates it in every call. The logo sits inside the middle of the frame so it
  stays visible when a call tile crops the picture.

Members' choice is saved to their account, so every device uses it, and a change on one device is
applied to a call in progress on another. A choice made offline is sent on reconnect. Guests from
outside pick blur or a prebuilt image, remembered in their browser.

Admins set this in **Administration → Calls**: the default background for people who haven't picked
one, and **Require the company background**, which puts everyone in the organization on the company
background and locks the picker (external guests keep their own). Changes reach calls in progress.

Your own preview is mirrored like a mirror, so text in the background reads backwards to you; everyone
else sees it the right way round.

On mobile, **More → Call background** shows the same choices: none, blur, the company background
(drawn from Branding), your own backgrounds (up to 12, named after the photo), the organization's
library and the 24 prebuilt photos (their 320x180 thumbnails ship in the app). Picking one,
adding an image (shrunk on the phone to fit 1920x1080 as JPEG, under 2 MB) and removing one are
queued offline as `callbg.set`, `callbg.image` and `callbg.imageRemove {imageId}` on one target, so
they reach the server in the order you made them. An image added offline shows at once as
"uploading" and waits in app storage; removing it before it is sent just forgets it. **How you
look** (look, light and colour, touch-up, face shaping, Enhance, Reset) saves as
`callbg.appearance` on its own target, latest wins, half a second after the last change. The screens
follow `meetings:changed {area: 'call_background'}` and `tenant:updated {area: 'calls' | 'branding'}`
live. Owners and admins get **Manage** for the default, **Add for everyone** and removing library
images, and **Require the company background** (all need a connection). In a call the phone's own
camera applies the background and look too (see **Phone camera effects** below).

| Method | Path                                         | Who            | Notes                                                  |
| ------ | -------------------------------------------- | -------------- | ------------------------------------------------------ |
| GET    | `/v1/me/call-background`                     | member         | Choice, what applies now, own image link, rules, brand |
| PUT    | `/v1/me/call-background`                     | member         | `{kind: none, blur, preset (+presetId), custom, logo}` |
| PUT    | `/v1/me/call-background`                     | member         | also `{kind: 'upload', imageId}` (mine or company)     |
| POST   | `/v1/me/call-backgrounds?name=`              | member         | Raw PNG/JPEG/WebP body, 2 MB; adds and selects it      |
| DELETE | `/v1/me/call-backgrounds/:imageId`           | member         | Removes one of mine                                    |
| PUT    | `/v1/me/call-background/image`               | member         | Older single-image form of the POST above              |
| DELETE | `/v1/me/call-background/image`               | member         | Older form: removes my latest image                    |
| PUT    | `/v1/me/call-appearance`                     | member         | My look (see Appearance below)                         |
| PUT    | `/v1/admin/call-backgrounds`                 | owner, admin   | `{defaultChoice, enforceLogo}`                         |
| POST   | `/v1/admin/call-backgrounds/images?name=`    | owner, admin   | Adds to the company library                            |
| DELETE | `/v1/admin/call-backgrounds/images/:imageId` | owner, admin   | Removes it (a default using it goes back to none)      |
| GET    | `/v1/call-backgrounds/:tenantId/:key`        | anyone w/ link | The image, 128-bit random key, changes on every upload |

Live updates: `meetings:changed {area: 'call_background'}` to all of my devices, and
`tenant:updated {area: 'calls'}` (rules) or `{area: 'branding'}` (logo, colors) to everyone.

### Appearance

The **Appearance** tab in call settings changes how you look on camera, for everyone in the call:

- **Looks** (one tap): Natural, Fresh, Warm, Cool, Vivid, Soft glow, Studio, Black and white, Noir
  and Vintage (`CALL_LOOK_FILTERS` in the contracts, shared with mobile).
- **Light and colour**: brightness, contrast, colour (saturation), warmth and low light (lifts dark
  areas in a dim room).
- **Touch-up**: smooth skin (edge-preserving, stronger on skin tones) and sharpness.
- **Face shaping**: slim face, bigger eyes and slimmer nose. The face is found with the MediaPipe face
  landmarker (`public/vision/face_landmarker.task`, Apache 2.0) on the device; the settings show
  "Face found" once it is tracking. Moves are averaged and capped so the picture never folds.
- **Enhance** sets a natural touch-up in one tap; **Reset** goes back to the camera picture.

Everything runs on the device in one WebGL pass, before the background step, so looks and backgrounds
combine (`apps/web/lib/camera-effects.ts`). With no look and no background the camera is not
processed at all. Members' look is saved to their account (`appearance` in
`GET /v1/me/call-background`), applied live on their other devices and queued while offline; guests'
look stays in their browser. Phones apply it to their own camera too (below).

### Phone camera effects

The mobile app has a local Expo module, `apps/mobile/modules/camera-effects`, that registers a frame
processor with `@livekit/react-native-webrtc` (`ProcessorProvider` on Android,
`LKRNProcessorProvider` on iOS). In a call, `useCameraEffects` turns the synced call background
state into options (`nativeEffectsOptions`: look numbers from the shared `lookParams`, face shaping
0..1, background picture as a local file) and switches the processor on for the camera track with
`_setVideoEffects`, again whenever the track is replaced (camera turned back on, flipped). A change
on any device reaches a call in progress within a moment; offline the saved copy applies.

- **Android**: one GLES 2 pass on the camera's own GL thread (`Shaders.kt`, a port of the web shader
  with the same numbers) draws the look, face shaping and background into a texture WebRTC sends. A
  384 px upright copy goes to MediaPipe Tasks (the web app's `selfie_segmenter.tflite` and
  `face_landmarker.task`, bundled in the APK) on a worker thread, so the masks and face points match
  the web. Face warps are the web's `faceWarps`, ported (`FaceWarps.kt`, unit-tested against it).
- **iOS**: Metal compute kernels compiled on the phone (`EffectsKernels.swift`, the same shader),
  Apple Vision for the person mask (`VNGeneratePersonSegmentationRequest`) and face points
  (`VNDetectFaceLandmarksRequest`, mapped to the MediaPipe numbers), output as NV12 for the encoder.
- Pictures: the 24 presets ship full size in the app; uploads are downloaded once into app storage;
  the company background is drawn on the phone in the frame's shape; SVG logos are drawn to PNG
  first. A picture that isn't on the phone yet shows as blur, and until the first person mask is
  ready the background covers the whole frame, so the room never shows. If the phone can't run
  segmentation the camera is sent as it is. Nothing leaves the phone.
- Needs a development or store build (not Expo Go). Builds made before this module send the camera
  as it is, and the settings screens say so.

When an admin turns on **Keep live captions for minutes**, caption lines are saved with speaker
names for the minutes and the captions notice says so. See `minutes.md`.

## Voice calls and video calls

A **voice call is audio only**. Its join token lets a device publish its microphone and nothing
else (`canPublishSources: ['microphone']`, see `publishSourcesFor` in
`packages/contracts/src/call-controls.ts`), so no camera or screen can be sent, and web and the
phone app show a separate voice screen with no camera button. A **video call** may send camera,
microphone and screen. On Jitsi Meet a voice call opens in audio-only mode with a toolbar that has
no camera or screen buttons (`JITSI_VOICE_TOOLBAR`).

Anyone in the call can **switch it to video** (or back to voice) for everyone:
`POST /v1/calls/:callId/media` `{ media }`. The server changes every connected person's
permission on the media server at once (LiveKit `UpdateParticipant`); nobody's camera turns on by
itself: the others see "Ravi switched this call to video" with a **Turn on** button.

### Camera starts off

Everyone joins a call with the **camera off**, in video calls too: when you start a call, answer
it (also with **Accept video**), join a running call, or join a meeting as a guest. Your
microphone works as before. Turn the camera on with the camera button in the call controls
(web: the highlighted camera button, "Turn camera on"; phone: **Camera on**), or with the
**Camera** toggle on a guest's check screen, which now starts off. This holds on both engines:
LiveKit clients don't publish the camera at join, and Jitsi Meet opens with
`config.startWithVideoMuted=true`. The rule is one constant, `CALL_CAMERA_ON_AT_JOIN` in
`packages/contracts/src/call-controls.ts`. The person who switches a voice call to video gets
their own camera turned on because they asked for it; everyone else still turns theirs on. A
reconnect keeps the camera as it was. Test: `apps/web/e2e/camera-off.spec.ts`.

### Who may use what

The console decides voice, video, group calls, screen share, recording, transcripts, history and
more per client, plan, workspace, role, group and person; the server enforces it when a call
starts, when someone joins, in the media token and when a call is switched. See
[feature-control.md](feature-control.md) → Calling permissions.

### In-call controls

| Control                                                                                | Voice | Video         | How it works                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------- | ----- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mute, speaker / audio output                                                           | ✓     | ✓             | Device settings (voice calls show microphone and speaker only).                                                                                                                                                                                                                                        |
| **Keypad**                                                                             | ✓     | More → Keypad | Tones play here and for everyone; keys travel on the data topic `dtmf`. (Calls are internet calls; there is no phone network to dial into.)                                                                                                                                                            |
| **Hold**                                                                               | ✓     | More → Hold   | Your mic goes off and you hear nobody; everyone sees "On hold" (participant attribute `hold`).                                                                                                                                                                                                         |
| **Add people**                                                                         | ✓     | ✓             | `POST /v1/calls/:callId/invite` `{ userIds }` rings them. Conversation members who left, missed or declined ring again; anyone else is added to **this call only** (`participants[].addedBy`): they can join it but not read the conversation. In the personal network, blocked people can't be added. |
| **People** panel, mute / remove                                                        | ✓     | ✓             | `POST /v1/calls/:callId/participants/:userId/mute\|remove`, for whoever started the call and conversation owners/moderators. Mute turns off their microphone on the media server; remove takes them out.                                                                                               |
| **Record**                                                                             | ✓     | ✓             | On the server (when recording is set up; audio-only file for voice calls, posted to the chat) or **on this device**: the call's voices, or (video) **your screen plus everyone's audio**, saved as a `.webm`. Everyone sees who is recording (attribute `rec`).                                        |
| Reactions                                                                              | ✓     | ✓             | 👍 ❤️ 😂 😮 👏 🎉 🙏 🔥 float up for everyone (data topic `reactions`).                                                                                                                                                                                                                                |
| Layouts                                                                                |       | ✓             | Tiled, Spotlight (whoever talks fills the screen, you in a corner) and Sidebar; click a person to pin them.                                                                                                                                                                                            |
| Screen share, raise hand, chat, captions, backgrounds, picture in picture, full screen |       | ✓             | As before.                                                                                                                                                                                                                                                                                             |

Call history (web and phone) has a **Voice** and a **Video** button on every entry, and Join on a
live call.

The phone app has the same voice screen and controls (mute, speaker, keypad, hold, add, react,
record on the server, switch to video, chat). Recording on the phone itself is not available;
use server recording.

## Call quality and hanging up

### Hanging up a one-to-one call ends it for both people

A call between two people (a direct chat, or any call with only two participants and no
guests) ends for both the moment either person hangs up, like a phone call. Before, the call
only ended when nobody was left, so the other person stayed in an empty call.

- Server rule: `callShouldEnd()` in `packages/contracts/src/call-quality.ts`, used by
  `CallsService.maybeFinish()` on every leave, decline, LiveKit `participant_left` webhook and
  sweep. Both engines (LiveKit and Jitsi) go through it. The ended call is sent to everyone as
  `call:ended`, which closes the call screen on every device.
- The apps don't wait for that event: when the other person of a one-to-one LiveKit call hangs
  up (`DisconnectReason.CLIENT_INITIATED`), the web and phone app close their side at once.
- Closing the browser tab sends "I left" with `fetch(..., { keepalive: true })`, so the other
  person's call ends straight away instead of after the media server notices (about 20 s).
- A dropped phone (no goodbye) ends a one-to-one call once the media server or the sweeper
  sees it gone.
- Group calls and meetings stay open while two or more people are in them. "Add people" turns a
  one-to-one call into a group call. "End for all" still ends any call for everyone.

### Call lifecycle

The API's call record is the truth; both apps follow it. Shared rules are in
`packages/contracts/src/call-lifecycle.ts`.

- **Dialling** shows a screen at once (`call-pending`), and hanging up works before the server has
  answered. A second press while dialling does nothing.
- **Dead calls**: before Call joins a call that is already live in the chat, the server checks someone
  is really in it. If not, it ends that one and rings again.
- **One person, one call**: starting or joining a call takes you out of any other, on every device.
- **Ringing** is counted from `ringForMs`, not from clock times, so a wrong device clock doesn't
  matter. Apps ask `GET /v1/calls/ringing` whenever they (re)connect, so a call that started during a
  reload still rings. Several calls can ring; they are shown one after another.
- **Answering** sends `{ answer: true, device }` to `/join`. Only the first device gets in; others get
  409 with `reason: 'answered_elsewhere'` and stop ringing.
- **Hang-ups and declines** are repeated until the server has them (`sendCallAction`), and are sent
  with `keepalive` so closing the page straight after still hangs up.
- **Ended is final**: a late update or answer never brings an ended call back.
- **Coming back** after a reload or a lost connection keeps the microphone, camera and hold as they
  were. Meanwhile the other person sees "X lost connection. Reconnecting…". Someone who closed their
  tab is out after about 30 to 40 seconds.
- **Media server restart**: `/join` opens the room again, so everyone rejoins the same call.
- **Talking time** counts from the answer (`callConnectedAt`), also in the history.
- **Signing out** hangs up first.
- **Nothing covers the buttons**: tips, the notification prompt and the greeting wait while a call
  screen is up (`useCallScreenOpen`), and toasts move to the top.

Tests: `apps/api/test/calls.test.ts`, `apps/web/e2e/call-lifecycle.spec.ts` (needs LiveKit),
`apps/mobile/src/state/calls.test.ts`.

### HD video

Every camera sends HD by default, and each viewer gets the best size their screen and
connection can take:

| Quality (per device) | Camera       | Max bitrate | Smaller copies sent |
| -------------------- | ------------ | ----------- | ------------------- |
| Auto (HD), default   | 720p 30 fps  | 2.5 Mbps    | 180p, 360p          |
| Full HD (1080p)      | 1080p 30 fps | 4.5 Mbps    | 360p, 720p          |
| HD (720p)            | 720p 30 fps  | 2.5 Mbps    | 360p                |
| Data saver (360p)    | 360p 24 fps  | 0.6 Mbps    | 180p                |

Screen sharing sends up to 1080p at 15 fps (3 Mbps) so text stays readable. Incoming video is
sized in real screen pixels (`adaptiveStream.pixelDensity = 'screen'`), so a Retina or phone
screen gets the HD layer instead of a blurry half-size one. Presets live in
`CALL_VIDEO_PRESETS` (contracts), shared by web (`apps/web/lib/call-quality.ts`) and the phone
(`apps/mobile/src/calls/videoQuality.ts`).

- Web: call settings (gear) → **Quality** tab: pick the quality (applies at once, saved on this
  device) and see live numbers: connection, round trip, what you send (e.g. `720p · 30 fps ·
2.4 Mbps`), what arrives from each person, and a plain-words note when the browser lowers
  your video because the computer is busy or the connection is slow.
- Phone: the quality chip under the call title cycles Auto (HD) → Full HD → HD → Data saver.
- Tiles show an **HD** / **Full HD** chip while that person's video arrives sharp, and **Weak
  connection** when their link is struggling.
- Incoming video calls have a **Preview my camera** corner (web) so you can check how you look
  before answering; the camera stays off until you tap it.
- Guests joining from a meeting link get the same HD settings.
- Jitsi Meet calls: 720p cameras that may go up to 1080p, full resolution for every tile in
  small calls, bitrate ladder up to 4.5 Mbps (`JITSI_HD_CONFIG` in `apps/api/src/calls/jitsi.ts`
  and `deploy/jitsi/custom-config.js`; restart the Jitsi web container after updating).

Each Full HD camera needs about 4.5 Mbps up and the media server's bandwidth to match. The
server's own link is usually the limit when many people send HD at once.

### Reconnecting

Short network blips are handled by the media connection itself (status shows "Reconnecting…").
If the connection is lost for longer (laptop sleep, Wi-Fi to mobile data), the app now rejoins
the same call up to 4 times, a few seconds apart, with a "Connection lost. Reconnecting you…"
banner, instead of silently closing the call screen. If the call ended meanwhile, the screen
closes.

Reloading the page or closing the tab by mistake doesn't end the call either: the page tells
the server it is reloading (`leave` with `reason: unload`), the person shows as reconnecting for
30 seconds, and the reloaded page rejoins the call by itself. A one-to-one call only ends when
someone really hangs up or the 30 seconds pass.

### Server recorder troubleshooting

- "The server recorder could not connect to the call's audio and video": the recorder (LiveKit
  Egress, running Chrome) must reach the call server's media address. `node_ip` must be an
  address the egress container can reach, never `127.0.0.1`.
- The recorder joins the room as a hidden participant (`EG_…`); it is never shown as a person in
  the call or counted for "one-to-one" rules.

### Call screens and open profiles

Profile cards, full profiles and Followers / Following / Connections lists are modal dialogs.
One left open when a call came in (or started) sat hidden under the call screen and held the
page: on the web every click passed through to the hidden profile, so Accept and End did
nothing, and pressing End hit that profile's Connections count and opened the list over the
call. On the phone the profile card (a Modal) stayed above the call screen.

- Web: the full-screen incoming call, the voice/video call screens and the Jitsi screen send
  `sc:call-screen` (`apps/web/lib/call-screen.ts`); `ProfileViewerProvider` closes its card,
  full profile, people list and profile editor. Every call surface (incoming screen and banner,
  missed-call notice, call screens, minimized pill) is `pointer-events-auto`, so it stays
  clickable even if some other dialog is still open (a click there closes that dialog).
- Web: when a call ends or you leave while its screen is showing, you land in that call's chat
  (`useReturnToChatAfterCall`). A minimized call leaves you where you are.
- Phone: the profile card closes when a call starts ringing or you join one
  (`useCloseWhenACallComes` in `ProfilePreviewSheet.tsx`); calling from the card opens the chat
  under the call screen, so ending the call lands in the chat.
- Test: `apps/web/e2e/call-over-profile.spec.ts` (needs a media server; skipped without one).

- A late "joined" or "left" message from the media server never undoes a hang-up; coming back always
  goes through `join`.
- Phone: buttons on the call screen are defined outside `CallScreen`. A component defined inside it is
  replaced on every redraw, and presses in progress are lost.

## Share your screen or play a video

In a video call the **Share** button (monitor icon) opens a menu. One person shares at a time;
everyone else sees the shared picture big, with a label such as "Asha is playing launch.mp4 ·
with sound".

| Option                        | What everyone gets                                         | Where                               |
| ----------------------------- | ---------------------------------------------------------- | ----------------------------------- |
| Share your screen or a window | The screen, plus system sound where the browser offers it  | Web (Chrome, Edge, Firefox, Safari) |
| Share a tab with sound        | A browser tab (YouTube, a web video, slides) and its sound | Web (Chrome, Edge)                  |
| Play a video file             | A video from this computer, picture and soundtrack         | Web (Chrome, Edge, Firefox)         |
| Share screen                  | The phone's screen                                         | Android app                         |

**Play a video file** plays the file on the presenter's computer and sends what plays as the
screen-share tracks (picture at up to 30 fps / 4 Mbps, sound as 128 kbps stereo with echo
cancelling and noise suppression off, so music stays intact). The file never leaves the
device: nothing is uploaded or stored on the server. The presenter gets player controls on the
shared picture: play/pause for everyone, back and forward 10 s, seek, repeat, and a volume
that only changes what the presenter hears. Stop ends it; leaving the call or switching to voice
stops it too. MP4 (H.264/AAC), WebM and MOV that the browser can play are accepted. A file
with no sound track is shared as picture only, with a note saying so.

**Sound with screen sharing** depends on the browser: Chrome and Edge share a tab's sound ("Also
share tab audio") everywhere, and the whole system's sound on Windows and ChromeOS. macOS
browsers can't share system sound, so to show a video with sound on a Mac use "Share a tab with
sound" or "Play a video file". When a share starts without sound SampConnect says so and how to
fix it.

How it works: both kinds use LiveKit's `screen_share` and `screen_share_audio` sources, which the
join token of every video call allows (voice calls still allow only the microphone). The
presenter sets the participant attribute `share` (`CALL_ATTR_SHARE`, JSON `{kind, title, sound}`
from `packages/contracts/src/call-share.ts`) so web and the phone app show the same label.
Code: web `apps/web/lib/call-share.ts` (capture options, `VideoFileShare`),
`apps/web/components/workspace/call-share.tsx` (menu, player controls); phone
`apps/mobile/src/calls/useCallMedia.ts` (`share`, `toggleScreenShare`) and
`apps/mobile/src/app/call/[id].tsx`. External guests on `/join` can share their screen with sound
too.

**Phone app.** Everyone on a phone sees and hears what is shared (shown above the tiles). Android
can share its screen (the `@livekit/react-native-expo-plugin` screen-share foreground service and
the `FOREGROUND_SERVICE_MEDIA_PROJECTION` permission are in `app.json`, so a new build is needed).
iPhone sharing needs a ReplayKit broadcast extension, which the app doesn't ship yet, so the Share
screen button is hidden on iPhone.

**Jitsi Meet calls.** Video calls on Jitsi get Jitsi's own **Share screen** (with tab or system
sound in Chrome and Edge) and **Share video** (More menu: a YouTube link, or a direct video link,
played in sync for everyone) buttons. To play a file from the computer, the call header has
**Play a video**: it opens SampConnect's player page (`/play`) in a new tab; pick the file there,
then press Share screen in the call and choose that tab with "Also share tab audio" on. The
toolbar is set per call (`JITSI_VIDEO_TOOLBAR` in `apps/api/src/calls/jitsi.ts`) and in
`deploy/jitsi/custom-config.js`. Shared-video links from other sites are accepted only for the
hosts in `config.sharedVideoAllowedURLDomains`; add your own file server's host there.

## Call recordings, transcripts and notes

Recording calls as audio, video and text with consent, notes, the Recordings & transcripts tab of Calls and Settings → Call recording: see [call-records.md](call-records.md).

## Voice effects (voice changer)

Everyone can change their own voice during voice and video calls, one-to-one and in groups:
**Voice effects** (the waveform button, **Voice FX** on the voice call screen and on the phone).
The others hear the changed voice straight away; switching effects never reconnects the call
and the video is not touched.

**No AI, no paid service, no library.** Everything is plain digital signal processing on the
speaker's own device: no microphone audio leaves the device except as the call itself, nothing
is recorded or stored to change a voice, and there are no per-minute or licence costs. No
open-source package was added: the web engine uses only the browser's built-in Web Audio API plus
a pitch shifter written for SampConnect, and the phone engine is SampConnect's own C code.

| Piece                                                            | What it does                                                                                                                                                                                                                              |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/contracts/src/voice-effects.ts`                        | The 13 presets (Normal, Deep, High-pitched, Robot, Echo, Radio, Helium, Monster, Chipmunk, Alien, Telephone, Cave, Distorted), the 7 sliders, and `voiceDsp()`, which turns a setting into the engine numbers for web and phone.          |
| `apps/web/lib/voice-changer.ts`                                  | Web/desktop engine: a Web Audio graph (low cut → pitch → depth → presence → high cut → comb → ring modulator → soft clip, then echo and reverb, dry/wet mix, limiter) installed as a LiveKit audio processor on the microphone.           |
| `apps/web/public/voice-effects/pitch-shifter.js`                 | The pitch shifter (AudioWorklet): two crossfading delay-line read heads, about 20 ms of delay.                                                                                                                                            |
| `apps/web/components/workspace/call-voice-effects.tsx`           | The panel: effect cards, ON/OFF switch, Normal voice, two level meters (your mic / others hear), Favourites, Recent, My presets, sliders, Save as my preset, Before/after preview, and the header chip.                                   |
| `apps/mobile/modules/voice-effects`                              | Phone engine: `ios/SampVoiceDsp.c` (the same chain in C, used by both phones), plugged into WebRTC's capture post-processing through `@livekit/react-native` (iOS `LKAudioProcessingManager`, Android `audioProcessingController` + JNI). |
| `apps/mobile/src/calls/VoiceEffectsPanel.tsx`, `voiceEffects.ts` | Phone panel and per-call state.                                                                                                                                                                                                           |

**Who sees what.** While an effect is on, the participant attribute `voicefx` carries its name, so
everyone in the call sees a purple tag with the effect next to that person (web tiles, voice call
avatars, phone tiles). The speaker sees a chip in the call header; clicking it (or the switch, or
Normal voice) goes back to the normal voice instantly. Every call starts with the normal voice.

**Own presets.** Favourites, recently used effects and up to 12 own presets (sliders saved under a
name) are stored on the account: `GET/PUT /v1/me/voice-effects` (only the settings, in
`call_background_prefs.voice`), cached on the device, queued while offline, and synced to the
person's other devices (`meetings:changed` with area `voice_effects`).

**Safety and quality.** The browser's echo cancellation and noise suppression still run on the
microphone first, so no new echo or feedback path is created; echo feedback is capped at 0.6 so it
always dies away, and a limiter ends the chain so no setting gets loud. Muting silences the changed
sound at once (no echo tail after mute). Normal voice takes the processor out of the path, so people
who never use effects are unaffected. Effects run alongside a recording or captions: those receive
what the others hear (the changed voice).

**Before/after preview (web).** Records a 4-second sample from your mic into memory, then plays it
untouched or through the effect. The microphone is paused while it plays so nobody in the call hears
your speakers; the sample is deleted when the panel closes.

**Platform notes (tested).**

- Web and the desktop app (Chrome, Edge, Firefox, Safari; needs https as calls already do):
  covered by `apps/web/e2e/voice-effects.spec.ts`, which runs a real two-person LiveKit call with a
  300 Hz test tone as the microphone and measures the pitch the listener receives (Chipmunk ≈ 600 Hz,
  Deep lower, OFF back to 300 Hz), in a voice call and after switching to video.
- Pitch shifter unit test and speed check: `apps/web/lib/voice-changer.test.ts` (10 s of audio in a
  few milliseconds). Phone DSP: `apps/mobile/modules/voice-effects/tests/test_dsp.c` (gcc), same
  checks; the Android JNI glue was also run against it from Java.
- Phones need a new app build (EAS or Xcode/Android Studio; Android needs the NDK, which both have).
  The native module has not yet been run on a real Android or iPhone. Without the new build the
  panel shows "This version of the app can't change voices yet".
- On the phone there is no level meter and no before/after preview yet.
- Jitsi Meet calls: the microphone is inside Jitsi's own page, so voice effects are available only
  on calls that run on SampConnect's own call server (LiveKit).

## Noise cancellation

Everyone chooses how much background noise is cleaned out of their own microphone in voice and
video calls: **Off**, **Standard** (default) or **Strong**. Set it in **Settings → Calls →
Noise cancellation**, or during a call (the **Noise** button on the voice call screen, the
waveform button in the video call bar, and on the phone in the **Voice & noise** sheet). The
choice is saved to the account (GET/PUT `/v1/me/voice-effects`, field `noise`, synced to every
device and queued offline) and the call in progress follows at once.

| Level    | What runs (all on the speaker's device)                                                               |
| -------- | ----------------------------------------------------------------------------------------------------- |
| Off      | The microphone as it is. Echo cancellation and automatic gain stay on (no feedback). Good for music.  |
| Standard | The device's own noise suppression (browser / phone WebRTC).                                          |
| Strong   | Standard plus SampConnect's own noise reducer, run **before** any voice effect. Adds ~10 ms of delay. |

**No AI, no paid service, no library.** The Strong reducer is classic spectral noise reduction
written for SampConnect: ~10 ms frames (50% overlap, square-root Hann windows), a per-frequency
noise level from the quietest smoothed level of the last 1.5 s (minimum statistics, so a new
noise is learned within ~1.5 s and a silent microphone start is forgotten), and decision-directed
Wiener gains (Ephraim–Malah). Gains never go above 1 (nothing gets louder, so it can't push speech
into clipping) and never below -18 dB (the background is lowered, not gated to dead silence).

- Web/desktop: `public/voice-effects/noise-reducer.js` (AudioWorklet), wired in
  `lib/voice-changer.ts`: microphone → noise reducer → voice effects → what others hear, as one
  LiveKit audio processor. Strong without a voice effect skips the effect chain, so the level is
  untouched. Off ↔ Standard restarts the microphone with the browser's `noiseSuppression`
  switched. If Strong can't start, the call falls back to Standard and says so.
- Phone: the same algorithm in C (`modules/voice-effects/ios/SampNoiseReducer.c`, shared by
  iPhone and Android), run first inside the voice changer's native microphone path (`denoise` in
  the params JSON). Needs a new app build. On phones the system usually keeps its own call
  voice processing on, so Off may still sound like Standard there.
- Jitsi Meet calls: Off sets `config.disableNS`; Standard and Strong keep the browser's noise
  suppression on (Strong counts as Standard there). Applies from the next call joined.
- Guests joining by link always get Standard.

Measured (tests): on a noisy test voice the reducer alone makes pauses 13.8 dB quieter with the
speech level within 0.01 dB and peaks never higher than the input (`lib/noise-reducer.test.ts`;
the C copy gives identical numbers in `tests/test_noise.c`, run with gcc). In a real two-person
LiveKit call (`e2e/noise-cancellation.spec.ts`, fake microphone `NOISY_VOICE_WAV`) the listener
heard the background at -39 dB with Off, -55 dB with Standard and -70 dB with Strong (31 dB
quieter than Off, 15 dB beyond Standard) while the voice stayed within about 1 dB, also with a
voice effect on top.
