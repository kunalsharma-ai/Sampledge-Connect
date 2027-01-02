# Appearance: light/dark mode, colour palettes and the header

Every screen has an app header (web: `components/workspace/top-bar.tsx`, phone:
`src/components/AppTopBar.tsx`) with the SampConnect (or organization) name, the current
section, search, a one-tap light/dark toggle, the colour palette picker and the notification bell.

## Palettes and modes

23 palettes, each with a dark and a light theme (`PALETTES` in `@sampledge/design-tokens`):

**SampConnect** (the greens, gold and orange of the logo) is the default since 2027-01-02, light on
the web and the device's own mode on the phone. Migration 244 moves people who never chose their
colours from Sapphire to it and keeps their light or dark; who picked Sapphire by name keeps it.

| Palette         | Dark               | Light               |
| --------------- | ------------------ | ------------------- |
| SampConnect     | SampConnect Night  | SampConnect Day     |
| Sapphire        | Midnight Executive | Arctic Professional |
| Royal           | Royal Graphite     | Royal Ivory         |
| Emerald         | Emerald Enterprise | Emerald Mist        |
| Rose            | Rose Noir          | Rose Blush          |
| Amber           | Amber Ember        | Amber Sand          |
| Ocean           | Ocean Abyss        | Ocean Breeze        |
| Sunset          | Sunset Glow        | Sunset Peach        |
| Neon Violet     | Violet Neon        | Violet Haze         |
| Electric Lime   | Electric Lime      | Fresh Lime          |
| Tropical        | Tropical Night     | Tropical Day        |
| Royal Gold      | Gold Noir          | Gold Ivory          |
| Aurora          | Aurora Night       | Aurora Dawn         |
| Midnight Purple | Midnight Purple    | Lilac               |
| Ruby            | Ruby Night         | Ruby Rose           |
| Cherry Blossom  | Sakura Night       | Sakura Bloom        |
| Coral Reef      | Coral Deep         | Coral Shore         |
| Forest          | Forest Night       | Forest Moss         |
| Cyberpunk       | Cyber Neon         | Cyber Pop           |
| Lavender        | Lavender Dusk      | Lavender Mist       |
| Mocha           | Dark Mocha         | Latte               |
| Glacier         | Glacier Night      | Glacier Ice         |
| Monochrome      | Carbon             | Paper               |

Mode is light, dark or system (follows the device and switches live). The organization's brand
theme shows as an extra "brand" palette; when an owner enforces it, the switcher is locked.
All themes pass the WCAG AA checks in `themes.test.ts`.

## A look for each panel

The side menu, the lists and the open page can each have their own theme: see
[trinity-themes.md](trinity-themes.md).

## Appearance & Personalisation settings

Settings → Appearance & Personalisation (web studio; phone More → Appearance & Personalisation):

- **Light, dark & automatic:** light, dark, system, or a schedule (`schedule: { light, dark }` as HH:MM; wins over mode while set).
- **Theme gallery:** 20 presets (`APPEARANCE_PRESETS`: SampConnect Original, Ocean Blue, Premium Dark Graphite, Royal Purple, Emerald Green, Sunset Orange & Pink, Rose Pink, Minimal Grey, Premium Gold, Cyber Neon, Professional Corporate, Soft Pastel, ... Royal Blue & White, Midnight Black & Electric Blue, Purple & Violet, Teal & Aqua), each with preview, palette, light/dark tag and Apply. Own colours: palette `custom` with `custom: {primary, secondary}`.
- **Colour schemes:** all 22 palettes. **Your own colours:** primary and secondary (palette `custom`), contrast corrected.
- **Text, density & bubbles:** text size (S/M/L/XL), comfortable/compact, bubble style (classic, rounded, soft shadow, square), corners, sidebar style (web).
- **Animations & effects:** follow the device, on, or reduced; background effects on/off.
- **Contrast, dates & numbers** (phone: Contrast, and Times, dates & numbers):
  - `contrast`: `system` (follows the device), `more`, `standard`. High contrast is not another theme: `strongerInk` in design-tokens strengthens the text and outlines of whichever theme is active, including your own and the organization's colours, to at least 7:1 for text. Buttons keep their colour, at 4.5:1 or better.
  - `clock` (`12h`, `24h`), `dateOrder` (`dmy`, `mdy`, `ymd`) and `numbers` (`comma`, `indian`, `dot`, `space`): empty means automatic, by language and device.
- **Reset** puts everything back.

The web applies these without a reload as attributes on `<html>` (`data-density`, `data-bubblestyle`, `data-corners`, `data-motion`, `data-sidebar`, `data-effects`) and a root font size. The phone applies text size in `Text`, bubble shapes in `MessageBubble`, reduced motion in `ThemeProvider`.

## The font

Everything is in the **device's own font** (San Francisco on Apple, Segoe UI on Windows, Roboto on Android; Kunal,
1 January 2027), and nothing looks bold: 500 is the heaviest weight, also where a style asks for more. Segoe UI has no
500, so on Windows headings differ by size alone. Settings → Appearance → Font offers 65 fonts (`appearance.font`; empty
or `device` is the device's own), in the full app, in the panels and on the phone. Only the picked font is downloaded,
from our own server, never from another site.

- **The list** is `APP_FONTS` in contracts. To add a font, add its name to `scripts/app-fonts.py` and run it: it makes the
  files in `apps/web/public/fonts/app` and the list. Fonts with small letters get a `scale`, so that every font looks
  equally large. All have the SIL Open Font License.
- **Web:** `--sc-app-font` on `<html>` goes in front of the device's font (`applyPrefsToDocument`, and before the first
  paint `themeInitScript`). A picked font's 500 file also answers for every heavier weight, so a browser never thickens
  the letters itself. Tailwind's `font-semibold` to `font-black` are all 500.
- **Phone:** Poppins is also inside the app (`assets/fonts`), for who picks it. `ui/reactNative.js` stands in for
  `react-native` everywhere (metro.config.js) and gives every `Text` and `TextInput` the family for its weight, so screens
  only set a weight and never a family. Another font comes from the workspace's site, and the app stays in what it has until
  the font is there.
- What keeps letters of its own: the SampConnect wordmark, code, book covers and pages, Creative Studio, e-mails and PDFs.
- Scripts a font lacks (Arabic, Tamil...) use the device's font.

Festive looks around festivals and the greeting when the app opens have their own tab there:
[occasion-themes.md](occasion-themes.md).

## Times, dates and numbers

`packages/i18n/src/region.ts` applies the choices above to every `toLocaleTimeString()`, `toLocaleDateString()`, `toLocaleString()` and `Intl` formatter that names no locale, so screens need no code of their own. `installRegion()` runs before anything else (web `instrumentation-client.ts`, phone `src/lib/region.ts`).

- Text for a person: name no locale, or use `fmt` from `useT()`. A formatter that names a locale and is still for people wraps its options in `personal(...)`.
- Text for a machine (ISO dates, keys, exports): name the locale. It is never changed.
- Dates with a month name follow the language; `dateOrder` is for dates in numbers.

## Keyboard and screen readers

- **Skip to content** is the first Tab stop on every web page (`components/preferences.tsx`) and moves focus past the menus to the page's main area.
- Reduced motion, from the app or the device, reaches every animation: web `prefersReducedMotion()` and `useMotionPreference()`, phone `useTheme().reducedMotion`. Don't ask the device directly.
- `apps/web/e2e/a11y.spec.ts` checks the main screens in light, dark and high contrast, at desktop and phone size.

## Section and button icons

Every icon inside the app can be changed in **Iconverse Studio**, saved in `appearance.icons`: see [iconverse.md](iconverse.md). The app icon below is the one on the home screen.

## App icon

38 variations of the official logo, Together: two people linking arms, one green, one gold to orange (`BRAND` and `LOGO_GEOMETRY` in design-tokens `brand.ts`, shared with the in-app logo). `APP_ICONS` in contracts, artwork `appIconSvg` in design-tokens. Groups: Classic (Original, Brand green, Dark mode, Mint white, Black, Minimalist, Monochrome), Colour variations (16), Premium designs (Gold, Emerald & gold, Silver, Rose gold, 3D, Neon, Glass, Line art, Sticker, Corporate, Carbon) and Living colours (Rainbow, Heartbeat, Northern lights, Sunrise). The choice is saved as `appearance.appIcon`.

- **Living colours** animate their colours inside the app (web: SMIL in the SVG, `appIconSvg(id, { animate: true })`; phone: `AppIconImage` cross-fades `frame` renders), and stay still with reduced motion. Home-screen icons can't animate on iOS, Android or browsers, so there they show their first colours.

- **iPhone and Android:** real icon switching with `expo-alternate-app-icons` (37 alternate icons in `app.json`, PNGs in `apps/mobile/assets/app-icons`). Needs a new native build (EAS/Xcode/Android Studio). iOS shows a short system message; some Android launchers take a moment. Each phone changes its icon when you pick it on that phone; the screen offers your account's icon with one tap.
- **Web and the desktop app:** the "desktop app" is SampConnect installed from the browser (Chrome or Edge on Windows, Mac, Linux and ChromeOS; Safari → File → Add to Dock on Mac). There is also a separate Electron desktop app with a tray icon, start at login and native notifications (docs/desktop-app.md); it uses the official logo for its icons and shows the same unread count on its tray, dock and taskbar. The page always links fixed addresses: `/manifest.webmanifest` (with `crossorigin="use-credentials"`), `/app-icon/svg` (tab icon) and `/app-icon/180|192|512` (Apple touch icon, notifications). They answer with the icon in the `samp-app-icon` cookie, which `useAppIconFavicon` (web workspace, both the work and personal accounts) keeps in step with the synced `appearance.appIcon`, live from other devices via `appearance:changed`. Because the server-rendered page and manifest already carry your icon, the browser's own update check for an installed app finds it without running any script (`lib/app-icon.ts`, `lib/app-manifest.ts`). The manifest `id` stays `/app`, so the installed app is updated in place, not duplicated.
  - Limits: Chrome and Edge refresh an installed app's taskbar, dock, Start menu and shortcut icon when the app next opens, at most about once a day, and Chrome may ask the person to confirm an icon change. Safari's Dock apps keep the icon they were added with (remove and add to the Dock again). Firefox doesn't install web apps. Browsers never let a page set a dock or taskbar icon directly.
  - Settings → Appearance → App icon shows a desktop preview and a **Desktop app** panel (install button where the browser offers it, per-browser notes). The unread message count is shown on the installed app's icon with `navigator.setAppBadge` (`useAppBadge`).
- Regenerate the PNGs after changing the artwork: `node scripts/generate-app-icons.mjs` (needs Playwright; uses sharp when found). It also writes the phone's default icon (`assets/icon.png`, `android-icon-*`) from Original.

## Sync

The choice is applied on the device at once, queued offline, and saved to the account:

- `GET /v1/me/appearance` → `{ appearance: { palette, mode, ...optional settings } | null }` (null until chosen)
- `PUT /v1/me/appearance` with any of the fields: merged into the saved value; `null` clears a setting
- `menuOrder` in the same record is the person's own menu order (docs/navigation.md → Your menu order).
- Socket `appearance:changed` to all of the person's devices.
- **One look for Work and Network.** A work account and its linked SampConnect Network account
  are one person: the value (and the app language, `/v1/me/language`) is kept on the
  organization user and mirrored to the network user, so switching space never changes light/dark.
- **Nothing changes the theme but you.** A server answer that arrives after you picked something
  is ignored; a light/dark schedule keeps your picked mode (it never becomes `system`); an
  organization's _offered_ brand theme is applied once to someone who never picked a look, not
  again on every branding save (an _enforced_ one still wins), and there is no organization
  branding in Network. `system` and a schedule change light/dark only when you chose them.

Web keeps the resolved theme in `localStorage` (`sampledge.theme`, plus `sampledge.themeMode`
= `system`) so the right colours paint before React loads. The phone queues `appearance.set`.

## Notification bell

The bell shows the unread count (rings when something new arrives) and, on web, a panel with
the latest notifications of every kind, All/Unread, Mark all read and "See all". On the phone
it opens Activity. New notification kinds only need an entry in `NOTIFICATION_KIND`
(`components/workspace/notifications-screen.tsx`).
