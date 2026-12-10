# Appearance: light/dark mode, colour palettes and the header

Every screen has an app header (web: `components/workspace/top-bar.tsx`, phone:
`src/components/AppTopBar.tsx`) with the SampConnect (or organization) name, the current
section, search, a one-tap light/dark toggle, the colour palette picker and the notification bell.

## Palettes and modes

22 palettes, each with a dark and a light theme (`PALETTES` in `@sampledge/design-tokens`):

| Palette         | Dark               | Light               |
| --------------- | ------------------ | ------------------- |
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

## Appearance & Personalisation settings

Settings → Appearance & Personalisation (web studio; phone More → Appearance & Personalisation):

- **Light, dark & automatic:** light, dark, system, or a schedule (`schedule: { light, dark }` as HH:MM; wins over mode while set).
- **Theme gallery:** 20 presets (`APPEARANCE_PRESETS`: SampConnect Original, Ocean Blue, Premium Dark Graphite, Royal Purple, Emerald Green, Sunset Orange & Pink, Rose Pink, Minimal Grey, Premium Gold, Cyber Neon, Professional Corporate, Soft Pastel, ... Royal Blue & White, Midnight Black & Electric Blue, Purple & Violet, Teal & Aqua), each with preview, palette, light/dark tag and Apply. Own colours: palette `custom` with `custom: {primary, secondary}`.
- **Colour schemes:** all 22 palettes. **Your own colours:** primary and secondary (palette `custom`), contrast corrected.
- **Text, density & bubbles:** text size (S/M/L/XL), comfortable/compact, bubble style (classic, rounded, soft shadow, square), corners, sidebar style (web).
- **Animations & effects:** follow the device, on, or reduced; background effects on/off.
- **Reset** puts everything back.

The web applies these without a reload as attributes on `<html>` (`data-density`, `data-bubblestyle`, `data-corners`, `data-motion`, `data-sidebar`, `data-effects`) and a root font size. The phone applies text size in `Text`, bubble shapes in `MessageBubble`, reduced motion in `ThemeProvider`.

## App icon

38 variations of the official logo, the green speech bubble with a white S and a gold dot (`BRAND` and `LOGO_GEOMETRY` in design-tokens `brand.ts`, shared with the in-app logo). `APP_ICONS` in contracts, artwork `appIconSvg` in design-tokens. Groups: Classic (Original, Brand green, Dark mode, Mint white, Black, Minimalist, Monochrome), Colour variations (16), Premium designs (Gold, Emerald & gold, Silver, Rose gold, 3D, Neon, Glass, Line art, Sticker, Corporate, Carbon) and Living colours (Rainbow, Heartbeat, Northern lights, Sunrise). The choice is saved as `appearance.appIcon`.

- **Living colours** animate their colours inside the app (web: SMIL in the SVG, `appIconSvg(id, { animate: true })`; phone: `AppIconImage` cross-fades `frame` renders), and stay still with reduced motion. Home-screen icons can't animate on iOS, Android or browsers, so there they show their first colours.

- **iPhone and Android:** real icon switching with `expo-alternate-app-icons` (37 alternate icons in `app.json`, PNGs in `apps/mobile/assets/app-icons`). Needs a new native build (EAS/Xcode/Android Studio). iOS shows a short system message; some Android launchers take a moment. Each phone changes its icon when you pick it on that phone; the screen offers your account's icon with one tap.
- **Web:** the tab icon, apple-touch-icon and install manifest (`/app-manifest/<id>`) change at once. An already installed web app keeps its icon until the browser refreshes it. Browsers can't change desktop or dock icons.
- Regenerate the PNGs after changing the artwork: `node scripts/generate-app-icons.mjs` (needs Playwright; uses sharp when found). It also writes the phone's default icon (`assets/icon.png`, `android-icon-*`) from Original.

## Sync

The choice is applied on the device at once, queued offline, and saved to the account:

- `GET /v1/me/appearance` → `{ appearance: { palette, mode, ...optional settings } | null }` (null until chosen)
- `PUT /v1/me/appearance` with any of the fields: merged into the saved value; `null` clears a setting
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
