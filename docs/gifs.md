# GIFs in chats

Search, preview and send animated GIFs in every conversation (direct messages, groups, channels,
threads, work and personal accounts), on the web and the phone. A GIF is a native chat message
(`metadata.gif`), not a file attachment: it plays in place, can be replied to, forwarded (the
animation is kept), reacted to, deleted, opened full screen, favourited, copied as a link and
downloaded.

## Setup (workspace owner)

1. **Settings → Integrations → GIFs & media**: add a **GIPHY** or **KLIPY** API key and press
   _Test connection_. Keys are stored encrypted in the database (never in env, never sent to
   apps). A platform-wide key can be set in the console; a workspace key wins.
   - GIPHY: create an app at developers.giphy.com (free beta key, production key on request).
   - KLIPY: free key from partner.klipy.com (no paid plan needed).
   - **Tenor is not offered**: Google shut down the Tenor API on 30 June 2026.
2. **Settings → Administration → GIFs**: switch GIFs on/off, pick the provider (_Automatic_
   uses GIPHY, then KLIPY, then only the workspace library), the content rating (G, PG default,
   PG-13, R), whether people may upload their own GIFs and the largest upload (default 10 MB,
   max 25 MB).
3. Optional **workspace GIF library**: upload your own GIFs (title, tags, category). They show
   first in search and are the fallback when no provider key is set.

The plan feature `messaging.gifs` (Console → plans) can also switch GIFs off.

## How it works

- **Search** (`GET /v1/gifs/search|trending|suggestions|library`) runs on the server. Results
  are cached in Redis (15 min search, 10 min trending) with in-flight de-duplication and a
  per-person rate limit (90/min), so the provider sees few calls and the server stays light.
- **Privacy proxy**: GIF pictures load through `GET /v1/gifs/media/<sig>/<payload>` (HMAC-signed,
  provider media hosts only, streamed with no buffering, 20 MB cap, cached a week). Devices
  never contact GIPHY/KLIPY, so the provider can't see people's IPs, and the web CSP keeps
  `img-src 'self'`. Searches send only an anonymous per-person id.
- **Sending**: provider GIFs carry their signed links (forged links are refused). Library GIFs
  and earlier uploads are copied into the conversation as attachments (`copyOf`, no extra
  storage). New uploads go through the normal upload pipeline and must be real GIFs: the
  server reads the file's first bytes (`GIF87a`/`GIF89a`) and its size from the header; a
  renamed PNG is refused. Files are kept byte-for-byte, so the animation is never flattened.
  Uploads count towards storage quotas like any file.
- **Favourites, recents and searches** (`GET /v1/me/gifs`, `POST /v1/me/gifs/changes`) sync to
  every device live (`gifs:changed`); apps apply changes at once and queue them offline (web
  outbox in IndexedDB, phone action queue `gifs.change`).
- **Playback**: GIFs pause when off screen (web), start paused with reduced motion or data
  saver, and have a pause/play button; provider GIFs show their still frame when paused.

## Categories

14 categories in `GIF_CATEGORIES` (contracts/src/gifs.ts): Trending, Reactions, Funny, Emotions,
Greetings, Celebration, Work & Office, Love & Friendship, Sports, Entertainment, Animals, Memes,
Motivation, Seasonal Events. Add more by
appending to the list (id, label, emoji, search query, two gradient colours).

## Endpoints

| Route                                                                                                     | Who                                   |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `GET /v1/gifs/config`                                                                                     | everyone (what the GIF button can do) |
| `GET /v1/gifs/search?q=&cursor=`, `/trending`, `/suggestions?q=`, `/library?q=`                           | everyone                              |
| `GET /v1/gifs/media/:sig/:payload[?download=1]`                                                           | public, signed                        |
| `GET /v1/me/gifs`, `POST /v1/me/gifs/changes`                                                             | everyone (own lists)                  |
| `GET/PUT /v1/admin/gifs`                                                                                  | `themes.manage`                       |
| `POST /v1/admin/gifs/library/uploads`, `POST /v1/admin/gifs/library`, `DELETE /v1/admin/gifs/library/:id` | `themes.manage`                       |

Work and personal (Network) accounts both have GIFs.

## Code

- Contracts: `packages/contracts/src/gifs.ts`
- API: `apps/api/src/gifs/` (providers, media signer, service, controller), migration `130-gifs`
- Web: `components/workspace/gif-picker.tsx`, `gif-message.tsx`, `gifs-admin.tsx`, `lib/gifs.ts`
- Phone: `src/components/Gifs.tsx` (sheet, bubble, full-screen viewer)
- Tests: `apps/api/test/gifs.test.ts`, `apps/api/src/gifs/providers.test.ts`,
  `packages/contracts/src/gifs.test.ts`, `apps/mobile/src/db/work.test.ts`
