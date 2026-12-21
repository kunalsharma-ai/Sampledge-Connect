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
3. Optional **workspace GIF library**: drop many GIF/WebP/MP4 files at once (each with its own
   title, progress, cancel and retry; shared tags and category). Only GIFs you made or are
   licensed to share. They show first in search and are the fallback when no key is set.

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

## Where real reaction GIFs come from

The people, pets, film/TV and meme reaction GIFs people know from WhatsApp, Instagram, X and
Teams are licensed content. Those apps get them from GIPHY (Instagram, X, Facebook) or, until
June 2026, Tenor (WhatsApp, Teams). SampConnect gets the same catalogues through a **free GIPHY
or KLIPY API key** (KLIPY is the common Tenor replacement). GIFs are never scraped, copied or
generated. With no key, people see the workspace library and a setup card that tells admins
exactly what to do (members are told to ask an admin).

## Categories

30 picker categories in `GIF_PICKER_CATEGORIES` (contracts/src/gifs.ts), matching what people
reach for in messaging apps: Trending, Popular, Funny & Comedy, Laughing & Crying, Love &
Romance, Happy & Excited, Sad & Emotional, Angry & Frustrated, Surprised & Shocked, Greetings &
Wishes, Good Morning & Night, Congratulations, Thank You, Sorry & Apologies, Welcome,
Celebration & Party, Birthday, Festivals & Holidays, Motivation, Work & Office, Business, Thumbs
Up & Approval, Facepalm & Reactions, Memes, Animals & Pets, Food & Lifestyle, Sports, Dancing &
Music, Movies & Pop Culture, Everyday Conversations. Each has a provider search `query` phrased
to find real reaction GIFs and `more` related searches shown as chips inside it (Good Morning &
Night → good night, sweet dreams…). Old ids (`reactions`, `emotions`) stay, hidden, because
library GIFs may be filed under them: never rename an id. Add a category by appending an entry.

- **Category tiles** show the category's top GIF (`GET /v1/gifs/categories`, cached 6 h per
  provider and rating, 4 provider calls at a time, so ~30 calls every 6 hours in total).
- **Popular** (`GET /v1/gifs/popular`) = catalogue/library GIFs your workspace sent most in 30
  days, only when at least two different people sent them (nobody's private choice shows;
  personal uploads never count), then the provider's popular reactions. Cached 30 min.

## Formats and low bandwidth

- Uploads (people and the admin library) may be **GIF, animated WebP or MP4** (up to 30 s,
  plays muted on a loop, like WhatsApp/X "GIFs"). The server checks the first 32 bytes
  (`sniffAnimated`): a still WebP or a renamed picture is refused, and the bytes must match the
  declared type. GIF/WebP sizes come from the header; an MP4's from the sender's player.
- Provider GIFs in chats play from the provider's **MP4** (5-10x lighter) with the still frame as
  poster, falling back to the GIF. Off-screen GIFs pause.
- On a slow or metered connection (data saver, 2G) picker tiles show still frames until you
  point at them; data saver and reduced motion start chat GIFs paused.

## Safety

- Provider rating (G / PG default / PG-13 / R) filters at the source.
- **Blocked words**: a built-in list of explicit terms (unless R) plus the workspace's own
  (`gifPolicy.blockedTerms`, up to 200). Whole words/phrases only. A search containing one
  returns no results (`blocked: true`); GIFs whose title has one are dropped and refused.
- **Report**: anyone can report a GIF from the picker preview or a chat's full-screen view
  (reason + note). Admins see reports grouped per GIF in Administration → GIFs and **Block** or
  **Dismiss**. A blocked GIF disappears from search, favourites, recents and every chat ("GIF
  hidden by your workspace") and can't be sent again; it can be unblocked.

## Test connection

Integrations → GIFs & media → _Test connection_, and Administration → GIFs → _Test connection_,
run a real search for "thank you" and explain the result in plain words: connected with N GIFs
(shown as samples), key refused (check the whole key was copied), rate limited (GIPHY beta keys
= 100 searches/hour; ask for a free production key), or the server can't reach
`api.giphy.com`/`api.klipy.com` (allow outbound HTTPS 443).

## Endpoints

| Route                                                                                                     | Who                                   |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `GET /v1/gifs/config`                                                                                     | everyone (what the GIF button can do) |
| `GET /v1/gifs/search?q=&cursor=`, `/trending`, `/suggestions?q=`, `/library?q=`                           | everyone                              |
| `GET /v1/gifs/media/:sig/:payload[?download=1]`                                                           | public, signed                        |
| `GET /v1/gifs/categories`, `GET /v1/gifs/popular?cursor=`                                                 | everyone                              |
| `POST /v1/gifs/reports`                                                                                   | everyone (30/hour)                    |
| `GET /v1/me/gifs`, `POST /v1/me/gifs/changes`                                                             | everyone (own lists)                  |
| `POST /v1/admin/gifs/test`, `POST /v1/admin/gifs/reports/:gifId/block\|dismiss`                           | `themes.manage`                       |
| `POST /v1/admin/gifs/blocks`, `DELETE /v1/admin/gifs/blocks/:gifId`                                       | `themes.manage`                       |
| `GET/PUT /v1/admin/gifs`                                                                                  | `themes.manage`                       |
| `POST /v1/admin/gifs/library/uploads`, `POST /v1/admin/gifs/library`, `DELETE /v1/admin/gifs/library/:id` | `themes.manage`                       |

Work and personal (Network) accounts both have GIFs.

## Code

- Contracts: `packages/contracts/src/gifs.ts`
- API: `apps/api/src/gifs/` (providers, media signer, service, controller), migrations `130-gifs`,
  `131-gif-safety` (gif_reports, gif_blocks, GIF messages index)
- Web: `components/workspace/gif-picker.tsx`, `gif-message.tsx`, `gifs-admin.tsx`, `lib/gifs.ts`
- Phone: `src/components/Gifs.tsx` (sheet, bubble, full-screen viewer)
- Tests: `apps/api/test/gifs.test.ts`, `apps/api/src/gifs/providers.test.ts`,
  `packages/contracts/src/gifs.test.ts`, `apps/mobile/src/db/work.test.ts`
