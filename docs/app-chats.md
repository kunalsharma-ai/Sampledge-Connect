# A separate chat for each Samp app

Kunal, 2026-12-27: in a chat with someone, pick which Samp app you are talking in. What you write in SampForce lands
only in that person's SampForce chat, and a personal chat stays in SampConnect.

## What people see

- **The switch ("Send to").** A chat with a colleague who uses a Samp app has a switch with the app logos:
  SampConnect, then every app **that person** uses, then Social (when it is available). You don't need to use or open
  that app yourself (Kunal, 2026-12-28). Each is its own chat with its own
  history, files, theme and unread count. The colours, your bubbles, the message box and Send follow the app.
- **The list.** One row per person, with the logo and name of the app that has something new (else the newest). Chips
  above the list show one app's chats only.
- **Notifications and calls** name the app: "Asha Rao · SampBidx".
- **Inside an app** (SampConnect opened in SampForce and so on) there is no switch: people see that app's chats only.
- **Only in SampConnect.** The SampConnect side never shows in any app. Social is stricter still: it is outside the
  organization (messaging.md → Work and Social mode).

- **Switching** has a picture and a sound. The tab opens to its logo and name, the logo lands in the middle of the chat
  with a ring and sparks in the app's colours, the whole chat background becomes the app's, and its own sound plays.
- **Nothing overlaps while switching** (Kunal, 2026-12-27). The messages you leave go first, the logo plays alone, then
  the other side's messages come in (web `data-switch`, phone `HiddenInBurst`). Only one switch sound plays at a time: a
  new tap stops the last one. With many apps the row scrolls, and a long name ends in "…".

## Adding an app

Kunal, 2026-12-27: apps added later get their own separate chat, with their logo, without a new version of SampConnect.

**SampConnect Console → Platform configuration → Partner links → Samp apps → Add an app** (Console Admins who manage
integrations):

1. Give its name, logo (PNG, JPEG, WebP or SVG), colour and sound. The preview shows and plays the switch.
2. Further down the same page, **make its key** and enter its address. The app's team puts the key in the app and
   connects as described in sampforce-partner.md, with `/v1/partner/...` and `/v1/integration/launch`.
3. Link its companies: the app creates them, or link one that is already here. People see it on
   the switch of everyone the app linked, in the list's chips, in notifications and in calls.

- The **short id** (`sampdesk`) is in chats, keys and links, so it never changes. The name, logo, colour and sound can
  change at any time, for the four apps that come with SampConnect too ("Use the official logo" goes back).
- Changes reach open web and phone apps at once, and the rest when they next connect. The last list is kept on the
  device for offline use. An app without a logo shows its first letter on its colour.
- The colour is darkened when white text would not be readable on it. Logos are turned into a square PNG in the
  Console, and the server takes only real PNG, JPEG or WebP pictures up to 256 KB.
- People only get the names of the apps their own company uses (`GET /v1/me/samp-apps`). Logos are public pictures.
- An app can be removed until it gets its first key. After that people may have chats in it: turn its key off instead.
- What an app from the Console does **not** get: SampForce's calendar and single sign-on, SampCrew's workplace view, and
  a card in the workspace's own Integrations screen. Those are written for one app each.

## Switch sounds

Every side has its own short sound (all under a second, made for SampConnect by
`node scripts/make-ringtones.mjs --encode --only=switch`): SampConnect a warm bubble, SampForce **Spark**, SampCrew
**Together**, SampBidx **Deal**, SampTrek **Path**, Social the Connect sparkles. New apps start with **Glow**; Spring, Wave
and Crystal are free to pick. The rules are those of the Work | Connect | Business switch (navigation.md → Switch sounds):
only your own tap, only when the side changes, never during a call, and the same **Switch sounds** setting, volume, mute
and quiet periods. With reduced motion the logo, ring and sparks do not play; the sound still does.

## Rules

- A direct chat may carry `app`; there is one chat per pair and app (`dmKey` `a:b:<app>`), and one without an app.
- The apps on the switch are the ones that linked the **other** person and still have them active. The server checks
  this whenever a chat is made or written in, not only the screen, and says "This person isn't in SampBidx, so a message
  can't reach them there."
- Who gets such a message can answer in the app. The sender reads the answer in SampConnect, in the same chat.
- Guests (an app's support and Console people) are the exception: both must use the app.
- When the other person leaves an app, or the app is suspended, that chat stays readable but you cannot write in it.
- Starting a chat without naming an app opens the one used last. With no chat yet, it is SampConnect-only.
- Colleagues who share **no** app keep their SampConnect chat, and it still shows inside their apps (company-chat.md).
- Groups and channels do not belong to an app and show everywhere, as before.
- Admins get nothing new. The Console never reads messages; the compliance archive treats app chats and the SampConnect
  side as work chats, as before.

**Chats from before** (migration `159-app-chats`) are given to the app both people use, or to the company's first app
when they share several, because that is where they already showed. No message is moved.

## What each Samp app has to do

Nothing for the basics: a session launched inside an app is tied to it by the module key that made it, and the server
filters the list, sync, live events, search and notifications. Worth checking in SampForce, SampCrew, SampBidx and
SampTrek:

1. **Launch inside the app** with `view: 'embed'`, or `mode: 'workplace' | 'communication'`. A full SampConnect opened
   in a tab (`view: 'tab'`, full mode) is not tied to the app and shows the switch.
2. **Chat buttons on a person** send `withUser: { externalUserId }`. It opens that person's chat in this app. A saved
   `conversationId` of another app's chat, or of a SampConnect-only chat, now answers 404.
3. **Keep people up to date** through `PUT /v1/partner/orgs/{id}/people`. An app shows on the switch only for people it
   linked, and goes when it marks them inactive.
4. **Own notification feeds** (SampCrew's `workplace-activity`) list only that app's direct chats.
5. **Pass on the launch address as it is.** It now carries `app=<app>`: SampConnect inside an app has its own sign-in and
   offline copy, apart from the full SampConnect and the other apps in the same browser. People already signed in inside
   an app move to it by themselves with the next launch.

## Code

- Contracts `partner-apps.ts` (the list of apps, colours, sounds) and `app-chats.ts` (`pickSideChat`, `hiddenInApp`). API
  `partner/samp-apps.service.ts` (collection `samp_apps`; migration `160-samp-apps` opens the old fixed lists of app ids). API
  `conversations/app-links.service.ts` (who uses which app) and `hiddenHere` in the conversations service; sessions carry `viaApp`.
- Web `components/platform/samp-apps.tsx` (Console), `lib/partner-apps.ts`, `lib/app-chats.ts`, `lib/workplace.ts` (`launchApp`), `components/workspace/chat-dock.tsx`. Phone `state/usePartnerApps.ts`, `lib/appChats.ts`,
  `components/ChatDock.tsx`, `components/SideBurst.tsx`.

Tested in `apps/api/test/samp-apps.test.ts` (an app that did not exist before), `apps/api/test/app-chats.test.ts`, `packages/contracts/src/app-chats.test.ts`,
`apps/mobile/src/lib/appChats.test.ts` and `apps/web/e2e/chat-modes.spec.ts` (Work and Social).
