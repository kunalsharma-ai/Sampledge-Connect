# Posts and the Content Studio

Posts, reels, carousels, articles and more on SampConnect Network profiles, with a Create Post
studio, a feed and a **My content** manager. Built as phase 1 of Kunal's "Universal Content
Studio" brief (PR 2 adds the calendar view, media editor, feed layouts, profile tabs and Stories
from the studio; PR 3 adds admin controls in the database).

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

## My content

Counts for every status (all, published, scheduled, drafts, archived, private) and every format,
plus reposts, saved posts and posts that mention you. Totals for reactions, comments, reposts and
saves. Search (words and hashtags), sort (newest, oldest, most engagement), grid or list, and bulk
actions (archive, unarchive, delete, comments on/off, reactions on/off, reposts on/off).

## API

All under `/v1/network/posts` (allowed for network and work sessions):

| Method and path                                                                      | What                                              |
| ------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `GET feed`, `GET discover`, `GET tags/:tag`                                          | Feed pages (`?before&limit&format`)               |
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
- Phone: `apps/mobile/src/app/posts/` (feed, `[id]`, `new`), `app/content.tsx`,
  `components/posts/PostCard.tsx`, `lib/posts.ts` (`POST_CREATE_ACTIONS` for the Create menu),
  `state/usePosts.ts` (`usePostFeed`, `usePost`, `usePostActions`).
