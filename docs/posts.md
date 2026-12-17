# Posts and the Content Studio

Posts, reels, carousels, articles and more on SampConnect Network profiles, with a Create Post
studio, a feed and a **My content** manager. Built as phase 1 of Kunal's "Universal Content
Studio" brief. Part 2 adds the publishing calendar, the media editor, feed layouts (list, grid,
reels), profile post tabs and sharing a post to your story. Part 3 adds admin controls in the
database (see Admin controls).

Available in **both accounts**. Posts belong to the SampConnect Network profile:

- Personal (network) space: web sidebar _Feed_ and _My content_; phone _More → Posts_.
- Work space: the same entries. A work session acts as the network profile it is linked to
  (`PostsService.me`), so the same posts show in both. A work account that hasn't joined the
  network sees one _Join SampConnect Network_ button (API answers 403, `details.reason =
'not_linked'`).

## Formats

| Format      | Files                             | Notes                                                 |
| ----------- | --------------------------------- | ----------------------------------------------------- |
| text        | none                              | Words, hashtags, mentions; quote posts are text       |
| photo       | 1 to 10 images                    | Grid in the feed, swipe viewer                        |
| carousel    | 2 to 10 images and videos         | Slides with their own caption and alt text            |
| video       | 1 video, optional cover           | Title, watch time counted for insights                |
| reel        | 1 vertical video up to 90 s       | Record with the camera (web MediaRecorder, phone)     |
| audio       | 1 audio file, optional cover      | Voice notes, podcast clips                            |
| document    | 1 PDF / Word / PowerPoint / Excel | Open (PDF) and download                               |
| link        | none (optional image)             | Link card                                             |
| article     | optional cover image              | Headline, up to 40,000 characters                     |
| poll        | none                              | 2 to 6 choices, 1 day to 2 weeks, single or multiple  |
| event       | optional image                    | Start/end, place, joining link                        |
| celebration | optional image                    | Achievement, new job, promotion, milestone, birthday… |

Every post can also carry a location, a call-to-action button (label + link), hashtags added
outside the caption (for example from a saved set) and @mentions (by Connect ID). Limits are in
`packages/contracts/src/posts.ts` (`MAX_*`, `POST_MEDIA_COUNT`, `POST_MEDIA_TYPES`).

## Audience and controls (enforced by the server)

- **Who can see it**: Public, Followers (connections and followers), Connections, Close
  connections (people you pick), Only me. Private accounts, blocks (both ways) and suspended
  people are respected everywhere: feed, profile grid, hashtag pages, search, single post.
- **Who can comment** and **who can react**: everyone who can see it, connections and followers,
  connections only, people you pick (comments), or off.
- **Hide counts** (others don't see reaction counts or poll numbers), **reposts and quotes**,
  **sharing**, **downloads**, **embedding** (public posts only).
- Each post's `can` block tells the client what you may do; the API refuses the rest (403).

## Drafts, scheduling and publishing

- Publish now, **schedule** (any time up to a year ahead, stored with the time zone it was planned
  in) or save as a **draft** (drafts may be incomplete).
- A sweeper publishes due posts every 20 seconds (claimed atomically, so several API instances
  never publish twice). The author gets **Your scheduled post is live**, or **couldn't be
  posted** with the reason (the post moves to _failed_ and can be edited and retried).
- Scheduled posts take their place in feeds at publication time (`feedKey` is set when they go
  live).
- **Duplicate** makes a draft copy (files are shared, never deleted while another post uses them).
  **Archive** hides a post from everyone but you. **Pin** up to 3 posts to the top of your profile.
  Published posts can change words, title, captions, location, button, audience and controls;
  format and files stay as posted.

## Engagement and notifications

Reactions (Like, Love, Celebrate, Support, Insightful, Funny), comments with one level of
replies, comment likes, a pinned comment, reposts, quote posts, saves, poll votes, shares and
downloads. Each of these sends a notification (bell, pop-up, sound, push) to the right person:

`post_new` (followers, up to 500 per post), `post_reaction`, `post_comment`, `comment_reply`,
`comment_reaction`, `post_repost`, `post_quote`, `post_mention`, `post_published`, `post_failed`.

Notifications carry `postId`; tapping one opens the post (web: Feed with the post open; phone:
the post screen). They go to the network space and to the linked work account. Undoing an action
(unlike, unrepost, delete) removes its notification.

Every action emits Insights events (docs/insights.md): published, reaction, comment, reply,
repost, quote, save, share (value -1 when undone); clients add impressions, views, video watch
time and link clicks.

## Live sync and offline

- Every change emits `network:changed { scope: 'posts' }` to everyone who can see the post, on all
  their devices, including the linked work account.
- Web: lists are cached in IndexedDB and actions go through the durable network outbox with
  idempotency keys (`clientPostId`, `clientCommentId`). Uploads start as soon as files are added.
- Phone: actions are queued (`net.act`) and survive restarts; files picked for a post are kept in
  app storage and uploaded in order when it is sent (`postMedia`, `postCover`), then deleted.
  Reactions, saves, reposts and deletes show at once (laid over the cached list) and "Posting…"
  shows until a queued post is sent.

## Media editor

Every picture and video in the studio has an **Edit** button (web dialog
`components/posts/media-editor.tsx`, phone `components/posts/MediaEditSheet.tsx`):

- **Crop** (Original, 1:1, 4:5, 9:16, 16:9), zoom, pan, rotate, flip, start over. Pictures only.
  The crop is baked on the device (web canvas, phone `expo-image-manipulator`) and the new file
  replaces the upload, so every app sees the same picture.
- **Filters and Adjust** (brightness, contrast, saturation, warmth) are kept as a `look` on the
  media, not baked in. Apps draw them with the same colour matrix as chat backgrounds
  (`mediaLookMatrix`, SVG `feColorMatrix`), so the original stays untouched and can be changed
  later. Neutral looks are dropped by the server.
- **Trim** (videos and reels): `trim: {startMs, endMs}`, at least 1 second. Players start at
  `startMs` and stop or loop at `endMs`. A reel's played length must be 90 seconds or less: a
  longer video gets a 0 to 90 s trim and the editor opens on it. The server checks the trim
  against the uploaded video's duration.
- **Cover** (web): "Use this frame" saves the current video frame as the cover picture.

Limitation: the phone plays videos in their own colours (filters on video show on the web and in
thumbnails). Choosing a video frame as the cover is web-only; on the phone pick a cover picture.

## Share to your story

The studio's _Also share to your story_ switch (`story: true`) works for photo, carousel, video,
reel and text posts. When the post goes live (now, or when its schedule fires) the first picture
or video is copied into a 24-hour status with the same audience (`StatusService.fromPost`).
Deleting the post removes the story. Not allowed with _Only me_ or on quote posts.

## Publishing calendar

My content → _Calendar_ (web) and the calendar button in My content (phone): a month view of
published, scheduled, draft and failed posts from `GET calendar`. Drag a scheduled post or draft
to another day on the web (or _Move_ on the phone) to reschedule it. A scheduled post keeps its time of day; a draft is scheduled for 9:00.
"+" on a day (web) or _Plan a post_ (phone) opens the studio with that date pre-set.

## Feed layouts and profile tabs

- Feed layout toggle: **List**, **Grid** (3 columns) and **Reels** (full-height swipe player,
  autoplay muted, double-tap to like). Phone: List/Grid toggle and a Reels button
  (`app/posts/reels.tsx`).
- Profiles (web profile page, phone network profile) show the person's posts as a grid with tabs
  Posts, Photos, Videos, Reels, Articles, Events (`POST_TABS`). Empty tabs are hidden; private
  accounts you don't follow show a lock.
- `GET feed`, `GET discover`, `GET tags/:tag` and `GET by/:userId` take `?tab=` with those ids.

## Admin controls

Platform admins with `content.manage` (super admins, platform admins and moderators) set the
Content Studio rules in the super admin console's **Content** tab. They are stored in the
database (`platform_settings` `content`, migration `073-content-policy`), enforced by the API, and
read by the studio on web and phone (`GET /v1/network/posts/policy`), so pickers, hints and
checks match the server. Changes are audited and open studios update live.

| Rule            | Default                          | Range                                   |
| --------------- | -------------------------------- | --------------------------------------- |
| Formats         | all 12 on                        | at least one; existing posts stay       |
| Caption length  | 3,000 characters                 | 100 to 10,000                           |
| Article length  | 40,000 characters                | 1,000 to 100,000                        |
| Photos per post | 10                               | 2 to 20                                 |
| Hashtags        | 30 (caption and extra together)  | 0 to 60                                 |
| File types      | all (JPEG, PNG, WebP, GIF, ...)  | per kind: pictures, videos, audio, docs |
| Largest file    | 25 / 500 / 100 / 50 MB           | pictures, videos, audio, documents      |
| Reels           | 90 seconds                       | 15 to 180 seconds                       |
| Videos, audio   | no limit                         | 1 minute to 6 hours                     |
| Scheduling      | on, 365 days ahead, 200 per user | off, or up to 730 days and 1,000 posts  |
| Share to story  | on                               | on or off                               |
| Retention       | keep drafts and archived posts   | remove after 30 days to 2 years         |

- Files are checked when the upload starts and again when the post is published. Videos longer
  than the limit can be trimmed in the studio, which opens the editor on them.
- A scheduled post whose format was turned off (or whose files no longer fit the rules) fails at
  its time, and the author is notified.
- Retention runs hourly: drafts (and failed posts) not edited for the window, and posts archived
  for longer than it, are deleted with their comments, reactions and files.
- Each organization can also turn posting off for its members in Administration → SampConnect
  Network (_Posts, reels and articles_, `NetworkPolicy.allowPosts`). Their drafts still save.
- API: `GET/PUT /v1/platform/content-policy` (super admin), `GET /v1/network/posts/policy`
  (anyone posting). Contracts: `packages/contracts/src/content-policy.ts`. Tests:
  `apps/api/test/posts-admin.test.ts`.

## My content

Counts for every status (all, published, scheduled, drafts, archived, private) and every format,
plus reposts, saved posts and posts that mention you. Totals for reactions, comments, reposts and
saves. Search (words and hashtags), sort (newest, oldest, most engagement), grid or list, and bulk
actions (archive, unarchive, delete, comments on/off, reactions on/off, reposts on/off).

## Media links (issue #199)

Post files use signed links that last at least 10 minutes and are the same for everyone within
a 5-minute step (`stableSignedUrls`), so browsers and phones reuse what they downloaded. A feed
left open (or shown from the device cache) can outlive them: the web asks
`POST media-links` for a fresh link before one runs out or when a file fails to load
(`lib/post-media.ts`), so photos and videos never turn into broken images for other people.
Covers, audio and the Reels viewer renew the same way, and each renewal goes out with the token
of the account that shows the file (both accounts can be on the page). If a fresh link still
fails (bytes gone from the server, or a format the browser can't play, such as some iPhone
videos), the file shows a "can't be shown" tile with Try again and Download instead of a black
box.
The phone always loads files from the server address it signed in to (`ownServerLink`), even
when the server's public address setting names another host.

The Feed shows your **Followers / Following** on the right (search, Follow back in the
personal space), from `GET my-people`, which works from a work session too.

## API

All under `/v1/network/posts` (allowed for network and work sessions):

| Method and path                                                                      | What                                              |
| ------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `GET feed`, `GET discover`, `GET tags/:tag`                                          | Feed pages (`?before&limit&format&tab`)           |
| `GET trending`, `GET hashtags/mine`                                                  | Hashtags used in the last 14 days; your top ones  |
| `GET by/:userId`                                                                     | A person's grid, pinned first, counts per format  |
| `GET content`, `GET calendar`                                                        | My content (`?tab&sort&q&before`), calendar range |
| `GET me`, `GET people`                                                               | Posting identity; people you can pick             |
| `GET/POST hashtag-sets`, `PUT/DELETE hashtag-sets/:id`                               | Saved hashtag sets                                |
| `POST uploads`, `PUT uploads/:id/content`, `POST uploads/:id/complete`               | Files (scope `post:<userId>`)                     |
| `POST /`, `POST bulk`                                                                | Create (now/draft/schedule); bulk actions         |
| `GET/PATCH/DELETE :id`, `POST :id/duplicate`                                         | One post                                          |
| `PUT/DELETE :id/reaction`, `GET :id/reactions`                                       | Reactions                                         |
| `PUT/DELETE :id/repost`, `GET :id/reposts`                                           | Reposts                                           |
| `PUT/DELETE :id/save`, `PUT/DELETE :id/vote`                                         | Save, poll vote                                   |
| `POST :id/share`, `GET :id/media/:attachmentId/download`                             | Share count, signed download link                 |
| `PUT :id/pinned-comment`                                                             | Pin a comment                                     |
| `POST media-links` `{ attachmentIds }`                                               | Fresh links for files of posts you may see        |
| `GET my-people?kind=followers\|following&q=`                                         | Your followers / following (Feed side panel)      |
| `GET/POST :id/comments`, `PATCH/DELETE comments/:id`, `PUT/DELETE comments/:id/like` | Comments                                          |

Reports: `POST /v1/network/reports` with `targetType: 'post' | 'comment'`. Platform moderators
can remove posts and comments (docs/network.md → Moderation).

## Data

Migration `071-posts`: `posts`, `post_reactions`, `post_comments`, `post_comment_likes`,
`post_reposts`, `post_saves`, `post_poll_votes`, `post_hashtag_sets` in the network tenant.
It also lets `notifications.kind` be any string (with `postId`) and adds `post` and `comment` to
report targets. Phone cache: notifications gain a `post_id` column.

## Code

- Contracts: `packages/contracts/src/posts.ts`.
- API: `apps/api/src/posts/` (service, controller); tests `apps/api/test/posts.test.ts`.
- Web: `apps/web/components/posts/` (post-card, media, composer, feed-screen, content-screen),
  `apps/web/lib/posts.ts`.
- Web part 2: `media-editor.tsx`, `calendar-view.tsx`, `profile-posts.tsx`, `reels.tsx`.
- Phone: `apps/mobile/src/app/posts/` (feed, `[id]`, `new`, `calendar`, `reels`), `app/content.tsx`,
  `components/posts/` (`LookImage`, `MediaEditSheet`, `ProfilePosts`),
  `components/posts/PostCard.tsx`, `lib/posts.ts` (`POST_CREATE_ACTIONS` for the Create menu),
  `state/usePosts.ts` (`usePostFeed`, `usePost`, `usePostActions`).
