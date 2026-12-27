# One chat for a company that uses several Samp apps

Kunal, 2026-12-26: people of one company can chat with each other in SampConnect whichever Samp app they work in
(SampForce, SampCrew, SampBidx, SampTrek). Other companies stay invisible.

A company has **one SampConnect organization** with one link per app (`partner_orgs`, unique per organization and
partner). Everything below changes nothing for a company that uses one app.

## The one confirmation

When an app creates a client (`PUT /v1/partner/orgs/{id}`) that may be a company another app already has here, nothing
is made. The app gets `409 CONFLICT` with `details.reason: "company_confirmation"` and tries again by itself, as it does
after any error. It is never told which company was found.

A Console operator answers once, in **Console → Partner links → Same company?**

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

## Notifications and names

People who share an app have a separate chat for each app: [app-chats.md](app-chats.md).

`GET /v1/me/partner-circle` lists the people of all the company's apps, so a message from a SampBidx colleague notifies
inside SampForce and the other way round. While the company uses several apps, `apps` says who uses which: SampConnect
shows small app logos next to the names, and a notification from someone in another app says so ("Lena Fox · SampBidx").

## Limits

- A company that **already** has two organizations with chats in them (for example SampForce and SampCrew, both live) is
  not merged. The confirmation is for apps that join from now on.
- SampCrew's own notification feed (`workplace-activity`) lists only people SampCrew linked. Messages from colleagues in
  other apps notify through SampConnect's panel, not in that feed.

Tested in `apps/api/test/company-chat.test.ts`.
