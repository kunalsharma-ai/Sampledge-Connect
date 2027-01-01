# Sampledge app logos

Every place SampConnect names one of the Sampledge apps (SampForce, SampCrew, SampCode,
SampBidx, SampTrek, Talk2Tax, Samp360 DIY, MADP, SampBuzz) shows that app's **official logo**, animated. The artwork is
Kunal's own files, unchanged. Use nothing else for these apps.

Apps added later get their logo in the SampConnect Console, and a logo uploaded there wins over the official icon
(app-chats.md → Adding an app). `PartnerAppMark` on the web and `initial` on `SampAppLogo` draw them.

## Files

| Where                                  | Files                                                                                                                                                          |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web `apps/web/public/apps/<key>/`      | `icon.svg`, `logo-dark.svg`, `logo-light.svg` (animated with CSS inside the file), `icon.png` (512), `logo-dark.png`, `logo-light.png` (3x) for still pictures |
| Web `apps/web/public/apps/<key>.svg`   | Same as `<key>/icon.svg`, so apps already saved with the old placeholder path show the official icon                                                           |
| Phone `apps/mobile/assets/apps/<key>/` | `icon.png` (256), `logo-dark.png`, `logo-light.png` (3x)                                                                                                       |

`<key>` is `sampforce`, `sampcrew`, `sampcode`, `sampbidx`, `samptrek`, `talk2tax`, `samp360diy`, `madp` or `sampbuzz` (the last three
have no `<key>.svg` beside the folder; their cards point at `<key>/icon.svg`).
`logo-dark` is made for **dark** backgrounds, `logo-light` for light ones. The full logos are
the mark, the name, the tagline and "by Sampledge".

## Samp360 DIY, MADP and SampBuzz

Supplied by Kunal on 1 January 2027.

- **Samp360 DIY** came as a web page whose script turns the globe. A picture can't run scripts, so the same shapes, colours,
  timings and easing are written into the SVG files as keyframes. The name comes out of the globe, the globe turns once and
  then again every few seconds. The DIY pill is drawn as outlines, so it looks the same without any font.
- **MADP** is the supplied SVG, byte for byte. Only a mark was supplied (`logoAspect: null`), so the full logo is that mark
  with the name written beside it. MADP has no `logo-*` files.
- **Phone:** `icon-motion.webp` is the supplied animation as a moving picture (`moving` in `SampAppLogo.tsx`). Below 28 points
  and with reduced motion the still `icon.png` is shown.
- **SampBuzz** is the "royal" (default) theme of its logo kit, files unchanged. The kit has a simpler mark for small sizes:
  `icon-small` is used under 24 px on web and phone (`small` in the registry). Its other colour themes are not used.
- They are not in the public site's app strip: those are the apps offered to visitors.

## One component each

- Registry (`packages/contracts/src/app-brands.ts`): names, taglines, logo proportions, glow
  colour, `sampAppKey()` (understands `SampForce`, `Samptrek`, `SampTrek-E`, `SampBidX`,
  `sampledge.sampcode`, `sampforce.calendar`, `/apps/sampcrew.svg`…) and the web paths.
- Web: `components/samp-app-logo.tsx`
  - `SampAppLogo` (`variant="icon" | "logo"`, `size` = height, `tile`, `entrance`, `delay`,
    `hover`, `still`, `on`, `decorative`).
  - `SampConnectLink`: SampConnect ⇄ app banner on connect screens (light flows to the app; both
    ways once connected).
  - `SampAppName`: small icon + name for inline mentions.
- Phone: `src/components/SampAppLogo.tsx` (same props, PNGs animated by the app).

## Motion

- Web: the SVGs animate themselves. The component adds a pop-in (staggered with `delay`), a
  lift and a soft glow in the app's colour on hover (or when a parent link/button/`.group` is
  hovered). Phones can't run the CSS inside the SVGs, so the phone component pops the PNG in,
  then floats it gently with a breathing glow.
- Reduced motion: the device setting swaps in the still PNG (`<picture>` source) and stops the
  pop-in; Appearance → Motion "Reduced" does the same. The phone follows the device and
  Appearance through `useTheme().reducedMotion`.
- No layout shift: every logo has a fixed box (icon = `size` square, logo = `size` ×
  proportion), before the picture loads.
- Light/dark: chosen from the current theme (`color-scheme` / `data-theme` on `<html>` on web,
  `theme.dark` on the phone), so it switches live with the header switcher.

## Where they show

| Place                                                                     | Web                                                                                                                           | Phone             |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| My Applications cards, pinned row, admin list and editor                  | icon tile (`AppLogo`)                                                                                                         | icon tile         |
| Sign-in hand-off to an app (`/oidc/continue`)                             | full logo                                                                                                                     | –                 |
| Integrations hub cards, My integrations                                   | icon tile (`BrandTile`)                                                                                                       | icon tile         |
| Integration hub detail header                                             | full logo                                                                                                                     | icon tile         |
| SampForce connect wizard / phone Connect SampForce card                   | SampConnect ⇄ SampForce banner                                                                                                | full logo         |
| Settings → Integrations list and detail (SampForce, Sampledge modules)    | icon in list, full logo in detail, banner in module panel                                                                     | –                 |
| Calendar "My meetings in SampForce" chip and panel, SampForce admin panel | icon                                                                                                                          | icon in the strip |
| Console → workspace limits (integration toggles)                          | icon (still when off)                                                                                                         | –                 |
| Linked records (task/approval chips, client panel)                        | icon                                                                                                                          | icon              |
| Public site                                                               | six icons orbiting SampConnect in "Built for the Sampledge suite", and a "Works with the Sampledge suite" strip of full logos | –                 |

An app whose admin uploaded their own logo keeps it (`usesOfficialLogo`). Apps that aren't
Sampledge apps keep the monogram tile. SampConnect's own logo is unchanged.
