# A separate chat for each Samp app

Kunal, 2026-12-27: in a chat with someone, pick which Samp app you are talking in. What you write in SampForce lands
only in that person's SampForce chat, and a personal chat stays in SampConnect.

## What people see

- **The switch.** A chat with a colleague who shares a Samp app with you has a switch with the app logos:
  SampConnect, then every app you **both** use, then Social (when it is available). Each is its own chat with its own
  history, files, theme and unread count. The colours, your bubbles, the message box and Send follow the app.
- **The list.** One row per person, with the logo and name of the app that has something new (else the newest). Chips
  above the list show one app's chats only.
- **Notifications and calls** name the app: "Asha Rao · SampBidx".
- **Inside an app** (SampConnect opened in SampForce and so on) there is no switch: people see that app's chats only.
- **Only in SampConnect.** The SampConnect side never shows in any app. Social is stricter still: it is outside the
  organization (messaging.md → Work and Social mode).

## Rules

- A direct chat may carry `app`; there is one chat per pair and app (`dmKey` `a:b:<app>`), and one without an app.
- The apps on the switch are the ones that linked both people and still have both active. The server checks this
  whenever a chat is made or written in, not only the screen.
- When one of the two leaves an app, or the app is suspended, that chat stays readable but nobody can write in it.
- Starting a chat without naming an app opens the one used last. With no chat yet, it is SampConnect-only.
- Colleagues who share **no** app keep their one chat, and it still shows inside their apps (company-chat.md).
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

- Contracts `app-chats.ts` (colours, `pickSideChat`, `hiddenInApp`). API `conversations/app-links.service.ts` (who uses which app) and
  `hiddenHere` in the conversations service; sessions carry `viaApp`.
- Web `lib/app-chats.ts`, `lib/workplace.ts` (`launchApp`), `components/workspace/chat-dock.tsx`. Phone `lib/appChats.ts`, `components/ChatDock.tsx`.

Tested in `apps/api/test/app-chats.test.ts`, `packages/contracts/src/app-chats.test.ts`,
`apps/mobile/src/lib/appChats.test.ts` and `apps/web/e2e/chat-modes.spec.ts` (Work and Social).
