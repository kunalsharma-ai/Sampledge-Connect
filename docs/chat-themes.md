# Chat themes

Chat themes change how conversations look: the background behind the timeline and the colors of message bubbles. They sit on top of the app theme (Midnight Executive, Arctic Professional and so on) and adapt to its light or dark mode.

Everything here is **personal**: your theme for all chats, a theme for one chat and your own themes change only what you see, never the other people in the chat. They are saved to your account, so they follow you to every device, and they work the same in your work and personal (network) accounts.

## Appearance & Personalisation

Web: Settings → **Appearance & Personalisation** (also the paint-brush button in a conversation's header, "My chat theme" in its details, the header palette's _More appearance settings_ and the command palette). Phone: More → Appearance & Personalisation / Chat themes / App icon, and a conversation's details → _My chat theme_.

Chat themes have these sections:

- **Theme library:** 113 designs in categories Classic, Gradients, Nature, Minimal, Abstract & art, Emoji, Premium (two animated), Solid colours, Office scenes, Patterns and Colour washes. Search, category chips, and **Favourites** (star under the preview).
- **Solid colours:** 24 solids plus any colour (swatches, HEX and RGB on the web).
- **Gradients:** starters, 2 to 4 colours and a direction.
- **Emoji themes:** 10 ready-made, or your own pattern (up to 12 emoji, background colour, how busy).
- **Import picture:** JPG, PNG, WEBP (and HEIC where the device or browser can open it). Shrunk to 2560 px and re-saved as JPEG on the device (location and camera data removed), at most 4 MB uploaded. Crop by dragging/zooming, rotate, flip, filters, brightness, contrast, saturation, warmth, blur, a dark or light wash and transparency. The picture is always drawn with cover, never stretched.
- **Bubble colours:** for any design, your messages, their messages, their text and the accent. Colours that would be hard to read are corrected (4.5:1).
- **Individual chats:** every chat with its own theme, Change, Reset and Reset all.
- **My themes:** everything you made, with Edit and Delete (up to 60).

A live preview shows incoming and outgoing messages, a reply, times, read ticks, reactions, a photo, a voice note and typing. **Apply to** switches between all chats and one chat.

Which theme a chat shows: your theme for that chat → the chat's shared picture (below) → an older picture kept on this device for that chat → your all-chats theme → the organization default. Older device-only pictures are moved into My themes automatically on the web the next time you are online.

## The original 20 themes

| Category | Themes                                                                       |
| -------- | ---------------------------------------------------------------------------- |
| Classic  | App theme (default), Executive Navy, Graphite, Slate Teal, Monochrome        |
| Office   | Skyline Office, Boardroom, Library, Open Studio, Glass Atrium, Corner Office |
| Patterns | Blueprint, Linen, Ledger, Hexagon, Dot Matrix                                |
| Colors   | Aurora, Sandstone, Evergreen, Burgundy Club                                  |

Ids and names live in `@sampledge/contracts` (`CHAT_THEMES`). The visuals live in `@sampledge/design-tokens` (`CHAT_THEME_VISUALS`, `chatThemeStyle(id, appColors, mode)`). Office scenes and patterns are inline SVG, so they need no network and work offline. Contrast is enforced and tested: muted text on the background stays at 4.6:1 or better, and your bubble text at 4.5:1, in every built-in app theme in light and dark mode.

## Where to change it

Settings → Chat theme. Pick a tile. The change shows at once and follows you to every device.

Owners and admins see **Organization rules**. There they choose the default for everyone and can limit people to a set of themes. The default is always allowed. If a rule removes someone's chosen theme, they see the default until they pick again.

## API

A choice is a library id or `my:<id>` (one of your own themes).

| Call                                           | What it does                                                                                   |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `GET /v1/me/chat-theme`                        | `{ themeId, policy, effective, perChat, mine, favourites }`                                    |
| `PUT /v1/me/chat-theme`                        | `{ themeId \| null }` for all chats. Rejects a theme the organization doesn't allow (400).     |
| `PUT /v1/me/chat-theme/chats/:conversationId`  | `{ themeId \| null }` for one chat (personal). `DELETE` resets it.                             |
| `DELETE /v1/me/chat-theme/chats`               | Resets every chat.                                                                             |
| `PUT /v1/me/chat-theme/favourites`             | `{ favourites: [...] }` (up to 100).                                                           |
| `PUT /v1/me/chat-themes/:id` / `DELETE`        | Save or delete one of your own themes `{ name, background, bubbles }`. Delete clears its uses. |
| `POST /v1/me/chat-theme-images`                | Raw JPEG/PNG/WEBP body (≤ 4 MB) → `{ imageId, url }`. Stored in `chat_theme_images`.           |
| `GET /v1/chat-theme-images/:tenantId/:imageId` | The picture (unguessable 128-bit id, cached privately).                                        |
| `PUT /v1/admin/chat-themes`                    | Owners and admins. `{ defaultThemeId, allowed \| null, allowCustomImages }`. Audited.          |

`applyChatThemeChange` and `chatThemeChangeRequest` in `@sampledge/contracts` are the one change model both apps queue offline and replay over the server copy.

## Sync

- Your changes: shown at once, queued in order (web keys `my-chat-theme…`, phone action `chatTheme.change` on target `my-chat-theme`) and sent when online; a later change to the same thing replaces one still waiting. Your other devices get `chat-theme:changed` (with `refetch`). Uploading a picture needs a connection.
- Organization rules: `tenant:updated` with area `chat_themes`. Every device refetches. Changing rules needs a connection.
- On reconnect the app refetches; a change still waiting in the queue wins over the server's older copy.

## Mobile

More → Chat theme has the same tiles, grouped by category, and owners and admins get **Organization rules** (Manage: tap to offer or hide a theme, long-press to make it the default; saving needs a connection). Conversations use the same colors from `chatThemeStyle`, and the scenes and patterns are drawn from the same SVG art with `react-native-svg`. Your pick is kept on the phone, queued as `theme.set` (target `my-chat-theme`) and sent on reconnect; `chat-theme:changed` and `tenant:updated` (`chat_themes`) refetch live.

Own pictures on mobile: Chat theme → **Use your own picture** (all chats) or a conversation's Details → **Chat background** (that conversation; it wins). The photo comes from the phone's library, is shrunk to a 2560 px long edge as JPEG and kept on the phone only (device key-value storage), never uploaded. The editor has opacity, brightness, contrast, saturation, warmth, blur and dim sliders, the seven filters, tap-to-focus with zoom for cropping, and rotate and flip (baked into the saved JPEG). Colors use the shared `chatBackgroundColorMatrix` through react-native-svg's `FeColorMatrix`, so a picture looks the same as on the web. When the organization turns own pictures off (`customImagesAllowed(policy)` is false), pictures stay saved but are hidden.

## Older device-only pictures

Before pictures synced, anyone could put a picture from their own device behind their chats. On a computer they pick a file or drop it on the control. On a phone the browser offers the photo library or the camera. Nothing is uploaded and there is nothing to set up.

- **Where:** Settings → Chat theme → _Your own picture_ (all chats), or a conversation's details → _Background for this chat_ (that chat only, wins over the all-chats picture).
- **Kept on the device:** the picture and its edits live in the browser's offline database (`db.meta`, keys `chatBackground:all` and `chatBackground:c:<conversationId>`). They don't follow you to other devices; each device has its own. The phone app does the same with its photo library.
- **Prepared on the device:** shrunk to 2560 px on the long edge and saved as JPEG, which also drops location and camera metadata.
- **Photo editor:** crop (drag, zoom, position), rotate, flip, filters (Original, Mono, Sepia, Vivid, Fade, Noir, Cool), brightness, contrast, saturation, warmth, opacity, blur and dim. Rotate and flip are baked into the saved picture; everything else is applied when drawing, so it can be changed later.
- **Same look everywhere:** settings use `ChatBackgroundAdjustSchema`, and colour edits use `chatBackgroundColorMatrix()` (an SVG feColorMatrix) from `@sampledge/contracts`, which the web and phone apps both use.
- **Readable:** the dim wash and the area under a faded picture use the chat theme's own colour, and names, times and dates get a soft halo in that colour. Bubble colours still come from the chat theme.
- **Organization switch:** owners and admins can turn personal pictures off in _Organization rules_ (`allowCustomImages`, missing means on). When off, pictures are hidden but kept on people's devices, and come back if the switch is turned on again.

## Shared picture for one chat

A picture set in a conversation's details (_Background for this chat_) is shared: everyone in that chat sees it, on every device, live.

- **Who can set it:** either person in a one-to-one chat; in groups and channels, people who can rename the conversation (owners and moderators).
- **API:** `PUT /v1/conversations/:id/background {attachmentId, adjust}` and `DELETE /v1/conversations/:id/background`. The attachment must be a ready image uploaded to that conversation (`POST /v1/uploads`). The conversation carries `background {attachmentId, adjust, setBy, updatedAt}` and every change sends `conversation:upsert` to its members, and is audited.
- **Order:** shared picture, then an older phone-only picture for that chat, then your all-chats picture. The all-chats picture stays on your device only.
- **Phone:** the same screen uploads the picture and shares it; edits are sent shortly after you stop moving the sliders. `conversations.background` is stored locally (schema v15) so it shows offline.
- `allowCustomImages: false` hides shared pictures too.

Video call backgrounds (blur, company logo, office scenes) are part of meetings, not this feature.
