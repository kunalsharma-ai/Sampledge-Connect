# Avatar & Cover Studio

Click your photo or your cover on your profile, choose, see it, press **Apply**. The same window opens in the full app
and for members of the panels: on the profile page, in the profile sheet and from Edit profile → Photos. It
loads only when somebody opens it (`apps/web/components/look/look-studio.tsx`).

## What is in it

- **Photo**: more than 300 designs on shelves (anime style, 3D, cartoon, emoji art, gaming, artistic, animated),
  your initials, your own picture with cropping, and a way into the [3D Avatar Studio](avatar-studio.md). Search, mood
  and colour filters, favourites and recent. Colour, ten frames, and a movement.
- **Cover**: 65 designs, or your own picture with [moving and zooming](profiles.md). Drawn covers take any of the ten
  colours; every design takes up to 40 characters of text.
- **Themes**: ten sets of cover, colour, frame and movement that go together. Your picture stays the one you chose.
- **Wardrobe**: what you used before. The last 20 photos and 6 covers are kept, pinned ones longest. Only their owner
  can load them.

Nothing is sent before Apply. If saving fails, the window stays open with your choice.

## How it works

- `packages/contracts/src/profile-look.ts` has the ids, limits and themes; `apps/web/lib/look` draws. The browser makes a
  normal picture (512 px photo under 160 KB, 1500×500 cover under 900 KB) and sends it to `PUT /v1/me/avatar` or
  `PUT /v1/me/banner/image` with a `look` that says what was chosen. The frame is part of the picture, so it shows in
  chats, lists and the phone app without any change there.
- `apps/api/src/directory/look.service.ts` keeps the picture that is replaced. `GET /v1/me/look` answers with the
  wardrobe, favourites and recent designs; see `look.controller.ts` for the rest. **Remove** photo or cover still deletes
  it for good. Pictures from the 3D Avatar Studio aren't kept twice: that studio has its own list.
- A frame on an uploaded photo is drawn into it. To change it later, upload the photo again.

### Movement

Float, breathe and glow are CSS on the photo of a profile page (`sc-look-*` in `globals.css`). Chats and lists show it
still, and nobody who asked their device for less motion sees it move.

## Characters

**2D character** in the Photo tab, or **2D character** in the Avatar Studio, opens the 2D character studio
(`components/look/character-studio.tsx`): a whole body from head to toe, separate from the [3D Avatar Studio](avatar-studio.md).

- Start from one of 14 ready characters, a surprise, or one you saved. Then change skin, face, eyes, mood, 36 hairstyles
  with one or two colours, facial hair, body, clothes, shoes, accessories, 28 poses and the scene. 18 whole outfits.
- Undo, redo, start again. While you work the character is kept on the device, so closing the window loses nothing.
- **Save** keeps up to 30 characters in your account, each with its own name; **Save as new** leaves the first one as it was.
- **Use it** makes a photo (face, half or whole body) or a cover and opens the Avatar & Cover Studio with it, where you
  add a frame and press Apply. Or download a PNG, with or without the background.

A character is saved as the list of its parts (`packages/contracts/src/character.ts`), not as a picture: `GET POST
/v1/me/characters`, `PATCH DELETE /v1/me/characters/:id`, only ever your own. The browser draws it: `lib/look/anime.ts` the head,
`lib/look/body.ts` the body along a skeleton of joints, so every garment fits every pose. A new part is an id in the
contract and its drawing; ids that people have saved stay. Colours are checked to be plain `#rrggbb`, because they are
written into the drawing.

## 3D avatar in the same window

**Walking.** The Walk button beside the preview makes any character walk, and the pose Walking walks by itself (not with
reduced motion). `gait` in `lib/look/body.ts` gives the joints for one moment of a round of two steps; `WalkingFigure`
paints 20 of them once and plays them on a plain canvas, so it needs no 3D. A saved walk is only the pose `walk`.

**3D avatar** in the Photo tab, or **Make a 3D avatar instead** in the 2D studio, opens the
[3D Avatar Studio](avatar-studio.md) as a window over the profile (`components/avatar/studio-3d-dialog.tsx`), with the
same editor as its own screen. Unsaved work stays on the device. **Photo** in it makes a profile photo or a cover, which
comes back here to be seen and applied. A device without 3D goes to the studio's own screen, which has the drawn avatar.

## Showing your avatars

**Share** in the 2D and 3D studios opens one window for a finished avatar. Nobody else sees an
avatar before its owner switches something on there.

- **On my profile**: the _Avatars_ part of the profile (up to 8), for whoever may see your avatar
  (Avatar Studio → Privacy).
- **In the gallery**: every member of the Network finds it under **Gallery** in this studio and in
  the Avatar Studio, and can like it. People who blocked each other don't meet there. A company's
  own workspace has no gallery, only **Mine**.
- **Anyone with the link**: `/avatar/<code>` shows the avatar, its name and, if you leave that on,
  your first name. Nothing else about you, and no search engine lists it. Closing the link and
  opening it again gives a new address.
- **Others can use it**: they start their own copy from it. Yours never changes.
- **Greeting sound**: one of the built-in tones. It plays only when somebody taps the speaker,
  never by itself, and the public page has none. Notification sounds, with your own audio, are in
  Settings → Notifications.
- **It moves**: an avatar saved with a move, or in the walking pose, moves by itself once it is in view, for people whose
  settings allow motion. Play on any other one makes it walk. Three move at once, one on phones and small computers
  (`lib/live-slots.ts`); what was tapped goes first. Without 3D the drawn version stands in.
- **Send it**: the link in your chats, or in another app.
- **Save a picture**: PNG, JPG or WebP; as a card with the name, only the avatar, or without a
  background. An **avatar file** (`.avatar.json`) opens again under Gallery → Mine. Other 3D files
  can't be opened.

An avatar is stored and sent as the list of its parts, never as a picture, so only our own artwork
can appear. The words on it are its name, which the text safety check reads like every other text;
the nameplate of a 3D avatar is left out. Members can report an avatar. In the SampConnect Console
**Remove content** takes it out of the gallery and off the profile and closes its link, for good;
the owner still has it and sees why.

API: `/v1/shown-avatars` (yours), `/gallery`, `/of/:userId`, `/:id/like`, and the public
`GET /v1/avatar-share/:code`. Up to 24 per person. They go when the account goes.

## Safety

An uploaded photo or cover goes through `MediaScreener` first: words in the picture, and copies of pictures that were
blocked before. It does not understand what a picture shows; reports and moderation cover the rest.

## Artwork and licences

Only our own drawings and freely licensed art, listed with sources in
[`apps/web/public/look/CREDITS.md`](../apps/web/public/look/CREDITS.md). No characters or logos of existing series. New
artwork needs its licence there before it goes into `catalogue.ts`.

## Not in the phone app

The phone app shows the chosen photo, frame and cover. Choosing them there means opening SampConnect in the browser.

## Checks

`apps/web/lib/look/*.test.ts`, `apps/api/test/characters.test.ts`, `apps/api/test/profile-look.test.ts` and `apps/web/e2e/look-studio.spec.ts` (full app;
panel members with `PANEL_NETWORK_KEY`, as in `connect.spec.ts`).
