# Section looks

Every section of SampConnect has its own identity (colours, 3D icon tile, ambient motif and
motion) on top of one shared design system (type scale, spacing, radius, buttons, motion
timing from `packages/design-tokens/src/scales.ts`). Work uses deeper, professional tones;
Network uses warmer, brighter social tones for the same sections.

## Where things live

| Piece                                          | Web                                                                                          | Phone                                                |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Identities (palettes per space, motion, scene) | `packages/design-tokens/src/section-identity.ts`                                             | same                                                 |
| Colours on the current theme                   | `useSectionStyle` / `useSectionStyles` in `apps/web/components/section/section-identity.tsx` | `useSectionLook` in `apps/mobile/src/ui/section.tsx` |
| 3D icon tile                                   | `SectionIcon` (CSS, `.sc-icon3d` in `apps/web/app/sections.css`)                             | `GradientIcon` with `sectionKey`                     |
| Section frame (colours, wash, page enter)      | `SectionFrame`, `useSectionEnter`                                                            | –                                                    |
| Moving motif                                   | `SectionAmbientArt` (inside the top bar)                                                     | –                                                    |

`sectionKeyFor(id)` maps any module, tab or route id onto a section (for example
`recordings` → Files, `billing` → admin, `network-home` → Home).

## Rules

- Section colours are **accents only**. Surfaces, text and chat bubbles keep following the
  person's theme (palette, light/dark, custom colours). Inside a section the theme accent
  variables are re-pointed at the section's `ink`, so existing accent-coloured controls pick
  up the section colour without per-screen changes.
- `ink` is contrast-checked: at least 4.5:1 on the surface and raised surface of every
  built-in theme, light and dark, in both spaces (`section-identity.test.ts`).
- Settings → Appearance → **Section colours** (`appearance.sectionColors`, synced) turns
  section colours off: every section then uses the person's palette accent.
- Motion only animates opacity and transform, so it never shifts the layout. It stops with
  reduced motion (device setting or Appearance → Animations → Reduced) and the motif hides
  when Background effects is off.
- The motif lives in the top bar, never over page content, so it can't be mistaken for
  chat bubbles, placeholders or chart data.
- Streaks, Avatar Studio, Brain Arena, Team status, My Applications and the six Business sections
  have their own colours. A section without an identity falls back to the grey of Settings, so give
  every new one its own.
- Colours come from the logo family: greens, teals, golds, oranges and corals, no dark blue or
  violet (Kunal, 2027-01-02: friendly chat app, never "a CRM").
- Opening a section spreads its colour once from the pressed icon, under the content
  (`spread` in `section-identity.tsx`). Off with reduced motion and with Background effects off.
- An empty screen shows a small scene: a message bubble with the section's icon, an answer being
  typed and a heart (`EmptyScene` in `packages/ui` `state-view.tsx`, phone `ui/EmptyState.tsx`).
  Use `StateView state="empty"`; `SectionFrame` hands it the icon.
- A chat without a look of its own has the chat wallpaper behind it (`.sc-chat-paper`, phone
  `lib/chatPaper.ts`). A chat theme or a picture replaces it.
- Add a section: add it to `SECTION_IDENTITIES` (a palette that differs from the others,
  optional `network` variant, a motion and a scene). The tests check contrast and that no
  two everyday sections share a palette.

## Large cards

- The card at the top of a page is full colour: logo green to gold or orange, or the section's own two
  colours, with white words. What moves behind them is one shared layer: slow rays and two waves
  (`components/section/hero-life.tsx` on the web, `HeroLife` in `components/home/HeroCard.tsx` on the
  phone). No soft white circles behind words.
- Numbers at the top of a page go in `StatBand` (web) or `HeroStats` (phone). The page passes its own
  numbers; a number that needs somebody gets a gold icon.
- Short sentences about your day sit in a white speech bubble, as on Home.
- Colours that carry a meaning keep it: colours named in a game ("blue"), a palette the person picked,
  brand marks and the calendar's status colours are never recoloured with the app.

## UI audit (2026-12-10)

Checked automatically on a local server at 360, 390, 768, 820, 1280, 1440 and 1920 px wide, in a light and a dark theme, for every Work section and every Network section: page-level horizontal scroll, headings and nav labels clipped without an ellipsis, and a screen title overlapping its tabs or buttons. The phone app (web build, 360 and 390 px, light and dark) was checked on 20 screens for horizontal scroll and text pushed off screen.

Fixed during the audit: at tablet and phone widths the Administration, Client Inbox and Celebrations titles were overlapped by their tab rows. The title now keeps its size and the tab row scrolls sideways.

Known and out of scope here: on the web app below 768 px there is no Work/Network switch (the switch lives in the side bar, which is hidden at that size). The phone app has its own switch.
