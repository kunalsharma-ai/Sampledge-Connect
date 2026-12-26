# Trinity Theme Studio

Each person can give the three panels of the app a look of their own: the left panel (side menu),
the middle panel (chats and other lists) and the right panel (the open chat or page). Changing one
never changes the others. It sits on top of the app theme in [appearance.md](appearance.md): without a
panel look, the app is exactly as before.

Open it from the palette button in the header, Settings → Appearance → Themes & combinations, or the
command palette. On the phone: Settings → Appearance → Trinity Theme Studio.

## What people can do

- Pick from 30 themes in five collections and 36 three-panel combinations, or their own, favourite,
  recently used and organization themes.
- Design a panel: one of the starting colours, as designed / light / dark / device, ten backgrounds
  with their own gradient colours and direction, how solid it is, and 24 single colours (HEX, RGB and
  HSL on the web, HEX and swatches on the phone). Colours can be kept for later.
- See it first. Nothing in the app changes until Apply. The web preview shows the full app or one panel,
  as desktop, tablet or phone.
- Apply to all or some panels, in the whole app, one side (Work, Connect, Business), sections with
  the same layout, or one section. The newest choice that covers a section wins for each panel.
- Save, save as new, duplicate, reset a panel or all, cancel, and go back to SampConnect's own look.

It follows the account to every device, live, and works offline.

## How it is built

One engine, used by the web, the installed desktop app and the phone:

| Part                                                        | Where                                                                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Saved shape, places, organization rules, names              | `packages/contracts/src/trinity.ts`                                                         |
| Themes and starting colours                                 | `packages/design-tokens/src/zone-library.ts`                                                |
| `resolveZone`: a style → every colour, checked for contrast | `packages/design-tokens/src/zones.ts`                                                       |
| Web panels                                                  | `packages/ui/src/zone.tsx`, `apps/web/app/zones.css`, `components/workspace/zone-shell.tsx` |
| Web studio                                                  | `apps/web/components/workspace/appearance/trinity/`                                         |
| Phone panels and studio                                     | `apps/mobile/src/ui/zone.tsx`, `src/lib/zones.ts`, `src/app/settings/trinity.tsx`           |
| Saved themes, favourites, organization themes               | `apps/api/src/zone-themes/`                                                                 |

- The choice is `Appearance.trinity`: a list of `{ scope, zones }`. A panel missing from a rule isn't
  set there; `null` is the app's own look.
- On the web a panel's element has `data-zone="nav|list|main"` and re-declares every `--sc-color-*`
  token inline, so everything inside follows without its own rules and nothing leaks out. Menus and
  dialogs opened from a panel take that panel's look.
- On the phone each screen takes the look of the panel it is on a computer: the bottom bar and the
  More menu are the left panel, lists the middle one, an open chat or page the right one
  (`placeOfRoute`). Moving colours stand still there. Calls and sign-in keep their own colours.
- Text, icons, buttons, badges and bubbles are moved until they reach 4.5:1 (3:1 for icons) on the
  hardest part of the background. The studio says which of your colours were moved.
- The right panel's look also draws the chat. A theme picked for one chat stays, and "Keep my theme
  for all chats" brings the others back.
- Moving backgrounds are one slow, stepped layer that stops with reduced motion or effects off.

New screens need nothing. A new list panel on the web goes inside `<ZonePanel zone="list">`, and its
section goes into `THREE_PANEL_MODULES`; a new list screen on the phone goes into `LISTS`.

## Panels by section

| Sections                                                                                                                                      | Panels           |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Messages, Channels, Tasks, Knowledge Hub, Vault, Business Inbox, Client Inbox, Call records, Settings                                         | Menu, list, page |
| Home, Feed, People, Communities, Games, Calls, Calendar & Meetings, Approvals, Analytics, CRM, Broadcasts, Campaigns, Automation and the rest | Menu, page       |

A two-panel section simply has no middle panel; its left and right looks still apply.

## Organization rules

Administration → Panel themes, for Super Admins and Admins with "Set panel theme, chat theme and
greeting card rules" (`themes.manage`):

- turn panel themes on or off;
- let people design their own, only use ready-made themes, or lock everyone to one look;
- limit which collections are offered;
- add organization themes (edits reach everyone who uses them) and choose a default for people who
  haven't picked one.

The server enforces the rules when saving. What someone chose before is kept and comes back if the
rule is lifted. A brand theme the organization enforces also covers the panels.

## API

`GET/PUT /v1/me/zone-themes`, `PUT/DELETE /v1/me/zone-themes/:id`, `PUT /v1/admin/zone-themes`,
`PUT/DELETE /v1/admin/zone-themes/:id`. Live: `zone-themes:changed`, and `tenant:changed` with area
`zone_themes`. No migration: people without a choice see the app as before.

## Tests

`packages/design-tokens/src/zones.test.ts`, `packages/contracts/src/trinity.test.ts`,
`apps/api/test/zone-themes.test.ts`, `apps/web/e2e/trinity-themes.spec.ts` (draws all 66 themes and
measures them), `apps/mobile/src/lib/zones.test.ts`.
