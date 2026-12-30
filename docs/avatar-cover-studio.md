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

**3D avatar** in the Photo tab, or **Make a 3D avatar instead** in the 2D studio, opens the
[3D Avatar Studio](avatar-studio.md) as a window over the profile (`components/avatar/studio-3d-dialog.tsx`), with the
same editor as its own screen. Unsaved work stays on the device. **Photo** in it makes a profile photo or a cover, which
comes back here to be seen and applied. A device without 3D goes to the studio's own screen, which has the drawn avatar.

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
