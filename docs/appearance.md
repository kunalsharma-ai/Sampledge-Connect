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

## Sync

The choice is applied on the device at once, queued offline, and saved to the account:

- `GET /v1/me/appearance` → `{ appearance: { palette, mode } | null }` (null until chosen)
- `PUT /v1/me/appearance` with `{ palette, mode }` (replaces the whole value)
- Socket `appearance:changed` to all of the person's devices.

Web keeps the resolved theme in `localStorage` (`sampledge.theme`, plus `sampledge.themeMode`
= `system`) so the right colours paint before React loads. The phone queues `appearance.set`.

## Notification bell

The bell shows the unread count (rings when something new arrives) and, on web, a panel with
the latest notifications of every kind, All/Unread, Mark all read and "See all". On the phone
it opens Activity. New notification kinds only need an entry in `NOTIFICATION_KIND`
(`components/workspace/notifications-screen.tsx`).
