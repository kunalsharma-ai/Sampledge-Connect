# Navigation and who sees what

SampConnect brings chat, calls, meetings, social posts and workplace tools together, so the
menus stay short on purpose. This page is the map: what each space shows, where everything
else lives, and which areas only the workspace owner can open.

## Rules

- **One entry per thing.** A feature has one place in the menu. Related screens are tabs of one
  entry instead of separate items.
- **Your account lives at the bottom of the side bar.** Your photo, name and availability open
  the account menu. There are no Profile or Scan Profile items in the menu, in Work or Network.
- **The header does Search and Notifications.** The search bar and the bell are always there,
  so neither has a menu item.
- **Work and Network share the everyday places.** Home, Messages, Calls, Contacts, Feed,
  Celebrations and Insights look and work the same in both. Contacts is one section in both
  spaces, and a contact's details are the same wherever they appear.
- **One app, no Work ⇄ Network switch.** Your organization's tools and the people outside it
  sit in one menu. People and Communities open your SampConnect Network identity, and work tools
  open your organization, with no switch to press. See [unified-app.md](unified-app.md).
- **Client Inbox is not in the menus.** Its data and screens stay.
- **Admin areas are the workspace owner's.** See [Who sees what](#who-sees-what).

## Web

### Main menu

| Entry               | Tabs inside it                                                    |
| ------------------- | ----------------------------------------------------------------- |
| Home                |                                                                   |
| Messages            | Chats, filters, archived chats, personal space                    |
| Calls               |                                                                   |
| Contacts            | Both accounts, colleagues once                                    |
| People              | Find and connect with people outside your company (Network)       |
| Communities         | Network                                                           |
| Feed                | Feed · My content                                                 |
| Teams & Channels    |                                                                   |
| Calendar & Meetings |                                                                   |
| Projects            |                                                                   |
| Tasks & Approvals   |                                                                   |
| Files               | Files · Recordings                                                |
| Celebrations        |                                                                   |
| Insights            | Insights · Work analytics                                         |
| AI Assistant        | Owner, or a super admin with AI powers                            |
| Workspace admin     | Owner and super admins, per delegated power (workspace-admins.md) |
| Super admin         | SampConnect console admins only                                   |

Messages, Calls, Contacts and Notifications merge both accounts, with Internal and External
labels. A personal account (no organization) sees the Network entries only.

### Account menu (your name at the bottom left)

View profile · Scan Profile · status message · Availability (with "keep it for", reset, quiet
hours) · Clear status · Saved · Settings · Help & feedback · Sign out.

On a narrow browser window the same items sit at the top of the **More** sheet.

## Phone

Bottom bar: **Home · Connect · Create (+) · Notifications · Me**. The Me tab shows your own photo
with your availability dot. It opens your account hub:

- **View profile**, **Scan Profile** and **Availability** buttons under your name, and an Edit
  button on the cover.
- Your tools as tiles (Your day, People, Communities, Invite, Meetings, Tasks, Channels, Files,
  Recordings, Contacts, Saved, Help; the owner also gets Assistant and Admin). People tiles open
  in Network, work tiles in your organization. There is no switch.
- The settings people open most, and **All settings and tools** for the rest.

## Refresh keeps your place

- Web: the open section and chat live in the address bar, `/app?s=<section>&c=<conversationId>`
  (`c` for Messages and Teams & Channels). A refresh, a copied link or a new tab opens the same
  place; Back and Forward move between sections. Code: `apps/web/lib/section-url.ts`, and the
  "Keep the address bar" effect in `workspace.tsx`.
- One-shot link keys (`meeting=`, `post=`, `billing=`, `profile=`, `call=`…) are removed with
  `dropQueryKeys()` once handled, never by replacing the whole address (that used to drop the
  section, so a refresh went Home).
- Sections that depend on an answer from the server (console, compliance) wait for it before
  deciding you can't open them, instead of bouncing you Home on refresh.
- Signed out on `/app?s=calls`: after signing in you land on Calls again (`returnToApp()`).
- Phone: screens are routes already. `unstable_settings.anchor = '(tabs)'` in
  `app/_layout.tsx` keeps the tabs under a screen opened from its address (web refresh, link,
  notification), so Back returns into the app.

## Layout rules

- Rows of tabs, chips or buttons that may not fit scroll sideways with `scrollbar-none
scroll-fade-x` (globals.css): the edge with more to show fades, so nothing looks cut off.
  Short rows that must all be visible (chat filter chips) wrap instead.
- The chat header is a container (`@container`): when it is narrow (details panel open) the
  less-used buttons step aside (`@max-[38rem]:hidden`) so the name stays readable.
- Only use colour classes that exist: `accent-2` (not `accent2`), `surface`, `surface-raised`,
  `surface-sunken`. A class with no CSS draws nothing (see-through panels).
- A `.web.ts` file must export everything its native twin does (`webVariants.test.ts`); a missing
  export left the phone web build on a blank screen.

## Who sees what

The workspace owner is the person SampConnect's console created the workspace for (role
`owner`). Only the owner sees and can open:

- AI Assistant (using it and its settings)
- Integrations (module keys, SMTP, calls, push, Stripe, SampForce calendar, messaging channels)
- Branding
- Billing and plans
- Administration (members and roles, devices, audit log, sign-in rules)
- Organization rules: chat themes and greeting cards, message editing, call backgrounds,
  recording and minutes retention, bulk recording backups, organization-wide analytics

Admins keep moderation and day-to-day oversight (end calls, delete any recording, supervise the
Client Inbox, manage everyone's tasks). Members and guests see only what they use.

### How it is enforced

- `OWNER_ONLY_PERMISSIONS` in `packages/contracts/src/permissions.ts` lists the owner's
  permissions. `tenantCan()` refuses them for any other role, whatever a saved permission policy
  says, and `cleanPolicy()` drops them from other roles when a policy is read. The owner can
  delegate them to super admins (full or custom access, docs/workspace-admins.md); that is the
  only way another person gets one. In Super admin →
  Permissions those cells are locked and say "Owner only".
- Every API route behind those areas checks one of them, so a direct URL or API call from a
  member or admin gets `403 FORBIDDEN`. `GET /v1/billing` and the organization recording and
  minutes settings are included.
- `ai.use` is a separate permission, granted to the owner by default. A super admin can grant it
  to other roles in Permissions; without it, `GET /v1/ai/status` reports the assistant as off and
  every assistant call is refused.
- Web: entries marked `ownerOnly` in `apps/web/components/workspace/modules.ts` are left out of
  the menu, the More sheet and the command palette, and the workspace sends anyone else who
  reaches one (an old link, an event) back to Home.
- Phone: admin screens and the assistant render `OwnerOnly` (`apps/mobile/src/components/OwnerOnly.tsx`)
  for anyone else, and their tiles and More rows are hidden.
- SampConnect's console (Super admin) is a separate app at its own address, never an entry in a
  workspace menu. Console admins keep every platform control there.

## Adding a feature

Before adding a menu item, see if it is a tab of an existing entry (`parent` in `modules.ts`)
or belongs in the account menu, the header or Settings. Mark admin areas `ownerOnly` and check
an owner-only permission on the server.
