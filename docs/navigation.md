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
- **Work | Connect.** One switch groups the menu into two sides (see
  [Work and Social](#work-and-social)). It is navigation only: one inbox, one notification
  centre, one Contacts/People model and calls keep running whichever side is open.
- **Client Inbox is not in the menus.** Its data and screens stay.
- **Admin areas are the workspace owner's.** See [Who sees what](#who-sees-what).

## Work and Connect (Social)

Kunal 2026-12-16 (evening): the switch reads **Work | Connect** and the Connect side's Home is
**MySpace** ([home.md → MySpace](home.md#myspace)). Only the labels changed: internal ids stay
`social`, `home` and `network-home`, so saved sides, `/app?s=home` links and notifications keep
working (`/app?s=myspace` and `/app?s=connect` also open it).

Kunal (2026-12-16): Work is a calm, Teams-like place to talk and get work done; Social is for
engagement, recognition and community. The switch sits where the Work ⇄ Network switch used to
be: under the side bar's header on the web (stacked icons when the bar is collapsed), at the top
of the **More** sheet on a narrow window, and at the top of **Me** and **All settings and tools**
on the phone.

| Work (opens on Messages) | Connect (opens on MySpace)       |
| ------------------------ | -------------------------------- |
| Messages                 | MySpace                          |
| Calls                    | Feed (· My content)              |
| Contacts                 | Celebrations                     |
| Team status              | Insights                         |
| Community Hub            | Communities, VibeLive            |
| Calendar & Meetings      | Games (once the Games hub lands) |
| Projects                 | Network                          |
| Tasks                    |                                  |
| Approvals                |                                  |
| Work Analytics           |                                  |
| Knowledge Hub            |                                  |
| Vault (· Recordings)     |                                  |
| My Applications          |                                  |

- **My Calendar** ([my-calendy.md](my-calendy.md)) is in Connect, after MySpace: a person's own events,
  reminders and special days. Work meetings stay in Calendar & Meetings.
- **LIVE NOW** ([live-now.md](live-now.md)) is in Connect, after Network: who is online right now.
- **Learning Hub** ([learning-hub.md](learning-hub.md)) is in Connect only, after Brain Arena.
- AI Assistant, Workspace admin, Integrations, Billing, Branding and Security & Compliance are
  not menu entries: they are tabs of the one **Settings** area ([settings.md](settings.md)).
- **Vault** ([vault.md](vault.md)) replaced Files. It is its own entry in Work and is never part
  of Connect. Personal accounts have their own Vault in the same place. Old `?s=files` links open it.
- **Team status** is in Work, after Contacts (Kunal 2026-12-23; it was in Connect), and opens in
  your organization. Someone who arranged their Work menu finds it next to Contacts and can move
  it; the console's name and on/off choice for it still apply. Availability dots stay on every avatar in Work (Messages,
  Contacts, Calls).
- **My Applications** opens the workspace's other apps with single sign-on
  ([applications.md](applications.md)); its admin side is Settings → My Applications.
- **Tasks** and **Approvals** are two entries of the same hub (`TasksScreen` `mode`).
- **Nothing is missed on the other side.** The bell, pop-ups, incoming calls and push work the
  same on both sides. While Social is open, the Work button shows a red count of unread chats
  and missed calls.
- **Remembered per person on this device** (web `lib/menu-side.ts`, phone `state/menuSide.ts`).
  Not synced across devices on purpose, so a switch on the phone never flips the desktop.
- **Links follow the side.** A refresh, a copied `/app?s=` link, a notification or Back that
  opens a section of the other side switches the menu to it (`sideOf()` in `modules.ts`, phone
  `sideOfPath()`). Shared screens (Settings, profiles, Notifications) keep the open side.
- Pressing **Work** always opens Messages; pressing **Connect** always opens MySpace.

**Business** is a third button on the same switch, shown only to people the workspace owner
gave Business to (after SampConnect turned it on for the workspace). It opens on Business Inbox
and holds Business Inbox, CRM and Business profile. Business entries never appear in Work. See
[business.md](business.md).

Code: `WORK_ENTRIES`, `SOCIAL_ENTRIES`, `BUSINESS_ENTRIES`, `menuForSide()`, `sideOf()` in
`apps/web/components/workspace/modules.ts` (tests next to it); the switch is
`components/workspace/side-switcher.tsx`. Phone: `state/menuSide.ts`, `components/SideSwitch.tsx`.

### Your menu order

Everyone arranges their own Work, Connect and Business menus (Kunal 2026-12-23): **Arrange menu**
at the bottom of the side menu, in the More sheet, in Settings → Appearance, and **Arrange** on
the phone's Connect tab. Drag a section, or use its up and down arrows (keyboard and screen readers),
or Move to top. It saves by itself; **Restore default order** puts one side back.

- Saved as `appearance.menuOrder` (`{ work?, social?, business? }`, lists of section ids), so it
  belongs to the person, syncs to all their devices and linked accounts, and is queued offline
  like the rest of the appearance record. Nobody else's menu changes.
- It only **sorts**. The console's names, hidden and locked sections, plans and roles are applied
  first; an id you may not open is ignored, a section you never placed keeps its default spot.
- Restore default saves an empty list, not a missing one, so a restore made offline still wins.
- The console decides who may use it with the feature key `personalisation.menu_order`. When it is
  off the buttons disappear and the default order is used; the saved order is kept.
- The phone's bottom bar tabs stay where they are; the order is for the section tiles.

Code: contracts `menu-order.ts`, web `menu-order-dialog.tsx` and `menuForSide(list, side, mine)`,
phone `state/menuTiles.ts` and `app/arrange-menu.tsx`.

### Your own icons

Right-click a section or a side of the switch, or use the icon button in Arrange menu (phone: hold a tile on Connect), to change its icon. A new section needs a row in the icon registry: see [iconverse.md](iconverse.md).

### Switch animation

Tapping the switch plays a short picture while the menu changes (web, desktop app and phone):

- **Connect** (~0.68s): a warm orange-pink-violet burst grows from the tapped button, a ring and
  sparkles fly out, and a "Connect · Your People. Your Moments. Your World." chip pops in the
  middle. The new menu entries pop in one after another.
- **Work** (~0.56s): one clean sweep in the accent colour crosses the screen left to right with a
  bright leading edge, and a "Work · Focus on what matters today" chip slides up. The menu
  entries slide in from the left.
- **Business** (~0.72s): a teal burst from the tapped button, bars that grow like a sales chart
  with a gold trend line over them, and a "Business · Customers, campaigns and sales" chip.
- The switch itself has one thumb that slides to the side you picked.

Rules:

- Only the person's own tap plays it. A link, notification, Back or shortcut that moves to the
  other side switches quietly, so nothing flashes on its own.
- Navigation only, as before: the menu and screen change at once underneath; the picture never
  delays them and never blocks a click (pointer-events off, touches pass through on the phone).
- Only transform and opacity animate (GPU, no layout shifts); the layer is removed when done. A
  quick second tap restarts it cleanly (the menu cascade restarts too).
- It plays on **every** tap, in every theme. With reduced motion (the device setting, or
  Appearance → Motion → Reduced) a gentle version plays instead of nothing: a soft colour wash
  and the side's chip fade in and out (~0.52s), with no movement, scaling or sparkles. Motion →
  Full plays the full picture even when the device asks for less.
- Why it once seemed to play only sometimes (fixed 2026-12-19): on the web the layer lived inside
  each loaded account, and a tap often hands the screen to the other account (Connect opens
  MySpace in the network account), so the picture was hidden or unmounted part-way. It is now
  mounted once per page in `app/app/page.tsx`, outside both accounts. On the phone the clock
  started in the tap handler, racing the new tab's first render, so the overlay often appeared
  after the animation had finished; it now starts once the overlay is drawn. And reduced motion
  (Windows "Animation effects" off, Android "Remove animations", iOS Reduce Motion) used to show
  nothing at all.

Code: web `lib/side-transition.ts` (play/listen, sparkle layout, tests next to it),
`components/workspace/side-transition.tsx` (`SideTransitionLayer`, mounted once in
`app/app/page.tsx`), styles `.sc-sx-*` and `html[data-side-switch]` in `app/sections.css`. Phone:
`chooseSide(side, origin)`/`onSidePlay` in `state/menuSide.ts`, `components/SideTransition.tsx`
mounted in `app/(tabs)/_layout.tsx` (Animated, native driver).

### Switch layout

Every side gets an equal share of the switch and the sliding highlight is exactly one share, so it
can never cover a neighbour, whatever the width, the language or the text size. With three sides
(Work, Connect and Business) the icon sits over a small name, so all three names stay visible in
the side bar and on the phone; a name that is still too long ends in "…". Unread counts stay inside
their own share. Right-to-left languages mirror the order and the direction the highlight slides.

Before 2026-12-26 the open side was 2.4 times as wide as the others. The highlight and the buttons
worked that width out differently (the buttons added their own padding), so the highlight ran into
the next icon.

### Switch sounds

Tapping the switch plays a short sound with the picture, a different one for each side (Kunal
2026-12-26). All three are SampConnect's own, made by
`node scripts/make-ringtones.mjs --encode --only=switch`:

- **Work**: a clean sweep and two sure wooden notes.
- **Connect**: a bubble that bursts into a quick, warm run of sparkles.
- **Business**: three rising steps, like the chart bars, closed by a golden chime.

Rules (`sideSwitchSound()` in contracts `notification-prefs.ts`, shared by web and phone):

- Only the person's own tap plays it, and only when the side really changes. A link, notification
  or Back switches silently, like the picture.
- **Settings → Notifications and sounds → Sounds → Switch sounds** turns it off
  (`notificationPrefs.switchSounds`, on by default, synced to every device). It uses the
  notification volume, and is silent while Notification sounds are off, while muted from the header
  and in quiet periods. With both accounts loaded, a mute in either one silences it.
- Never during a call, where the microphone would pick it up. The phone follows its silent switch.
- A quick second tap replaces the first sound instead of playing over it.
- The app switch inside a chat follows the same rules, with a sound for each app (app-chats.md → Switch sounds).

## Web

### Main menu

The side menu always starts minimized (icons only) when the app opens. Anyone can expand it with the `»` button at the bottom and it stays that way while the app is open; the next time the app opens (or the page is reloaded) it starts minimized again. This is not saved, on purpose (Kunal, 18 Dec 2026). The desktop app uses the same web screen; the phone has bottom tabs and no side menu.

Listed in the order of each side above. Every entry:

| Entry               | Tabs inside it                                                      |
| ------------------- | ------------------------------------------------------------------- |
| Home                |                                                                     |
| Messages            | Chats, filters, archived chats, personal space                      |
| Calls               |                                                                     |
| Contacts            | Both accounts, colleagues once                                      |
| Network             | Find and connect with people outside your company (Network)         |
| Communities         | Network                                                             |
| Feed                | Feed · My content                                                   |
| Community Hub       | Its own menu inside ([community-hub.md](community-hub.md))          |
| Calendar & Meetings |                                                                     |
| Projects            |                                                                     |
| Tasks               | Overview, My tasks, Assigned by me, Watching, Boards, Reports       |
| Approvals           | Waiting on me, My requests, Watching, Decided                       |
| Vault               | Files · Recordings                                                  |
| Celebrations        |                                                                     |
| Work Analytics      |                                                                     |
| Insights            | Personal and social activity only                                   |
| Your Voice          | Start, My Voice, IdeaSphere, Kudos Corner, Quick Answers, Team desk |
| AI Assistant        | Owner, or a Super Admin with AI powers                              |
| Console Admin       | SampConnect Console Admins only                                     |

Messages, Calls, Contacts and Notifications merge both accounts, with Internal and External
labels. A personal account (no organization) sees the Network entries only.

### Header (top bar)

The bar across the top (section name, Search or jump to, light/dark, colours, language,
mute and the notification bell) **starts hidden every time the app opens** (Kunal
2026-12-18). A small tab at the top centre (`top-bar-show`) shows it; it sits in its own 24 px
strip, because a tab floating over the screen covered titles and took taps meant for tabs; it then stays until
the app is closed, or until the ⌃ button at its end (`top-bar-hide`) hides it again. The
choice is deliberately not saved, the same as the side menu. While hidden, the tab carries
the unread notification count of both accounts, so nothing is missed. Search stays on ⌘K.
The feedback shortcut ([your-voice.md](your-voice.md)) sits in the bar, and in the strip while
the bar is hidden.
Code: `TopBar` / `ShowHeaderTab` in `apps/web/components/workspace/top-bar.tsx`.

### Account menu (your name at the bottom left)

View profile · Scan Profile · status message · Availability (with "keep it for", reset, quiet
hours) · Clear status · Saved · Settings · Help & feedback · Sign out.

On a narrow browser window the same items sit at the top of the **More** sheet.

**Settings** opens the one Settings area with every setting in groups (Your account, App and
communication, Workspace, Help). See [settings.md](settings.md).

## Phone

Five tabs that never change (Kunal 2026-12-27): **Home · Connect · Create (+) · Notifications ·
My Space**. The app opens on Home. The Work | Connect | Business switch sits inside Connect and
only chooses which sections are listed there; it never changes the bar or moves you by itself.

- **Home**: search, greeting and mood, your shortcuts, then the cards of MySpace on the web
  (home.md). Customise Home orders, hides and pins the cards.
- **Connect** (`app/(tabs)/connect.tsx`): Find a feature, your shortcuts (Edit, up to 8, synced as
  `appearance.menuOrder.shortcuts`), the switch, then that side's sections in named categories
  (`lib/connectHub.ts`). A category shows one row until "Show all". It lists only what
  `useMenuTiles` allows; a section no category knows goes under More, so a new one is never lost:
  add its key to `HUB_CATEGORIES`.
- **Messages, Calls, People, Business Inbox and CRM** keep the bottom bar, light up Connect and have
  a back arrow to it. Hold the Connect tab to jump straight to Messages.
- **My Space** (`app/(tabs)/profile.tsx`): your profile, posts and media, saved things, documents,
  connections, groups, calendar, privacy and settings (with Sign out). No work sections.
- A section with no screen on the phone has no tile: nothing opens a "planned" page.

### Never move someone by surprise

- `lib/tabs.ts` is the one place that says which tab a screen belongs to and what is above it.
  Android Back follows the tabs you visited, then the tab above, and leaves the app from Home.
- Opening something of your other account closes one local database and opens the other. The tab
  you were on is remembered and put back underneath, behind a calm cover
  (`lib/accountSwitch.ts`, `components/AccountSwapCover.tsx`). Never `replace('/')` after a swap.
- A tapped notification opens once (`lib/push.ts`), with its own tab under it.
- When something can't open, say so where the person is. Never send them to another tab.

## Refresh keeps your place

- Web: the open section and chat live in the address bar, `/app?s=<section>&c=<conversationId>`
  (`c` for Messages and Community Hub). A refresh, a copied link or a new tab opens the same
  place; Back and Forward move between sections. Code: `apps/web/lib/section-url.ts`, and the
  "Keep the address bar" effect in `workspace.tsx`.
- One-shot link keys (`meeting=`, `post=`, `billing=`, `profile=`, `call=`…) are removed with
  `dropQueryKeys()` once handled, never by replacing the whole address (that used to drop the
  section, so a refresh went Home).
- Sections that depend on an answer from the server (console, compliance) wait for it before
  deciding you can't open them, instead of bouncing you Home on refresh.
- Signed out on `/app?s=calls`: after signing in you land on Calls again (`returnToApp()`).
- The address must settle. Two effects that pick the open chat may never disagree: an effect
  that picks a chat on its own (top of the inbox, Community Hub) only picks one the other
  effects keep open, so never a chat you deleted, archived or aren't in (`defaultChatOf()`,
  `channelToShow()` in `lib/chat-switch.ts`). Community Hub once re-picked a channel you had
  deleted while "Delete chat" kept closing it, so the address flickered hundreds of times a
  second. Check: `e2e/channels-url.spec.ts` counts address writes after the screen settles.
- Phone: screens are routes already. `unstable_settings.anchor = '(tabs)'` in
  `app/_layout.tsx` keeps the tabs under a screen opened from its address (web refresh, link,
  notification), so Back returns into the app.

## Layout rules

- Nothing floats over a title, tab or search box. A control that must always be there gets its own
  space (the Show header strip) or sits in the row (the (i) mark beside a title).
- On phones a text block next to buttons in a wrapping row keeps at least 9rem (globals.css), so
  the buttons move to the next line instead of squeezing the text to one word per line.
- Rows of tabs, chips or buttons that may not fit scroll sideways with `scrollbar-none
scroll-fade-x` (globals.css): the edge with more to show fades, so nothing looks cut off.
  Short rows that must all be visible (chat filter chips) wrap instead.
- The chat header is a container (`@container`): when it is narrow (details panel open) the
  less-used buttons step aside (`@max-[38rem]:hidden`) so the name stays readable.
- Only use colour classes that exist: `accent-2` (not `accent2`), `surface`, `surface-raised`,
  `surface-sunken`. A class with no CSS draws nothing (see-through panels).
- A `.web.ts` file must export everything its native twin does (`webVariants.test.ts`); a missing
  export left the phone web build on a blank screen.
- Grids holding form fields set their columns (`grid-cols-1 sm:grid-cols-2`). A bare `grid`
  sizes its one column to the widest content, so a long time zone list pushed the Settings
  profile form off a phone screen.

## Loading sections

- Sections most people rarely open (games, streaks, publishing, avatar, business, admin,
  billing, branding, compliance, integrations, calendar, recordings, projects, tasks, files,
  search, analytics, insights, feed, content, team status…) load on first open from
  `components/workspace/lazy-sections.tsx` (`next/dynamic`). Messages, Calls, Contacts, Home,
  MySpace and People stay in the main bundle. A new section screen goes there too.
- Every section renders inside `SectionErrorBoundary` (components/error-boundary.tsx): a crash
  shows "This screen couldn't open" with Try again / Reload, the rest of the app keeps working,
  and the error is reported (docs/monitoring.md → Errors in the apps). A missing script file
  after an update reloads the page once instead. `/app` has `app/app/error.tsx` as the last
  line of defence.
- Parts around the whole app that load later (watchers, call screens, windows, the match finder)
  load through `steady()` (`lib/on-demand.tsx`; `onDemand` and `later` do it already): without a
  connection they wait and try again, because an error there would replace the whole app.
- Search opens in the work account (`accountOf('search') === 'work'`): the API searches
  organization data only and refused the network account (403 on the phone).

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
  delegate them to Super Admins (full or custom access, docs/workspace-admins.md); that is the
  only way another person gets one. In Console →
  Permissions those cells are locked and say "Owner only".
- Every API route behind those areas checks one of them, so a direct URL or API call from a
  member or admin gets `403 FORBIDDEN`. `GET /v1/billing` and the organization recording and
  minutes settings are included.
- `ai.use` is a separate permission, granted to the owner by default. A Console Admin can grant it
  to other roles in Permissions; without it, `GET /v1/ai/status` reports the assistant as off and
  every assistant call is refused.
- Web: entries marked `ownerOnly` in `apps/web/components/workspace/modules.ts` are left out of
  the menu, the More sheet and the command palette, and the workspace sends anyone else who
  reaches one (an old link, an event) back to Home.
- Phone: admin screens and the assistant render `OwnerOnly` (`apps/mobile/src/components/OwnerOnly.tsx`)
  for anyone else, and their tiles and More rows are hidden.
- SampConnect's console (Console Admin) is a separate app at its own address, never an entry in a
  workspace menu. Console Admins keep every platform control there.

## Adding a feature

Before adding a menu item, see if it is a tab of an existing entry (`parent` in `modules.ts`)
or belongs in the account menu, the header or Settings. Mark admin areas `ownerOnly` and check
an owner-only permission on the server.
