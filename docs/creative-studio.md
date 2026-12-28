# Creative Studio

One place in every chat for emoji art, stickers and cards: the emoji button → **3D and animated emoji** on the
web, **+ → Creative Studio** on the phone. It works the same for colleagues and for people outside your
organization, and offline (messages wait in the queue like any other).

| Stage | What                                                                                  | State   |
| ----- | ------------------------------------------------------------------------------------- | ------- |
| 1     | Emoji library: 2D, 3D and animated, search, skin tones, recents, favourites, own sets | Built   |
| 2     | Animated 3D stickers, own uploads, sticker maker                                      | Built   |
| 3     | Bigger greeting library, animated 3D cards, card creator, My templates                | Planned |
| 4     | HTML greeting studio                                                                  | Planned |
| 5     | Several people, scheduling, share links, GIF/video/email, branding, Console library   | Planned |

## Emoji library

- 19 categories, search by name, keyword and category (also everyday words such as "chai" or "Diwali").
- **Emojis** are ordinary Unicode characters drawn by the device. **3D emojis** are pictures of 3D models.
  **Animated** lists only emoji that have a real animation; a still picture is never offered there.
- About 1,870 emoji have a 3D picture and 733 are animated. With skin tones that is 3,371 3D pictures.
  Country flags have no animation, and a few of the newest emoji have no picture yet, so they appear only
  under Emojis.
- Up to 12 emoji in one message, with words underneath and a movement (bounce, float, spin, pulse, wiggle).
  Tapping one in the chat throws a few copies up. "Reduce motion" on the device keeps the movements still.
- Right-click or press and hold an emoji for skin tones, Favourites and your own collections.

## Stickers

- 354 stickers in 20 packs (funny, love, birthday, friendship, at work, thank you, good morning and night,
  motivation, reactions, cartoon characters, animals, Hinglish, Indian and world festivals, care and more). One tap
  sends. The stickers button in the message box opens this tab; plans without the studio keep the older picker.
- Every sticker is a recipe, not a picture file: 3D art, up to three small emoji around it, words, lettering,
  colour, what is behind it, and one of 13 movements. The message carries the whole recipe, so people see new
  stickers without updating their app. Packs are lines of text in contracts `sticker-library.ts`.
- `sticker-art.ts` turns a recipe into two small SVG drawings used by web and phone alike.
- **Make a sticker**: from a photo, a GIF (up to 5 MB) or a 3D emoji. Photos are resized to 512 pixels on the
  device, which also removes place and camera details. "Remove plain background" clears a one-colour background; it
  is on the web only and is not a cut-out of people from busy photos.
- Favourites, recents and **My stickers** (up to 200, `creative_items`, migration 163) follow you to every device.
  Your own stickers can be sent offline; making or deleting one needs a connection.

### Uploaded pictures

PNG, JPEG, WebP and GIF only, checked by their first bytes on the server; SVG is refused. They count towards your
storage. The picture is served at `/v1/creative/media/<signature>/<id>`: the signature is the permission, the link
never changes, and the answer can't run as a page. A message may only point at such links, never at another
website. Deleting a sticker frees its picture unless it was sent, so chats keep what they show.

## How it works

- A studio message is an ordinary message with `metadata.creative` (contracts `creative.ts`, a union by
  `kind`; stage 1 has `emoji`). The server writes `content.text`, so search, notifications, the archive and
  older apps always show a plain version. It is sent on its own, can't be edited, and keeps its art when
  forwarded.
- Recents, favourites, collections and skin tone are part of the synced appearance (`appearance.creative`).
- `@sampledge/contracts/emoji-library` is a separate entry, loaded only when a picker opens.
- Pictures are static files on the web address, `/creative/emoji/{3d|anim}/<code points>.webp`, cached for a
  year. The web app's service worker keeps the last 600 for offline use; the phone uses expo-image's disk cache.
- Plan feature: `messaging.creative`. Off = the server refuses to send; received messages still show.

## Sources and licences

| What                              | Source                                                                                  | Licence |
| --------------------------------- | --------------------------------------------------------------------------------------- | ------- |
| Emoji list, names, keywords       | `emojibase-data`                                                                        | MIT     |
| 3D pictures and animated pictures | Microsoft Fluent Emoji, through `@lobehub/fluent-emoji-3d` and `fluent-emoji-anim-1..4` | MIT     |

No artwork from WhatsApp, Telegram, Snapchat, X, Apple or Samsung is used.

## Adding new emoji

Unpack newer versions of the packages above into one folder and run
`python3 scripts/build-emoji-library.py <folder>`; it resizes the pictures and rewrites
`emoji-library-data.ts`. The packages are not dependencies of the app.
