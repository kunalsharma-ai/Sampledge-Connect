# Jitsi Meet calls (branded as SampConnect)

SampConnect can run calls and meetings on your own **Jitsi Meet** server instead of (or as well
as) LiveKit. Jitsi is open source (Apache-2.0) and fully self-hosted: nothing goes to meet.jit.si,
8x8 or any other outside service. People never see Jitsi's name or logo: the server ships with
SampConnect's logo, name and favicon, and each organization's own logo and colours are applied
inside the call.

## What people see

- **Web**: the call opens inside SampConnect (full screen, like today's call screen). Around Jitsi,
  SampConnect keeps the conversation title, people count, the **lobby** for outside guests
  (Admit/Deny), the conversation **chat**, **Minimize** (the call keeps going while you use the app),
  **Leave** and **End for all**. Jitsi's own hang-up button also leaves.
- **Phones (Expo app)**: the same call in a WebView on the call screen, with Chat, Leave and End for
  all underneath and the lobby above. Needs a dev or store build (react-native-webview).
- **Guests from outside** (invite links, `/join/<token>`): after the host admits them from the lobby,
  they join the Jitsi call on the same page, starting with the microphone and camera they chose.
- Inside the call: the organization's logo top left, its brand colour on buttons, a dark SampConnect
  background, SampConnect's 24 photo backgrounds under "Select background", no Jitsi watermark,
  no "download the app" page, no invite dialogs, no gravatar, analytics or public STUN.

Ringing, missed-call cards, "Video call ended · 12m 03s" cards, live updates on every device and
push for incoming calls work exactly as with LiveKit, because SampConnect still owns the call record.

Not available on Jitsi calls yet: SampConnect recording (LiveKit Egress), SampConnect live captions.
Calls already running keep the engine they started on.

**Voice effects and High noise cancellation** work on Jitsi calls too (the waveform button above the
call): `deploy/jitsi/sampconnect-voice.js` runs our own audio engine inside the Jitsi page and changes
only the sound that is sent. It ships in the `jitsi-web` image, so **rebuild and push that image**
(`docker compose build jitsi-web`; it builds from the repository root) when updating. With an older
image, or another Jitsi server, calls work as before and the panel says the voices aren't available.
Guests have no voice tools, others see no "voice changed" tag, and shared computer sound is never
changed. See [calls.md](calls.md).

**Face filters, looks and SampConnect's backgrounds** work on Jitsi calls the same way (the mask button
above the call): `deploy/jitsi/sampconnect-camera.js` runs our own camera effects inside the Jitsi page.
They are built into the `jitsi-web` image too, so **rebuild and push it** when updating. With an older
image, or another Jitsi server, the panel says that filters aren't available. See
[camera-filters.md](camera-filters.md).

## Set it up

1. Settings are in `environment/jitsi-web.env`, `jitsi-prosody.env`, `jitsi-jicofo.env` and
   `jitsi-jvb.env`, which share the same values. `sh scripts/init-env.sh <PUBLIC_WEB_URL>
<public IP> https://meet.example.com` writes all four with the same fresh secrets
   (`JWT_APP_SECRET`, `JICOFO_AUTH_PASSWORD`, `JVB_AUTH_PASSWORD`), `PUBLIC_URL` (what browsers and
   phones open) and `JVB_ADVERTISE_IPS` (the server's public or LAN IP). On a host without IPv6
   set `ENABLE_IPV6=0` in all four.

2. Turn it on: add `COMPOSE_PROFILES=jitsi` to `.env`, then run `docker compose up -d`. The four
   `jitsi-*` services are in `docker-compose.yml` (and `docker-compose.prod.yml`) under the `jitsi`
   profile, with images `registry.sampledge.com/samp-connect/jitsi-<part>:1.0.0` that have the
   branding baked in. Each has its own network; only the bridge (`jitsi-jvb`) publishes a port,
   UDP 10000 for media, like LiveKit.

3. Give `PUBLIC_URL` its own host name on your TLS edge proxy and point it at
   `http://samp-connect:8000` on the `publicweb` network, with WebSocket upgrade for
   `/xmpp-websocket` and `/colibri-ws/`. For media, **UDP 10000** must reach `jitsi-jvb`
   with the caller's address: `docker-compose.yml` publishes it on that container, so open it in the firewall
   (see "Call media" in [deploy.md](deploy.md)); a UDP proxy stream in between won't work. If you change it,
   set the same number as `JITSI_JVB_PORT` in `.env` and `JVB_PORT` in the four files.
4. In SampConnect: **Integrations → Calls (Jitsi Meet)**: server URL, app ID, app secret, and
   **Use Jitsi Meet for** (every call, or only when LiveKit isn't set up). **Test connection**,
   then **Save**. It applies at once on every device; no restart. Settings are stored encrypted in
   the database (Console Admins can set a default for all organizations, an organization can use
   its own server).

**Calls still on LiveKit?** Settings → Test calls says why, under "Jitsi Meet": the server is
saved but switched off, set to "Only when LiveKit isn't set up", incomplete, or (for personal
SampConnect Network calls) not set on the platform. Personal calls use the platform's settings
(Console → Platform integrations → Calls (Jitsi Meet)), not an organization's.
A new integration now starts with its switch on, so Save uses it straight away.

The public meet.jit.si is refused on purpose: it can't check SampConnect's signed joins (anyone with
the link could join) and can't show your branding.

## How it works

| Piece                                                                | What it does                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deploy/jitsi/`                                                      | Branding baked into the server: SampConnect wordmark as the logo, favicon, page title, `custom-interface_config.js` (app name, no Jitsi watermark or promos) and `custom-config.js` (no welcome or pre-join page, no deep linking, no third-party requests, no peer-to-peer, trimmed toolbar). |
| `docker-compose.yml` (`jitsi-*` services, `jitsi` profile)           | jitsi/web, prosody, jicofo, jvb `stable-10314`, wrapped by `deploy/jitsi/*.Dockerfile`. JWT auth on, guests off, public STUN off.                                                                                                                                                              |
| API `calls/jitsi.ts`                                                 | Signs a join token (HS256 with the app secret, `iss`/`aud` = app ID, `sub` = organization, `room` = call, 4 h). Rooms are `<server>/<organizationId>/<callId>`.                                                                                                                                |
| `GET /v1/calls/jitsi/branding`                                       | Jitsi's `brandingDataUrl`. Jitsi calls it with `?conferenceFqn=<organizationId>/<room>` and gets the organization's logo, colours (`customTheme.palette`), background and SampConnect's photo backgrounds. Public with CORS `*`; it holds only what the sign-in page already shows.            |
| `POST /v1/calls/:callId/presence`, `POST /v1/guest/:token/presence`  | Jitsi doesn't tell SampConnect who is in a room, so apps say "still here" every 20 s. The sweeper marks anyone silent for 60 s as left, and ends the call when nobody is left.                                                                                                                 |
| Web `JitsiCallStage`, guest `GuestJitsiCall`, mobile `JitsiCallView` | Show the signed page, answer Jitsi's postMessage handshake (`readJitsiMessage` in contracts) and leave on `video-conference-left` / `video-ready-to-close`.                                                                                                                                    |

`GET /v1/calls/config` reports `provider: 'jitsi'` (with `recordingEnabled` and `captionsEnabled`
false). Join responses carry `join.engine: 'jitsi'` and `join.url` (the page to open, with the token).

The web app's Content-Security-Policy allows `frame-src https:` and its Permissions-Policy lets
frames ask for the camera and microphone, because the Jitsi address is set in the database, not at
build time. Only frames from https sites can load, and the browser still asks the person.

## Capacity

One 2-core, 4 GB server comfortably carries around 50 to 100 people in calls (Jitsi forwards media,
it doesn't mix it). For more, add videobridges (`jitsi-jvb` replicas on other machines pointed at
the same prosody).
