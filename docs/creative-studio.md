# Creative Studio

One place in every chat for emoji art, stickers and cards: the emoji button → **3D and animated emoji** on the
web, **+ → Creative Studio** on the phone. It works the same for colleagues and for people outside your
organization, and offline (messages wait in the queue like any other).

| Stage | What                                                                                  | State |
| ----- | ------------------------------------------------------------------------------------- | ----- |
| 1     | Emoji library: 2D, 3D and animated, search, skin tones, recents, favourites, own sets | Built |
| 2     | Animated 3D stickers, own uploads, sticker maker                                      | Built |
| 3     | Bigger greeting library, animated 3D cards, card creator, My templates                | Built |
| 4     | HTML greeting studio                                                                  | Built |
| 5a    | Several people, scheduling, drafts, share links, GIF/video/email, branding            | Built |
| 5b    | Console library: new occasions and designs without a rebuild                          | Built |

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

## Greeting cards

- 106 occasions, each in up to nine styles (luxury, minimalist, traditional Indian, corporate, modern 3D, animated
  celebration, romantic, nature, premium typography): about 790 designs, 250 of them animated 3D cards.
  **Greeting cards** shows them all, **3D cards** the animated ones. Filters: category, occasion, style, Coming up,
  Favourites, and search ("rakhi luxury"). Occasions an admin hid (Administration → Greeting cards) are left out, and
  the server refuses them.
- **Openings**: envelope, gift box, folded card, two doors, or a 3D cake whose candles go out when tapped. The person who
  gets the card opens it themselves, and can play it again.
- **Writer**: To, From, headline, message (warm, formal, playful, poetic), style, opening and music, then send or save.
  Longer words are laid out again so they never overlap.
- **Create a card**: drag, resize and turn text (33 fonts, gold, neon and other effects), 3D and animated emoji, photos
  and logos, decorations, frames and turning 3D objects; colours, patterns or a photo behind; entrances, movement,
  falling petals, fireworks and more; undo and redo. On the phone: drag, pinch and turn on the card itself.
- **My templates** (`creative_items`, kind `card`) follow you to every device: use, edit, copy, delete.

### How a card is made

- A card is checked data, never HTML: `CardDesign` in contracts `card.ts`, 360 × 480 units, one or two pages of
  layers. The message carries the whole design, so it looks the same for everyone and needs no app update.
- `card-art.ts` turns it into markup without any script: movement and 3D are CSS, opening is a checkbox and its label.
  Web draws it in a shadow root; the phone in a web view with JavaScript off. Lists and chats show a still picture and
  play a card only when it is on screen or tapped, so a chat full of cards stays quick.
- The library is lines of data in `card-studio.ts` (one line of colours and art per occasion, one layout per style).
  Condolences only get quiet designs, without music or movement.
- "Reduce motion" on the device stops the movement. Music starts only when someone presses Music.

## HTML cards

- **HTML studio** has ten layouts (letter, banner, business, gold frame, photo, poster, 3D flip, open the gift, night
  lights, garland), each dressed for every occasion: over 1,000 cards. Six are tables with their styles in place, marked
  "good for email".
- **Upload HTML**: a page with its CSS and pictures, or a ZIP of them (20 MB together, 20 pictures). **Write HTML** starts
  from an example. A card's HTML can be up to 60,000 characters.
- Words, pictures and colours can be changed without touching the code; the code tab is there too. `{name}` and `{from}`
  become the names. Save keeps it in My templates (`creative_items`, kind `html`).
- **Download** (Share as a file on the phone) gives a page with full picture addresses for a browser or an email. Mail apps
  leave out movement and studio fonts.

### Safety

1. **Cleaning** (contracts `html-studio.ts`, `cleanHtml`). The HTML is parsed the way browsers do it and only known safe tags,
   attributes and styles are written out again. Scripts, event handlers, forms, frames, SVG, video, links, `@import`,
   `@font-face` and any picture that is not the studio's own are left out, and the person is told what was. The app cleans
   while editing; **the server always cleans again** before it stores or sends.
2. **The frame**. The card is shown in an iframe with an empty `sandbox` on the web, and a web view with JavaScript, storage and
   file access off on the phone. It can't run scripts, open anything, or reach SampConnect.
3. **The policy** inside the page (`default-src 'none'`) allows pictures and fonts from the studio's own folders only.

Uploaded HTML is never put into the app's own page. The attack list is in `html-studio.test.ts`; add to it when something
new turns up. Links are left out on purpose: a card is an easy place to hide a false address.

### Uploaded pictures

PNG, JPEG, WebP and GIF only, checked by their first bytes on the server; SVG is refused. They count towards your
storage. The picture is served at `/v1/creative/media/<signature>/<id>`: the signature is the permission, the link
never changes, and the answer can't run as a page. A message may only point at such links, never at another
website. Deleting a sticker or card frees its picture unless it was sent, so chats keep what they show.

## Sending

**More ways** next to Send opens every way a greeting or HTML card can go; an open card in a chat has **Use this card**
(a copy to change) and **Send to others**.

- **Chats**: up to 50 chats, groups and people at once, each with their own name on the card if you like. As the card that
  opens, or as a picture, GIF or video file. Cards go through the ordinary queue, so they also wait offline.
- **Later**: cards for chats are ordinary scheduled messages (`creative` on the request). They are checked again when they go.
- **Email**: up to 50 addresses at once, 200 a day per person; people with Business CRM can pick clients. Every person gets
  their own card and link, now or later. An HTML card is in the email itself; a designed card shows its front and a button.
  Uses the mail server in Integrations. The app gives each send a `batchId`, so trying again never sends twice.
- **Link**: `/card/<code>`, open to anyone without an account, for a week, a month, a year or until turned off. The code is
  16 random characters; the page is not indexed and shows nothing about the sender but the card. Openings are counted.
- **My templates** has shelves: Saved, Drafts (gone once sent), Sent (use again) and Shared (links and emails, with a switch
  to turn each one off or cancel it).

Links and emails are `creative_links` (migration 164). `CreativeLinksService` sends emails that are due with a sweep that
several servers can run together, and tries a failed one again a few times.

### Pictures and videos

`apps/web/lib/card-export.ts` makes them in the browser, so the server does no drawing. The card is laid out in a hidden frame
that can't run scripts, its clock is stepped, and each step is drawn onto a canvas: PNG, GIF (`@sampledge/text-studio`) or video
with the card's music (MP4 where the browser can, else WebM). The phone asks our own page `/card/maker` for the same files in a
hidden web view (`CardMaker.tsx`); that page has no account and answers only the app around it.

### Company strip

A strip with logo, name, colour and a signature at the foot of a card (`brand`). In an organization the server always fills in the
real name, logo and colour, and only for the people its rule allows (Administration → Greeting cards: everyone, owner and admins, or
nobody; owner and admins at first). So nobody can sign as another company. A personal account sets its own once.

## Adding to the library

Console → Platform configuration → **Creative library** (permission `content.manage`) adds to the studio for everyone, while
everything runs. Drafts are seen only there; publishing reaches every open app at once, on the web and on phones.

- **Occasions**: name, category, months, headlines, messages, five 3D emoji, three colours, movement, 3D object and music. All
  greeting cards, 3D cards and HTML layouts are drawn from that, with a live preview. A built-in occasion can't be replaced.
- **Designs**: a finished card. Make it in the studio of any chat, share it as a link and paste the link. Names and company strip are
  removed, HTML is cleaned again, and pictures are copied so they stay when their maker leaves.
- **Stickers**: the sticker maker, plus a name and a pack (one that exists, or a new name).

Removing something takes it out of the library; cards already sent or saved stay and can still be sent. Organizations' hidden
categories apply to added occasions too. Up to 600 additions, 3 MB published.

Where it lives: `creative_library` in MongoDB (`_id` is `<kind>:<id>`, no migration needed); `GET /v1/creative/library` for the apps
(unchanged answers are a 304), `/v1/platform/creative-library` for the Console. The event `creative:changed` with scope `library`
makes open studios fetch it again; the last list is kept on the device for offline. Contracts `creative-library.ts` holds the
current list, and `card-studio`, `html-templates` and `sticker-library` rebuild their lists from it. A new _kind_ of movement, 3D
object, card style or HTML layout is drawing code and does need a new version.

## How it works

- A studio message is an ordinary message with `metadata.creative` (contracts `creative.ts`, a union by
  `kind`: `emoji`, `sticker`, `card`, `html`). The server writes `content.text`, so search, notifications, the archive and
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
| Card music                        | `scripts/build-card-tunes.py` computes every sound; public-domain melodies and our own  | Ours    |
| 3D pictures and animated pictures | Microsoft Fluent Emoji, through `@lobehub/fluent-emoji-3d` and `fluent-emoji-anim-1..4` | MIT     |

No artwork from WhatsApp, Telegram, Snapchat, X, Apple or Samsung is used.

## Adding new emoji

Unpack newer versions of the packages above into one folder and run
`python3 scripts/build-emoji-library.py <folder>`; it resizes the pictures and rewrites
`emoji-library-data.ts`. The packages are not dependencies of the app.
