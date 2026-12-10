# Scan Profile: QR code, digital card and sharing

Every person, in a work account and in a personal (SampConnect Network) account, has a QR
profile card: a QR code that opens a public profile page, a design studio for the code, sharing to
every common app, an in-app scanner, insights, and privacy controls. It lives inside your
profile, not as its own menu item: web → your profile → **Scan Profile** tab (or **Share
profile**); phone → your profile → the **Your QR code** card.

## My code screen

Web and phone open on a stage with your greeting, a live/off pill, your card with a scan-line
sweep that flips to show how others see it, 30-day counts (scans, profile views, unique
visitors) and six action tiles: Share, WhatsApp, Customize, Scan a code, Insights, Privacy. The
card's banner uses your cover framing (docs/profiles.md).

## Link and code

- Each person gets one random 10-character code (`a-z` without look-alikes, `2-9`). The link is
  `PUBLIC_WEB_URL/p/<code>`; the QR encodes `…/p/<code>?s=q` so scans and link visits are counted
  apart. Codes are unguessable and do not contain the user id or name.
- **Design changes never change the link.** Privacy → **Change my link** makes a new code; the old
  code then answers "not found" (use it when a printout leaked).
- Privacy → **QR code active** off: the page shows "This QR code is turned off" and the vCard is
  refused. **Who can open** = everyone with the link, or signed-in SampConnect people only.

## Design studio and scannability

- 19 templates in five styles (Professional, Minimal, Creative, Modern, Premium), plus colours or
  gradients for code and card, code background, background pattern, dot style, corner frames and
  centres, frame (none, card, badge, bubble, ticket, polaroid), centre picture (photo, logo,
  initials), caption with suggestions, name and lettering.
- The renderer (`packages/contracts/src/scan-profile.ts`, `renderQrCard`) is shared by web, phone,
  downloads and the server. Error correction is level H, the quiet zone is fixed at 4 modules,
  and the centre picture covers well under what level H can lose.
- Every design is checked twice before it can be saved: `checkScannability` (dark code on a light
  background, contrast at least 3.2:1, eyes as dark as the code) and a real decode of the rendered
  picture (web: jsQR at two sizes; phone: the system barcode reader). The API refuses designs that
  fail the rules. `scan-profile.test.ts` decodes every template and every shape from pixels.

## Sharing

Every button does the real thing and is counted (Insights → Shared on):

| Button                          | Web                                                                                                        | Phone                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| More apps                       | Web Share with the image file, message and link; else copies message + link                                | iOS share sheet with image + message; Android image sheet           |
| WhatsApp                        | Phones: share sheet with image + message + link; desktop: wa.me with message + link (preview shows the QR) | WhatsApp app with message + link (preview shows the QR), else wa.me |
| SMS, Email                      | `sms:` / `mailto:` with message + link                                                                     | same                                                                |
| Instagram                       | Share sheet with the image; else downloads it                                                              | Share sheet with the image (Stories/post/chat), link copied         |
| Facebook, LinkedIn, X, Telegram | Their share pages (LinkedIn shows the link preview)                                                        | same (opens the app when installed)                                 |
| Copy link / image               | Clipboard                                                                                                  | Clipboard                                                           |
| Download                        | PNG (2048 px), JPG, PDF, SVG                                                                               | PNG, JPG, PDF through the share sheet (Save to Files/Photos)        |

Link previews (WhatsApp, LinkedIn, X, Slack...) use `/p/<code>/opengraph-image`: name, role and
the person's own QR design. The page is `noindex`.

## Public page `/p/<code>`

Photo, cover, name, designation, company, location, bio, email, phone, website and socials, Connect
ID; Save contact (vCard 3.0 with photo), Share, Copy link, Show QR, Scan a QR code, and for signed-in
viewers Connect (SampConnect Network) or Message (same workspace). A field appears only when it is
on in Scan Profile → Privacy **and** not set to "Only me" in profile privacy. Email and phone start
off. People on the owner's profile "hidden from" list and blocked people get "Not available".

## Scanner

Web: camera (BarcodeDetector, jsQR fallback), flashlight where the camera supports it, front/back,
upload a picture, paste a link. Phone: expo-camera with torch, front/back, gallery picture, paste.
A SampConnect card opens in the app; a `/n/<handle>` Network link opens that profile; other links
ask before opening. Scanned cards are kept per person, bookmarkable and synced across devices.

## Insights and privacy of visitors

Total QR scans, link visits, profile views, unique visitors, shares and contacts saved, with the
previous period for comparison, a daily (or monthly) chart, shares per app, devices, countries,
and scan history. Ranges 7 days, 30 days, 90 days, 12 months. Clear insights deletes them.

- No names, IP addresses or user agents are stored. Unique visitors use a hashed browser id
  (`X-Visitor-Id`, random, local to the browser) or a daily hash of IP + user agent.
- Visitors whose browser sends Do Not Track or Global Privacy Control are counted only (no visitor
  id, device or country). Bots are not counted. The owner can turn off counting or the device and
  country details. Country comes from the edge proxy's country header when present, else the
  browser language. Events are kept 400 days.

## API

| Route                                                   | What                                                            |
| ------------------------------------------------------- | --------------------------------------------------------------- |
| `GET/PATCH /v1/me/scan-card`                            | Your card and settings (design, privacy, message)               |
| `POST /v1/me/scan-card/link`                            | New link and code                                               |
| `POST /v1/me/scan-card/shares`                          | Count a share `{channel}`                                       |
| `GET/DELETE /v1/me/scan-card/insights`                  | Insights `?range=7d\|30d\|90d\|12m`, clear                      |
| `GET /v1/me/scanned`, `PUT/DELETE /v1/me/scanned/:code` | Scanned cards, bookmark, remove                                 |
| `GET /v1/scan/cards/:code[/vcard]`                      | A card for a signed-in viewer (work or Network)                 |
| `GET /v1/scan/public/:code[/vcard]`                     | Public card (rate limited; `?s=q\|l\|m` = scan, link, metadata) |

Unavailable cards answer 404 with `error.details.reason`: `inactive`, `sign_in`, `hidden`,
`not_found`. Every change emits `scan-profile:changed {area}` to the owner's devices; phone edits
queue offline (`scancard.update`, `scancard.share`, `scanned.save`, `scanned.forget`).

Data: `scan_cards` (one per person, unique code), `scan_events` (TTL 400 days), `scan_saved`
(migration 070). The web server renders `/p/<code>` metadata through `INTERNAL_API_URL` (default
`http://samp-connect/api`, the gateway on the private network).

Visits, shares and saved contacts also go to personal Insights (`docs/insights.md`) through
`ScanInsightsBridge` (`apps/api/src/scan-profile/scan-insights.ts`) once that module is merged.
