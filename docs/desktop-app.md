# SampConnect desktop app (Windows, macOS, Linux)

`apps/desktop` is an Electron app that shows the SampConnect web app from your server in its
own window and adds what a browser tab can't do: it keeps running in the system tray, starts
with the computer, shows native notifications with sound while hidden, opens `sampconnect://`
links and has a screen picker for calls.

It is a thin shell. All features, settings and data come from the web app on your server
(one origin, see [deploy.md](deploy.md)), so a server update reaches the desktop app at the
next reload without a new desktop build. You only rebuild the desktop app to change the shell
itself (tray, icons, Electron security fixes).

There is still the lighter option of installing the web app from Chrome or Edge (Settings →
Appearance → App icon → Desktop app, see [appearance.md](appearance.md)). The Electron app is
for people who want SampConnect always running in the tray.

## What it does

| Feature                 | How                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First run               | A local "Connect to SampConnect" page asks for your server address and checks `/api/health/live` before saving it. https is required, except `localhost` and local network addresses (`10.x`, `192.168.x`, `172.16-31.x`, `*.local`) for trying it out.                                                                                                                                                                            |
| Tray icon               | The official logo (the Connect C with its gold spark, from `packages/design-tokens/src/brand.ts`). With unread messages the spark becomes a bigger red dot. Click opens SampConnect (Windows, Linux). Menu: Open, unread count, Mute notifications, Show desktop notifications, Start SampConnect when I sign in, Keep running when the window is closed, Change server, Load latest version, Check for desktop app updates, Quit. |
| Unread badge            | The web app's unread total goes to the macOS dock badge and menu bar title, the Windows taskbar overlay (1-9, 9+) and the Linux launcher count (Unity/KDE). Same number as `useAppBadge` in the browser.                                                                                                                                                                                                                           |
| Run in background       | Closing the window hides it; SampConnect keeps its connection, calls and tones running. Quit from the tray or Cmd/Ctrl+Q. Turn "Keep running when the window is closed" off to quit on close.                                                                                                                                                                                                                                      |
| Start at login          | Off by default; turned on from the tray. Windows and macOS use the system login items, Linux writes `~/.config/autostart/sampconnect.desktop`. A login start opens straight into the tray.                                                                                                                                                                                                                                         |
| One copy only           | A second launch brings the running window forward (and passes on any `sampconnect://` link).                                                                                                                                                                                                                                                                                                                                       |
| Notifications           | When the window is hidden or behind other windows, the web app's own notification logic (Notification studio: kinds, previews, hidden people, quiet times, mute) asks the shell for a native notification. Clicking one opens the chat, call, post or task inside the running app. Incoming calls stay until answered. The web app plays the person's own tone.                                                                    |
| Mute                    | The tray's Mute menu is the same synced mute as the header bell-off button (`mutedUntil`), so every device follows.                                                                                                                                                                                                                                                                                                                |
| Sound while hidden      | Chromium's background throttling is switched off (renderer backgrounding, timer throttling, intensive wake-up throttling) and autoplay is allowed, so ringtones and calls keep playing from the tray. The page still sees itself as hidden, so messages aren't marked read while you're away.                                                                                                                                      |
| `sampconnect://` links  | `sampconnect://app?c=<conversationId>` opens a chat, also `sampconnect://join/m/<token>`, `sampconnect://p/<code>` (Scan Profile card), `sampconnect://n/<handle>`, `sampconnect://c/<slug>`, `sampconnect://book/...`, `sampconnect://play`. The link is mapped onto your server; it can never change the server. `/app` links open without a reload.                                                                             |
| Screen sharing in calls | A picker of screens and windows (macOS 15+ uses the system picker). "Share sound" works on Windows (system audio loopback); macOS and Linux share without computer sound.                                                                                                                                                                                                                                                          |
| Auto-update             | Off by default (see below).                                                                                                                                                                                                                                                                                                                                                                                                        |

Web browser push (service worker) is not used in the desktop app: Electron has no push
service. Notifications come from the running app instead, which is why it stays in the tray.
Settings → Notifications shows "Desktop app" for this.

Opening the window again after closing it to the tray shows the greeting
([occasion-themes.md](occasion-themes.md)); this needs a desktop build from 2026-12-23 or later.

## Security

- The window runs the web app with `contextIsolation`, `sandbox`, no `nodeIntegration`, no
  `<webview>`, `webSecurity` on. The page gets only `window.sampconnectDesktop` (notify, close
  a notification, set the badge, report and receive the mute, open links). See
  `apps/desktop/src/shared/ipc.ts`. The bridge only answers the main frame of the main window
  while it shows your server.
- The server's CSP and other headers are untouched (the desktop app loads the real pages).
- Navigation allow-list: only your server's origin, plus `extraOrigins` from the config (for
  example the Jitsi host). Other http(s), `mailto:` and `tel:` links open in the normal browser;
  every other scheme (`file:`, `javascript:`, custom app schemes) is refused. Pop-ups to your
  server open in a locked-down window without the bridge.
- Permissions (camera, microphone, notifications, screen capture, clipboard write, full
  screen) are granted only to your server's pages and to frames inside them (the server's CSP
  `frame-src` decides which frames can exist). USB, HID and serial are always refused.
- Local settings live in `config.json` in the app's user data folder (`%APPDATA%\SampConnect`,
  `~/Library/Application Support/SampConnect`, `~/.config/SampConnect`), written with mode 0600.
  Sign-in tokens stay where the web app keeps them (the Chromium profile in the same folder).

## Configuration

`config.json` (created on first run), all optional:

```json
{
  "serverUrl": "https://connect.example.com",
  "extraOrigins": ["https://meet.example.com"],
  "launchAtLogin": false,
  "closeToTray": true,
  "showNotifications": true,
  "updates": { "enabled": false, "feedUrl": null }
}
```

- To ship a build that already knows your server (no first-run page), put the same JSON in
  `apps/desktop/build/default-config.json` before packaging (see
  `apps/desktop/default-config.example.json`), or pass `--server-url` to the Docker build
  script (below). Settings people change later still win.
- `--server-url=https://...` on the command line or `SAMPCONNECT_SERVER_URL` in the environment
  override the saved server (handy for testing several servers).

## Build it

Requirements on every OS: Node.js 26 LTS (`.nvmrc`), pnpm 12 (`corepack enable`), git. Run all
commands from the repository root.

```bash
pnpm install
pnpm --filter @sampledge/desktop build        # bundles dist/ (main, preloads, local pages)
```

Run it from source (downloads the Electron binary once; it is skipped during `pnpm install` so
CI stays fast):

```bash
pnpm --filter @sampledge/desktop electron:install
SAMPCONNECT_SERVER_URL=http://localhost:8080 pnpm --filter @sampledge/desktop start
```

Installers are written to `apps/desktop/release/`. Each OS builds its own installers best on
that OS (the CI workflow does exactly this), or use Docker for Windows + Linux (next section).

### Windows and Linux installers with Docker (any machine with Docker)

One script builds the Windows and Linux installers inside the `electronuserland/builder:wine`
image (Wine with 32-bit support, Mono, rpmbuild), so the machine needs only Docker: no Node.js,
Wine or rpmbuild. It works on a Linux server, or on Windows/macOS with Docker Desktop (run it
from Git Bash or WSL on Windows).

```bash
scripts/build-desktop-docker.sh                # Windows + Linux, x64 and arm64
scripts/build-desktop-docker.sh win            # Windows only: NSIS installers + portable .exe
scripts/build-desktop-docker.sh linux          # Linux only: AppImage, .deb, .rpm
scripts/build-desktop-docker.sh all --arch x64 # x64 only (faster)
scripts/build-desktop-docker.sh win --out ~/installers

# Bake your live server into the installers (people never type it, no first-run page):
scripts/build-desktop-docker.sh all --server-url https://connect.yourcompany.com
# ...plus your Jitsi host when you use Jitsi calls (repeat --extra-origin for more):
scripts/build-desktop-docker.sh all --server-url https://connect.yourcompany.com \
  --extra-origin https://meet.yourcompany.com
```

- `--server-url` writes `apps/desktop/build/default-config.json` inside the container only
  (your checkout is not changed) and replaces any such file you made yourself. Give the plain
  address people open in the browser (`https://host` or `https://host:port`, no path).
  Someone who later changes the server in the app's settings keeps their own choice.

- Output goes to `dist/desktop/` at the repository root (or `--out`), owned by your user.
  Nothing is published or uploaded.
- Windows gives `SampConnect-<version>-win-x64.exe`, `-win-arm64.exe`, `-win.exe` (one
  installer for both) and `SampConnect-<version>-portable.exe`. Linux gives the `.AppImage`,
  `.deb` and `.rpm` files listed under Linux below.
- The repository is mounted read-only and copied inside the container, so your own
  `node_modules` is never touched. Node.js (from `.nvmrc`), pnpm, Electron and the packaging
  tools are downloaded once into the Docker volume `sampconnect-desktop-cache`; later runs take
  a few minutes. `docker volume rm sampconnect-desktop-cache` clears it.
- If Docker Hub refuses the pull (rate limit), the script retries from `mirror.gcr.io`.
  `DESKTOP_BUILDER_IMAGE` picks another image, `DESKTOP_DOCKER_ARGS` adds `docker run`
  options (for example `--network host` behind a local proxy). `HTTPS_PROXY`/`NO_PROXY`,
  `NODE_EXTRA_CA_CERTS` and the signing variables `WIN_CSC_LINK`/`WIN_CSC_KEY_PASSWORD` are
  passed in when set (unsigned builds otherwise).
- The image is x86-64; on an Apple Silicon Mac Docker emulates it (slower, still works).
- macOS installers can't be built in Docker; they need a Mac (`dist:mac` below) or the CI
  workflow.

### Windows (10/11, x64 or arm64)

1. Install Node.js 26 LTS from nodejs.org and Git for Windows. Open PowerShell.
2. `corepack enable`
3. `pnpm install`
4. `pnpm --filter @sampledge/desktop dist:win`
5. You get `SampConnect-<version>-win-x64.exe` / `-arm64.exe` (NSIS installer: per-user, lets
   you pick the folder, creates Start menu and desktop shortcuts) and
   `SampConnect-<version>-portable.exe` (runs without installing).

Building Windows installers on Linux or macOS needs Wine with 32-bit support; use the Docker
script above (it has that), a Windows machine or the CI workflow.

### macOS (11 Big Sur or later, Apple Silicon and Intel)

1. Install Xcode Command Line Tools: `xcode-select --install`.
2. Install Node.js 26 LTS (nodejs.org or `brew install node@26`), then `corepack enable`.
3. `pnpm install`
4. `pnpm --filter @sampledge/desktop dist:mac`
5. You get `SampConnect-<version>-mac-universal.dmg` (drag to Applications) and a `.zip` (used
   by auto-update). Universal builds run natively on Apple Silicon and Intel.

An unsigned build opens only with right-click → Open the first time (or
`xattr -cr /Applications/SampConnect.app`). Sign and notarise for real users (below).

### Linux (x64, arm64 AppImage/deb)

1. Install Node.js 26 LTS and `corepack enable`.
2. For `.rpm` you also need rpmbuild: `sudo apt-get install rpm` (Debian/Ubuntu) or
   `sudo dnf install rpm-build` (Fedora).
3. `pnpm install`
4. `pnpm --filter @sampledge/desktop dist:linux`
5. You get `SampConnect-<version>-linux-x86_64.AppImage` (and arm64), `.deb` (Debian, Ubuntu,
   Mint) and `.rpm` (Fedora, RHEL, openSUSE).

Install: `chmod +x SampConnect-*.AppImage && ./SampConnect-*.AppImage`, or
`sudo apt install ./SampConnect-*.deb`, or `sudo dnf install ./SampConnect-*.rpm`. The packages
register `sampconnect://` links and the menu entry.

Tray on Linux: GNOME needs the "AppIndicator and KStatusNotifierItem Support" extension (Ubuntu
ships it); KDE, Cinnamon, XFCE and MATE show it out of the box. Without a tray, closing the
window still keeps SampConnect running; open it again from the app menu (one copy only).

To build one target only: `pnpm --filter @sampledge/desktop exec electron-builder --linux deb --x64 --publish never`.

## Icons

All icons are drawn from the official logo in `@sampledge/design-tokens` (`brand.ts`). They are
committed, so builds don't need to redraw them. After a logo change:

```bash
pnpm --filter @sampledge/design-tokens build
pnpm --filter @sampledge/desktop icons
```

This writes `build/icon.png` (1024 px; electron-builder makes the Windows `.ico` and Linux
icon set from it), `build/icon-mac.png` (1024 px with the macOS margin, made into `.icns`),
`resources/app.png` (window icon), the tray icons in `resources/tray/` (normal, unread, macOS
template images, @2x) and the Windows taskbar badges in `resources/badge/`.

## Code signing and notarisation

Unsigned builds work but warn: Windows SmartScreen shows "Windows protected your PC" until the
app builds reputation, and macOS Gatekeeper blocks a double-click open.

**Windows.** Buy an OV or EV code signing certificate (or use Azure Trusted Signing). With a
`.pfx`: set `WIN_CSC_LINK` (base64 of the file or an https URL) and `WIN_CSC_KEY_PASSWORD`
before `dist:win`. EV certificates on a hardware token need signing on that machine, or a cloud
HSM; see electron-builder's Windows code signing docs. `appId` (`com.sampledge.sampconnect`)
must stay the same across versions so notifications and the taskbar keep working.

**macOS.** Join the Apple Developer Program. Create a "Developer ID Application" certificate,
export it as `.p12`, set `CSC_LINK` (base64 or path) and `CSC_KEY_PASSWORD`. For notarisation set
either `APPLE_API_KEY` + `APPLE_API_KEY_ID` + `APPLE_API_ISSUER` (recommended, App Store Connect
API key) or `APPLE_ID` + `APPLE_APP_SPECIFIC_PASSWORD` + `APPLE_TEAM_ID`. electron-builder signs
with the hardened runtime and `build/entitlements.mac.plist` (JIT, camera, microphone, network)
and notarises when those variables are set; otherwise it skips notarisation.

**Linux.** No signing needed. If you host a `.deb`/`.rpm` repository, sign the repository
metadata with your GPG key there.

## CI workflow

`.github/workflows/desktop.yml` runs on pull requests and pushes to main that touch
`apps/desktop`, the design tokens or the lockfile (or by hand: Actions → Desktop app → Run
workflow). On `ubuntu-latest`, `windows-latest` and `macos-latest` it typechecks, runs the unit
tests and builds the installers, then uploads them as workflow artifacts (kept 14 days). It
never publishes a release (`--publish never`, `publish: null`).

Optional repository secrets turn on signing: `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`,
`MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`,
`APPLE_TEAM_ID`.

## Staying up to date (new features)

Every feature lives in the web app on your server, so the desktop app shows a new feature as
soon as **the server runs the build that has it**. A merged pull request alone changes nothing:
redeploy the server (pull the new images or rebuild, then `docker compose up -d`, see
[deploy.md](deploy.md)). No desktop reinstall is needed for features.

How a running app picks up a server update (apps/web/lib/app-update.ts):

- The page asks `/build-version` (the id of the web build the server runs, never cached) at
  start, every 5 minutes, when the window comes back and when the network returns.
- When the id changes and the window is hidden (in the tray, minimised, another browser tab),
  it reloads by itself on the same screen and chat. While you're looking at it, a card says
  "A new version of SampConnect is ready" with Reload (Later hides it for 30 minutes).
- Never during a call (recordings included), an upload or a download: those hold the update
  until they end.
- The service worker now caches only content-hashed build files cache-first; pictures and
  worklets with fixed names are refreshed in the background, so they can't stay old.
- Tray or View menu → **Load latest version** drops the page caches (HTTP cache, service worker
  and its caches; sign-in, settings and offline messages are kept) and reloads at once. A new
  desktop version does the same once on its first start.

`SAMPCONNECT_BUILD_ID` in the web container's environment overrides the id (otherwise it is
Next.js's `.next/BUILD_ID`, new on every build).

**Updating the desktop app itself** (only for shell changes such as this release's Find on page
and Print): rebuild the installers (`scripts/build-desktop-docker.sh all --server-url
https://your-server`, or `pnpm --filter @sampledge/desktop dist:win|dist:mac|dist:linux`) and
install them over the old version; settings and sign-in are kept. With auto-update on (next
section) installs update themselves.

## Keyboard shortcuts in the desktop app

SampConnect's own shortcuts ([shortcuts.md](shortcuts.md)) work the same as in a browser. The
browser keys they list that a bare Electron window lacks are added by the shell: **Ctrl/Cmd+F**
opens a Find on page bar (Enter next, Shift+Enter previous, Esc closes) and **Ctrl/Cmd+P**
prints.

## Auto-update

The hook is built in (`electron-updater`) but off, because it needs a place you control to
serve new versions:

1. Add a feed to `electron-builder.yml` so builds write update metadata:
   `publish: { provider: generic, url: https://downloads.example.com/sampconnect-desktop/ }`.
2. Build, then upload everything in `release/` (installers, `latest*.yml`, `.blockmap`) to that
   folder yourself. CI does not upload anything.
3. In the app config set `"updates": { "enabled": true, "feedUrl": "https://downloads.example.com/sampconnect-desktop/" }`
   (or ship it in `build/default-config.json`).

The app then checks at start and every 6 hours, downloads in the background and installs when
SampConnect quits. Windows (NSIS), macOS (zip; needs a signed app) and Linux AppImage update
this way; `.deb`/`.rpm` installs update through the package manager. Tray → Check for desktop
app updates checks at once.

## How it was tested

On Linux (Ubuntu, Xvfb) against a real local SampConnect (API + web + `scripts/dev-gateway.mjs`
on `:8080`, MongoDB, Redis), driving Electron directly: first-run page (refuses unreachable and
plain-http internet addresses, saves the server), sign-in, the bridge present and no Node.js in
the page, close to tray (window hidden, page reports hidden), two messages from another member
while hidden → two native notifications and an unread badge, timers and audio running at full
speed while hidden, tray mute → header mute on, `file:` navigation refused, screen picker →
`getDisplayMedia` stream, a second launch with `sampconnect://app?c=<id>` → same window opens
that chat without a reload. Packaged `.AppImage`, `.deb` and `.rpm` built; the `.deb` installed,
registered `sampconnect://` and started signed-out at the server's sign-in page. Unit tests:
`pnpm --filter @sampledge/desktop test` (URL rules, deep links, tray labels).

Docker script (`scripts/build-desktop-docker.sh`, 2026-12-18): `win` built the NSIS x64, arm64
and combined installers and the portable exe (PE32 NSIS archives; the x64 one unpacks to
`SampConnect.exe`, `resources/app.asar`, `default-config.json`); `linux` built the AppImage,
`.deb` and `.rpm`, and that `.deb` installed on Ubuntu with its menu entry.

Not tested here (no machines): running the Windows installer and portable exe on Windows, the macOS dmg, the real
Windows/macOS tray, notification centre, dock/taskbar badges, login items, signing and
notarisation. The CI workflow builds those on real Windows and macOS runners.
