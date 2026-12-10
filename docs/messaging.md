# Messaging: profile cards, links and search in a chat

## Tap a photo or name: the profile card

Tapping someone's photo or name anywhere in messaging opens a first-glance profile card
(Instagram, WhatsApp and LinkedIn style), in both the work account and the personal account,
on the web and on phones:

- Web: the chat header (photo and name), each message's photo and name, the photo in the chat
  list, and member lists in the details panel. `useProfileViewer().previewProfile(userId)`
  opens it; `/app?profile=<userId>` opens it from a shared link.
- Phone: the chat header photo and name (DMs), the sender's photo and name above messages, and
  the photo in the chat list. `useProfilePreview().preview(userId)` from
  `components/ProfilePreviewSheet.tsx` (mounted in the root layout).

The card shows the cover, the photo with the person's status ring (tap it or **View status**
to watch; without a status, the web opens the photo full size), name, Connect ID, pronouns,
presence / last seen (their privacy applies), headline, counts (connections, followers,
following in the personal account; department, local time and joined date at work), mutual
connections, "Follows you", bio with Read more, location, and social links.

Buttons: **Message**, **Voice**, **Video** (opens or creates your chat with them, then starts
the call there), **Share** (system share sheet, or copies the link), **Connect** /
**Accept** / **Follow** / **Unfollow** (personal account), **Report** and **Block**
(personal account), and **View full profile**, which opens the full profile page
(`openProfile` on the web, `person/[id]` or `network/person/[id]` on phones).

Message, Voice and Video only show when you can chat with them (connected, or in the same
organization) and you haven't blocked them; the card offers Unblock instead.

## Links in messages

Links (`http(s)://…` and `www.…`) are clickable in every message, and the first link in a
message gets a preview card (site, title, description, picture). One shared rule finds links:
`splitLinks` / `findLinks` in `packages/contracts/src/links.ts`.

`GET /v1/link-preview?url=…` (signed in; allowed in the personal account) returns
`{ preview: LinkPreview | null }`:

- The server fetches the page (`apps/api/src/link-previews/safe-fetch.ts`) with protection
  against server-side request forgery: http(s) on ports 80/443 only, no credentials in the
  link, every address the name resolves to must be public (checked again when connecting, so
  DNS rebinding can't swap in a private address), redirects followed by hand (3 at most) and
  checked the same way, 5 s timeout, 512 KB of HTML at most.
- Open Graph, Twitter card and plain `<title>` / description tags are read.
- The page's picture (PNG, JPEG, GIF, WebP, AVIF; never SVG; 2 MB at most) is stored in Redis
  and served from our own origin at `/v1/link-preview/images/<key>`, so a viewer's device never
  contacts the site and the web CSP stays `img-src 'self'`.
- Previews are cached in Redis for a day per link (a page with nothing to show for 30
  minutes); devices keep them for a day too, so chats open offline. Fetching new links is
  rate-limited (`link_preview`, 60 a minute per person).

## Search in a chat (web)

The magnifier in the chat header searches this chat's messages on this device (works offline):
matches as you type, text and file names, newest first, Enter / Shift+Enter or the arrows to
step through them, and the timeline jumps to and highlights each match.
