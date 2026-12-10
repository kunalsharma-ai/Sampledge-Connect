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
- Add a section: add it to `SECTION_IDENTITIES` (a palette that differs from the others,
  optional `network` variant, a motion and a scene). The tests check contrast and that no
  two everyday sections share a palette.
