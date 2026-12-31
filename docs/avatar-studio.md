# 3D Avatar Studio

"Your Identity. Your Avatar. Your World." 3D Avatar Studio (Avatar Studio until 2026-12-28) lives on the **Social** side
(web Social menu entry `avatar`, phone Me tile and More row). It works in both the
work and the personal/network account.

## How an avatar is stored and drawn

- An avatar is a **recipe**, not an image: `AvatarSpec` in
  `packages/contracts/src/avatar.ts`. Every field is an enum or a `#rrggbb` colour, so a
  recipe can never carry markup or links.
- `renderAvatarSvg(spec, opts)` in `packages/contracts/src/avatar-art.ts` draws it on the
  device as a 512×512 layered SVG (background, body/top, neck, ears, face, marks, eyes,
  brows, nose, mouth, facial hair, hair, headwear, glasses, earrings, neckwear,
  headphones, hands for poses, frame, lighting, nameplate). All art is original.
  Element ids are prefixed per avatar so many avatars can share one page.
- Web shows the SVG as an `<img>` data URL (`apps/web/lib/avatar.tsx`); the phone uses
  `SvgXml` (`apps/mobile/src/lib/avatar.tsx`). A 3D avatar (next section) puts its
  picture in the same SVG; reduced motion turns off the studio's transitions.
- The server stores JSON only: one `avatar_studios` document per person (migration
  `104-avatar-studio`, unique tenantId+userId). Saved looks max 20, versions max 30, so the
  data is a few KB per person and is not counted in storage quotas.

## 3D avatars (2026-12-28)

A realistic, full-body person: body, face, 28 hairstyles, 10 beards, 165 clothes, shoes and
accessories, 20 prints, 29 poses, 24 expressions, 22 places. The assets are CC0; where each one
comes from is in [avatar-3d-assets.md](avatar-3d-assets.md).

- **Data.** `AvatarSpec.body3d` (`packages/contracts/src/avatar3d.ts`), ids, colours and numbers
  only. No migration: without `body3d` the avatar is a drawn one. `withBody3d(spec, b)` also
  updates the drawn fields, so older apps, games and devices without 3D show someone alike.
  Clothes are always complete (`dressed()`), ages are 18 to 80.
- **Nobody loses an avatar.** A drawn avatar opens as an unsaved 3D version
  (`avatar3dFrom2d`) with "Keep the drawn one". Saving goes through the same endpoint and version
  history. An older app that saves without `body3d` keeps the stored one (`keep3d` in the API);
  `body3d: null` takes it off.
- **Engine** (`apps/web/lib/avatar3d/`, three.js). `figure.ts` builds the person from
  `public/avatar3d` (only the pieces worn are loaded), `poses.ts` poses and faces, `live.ts` the
  live stage, `snapshot.ts` pictures for lists, chats and stickers, `stage.ts` places. Pictures
  are drawn on the viewer's device and kept there (Cache Storage `avatar3d-<version>`, emptied at
  sign-out). `AVATAR_3D_VERSION` goes up whenever a file or the drawing changes.
- **Slow devices.** The stage lowers its own resolution and draws only while it is on the screen.
- **Never frozen without a word.** `useReducedMotion` (`lib/use-reduced-motion.ts`) follows Settings → Appearance →
  Animations first, then the device. While it says no, the stage stands still, says why and shows **Play the animation**;
  the small play/pause button is always there. Without WebGL 2 the start page says so (`components/avatar/no-3d.tsx`), with
  what to switch on, **Try 3D again** and the way to the 2D character, which walks without 3D. People see the drawn version.
- **Greetings.** Studio → Greetings, or the avatar button in a chat. `avatarSticker.words` (28
  characters) replaces the caption; the server makes it the text of the message as well, so the
  safety check, search and notifications read it. The stage also saves a photo or a 5 second clip.
- **Calls and VibeLive.** With the camera off, people who have a 3D avatar and show it in lists
  appear as their avatar (`components/avatar/camera-off.tsx`, phone `CameraOffAvatar`). Each viewer
  draws it, so it costs no video. Not in Jitsi calls.
- **The phone** has no 3D engine of its own. The page `/avatar-view` does it in a WebView: out of
  sight for pictures (`AvatarPainter`, `lib/avatarPictures.ts`), in full for the studio
  (`app/avatar/studio.tsx`). The page has no account; the app saves. Offline, or when the page
  can't be reached, the drawn version shows. Stickers there move as a whole, not limb by limb.
- **Making the files:** `scripts/avatar3d/build.py` (shapes, clothes, textures) and
  `scripts/avatar3d/pictures/run.cjs` (thumbnails, places).

### Characters, powers, moves and photos (2026-12-30)

- **Characters** (`HEROES_3D`): 12 of our own, each an ordinary avatar that can be changed. No character of an existing
  series, and no look-alikes of one either: check colours and costume before adding a new one.
- **Powers** (`GEAR_3D`): wings, things on the head, in the hand and around the person. The device shapes them
  (`lib/avatar3d/gear.ts`), so there are no files to download. They hang on bones and follow every pose; the fingers close
  round what is held. `gear` is left out of avatars that wear none, so nothing saved earlier changed.
- **Moves** (`MOVES_3D`, `lib/avatar3d/moves.ts`): 21 whole-body moves that play round and round in the studio wherever
  the whole person is in view (not in close-ups), in the gallery, on profiles and shared pages, and hold still in photos
  and for reduced motion. `movesFor` leaves out those that need wide legs in a saree or gown. Small
  pictures (lists, chats) use the move's plain pose.
- **Photos** (`components/avatar/photo-3d.tsx`): shape, camera angle, distance, place in the picture, pose, background
  (a place, an own picture that stays on the device, blurred, or none) and colour effects. An effect is one colour matrix
  (`lib/avatar3d/effects.ts`): an SVG filter in the preview, the same numbers on the finished picture.

A new character, power or outfit needs its small picture: `node scripts/avatar3d/pictures/run.cjs thumbs <part of its id>`.

## Nameplate and poses

- **Nameplate** (`spec.nameplate`) is the one free-text field. It may hold several words
  ("Kunal Sharma"). `cleanNameplate` in `avatar.ts` turns control characters into spaces,
  collapses runs of whitespace to one space and trims the ends; then the 24-character limit
  (`AVATAR_NAMEPLATE_MAX`) applies. The API validates with the same schema, and the SVG
  renderer XML-escapes the text.
- Why spaces used to vanish: the editor's draft hook skipped any change that made "the same
  avatar" after cleaning, so a space typed at the end ("Kunal ") was dropped before the next
  word. The hook (web `useDraft` in `avatar-studio.tsx`, phone `useDraft` in
  `app/avatar/index.tsx`) now keeps the typed text in the draft but adds no undo step.
- **Poses tab** uses `AVATAR_POSE_GROUPS` (Everyday / Say hello / Cheer, each pose with a
  one-line hint) on both web (`PosePicker`) and phone (`PosePicker`): large cards drawn on
  your own avatar, a check badge, accent outline and soft glow on the chosen pose, a pill
  naming it, and a lift (web hover) or press-down (phone). Only theme colours are used, so it
  follows light, dark and every palette; web hover motion stops under reduced motion. Any
  new pose must be added to a group (a contracts test checks this).

## Profile picture

"Use as profile picture" rasterises the avatar on the device into a PNG (384 px web,
320 px phone) and uploads it through the existing `PUT /v1/me/avatar`, then marks
`PUT /v1/avatar-studio/me/photo {used:true}`. Uploading or removing a normal photo clears
`usedAsPhoto`, so the studio never overwrites a photo chosen later. Changing the avatar
never changes the profile picture without the person pressing the button.

## API (`/v1/avatar-studio`)

| Route                                                                    | What it does                                                                                     |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `GET /me`                                                                | avatar, looks, versions, privacy, usedAsPhoto                                                    |
| `PUT /me`                                                                | save the avatar (adds a version unless unchanged)                                                |
| `DELETE /me`                                                             | reset avatar, looks and history (privacy kept)                                                   |
| `PUT /me/photo`                                                          | mark whether the avatar is the profile picture                                                   |
| `PUT /me/status`                                                         | pick or clear your status avatar `{status, until}` (until within a month)                        |
| `GET /me/export`                                                         | JSON export of everything                                                                        |
| `PUT /privacy`                                                           | visibility, allowUse, invitations, collaborations, mood avatar + audience, syncPhoto, simpleMode |
| `POST /looks`, `PUT/DELETE /looks/:id`, `POST /looks/:id/wear`           | saved looks / wardrobe                                                                           |
| `POST /versions/:id/restore`, `DELETE /versions/:id`, `DELETE /versions` | version history                                                                                  |
| `GET /users/:userId`                                                     | someone's avatar as their privacy allows                                                         |
| `GET /trending`                                                          | trending avatar reaction ids in this workspace (last 7 days)                                     |
| `POST /users/lookup`                                                     | up to 100 people's avatars at once (leaderboards), same privacy rules                            |

Changes emit `avatar:changed {scope:'me'}` to the person's other devices. The route is
allowed in the Network space (server `NetworkGate` and phone `lib/networkSpace.ts`).

## Privacy

- Visibility everyone / connections / nobody. "Connection" = a Network connection (and
  not blocked), or a non-guest member of the same workspace.
- Mood avatar is **off by default**, only ever chosen by the person, never inferred, and
  shown only to the chosen audience.
- Status avatar has its own audience (`statusAudience`, default connections). Following your
  presence badge (`statusFromPresence`) is **off by default**.
- `showInLists` (default on) lets your avatar appear as a small face next to your name in lists.
  It never replaces your profile photo.
- Others can't download or reuse the avatar; `allowUse` is reserved for later shared
  features (Duos, group pictures) which will also ask each person to approve.

## Status avatars and avatars in lists

Ten statuses in contracts `avatar-status.ts`: Available, Busy, In a meeting, Working, On leave,
Away, Do not disturb, Celebrating, Happy, Tired. Each borrows a library reaction's pose and
effect, captioned with the status (sticker id `status:<id>`), so nothing new is drawn or stored.

- You pick one for 1 hour, 4 hours, today, this week or until you change it (Studio → Status,
  web + phone). It lapses by itself (`until`); clearing is always allowed, picking needs the
  `avatar.studio` feature.
- With nothing picked and `statusFromPresence` on, the avatar follows your presence badge
  (`presenceAvatarStatus`: available, busy, in a call → In a meeting, dnd, away/brb → Away). The
  client combines it with the presence it already sees, so people who can't see your badge never
  see it through your avatar.
- `PublicAvatar` carries `status`, `statusFromPresence` and `inLists`; `shownAvatarStatus` picks
  what to draw.
- Where it shows: a "Status avatar" card on profiles (web profile page, phone person screen) and
  `AvatarNameBadge` (a small face beside the name) in group members, Contacts, People lists and
  search, birthdays and the team status board. Photos are never replaced.
- Client lookup cache entries refresh after 5 minutes so status changes reach lists during the day.

## Reaction library (Bitmoji-style, 2026-12-21)

`AVATAR_STICKERS` in `packages/contracts/src/avatar-library.ts` holds 123 reactions, each a
recipe (expression + pose + effect + caption, optional party/festival hat or decorations and
a tilt) drawn with the person's own avatar. Nothing is stored or downloaded per sticker.

- 7 categories (`AVATAR_REACTION_CATEGORIES`): Emotions, Conversation, Hand gestures, Love &
  friendship, Work, Fun, Daily greetings. 12 packs (`AVATAR_STICKER_PACKS`): Everyday, Funny,
  Office Life, Friendship, Love & Care, Celebration, Emotional, Professional, Festival
  Greetings, Weekend Vibes, Motivation, Gaming. A reaction has one category and any packs.
- Art added for it: 12 expressions (crying, shocked, confused, embarrassed, nervous, sleepy,
  bored, frustrated, heart eyes, kiss, eye roll, silly), 21 poses (clap, namaste, facepalm,
  high five, handshake, point, stop, thumbs down, finger heart, blow a kiss, hug, laptop,
  phone, documents, coffee, popcorn, dance, sleep, gamepad, trophy, cake) and 18 effects. They
  are also in the editor's Expressions and Poses tabs.
- Balance: about 40% move (`motion`, played only when motion is on); the rest are still.
  Pickers show still art with a ▶ badge and play them in the Animated tab, to keep grids light.
- Sticker art is drawn a little smaller and fades out at the waist so held props and the
  caption both fit; long captions shrink (`captionSize`).
- Ids never change (messages refer to them). The 16 stage-1 ids are kept. Older apps that
  don't know a new id show the message text (emoji + caption).
- `searchAvatarStickers(q)` matches caption, keywords, category, pack names and emoji; every
  word must start a word; captions starting with the query rank first.

## Chat stickers and the picker

A sticker is an ordinary text message whose `metadata.avatarSticker = {sticker, look}`; the
caption is the text, so notifications, search, offline queueing and live sync work unchanged.
The look is a snapshot, so later avatar changes (or deleting the avatar) never change sent
stickers. A sticker can't be combined with a forward or a greeting card.

- **One picker** (web `StickerDialog`, phone `app/avatar/stickers.tsx`) has two sides:
  Stickers (word-sticker library) and My avatar. The composer has a separate **Avatar** button
  (web `onAvatar` → `data-testid=composer-avatar`, phone `avatar-button` beside GIF) that opens
  the My avatar side; the Stickers button opens the library side. Thread replies (web) and
  quote replies (phone) keep the reply target.
- My avatar side: Recent (with Most used on top), Favourites, Trending, All, Animated, the 7
  categories, the 12 packs, search with recent searches.
- Recents, favourites, use counts (`uses`, busiest 40) and recent searches (8) live in
  `appearance.stickers`, so they sync to every device and queue offline.
- **Trending:** each send bumps `avatar_sticker_stats {day, sticker, n}` (migration
  `132-avatar-reactions`, no sender kept). `GET /v1/avatar-studio/trending` returns the
  workspace's top ids of the last 7 days, topped up from `AVATAR_TRENDING_DEFAULT` (18 max).
- Comments on posts and status replies use the same picker (`AvatarStickerDialog` = avatar
  side only).

## Avatar reactions on messages

A reaction can be an emoji or an avatar reaction, stored with the same key field as
`avatar:<sticker id>` (`avatarReactionKey`, `avatarReactionOf`; only ids from the library are
accepted, so nothing free-form reaches other people). Everything else is the normal reaction
path: add/remove, counts, first reactors, sync to every device, offline queue on the phone,
`GET /v1/messages/:id/reactions`, and the push reads "Reacted 👍 Thumbs up".

- Each person's own avatar performs it, drawn on the viewer's device from
  `POST /v1/avatar-studio/users/lookup` (their privacy decides; hidden or no avatar = the
  reaction's emoji). Nothing about anyone's avatar is stored on the message.
- Chips show up to 3 reactors' avatars (you first). "Who reacted" shows each person's avatar
  doing it, animated when motion is on.
- Web: the reaction bar has a second row with 6 quick avatar reactions
  (`AVATAR_QUICK_REACTIONS`) and More, which opens the avatar picker. Phone: the long-press
  sheet has the same row; + opens `/avatar/stickers?reactTo=<clientId>`.
- Reactions are drawn without caption and framed tighter (`caption: false`). Lookups from many
  chips are batched into one request per tick and hidden people are remembered.
- Older app versions show the raw key in a chip until they update.

## Admin controls

Three features in the plan catalogue (docs/entitlements.md), so SampConnect sets them per plan
or workspace in the Console and the workspace owner shares them with groups and people
(docs/feature-allocation.md). No rule = on.

| Feature                                         | What it controls                                                                                                                                                                                                                                                 | Enforced                                          |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `avatar.studio` Avatar Studio                   | making or changing an avatar (save, looks, versions, profile picture). Reading, privacy, export, reset and delete always work.                                                                                                                                   | server                                            |
| `avatar.stickers` Avatar stickers and reactions | sending avatar stickers in chats, post comments and status replies, and adding avatar reactions. Choice `avatarPacks` narrows it to some of the 12 packs: a reaction is allowed when any of its packs is. Removing a reaction always works. Needs Avatar Studio. | server (`EntitlementsService.checkAvatarSticker`) |
| `avatar.animated` Animated avatars              | whether avatars and stickers move (each person can still turn motion off).                                                                                                                                                                                       | app                                               |

The apps hide what is off: the Avatar button, the avatar side of the picker, the quick avatar
reactions and packs left out; Avatar Studio shows a note when it is off. Avatars are JSON
recipes, so no file uploads or storage limits are involved.

## Delete

Reset (`DELETE /v1/avatar-studio/me`) removes your avatar, looks and history; privacy stays.
With `?stickers=remove` your avatar also leaves the stickers you sent: chat messages lose their
`metadata.avatarSticker` (they keep their words, like "👋 Hi", and every device syncs the change),
and post comments and status replies drop theirs. Chats under a legal hold keep theirs; the
answer says how many were removed and kept (`stickersRemoved`, `stickersKept`). Avatar reactions
need nothing: they draw your current avatar, or the emoji once you have none. Nobody can change
another person's avatar.

## Motion (stage 2)

`renderAvatarSvg(spec, { animate })` adds a small `<style>` with CSS keyframes for one of
`AVATAR_ANIMATIONS` (idle breathe + blink, wave, bounce, nod, shake, jump, dance). The SVG
always includes `@media (prefers-reduced-motion: reduce)` that stops it. Web shows it as an
`<img>`, so the CSS runs isolated from the page. The phone can't run SVG CSS, so `AvatarArt`
moves the whole view with React Native `Animated` and checks the phone's reduce-motion setting.

- Stickers move by kind (`stickerAnimation`): Hi waves, Party/Congrats jump, Yes nods, etc.
- Privacy → Studio → "Play avatar animations" (`privacy.animate`, default on) turns all of it
  off for that person (`useAvatarMotion()` on web and phone).
- Poses & motion in the editor has a motion preview; motion is never saved in the recipe.

## Festival mode (stage 2)

`spec.festival` draws decorations behind and in front of the person (Diwali diyas, Holi
colours, Eid moon, Christmas, New Year, Navratri dandiya, Onam flowers, kites, Indian
tricolour, Lunar New Year, Halloween, Pride). `festivalLook(spec, id)` also sets the matching
scene; face, hair and outfit never change. `upcomingFestivalPacks()` suggests packs that
usually fall this month or next (a hint: lunar festivals move). Festival mode only edits the
draft: nothing changes until the person presses Save.

## Stickers in comments (stage 2)

Post comments (`POST /v1/network/posts/:id/comments`) and status replies
(`POST /v1/network/statuses/:id/comments`) accept `avatarSticker` like chat messages. The
server sets the text to the caption (notifications, search), skips mentions, and refuses
editing a sticker comment.

## Leaderboards (stage 2)

Games hub leaderboards (web podium + list, phone list) show each person's Avatar Studio look
via `POST /users/lookup`, falling back to the profile photo when the avatar is hidden or
missing. The leader's avatar bounces when motion is on.

## Photo and AI avatars

Not active in stage 1. The create screen says honestly that photo-to-avatar needs a
provider configured in Settings → Integrations. When added, it must: ask for explicit
consent and ownership of the photo, never keep the photo after processing unless the
person chooses, offer deletion, and refuse impersonation.

## Stages and progress

1. **Done (stage 1):** editor with 10 categories, starters, surprise me, undo/redo,
   saved looks + presets, version history, profile picture, privacy, mood avatar,
   16 chat stickers, export/reset, simple mode; web + phone.
2. **Done (stage 2):** animated expressions/gestures and stickers (reduced motion respected,
   can be switched off), festival mode (12 packs), stickers in post comments and status
   replies, avatars on games leaderboards.
   Stage 2 was merged into a branch after that branch had shipped, so it first reached main
   with the reaction library below (2026-12-21).
3. **Reaction library (2026-12-21, Kunal's Bitmoji brief):** 123 reactions, categories, packs,
   Avatar button and picker, trending, search. Then avatar reactions on messages (above).
   Then admin controls and delete-from-sent-stickers, then status avatars and avatars in lists
   (above). Plan: /mnt/project-files/avatar-system/progress.md.
   **3D avatars (2026-12-28):** see above.
4. Photo-to-avatar and AI styles via an Integrations provider (consent, deletion).
5. Avatar Connect + Duos (approval), group pictures, challenges with moderated voting.
6. Fashion store (basics always free), achievements, timeline, memory cards.
7. Creator marketplace, personality themes, Living Avatar (cosmetic, can be switched off).

Tests: `packages/contracts/src/avatar.test.ts`, `avatar3d.test.ts`, `avatar-status.test.ts`, `apps/api/test/avatar-studio.test.ts`.
