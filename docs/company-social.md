# Company social media and the company page

Teams & Channels → **Social media** and **Company page**, web and phone, work accounts only. The
company connects its own accounts on Instagram, LinkedIn, X, Facebook, Pinterest and the others,
writes once for all of them, and its colleagues see what was published in SampConnect too.

## One engine, two owners

It uses the [Publishing](social-publishing.md) engine: the same platforms, adapters, queue, retries,
checks and screens. A row in `social_accounts`, `social_posts` and `social_deliveries` with
`company: true` belongs to the workspace; every other row belongs to one person. Personal requests
never return company rows and the other way round.

| What                 | Address                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| Accounts and posts   | `/v1/hub/social`: the same routes as `/v1/social-publishing`                                     |
| Only for the company | `PUT settings`, `GET history`, `GET calendar`, `POST accounts/:id/sync`, `POST posts/:id/review` |
| Company page         | `GET` and `PUT /v1/hub/brand`                                                                    |

On the web and the phone the screens are shared: `SocialSpaceProvider` says whose accounts they use.

## Who may do what

| Person                                      | May                                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Runs the hub (`community.manage`)           | Connect, sync and disconnect accounts, approve posts, choose who publishes, edit the company page |
| Chosen to publish (a person, or their team) | Write posts, change their own, see the calendar and the numbers                                   |
| Everyone else at work                       | Read the company page and what is published in a channel                                          |
| Guests                                      | Nothing here                                                                                      |

The server checks each request. A company draft is visible only to its author.

## Approval

On by default: what a chosen publisher writes gets the status **Waiting for approval** (`review`) and
the people who run the hub are told. They approve it, or send it back with a note, and the author is
told. Approving names the version that was read (`seen`), so nobody approves words that changed
meanwhile. An approved, scheduled post that is edited waits again.

## Calendar

Every company post that goes out or went out, in one month: when, on which platforms, who wrote it and
how it went. The web has a grid with filters for platform and status, and a plus on each day; the phone
has the same as a list by day.

## Also in SampConnect

A post can name a channel. Once it is published somewhere it appears there as a normal post of its
author, with **Also on** links to the platforms. People who follow the channel see it in their feed.
It goes through [content safety](safety.md) like every post, and only channels the writer may post in
can be chosen.

## Company page

Cover, one line, about, website, the channel to follow, social media links, important announcements and
the latest posts. The name and logo come from Settings → Branding. Connected accounts show by
themselves; handles of other accounts can be typed. Those are links only and say nothing about followers.

## Honest numbers

- Followers and engagement are what the platform reported, with the time of the last sync. When a
  platform doesn't say, the screen says **Unavailable**. Nothing is estimated.
- `social_stats` keeps one follower count per account per day, for growth later.
- Accounts can only be connected once the platform's app keys are in Settings → Integrations → Social
  publishing. Until then the screen says so.

## Not possible today

- Documents (PDF carousels) on LinkedIn: the adapter doesn't support them yet.
- LinkedIn followers need a permission that LinkedIn grants per app; without it: Unavailable.
- Reddit, Discord, TikTok and Tumblr give no follower count through the permissions used here.
- LinkedIn connects company pages only, not somebody's personal profile.

## Records

Connecting, reconnecting, disconnecting and expired connections are kept in the audit log and shown under
Accounts → Connection history. Tokens are encrypted and never leave the server. Migration
`166-company-social`. Tests: `apps/api/test/company-social.test.ts`.
