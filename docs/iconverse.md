# Iconverse Studio: change every icon

Kunal, 2026-12-26: people design their own SampConnect. Every section, tab, button and status icon can be changed on its own, with its own drawing, style, colours, background and movement, or all at once with a theme pack. Works in work and personal accounts, on the web, the desktop app and the phone, and follows the person to every device.

## Where people find it

- **Settings → Iconverse Studio** (web `/app?s=settings-icons`, phone `/settings/icons`).
- **Customize icon**: right-click a section in the menu or a side of the Work | Connect | Business switch; the icon button in Arrange menu. On the phone: hold a tile on Me, or tap the icon in Arrange menu.

Nothing changes until **Apply**. **Preview** shows the choice in the whole app first, with a bar to keep it or go back. **Restore** puts one icon, several or all of them back.

## How it is built

An icon is _drawing × style × background × movement_, so a drawing is stored once and everything else is computed.

| Part                | Where                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Registry (every id) | `packages/contracts/src/iconverse-registry.ts`, small symbols in `iconverse-symbols.ts`                                        |
| Rules and packs     | `packages/contracts/src/iconverse.ts`: `resolveIcon` decides the look of one icon; 28 styles, 18 packs, backgrounds, movements |
| Changes to a choice | `packages/contracts/src/iconverse-edit.ts` (shared by web and phone)                                                           |
| Drawings            | `packages/design-tokens/src/icon-library-data.ts` (Lucide, generated) and `icon-art.ts` (SampConnect's own animated drawings)  |
| Styles and colours  | `packages/design-tokens/src/icon-draw.ts` (`drawIcon`, `iconPalette`), pure functions for SVG on both                          |
| Web                 | `lib/iconverse.ts` (store), `lib/iconverse-symbols.ts`, `components/iconverse/*`, `app/iconverse.css`                          |
| Phone               | `state/icons.ts`, `ui/IconView.tsx`, `ui/Symbols.tsx`, `app/settings/icons.tsx`, `components/icons/*`                          |
| Server              | `apps/api/src/icons/*`, migration `156-iconverse`                                                                              |

Ids: `side.*` (the switch), `nav.*` (sections, tabs, settings pages), `action.*`, `status.*`, `symbol.*`.

**Which look wins:** the person's own icon, then their pack for that side, their pack for the whole app, the workspace's icons, and last SampConnect's own drawing. An icon nobody changed is drawn by the old component, untouched. Packs reach section icons only; small symbols change when picked one by one.

**Adding a section or a symbol:** add a row to the registry. `apps/web/lib/iconverse.test.ts` fails and names it when one is missing. Run `scripts/generate-icon-library.mjs` if its drawing isn't in the library yet.

**Small symbols on the web** (the search glass, the pin...) are changed by a generated style sheet, so the hundreds of places that draw them needed no change. **On the phone** `metro.config.js` points `Ionicons` from `@expo/vector-icons` at `ui/Symbols.tsx`, which draws the changed ones. Import `@expo/vector-icons/Ionicons` where the original must stay.

## Matching the theme

"Automatically match icons with selected theme" is `appearance.icons.match`:

- `off`: icon colours stay as they are when the theme changes.
- `theme`: icons take the theme's colours; icons somebody coloured keep theirs.
- `all`: every icon follows. Only set after the question "Some icons have colours you chose", and the person's colours are kept for later.

Matched icons use CSS variables (`--sc-zone-icon`, `--sc-color-accent`), so they also follow Trinity Theme Studio.

## Movement and speed

Icons move only while they are on screen (one IntersectionObserver), small symbols only when pointed at or chosen, and nothing moves with reduced motion. The library loads when the studio opens or an icon from it is used. React Native can't run CSS animation inside an SVG: on the phone the whole icon moves (Reanimated), and only on the open tab.

## Uploads

SVG, up to 32 KB. The file itself is never stored or shown: `readSvgIcon` (contracts) reads the shapes and keeps only a list of plain coordinates, on the server as well as in the browser. Scripts, handlers, links, pictures, style sheets, document types and embedded content are refused. White drawn over a colour becomes a detail, so it stays visible in one-colour styles. Files are chosen on the web; uploaded icons can be used on the phone too.

## Saving and rules

- The choice is `appearance.icons`, so it uses the one appearance sync (`/v1/me/appearance`): offline first, live on every device.
- Collections and uploads: `GET /v1/me/icons`, `PUT|DELETE /v1/me/icons/collections/:id`, `POST /v1/me/icons/uploads`, `DELETE /v1/me/icons/uploads/:id`. Limits: 40 collections and 60 uploads a person, 100 shared a workspace.
- **Workspace rules** (tab in the studio, for Super admins and Admins with the right to manage appearance): who may choose icons and upload (everyone, admins, nobody), the styles and packs offered, movement on or off, and the workspace's own icons. `PUT /v1/admin/icons/policy`, `PUT /v1/admin/icons/defaults`, both in the audit log. The server checks the rules whenever icons change.
- The Console can switch the feature off for a client (`personalisation.icon_studio`).

## Licences

Free to use commercially, nothing paid.

- **Animated drawings** in `icon-art.ts` were drawn for SampConnect.
- **Lucide** (the library), with parts from Feather. The full licence:

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
