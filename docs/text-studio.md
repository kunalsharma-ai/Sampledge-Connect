# Text & Status Studio

The Studio turns a status into a designed, animated card: words in any of 33 fonts, solid,
gradient, neon or metallic colours, boxes, outlines, glows and 3D depth, stickers and shapes,
animated in and out letter by letter, word by word or as a block. It works the same on the web
and the phone, in both work and personal accounts.

Stage 1 (this document): the editor, Status integration, drafts/templates, exports and plan
controls. Stage 2: the same editor in Announcements, Broadcasts and Posts. Stage 3: app-wide
appearance controls per Super Workspace. Ordinary chat stays plain on purpose.

## Where it is

- **Web**: New status → **Studio** tab → Create with Studio (full-screen editor). Viewers see the
  animation in the status viewer.
- **Phone**: New status → **Studio** chip → Create with Studio (`app/network/status/studio.tsx`).
- Both: Templates, Text, Colour, Animate, Background, Stickers, Layers; undo/redo; Save draft,
  Save as template; Export PNG, JPG, animated GIF or video (MP4 where the browser records it,
  otherwise WebM). Canvas shapes: Story 9:16, Square 1:1, Portrait 4:5, Landscape 16:9.

## Design format

`packages/contracts/src/text-studio.ts` holds everything shared:

- `StudioDesignSchema`: aspect, size, duration (2–30 s), background (fill, picture, dim,
  pattern, particles, slow motion) and 1–24 layers (text, emoji sticker, shape). Every colour is
  validated hex; nothing in a design is HTML or CSS, so a design can't inject anything.
- `STUDIO_FONTS` (33, six moods), `STUDIO_COLORS`, `STUDIO_FILL_PRESETS` (35 gradients incl.
  gold, chrome, fire, ice, holographic), `STUDIO_ANIMATIONS` (entrance, continuous, exit; data
  keyframes), `STUDIO_EFFECTS` (16 premium looks: fire, ice, electric, neon sign, gold, chrome,
  rainbow wave, liquid, 3D extrusion, magnetic, smoke, sparkle, confetti, particle trail, retro,
  cinematic), `STUDIO_TEMPLATES` (42 in 19 categories).
- A status carries `design` (text statuses only); its `text` is filled from the design so
  search, notifications and screen readers still get the words.

## Renderer

`packages/text-studio` draws a design on a canvas: layout (straight, curved, vertical), the
keyframe sampler (`timeline.ts`), particles, export (own GIF encoder, MediaRecorder video) and
the editing surface (drag, corner resize, rotate handle, pinch, snapping guides). The phone runs
the same code in a WebView (`STUDIO_RUNTIME_JS`, built with rolldown), so a design looks
identical everywhere. Fonts are our own copies of OFL/Apache fonts in
`apps/web/public/fonts/studio` (see LICENSES.md there), loaded only when a design uses them.
Reduced motion: the viewer and editor show the finished design without movement.

## Plans (console control)

Features in the catalogue (docs/entitlements.md): `creative.studio` (use the Studio),
`creative.fonts` (choice list: which fonts), `creative.animations` (choice list: which
animations and premium effects), `creative.export` (exports, app-enforced). With no rule
everything is on. The server checks a status design's fonts and animations on post and edit
(403 `reason: 'plan'`); the editors show locked items with a lock.

## API

| Method  | Path                                      |                                                  |
| ------- | ----------------------------------------- | ------------------------------------------------ |
| GET     | `/v1/studio/designs?kind=draft\|template` | Your saved designs (max 200)                     |
| POST    | `/v1/studio/designs`                      | Save `{ kind, name, design }`                    |
| PUT     | `/v1/studio/designs/:id`                  | Update kind, name or design                      |
| POST    | `/v1/studio/designs/:id/duplicate`        | Copy as a draft                                  |
| DELETE  | `/v1/studio/designs/:id`                  | Delete                                           |
| GET/PUT | `/v1/studio/prefs`                        | Favourite fonts, recent colours, saved gradients |

Changes emit `studio:changed` `{ scope: 'designs' | 'prefs' }` to your other devices. Personal
accounts can use these routes (network gate). Migration `110-text-studio` adds the indexes.

## Not yet

- Phone: picture backgrounds (web only in stage 1); the phone uses preset backgrounds.
- Exports on the phone use the WebView's recorder; older Android WebViews may not record video
  (GIF always works).
