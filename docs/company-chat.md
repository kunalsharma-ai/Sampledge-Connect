# One chat for a company that uses several Samp apps

Kunal, 2026-12-26: people of one company can chat with each other in SampConnect whichever Samp app they work in
(SampForce, SampCrew, SampBidx, SampTrek). Other companies stay invisible.

A company has **one SampConnect organization** with one link per app (`partner_orgs`, unique per organization and
partner). Everything below changes nothing for a company that uses one app.

## The one confirmation

When an app creates a client (`PUT /v1/partner/orgs/{id}`) that may be a company that is already here, from another app
or in SampConnect by itself (Kunal, 2026-12-28: never a second account), nothing is made. The app gets `409 CONFLICT` with `details.reason: "company_confirmation"` and tries again by itself, as it does
after any error. It is never told which company was found.

A Console operator answers once, in **Console → Connected apps → Same company?**

- **Same company:** the app is linked to the existing organization. Its next try gets that organization and its own
  module key. Joining cannot be undone from the Console.
- **A different company:** the app's next try makes a new organization, as before.

A company is suggested when the new owner is already a member there, when both owners share a company mail domain
(addresses such as gmail.com do not count), or when the names are the same without endings like "Pvt. Ltd.". Mail and
names never join anything by themselves.

`GET /v1/platform/partners/company-matches` and `POST …/company-matches/{requestId}` need the platform permission
`integrations.manage` and are written to both audit logs.

## One person, one account

People are matched by email inside the organization, so somebody who uses two apps has one account and one chat list.

|                            | Which app counts                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| Name, title, phone, email  | The app that knew the person first; the others only fill an empty title or phone         |
| Role                       | The highest of all apps. The organization's owner never changes                          |
| Deactivated or removed     | The account ends when no app has the person any more; that app can't open it before that |
| Organization name          | The company's first app                                                                  |
| Organization suspended     | When every app suspends it; before that only that app's own people are signed out        |
| Switches (calls, meetings) | On when one app switches it on; an app that says nothing does not count                  |
| Plan dates                 | The plan that lasts longest. The renewal text names that app                             |

## Here twice

Before 2026-12-28 an app made a second organization for a company that used SampConnect by itself, so its people got a
second account. **Console → Connected apps → Here twice** lists such companies. **Same company** puts them together:

- The organization people made in SampConnect stays (of two that apps made, the older one).
- Whoever has the same email in both keeps one account, the one in the organization that stays, with its password.
  Everyone else moves with their account as it is.
- Chats, messages, receipts, files, calls, calendar, projects and tasks move with their ids. Nothing is copied or sent
  again. Two SampConnect-only chats of the same two people: the old one becomes that app's chat, or a read-back group
  "Earlier chat" when the app's chat exists too.
- The app notices nothing: its key, calendar and "Sign in with SampConnect" go on working. People of the old
  organization are signed out once.
- The old organization is closed and cannot be opened again. Its bill, settings, audit log and compliance archive stay
  in it. Erasing the organization that stays erases it too.
- Not possible during a call there, under a legal hold, or when the organization that stays has too few user places.
  The card says so.
- It cannot be undone. A move that was interrupted shows **Finish** and goes on where it stopped.

`GET` and `POST /v1/platform/partners/company-doubles` (`integrations.manage`, both audit logs). Code:
`partner/company-doubles.service.ts`, `partner/org-merge.ts`. A new collection that holds an organization's own rows
belongs in the `MOVED` list there. Teams & Channels posts, social accounts, Creative Studio items, Knowledge Hub notes and My Calendar
come along; games, learning and other personal progress stay in the old organization.

## Notifications and names

People who share an app have a separate chat for each app: [app-chats.md](app-chats.md).

`GET /v1/me/partner-circle` lists the people of all the company's apps, so a message from a SampBidx colleague notifies
inside SampForce and the other way round. While the company uses several apps, `apps` says who uses which: SampConnect
shows small app logos next to the names, and a notification from someone in another app says so ("Lena Fox · SampBidx").

## Limits

- SampCrew's own notification feed (`workplace-activity`) lists only people SampCrew linked. Messages from colleagues in
  other apps notify through SampConnect's panel, not in that feed.

Tested in `apps/api/test/company-chat.test.ts` and `company-doubles.test.ts`.

**Put together by itself (2026-12-28).** When an app that already made its own organization for a company later proves the
owner's email (`emailProved`), and that email is the owner (or a company-domain admin) of exactly one other open
organization and is verified there, SampConnect moves the made organization into that one by itself, the same move as
**Same company**. The app's key keeps working. If anything doesn't match (not proved, two candidates, told apart, a move
already running), nothing moves and the Console asks as before. Audit: `platform.company_joined`, by `same proved owner`.
