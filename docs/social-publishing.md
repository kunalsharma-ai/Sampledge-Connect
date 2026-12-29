# Social Studio (social publishing)

Social → **Social Studio** (web) and Me/More → **Social Studio** (phone), called Publishing until 2026-12-28, let a person connect their
social media accounts and send one post to many of them at once: text, links, photos,
carousels, Reels/Shorts, long videos, stories, live-stream announcements and community posts.
It works in both work and personal accounts.

The company's own accounts use the same engine from Community Hub: see
[Company social media](company-social.md).

## No passwords, ever

SampConnect never asks for or stores a social media password.

- OAuth platforms: the person signs in on the platform's own page and approves the access.
  The platform returns tokens, which the server stores encrypted (AES-256-GCM, the same key as
  integration settings), refreshes before they expire and revokes on Disconnect.
- Telegram uses a **bot token** (a key made for bots). Bluesky uses an **app password** (made for
  apps, revocable, not the account password); SampConnect only keeps the session tokens.
- Webhooks get a signing secret shown once (HMAC-SHA256 header `X-SampConnect-Signature`).
- OAuth uses PKCE where the platform supports it, and a one-time state kept in Redis for 10 min.

## What each platform allows

The registry lives in `packages/contracts/src/social-publishing.ts` (`SOCIAL_PLATFORMS`), and the
Accounts tab shows each platform's support level and notes in plain words. The truth as of
December 2026:

| Platform          | Support                                                          | Connects with            | Formats                               | Accounts                                                         |
| ----------------- | ---------------------------------------------------------------- | ------------------------ | ------------------------------------- | ---------------------------------------------------------------- |
| Instagram         | Direct after the platform approves the app                       | OAuth (Instagram Login)  | Feed post, carousel (10), Reel, story | Business or Creator accounts only                                |
| Facebook          | Direct after app review                                          | OAuth                    | Page post, link, photos, Reel, video  | Pages you manage                                                 |
| X (Twitter)       | Direct                                                           | OAuth 2 + PKCE           | Post, link, up to 4 photos, video     | X accounts (X API is pay-per-use)                                |
| LinkedIn          | Direct after app review                                          | OAuth                    | Update, article share, images, video  | Profile, and Company Pages with the Community Management product |
| YouTube           | Direct after the Google audit (before it, uploads are private)   | OAuth                    | Short, video                          | Channels                                                         |
| TikTok            | Direct after the TikTok audit (before it, private accounts only) | OAuth                    | Video, photo post                     | TikTok accounts                                                  |
| Snapchat          | Partner allowlist only: finish in the app                        | none                     | Story, Spotlight                      | Public Profiles                                                  |
| Pinterest         | Direct after app review                                          | OAuth                    | Pin, carousel, video Pin              | Boards                                                           |
| Threads           | Direct after app review                                          | OAuth                    | Text, link, photo, carousel, video    | Profiles                                                         |
| Reddit            | Direct after API approval                                        | OAuth                    | Text or link post                     | Communities you choose                                           |
| Telegram          | Direct                                                           | Bot token                | Message, photo, album, video          | Channels/groups where the bot is admin                           |
| WhatsApp Channels | No posting API: finish in the app                                | none                     | Updates                               | Channels you own                                                 |
| Discord           | Direct                                                           | OAuth (incoming webhook) | Message with media                    | One channel per connection                                       |
| Tumblr            | Direct                                                           | OAuth                    | Text, link, photo, video              | Every blog                                                       |
| Twitch            | Announcements only (no video upload API)                         | OAuth                    | Stream title + chat announcement      | Your channel                                                     |
| Mastodon          | Direct                                                           | OAuth on any server      | Post, photos, video                   | Any server                                                       |
| Bluesky           | Direct                                                           | App password             | Post, link card, photos               | Accounts                                                         |
| Webhook           | Direct                                                           | URL + signing secret     | Signed JSON with media links          | Zapier, Make, n8n…                                               |

"Finish in the app" targets get a notification and a card with numbered steps, Copy caption,
Download media and **Mark as posted**. Nothing is promised that the platform does not allow.

## Setting up the apps (owner)

Each OAuth platform needs a developer app. Settings → Integrations → **Social publishing** holds
the client ID and secret per platform (stored encrypted, with Test connection), and who may use
it (Integrations → Access: everyone, selected people/groups or admins). Register this redirect
address on every platform (also shown on the Accounts tab):

```
https://<your SampConnect address>/api/v1/social-publishing/oauth/callback
```

Instagram, Threads and TikTok photo posts **download** the media from SampConnect, so the server
needs a public https address (`PUBLIC_WEB_URL`). Everything else uploads directly.

## Composing

- One caption, hashtags, title and link; per-account **Customise** (caption, hashtags, title,
  platform fields such as YouTube privacy, TikTok privacy and disclosure, Pinterest board,
  Reddit community) and **Fit for <platform>** photo crops (web).
- Every target is checked before publishing with the platform's published limits (text length,
  media count, video length, size, aspect ratio, required fields): errors block that target,
  warnings show and can be accepted. The same check runs on web, phone and server.
- **Adapt**: `adaptSocialPost` (contracts) shortens words, trims hashtags and files, fills a needed title and asks
  for a crop, per account, and says what it changed; Undo brings everything back. It never invents words.
- **Where this post fits** (`socialFitTable`): which platforms publish it, which are finished by hand (copy the
  words) and which don't take it, before anybody publishes.
- Previews per platform, multiple brands (accounts are grouped by brand), drafts, scheduling.

## Organising

- **Library** (`social_library`): photos and videos, caption templates and hashtag collections, 500 at most.
- **Calendar**: day, week and month on the web, with posts dragged to another day or hour; a month with the day's posts
  and **Move** on the phone. A draft can be planned for a day and stays a draft.
- **Categories** on posts, search and filter.
- **Approval**: a personal post can wait for up to 5 colleagues or connections. One of them approves it, or asks for
  changes with a note and other words (`social_review`). An edited post waits again.
- **Analytics**: only what the platforms report, day by day, per account, and followers over time. A number a platform
  doesn't give to apps says **Unavailable**, never 0.

## How it runs (low load)

- `social_posts` + one `social_deliveries` row per target. A worker claims due rows with
  `findOneAndUpdate` (at most 2 at once per API instance, 3 s tick, 45 min lease), so several API
  instances share the work without a lock.
- Media is streamed from storage in chunks (X, YouTube, LinkedIn, TikTok, Pinterest uploads), never
  read whole into memory. Videos are not re-encoded.
- Failures that can help to retry are retried after 1, 5 and 15 minutes; then **Retry** in Posts.
  Expired or revoked access marks the account **Reconnect**.
- Metrics (reach, impressions, views, likes, comments, shares, saves) refresh every 30 minutes for recent posts where
  the platform's API offers them, behind a Redis lock.
- Live updates go out as `social:changed` to the person's devices; notifications `social_published`,
  `social_failed`, `social_action` (category Social Studio).

## API

`/v1/social-publishing`: `GET` overview, `POST connect`, `POST connect-direct`,
`PATCH|DELETE accounts/:id`, `GET accounts/:id/options`, `POST accounts/:id/sync`, `GET calendar`, `GET|POST library`,
`PATCH|DELETE library/:id`, `GET reviewers`, `GET reviews`, `POST posts/:id/review`, `POST posts/:id/schedule`, `POST uploads`, `POST check`,
`POST|GET posts`, `GET|PUT|DELETE posts/:id`, `POST posts/:id/cancel|retry|metrics`,
`POST posts/:id/deliveries/:deliveryId/posted`, `GET analytics?days=`.
Entitlements: `social.publishing`, `social.accounts`. Migrations `102-social-publishing`,
`171-social-studio`. Tests: `apps/api/test/social-publishing.test.ts`, `social-studio.test.ts`,
`packages/contracts/src/social-studio.test.ts`.
