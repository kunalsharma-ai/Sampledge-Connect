# Avatar Studio

"Your Identity. Your Avatar. Your World." Avatar Studio lives on the **Social** side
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
  `SvgXml` (`apps/mobile/src/lib/avatar.tsx`). The 2D SVG is the only renderer, so there is
  nothing to fall back from; reduced motion turns off the studio's transitions.
- The server stores JSON only: one `avatar_studios` document per person (migration
  `104-avatar-studio`, unique tenantId+userId). Saved looks max 20, versions max 30, so the
  data is a few KB per person and is not counted in storage quotas.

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
| `GET /me/export`                                                         | JSON export of everything                                                                        |
| `PUT /privacy`                                                           | visibility, allowUse, invitations, collaborations, mood avatar + audience, syncPhoto, simpleMode |
| `POST /looks`, `PUT/DELETE /looks/:id`, `POST /looks/:id/wear`           | saved looks / wardrobe                                                                           |
| `POST /versions/:id/restore`, `DELETE /versions/:id`, `DELETE /versions` | version history                                                                                  |
| `GET /users/:userId`                                                     | someone's avatar as their privacy allows                                                         |
| `POST /users/lookup`                                                     | up to 100 people's avatars at once (leaderboards), same privacy rules                            |

Changes emit `avatar:changed {scope:'me'}` to the person's other devices. The route is
allowed in the Network space (server `NetworkGate` and phone `lib/networkSpace.ts`).

## Privacy

- Visibility everyone / connections / nobody. "Connection" = a Network connection (and
  not blocked), or a non-guest member of the same workspace.
- Mood avatar is **off by default**, only ever chosen by the person, never inferred, and
  shown only to the chosen audience.
- Others can't download or reuse the avatar; `allowUse` is reserved for later shared
  features (Duos, group pictures) which will also ask each person to approve.

## Chat stickers

16 stickers (`AVATAR_STICKERS`) drawn with the sender's own avatar. A sticker is an
ordinary text message whose `metadata.avatarSticker = {sticker, look}`; the caption is the
text, so notifications, search, offline queueing and live sync work unchanged. A sticker
can't be combined with a forward or a greeting card.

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
3. Photo-to-avatar and AI styles via an Integrations provider (consent, deletion).
4. Avatar Connect + Duos (approval), group pictures, challenges with moderated voting.
5. Fashion store (basics always free), achievements, timeline, memory cards.
6. Creator marketplace, personality themes, Living Avatar (cosmetic, can be switched off).

Tests: `packages/contracts/src/avatar.test.ts`, `apps/api/test/avatar-studio.test.ts`.
