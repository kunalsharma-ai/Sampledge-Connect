# White-label branding

Each organization can present Connect under its own name, logo and colors. The settings are
stored with the organization in the database (no env, no rebuild) and apply to everyone the
next time their app loads.

Where: **Branding** in the navigation (owners edit; admins can view).

## What you can set

| Setting                      | Where it shows                                                                                                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Company name                 | Side menu and workspace switcher (Work and Connect sides), account labels, sign-in page, guest pages and emails, Network profiles of members, console client list. The sign-in address (workspace id) never changes. |
| App name                     | Browser tab, sign-in page, guest meeting emails, authenticator app entries. Empty keeps "SampConnect".                                                                                                               |
| Logo                         | Side menu on both sides, phone header, sign-in page, guest meeting pages, guest emails, console client list. PNG, JPEG, WebP or SVG up to 256 KB.                                                                    |
| Primary and secondary colors | The organization theme. Contrast is corrected automatically to meet WCAG AA.                                                                                                                                         |
| Dark or light base           | The organization theme.                                                                                                                                                                                              |
| Start everyone on this theme | Members switch to the organization theme once (and again after you change it); they can switch back.                                                                                                                 |
| Always use this theme        | Members can't pick another theme; Settings says the organization sets it.                                                                                                                                            |
| Sign-in message              | Under the workspace field on the sign-in page.                                                                                                                                                                       |
| Support email and page       | Settings → "Need help? Contact …".                                                                                                                                                                                   |
| Hide "SampConnect"           | Removes the product name from emails ("Sent by Northwind Research.") and the sign-in page.                                                                                                                           |

The sign-in page picks up the brand as soon as someone types the workspace name: logo, name,
colors and message. It only ever gets these public fields; support contacts and settings stay
private (`GET /v1/branding/public/:slug`).

## One brand everywhere

The tenant document is the single source of truth: `tenants.name` is the company name and
`tenants.branding` holds the logo and the rest. Nothing else keeps its own copy except
members' SampConnect Network identities (`network_profiles.organizationName`, kept for search),
which are rewritten (and re-indexed) on every rename.

- One rename path: the owner (Branding → Company name) and SampConnect (console → client →
  Rename) both call `BrandingService.renameOrganization`, which emits
  `tenant:updated {area:'branding'}` to everyone in the company.
- Web: one brand per company is shared by both accounts of the unified app (the Connect side
  shows the company's logo next to its name too), every tab (storage events) and the next start
  (offline cache). A save, a live event or a refresh anywhere updates all of them without a
  reload. The stored session's copy of the name is updated as well, so switchers and account
  labels follow. Only the account on screen sets the browser tab title.
- Phone: branding is fetched in Work and kept while SampConnect Network is open (Network has no
  brand of its own); More, Profile and Network Home use the live company name.
- Desktop app: the tray tooltip reads "SampConnect · <company>" (newer desktop builds).
- Images outside the app: `GET /v1/branding/logo/:tenantId?v=<logoVersion>` serves the logo as an
  image. `logoVersion` changes with every new logo, so the right `v` is cached for a year and
  anything else is revalidated: no mail client, proxy or browser keeps an old logo.
- The SampConnect logo stays the product's own: app icons, push notification icons, the console
  and the public site keep it. The company's logo marks the company's workspace.

## Safety

- The logo is stored as a data URL with the organization, so it works offline and needs no file
  storage. It's always shown with `<img>`, where SVG scripts never run, and SVGs containing
  scripts, event handlers or `javascript:` links are refused anyway.
- Only the owner can change branding (`tenant.manage`). Every change is audit logged as
  `tenant.branding_updated` with the list of changed fields.
- The brand is cached on each device, so it shows before the network answers and offline.

## API

| Route                                | Who       | Does                                  |
| ------------------------------------ | --------- | ------------------------------------- |
| `GET /v1/branding`                   | signed in | The organization's branding           |
| `PUT /v1/branding`                   | owner     | Save it (all fields, defaults filled) |
| `GET /v1/branding/public/:slug`      | public    | Name, logo, colors, sign-in message   |
| `GET /v1/branding/logo/:tenantId?v=` | public    | The logo as an image (versioned)      |

`PUT /v1/branding` also takes `organizationName` (2-120 characters) to rename the company.

## Planned

- Custom domains per organization (sign in at `chat.northwind.com`) with their own app icon
  and PWA name.
- Branded email templates beyond guest meeting invites.

## Where the SampConnect logo appears

The animated logo (`AnimatedLogo`, `LogoMark` in `packages/ui/src/components/logo.tsx`; the phone's
`components/AnimatedLogo.tsx`) is on loaders, empty screens, pop-up titles, screen headers, greetings
and at the foot of menus. For an organization with its own app name, or with "with SampConnect"
hidden, those places stay plain: on the web `html[data-own-brand]` hides everything with the class
`sc-sign` (and shows `sc-unsign`), on the phone `useOwnBrand()` does the same. Use them for any new
decorative logo. Screens that tell of an error or a missing permission keep their own icon.
