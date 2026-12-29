# Community Hub

Called Teams & Channels until 2026-12-28. Channels with a page, a company feed and a chat, for people who work together. Web, desktop and
phone, light and dark. Work accounts only: personal accounts keep the Feed and Communities.

Built in five stages. This page describes what works today.

| Stage | What                                                                                 | State |
| ----- | ------------------------------------------------------------------------------------ | ----- |
| 1     | Channel pages, create, Discover, follow, company feed, reported posts, menu settings | Done  |
| 2     | Announcement centre, scheduled posts, events with replies                            | Done  |
| 3     | Company social accounts, publishing with approval, one social calendar, brand hub    | Done  |
| 4     | Channel analytics with export, moderation queue, search, naming channels in posts    | Done  |
| 5     | Leaderboard, campaigns, channel library, the check of every role                     | Done  |

## Three parts, one screen

Kunal's rule: these stay separate inside, whatever the screen shows.

- **Internal channels**: a channel is the chat that was always there (`conversations`) plus its page
  (`hub_channels`, same id). Name, icon, members and roles belong to the chat, so nothing is kept twice.
- **Community feed**: posts of one company (`hub_posts`, `hub_comments` and what each person did).
  They never mix with the Connect feed (`posts`).
- **Social media accounts**: the company's own accounts elsewhere, on top of
  [Social publishing](social-publishing.md). See [Company social media](company-social.md).

## Channels

| Kind         | Who sees it           | From the start                                    |
| ------------ | --------------------- | ------------------------------------------------- |
| Company-wide | Everyone              | Everyone follows it; only its admins post         |
| Department   | Everyone or by invite | Can add everyone in the department                |
| Project      | Everyone or by invite | Members post                                      |
| Community    | Everyone              | Found in Discover                                 |
| Private      | By invite             | Its name shows nowhere to people who aren't in it |

- **Following** gives you its posts; **being a member** gives you the chat too. Following has four
  levels: all posts, important only, mentions only, muted.
- Who can post and who can comment is set per channel.
- A new channel is made in five steps: kind, details, look, rules, people. Channels that existed
  before have a page right away, with the usual settings of their kind. Migration `164-community-hub` adds the indexes.
- Chat settings (name, icon, people, archive) stay in the chat's own details, reached from the page.

## Feed and posts

- Kinds: update, question, poll, project update, achievement, launch, milestone, celebration, appreciation,
  event, announcement (channel admins). Good news gets a coloured ribbon. Up to 10 photos, videos or files.
- Nine reactions, on posts and on comments; comments with replies, emoji and up to 4 files, share into another channel, save, copy link, edit, delete,
  pin, drafts, `@people` and `#topics`. A shared post is shown only to people who can see the original.
- Views: For you, Following, Latest, Popular, Most discussed, Important; also Saved, My posts, Drafts.
  15 posts at a time, more while you scroll.
- Counts are real: a view is one person once, and a poll shows numbers after you vote or when it ends.
- What you write goes through [content safety](safety.md) first.

## Announcements

- Thirteen kinds: general, management, HR, holiday, policy update, recognition, important, emergency, event,
  business update, internal news, training, product or service. Important has an orange edge; only an emergency is red.
- **Urgent**: an emergency notifies everyone it is for at once, also people who muted the channel, and
  stays as a red strip above every screen (`GET /v1/hub/urgent`) until the person closes it, or confirms it when
  it asks for that. Without an end date the strip goes after 7 days.
- **Who it is for**: everyone who follows the channel, or only chosen teams and people. For everyone
  else a targeted announcement doesn't exist: not in feeds, counts, comments, topics, or by its address,
  and it can't be shared. Someone who can't open the channel doesn't get it either, also when chosen.
- **Confirming**: people press "I have read this". What still waits shows on the Home Feed, in the menu
  and under To confirm. It notifies people who muted the channel too. A confirmation can't be undone.
- **Who has read it**: its author and the channel's admins see read and not read, confirmed and not
  confirmed, and can remind the rest once an hour.
- **End**: after it, the announcement leaves the feeds and stays under Past.
- Saved in `hub_posts.announcement` and `hub_acks`; reads are the post's views (`hub_views`).

## Scheduled posts

Any post can go out later, up to a year ahead and 100 waiting at a time. Only its author sees it before. The server
publishes it as its author, with the rights they have at that moment. When it can't go out (they left
the channel, the rules changed), it goes back to Drafts with the reason and they are told. Each post is
claimed first, so several servers never publish it twice.

## Events & Activities

These are the calendar's [shared events](global-calendar.md), not a second system: same registration,
answers, guest list, reminders, files, video meeting and comments. The hub shows every event shared inside the
company that the reader may see (`list=work`). An event post holds only the event's id, so it always shows
its present state, and someone outside the event's audience sees that it isn't shared with them.
After an event starts, people who said "Going" can give it one to five stars. Who may publish to
everyone at work is the calendar's own rule (at first admins).

## Moderation

For people who run a channel, about their own channels; people with `community.manage` see every open one.

- **Queue**: what people reported and what a rule found. Keep, hide for now, or remove. Anyone can report a
  post or comment they can see, with a kind of problem or one of the company's rules. The author is told about
  the decision with the reason, and never who reported it.
- **Hide or remove**: hidden is out of sight until somebody decides, also when it was hidden by hand, so it
  always waits in the queue. A removed post can be brought back; a removed comment's words are deleted.
  Moderators can also turn a post's comments off, and then its author can't turn them on again.
- **Limit a person**: no new posts, or suspended (no posts, comments, reactions, votes or chat in the
  channel), for some days or until lifted, in one channel or in all (`community.manage`). They are told why.
  Admins of the channel can't be limited.
- **Rules**: up to 20, each only told, sent to the queue, or not published at all when its words are found
  (whole words, any case). Reports can also hide something by themselves after a chosen number of people.
  [Trust & Safety](safety.md) runs before all of this and can't be turned off here.
- **History**: every decision with who, when, why and the first words (`hub_mod_log`); it is never edited.

## Analytics

`GET /v1/hub/insights`: any period, compared with the one before it, for one channel or all that the reader runs.
Followers (new, lost, growth, kept, active), posts, views, reactions, comments, shares, engagement rate, channels,
departments, top posts. Download as Excel or PDF (`/insights/file`).

- Only recorded rows are counted. A person who follows five channels is one follower.
- Follower history starts on the day of migration `167-community-insights`; for days before it, new and lost
  followers show as unavailable, never as 0.
- Social media numbers stay on the Social media page and are never added to these.
- Feature `community.insights`.

## Search

`GET /v1/hub/search`: channels, posts, announcements, comments, people, events, files, social media posts and
topics, narrowed by channel, category, author, dates and kind. It starts from what the reader can open, exactly as
the feed does, so it never shows that something else exists. `@Channel name` in a post links to that channel.

## Leaderboard

- Points come from what people really did: posts, ideas, comments, reactions, votes, and what they got back.
  They are **counted when you look and never stored**, so a deleted post takes its points along.
- Nothing counts on your own posts, and each action has a limit per day.
- Boards for the last 7, 30 or 90 days or 12 months, for the company or one channel. The company board counts
  open channels only, so it can't give away a private one.
- Everyone can hide themselves. Weekly highlights show the best posts, the busiest channels and how many
  people took part, in the channels the reader can open.
- Badges come by themselves (an action and a number) or are given by people who run a channel. Points, limits,
  badges and the whole leaderboard are settings of the hub's managers.

## Campaigns

- A campaign has a goal, dates, a hashtag and one or more channels; the first one is its home and decides who runs it.
  Kinds: awareness, ideas, challenge, feedback.
- Posts with the hashtag in those channels belong to it. Ideas are posts of kind `idea`, with votes and an answer
  (being considered, planned, done, not now) from the people who run the campaign.
- **Results**: who took part, posts, ideas and votes inside the company. Social media posts with the hashtag
  are shown apart, with their real publishing state, only to people who may publish. A number a platform doesn't
  give says so.

## Channel library

- Files, links and call recordings worth keeping, by kind and topic, per channel, with search and pins.
- Nothing is copied: a file stays the file of its post or upload, and a recording keeps the rules of
  [Calls](call-records.md), so being in the library never opens it to more people.
- Members add; who added it and the channel's admins can change it.

## Who may do what

Checked by the server on every request (`apps/api/src/community-hub`), never only hidden on screen.
A channel you can't see answers "not found", also by its address.

| Who                                              | Can                                                                        |
| ------------------------------------------------ | -------------------------------------------------------------------------- |
| Everyone at work                                 | See, follow and join open channels; post where the rules allow             |
| Channel owner and admins                         | Change the page and rules, pin, moderate, see the channel's analytics      |
| `community.manage` (Super Admin; Admins with it) | The same in every open channel, the hub's menu, guidelines, Discover picks |

An Admin has `community.manage` only when the Super Admin switched **Community Hub** on for them. A private
channel stays closed to all of them unless they are in it, and Console Admins have no way in at all.
`apps/api/test/community-roles.test.ts` asks every route as ten kinds of account; a new route needs a line there.

Hub settings → **Who can do what** (`HubSettings.powers`) keeps four things for hub managers, or leaves them to
channel admins: announcements, urgent notices, keeping posts on top, and the social media links on the Company
page (hub managers only from the start).

The menu is a setting: entries can be renamed, ordered, hidden or kept for admins, and it decides who can start
channels. Plan switches: features `community.*` ([entitlements](entitlements.md)).

## Live and offline

Every change sends `hub:changed` and open screens read that part again. The phone keeps the last pages
to read offline; posts, comments, reactions, votes, saves and follows wait in its outbox. Adding files,
editing, deleting and channel settings need a connection.

## Code

- Contracts `community-hub.ts` and `community-engage.ts` (rules, schemas, texts), used by all three apps.
- Server `apps/api/src/community-hub`, routes `/v1/hub/*`.
- Web `components/community`, data in `lib/community-hub.ts`.
- Phone `app/channels`, `components/community`, data in `state/useCommunityHub.ts`.
- Tests: `packages/contracts/src/community-hub.test.ts`, `apps/api/test/community-hub.test.ts`,
  `community-announcements.test.ts`, `company-social.test.ts`, `community-care.test.ts`,
  `community-engage.test.ts`, `community-roles.test.ts`.
