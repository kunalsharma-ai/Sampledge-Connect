# Community Posts

News from us to the members: words, pictures, a video, a reel or links. Only MADP writes them (Kunal, 2026-12-30). The section
is the same in SampConnect's own app and in the dashboards of MADP's panels.

- **Communities**: Consumer, Business Professional, Healthcare Professional, Caregiver and Patient to begin with. MADP makes
  more, changes, orders, switches off and deletes them.
- **Posts**, **Reels** and **Saved** are the tabs; a community opens from its button. One search box.

Code: `packages/contracts/src/community-posts.ts`, `apps/api/src/community-posts/`, `apps/web/components/community-posts/`, tests
`apps/api/test/community-posts.test.ts`.

## Who sees and does what

| What                                | Who                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------ |
| Writing, changing, hiding, deleting | MADP only. There is no route for members or the Console                  |
| Reading every post                  | Every adult in SampConnect. Never teens, never the open internet         |
| Draft, scheduled and hidden posts   | MADP                                                                     |
| Like, five more reactions           | Every reader; others see the numbers, not who                            |
| Comment                             | Every reader, words only; with name and photo, readable for every reader |
| Share                               | With own connections, in the chat of SampConnect. There is no other way  |
| Save, pin                           | For oneself                                                              |
| Who follows a community             | Nobody but that member. MADP gets no list and no number of followers     |

In a community about health or care (`careful`: Caregiver and Patient) the member is told before the first comment that name and photo
show. Nobody is put into such a community because of the panel they come from.

## Who hears of a new post

The bell, category **Community posts** in the settings (`cpost_new`, `cpost_share`). MADP chooses for each post whether to tell.

- Every adult who can open the section, except who stopped following the community.
- Of a `careful` community (Patient, Caregiver) only who follows it, and the notification says no more than "New post in a community you
  follow".
- It is heard three times a day at most and not at night; the rest waits in the bell ([notifications](notifications.md)).
- Nobody twice, not when a post is changed, and nobody after it is hidden or deleted.

## Files

Pictures (JPG, PNG, WebP, GIF) up to 5 MB, a video (MP4, WebM) up to 100 MB, ten files a post, one of them a video. A reel is one
upright video of up to 90 seconds. MADP can change the limits. A file comes in parts of 900 KB, its type is read from the bytes,
and the finished file passes the security check like every upload. What never became part of a post is deleted after a day.

A member's address of a file is signed for that member, ends after a while, and works only while the post is there. There is no
download button; what a screen shows can still be recorded.

## What MADP runs

Everything under `/v1/panel-network/admin/community-posts`, with MADP's key:

| Route                                                         | What                                                   |
| ------------------------------------------------------------- | ------------------------------------------------------ |
| `GET, POST ''`, `GET, PUT, PATCH …/:id`                       | Posts: list with numbers, write, change, pin, hide     |
| `POST …/delete`                                               | Up to 100 posts at once, with files, comments and bell |
| `GET, POST …/communities`, `PUT, DELETE …/:id`, `PUT …/order` | Communities                                            |
| `POST …/media`, `PUT …/:id/pieces/:n`, `POST …/finish`        | A file in parts                                        |
| `POST …/reach`                                                | How many would hear of it, as a number                 |
| `GET …/:id/comments`, `DELETE …/comments/:id`                 | Comments, and taking one away                          |
| `GET, PATCH …/settings`                                       | Section, reactions, comments, sharing, alerts, limits  |

Reported comments come to the same queue as other reports ([network](network.md)). Every change is in the audit log.

## Not there yet

The native phone app has no screen for it; it opens in the browser. Pushing a post out by e-mail or SMS is not part of it.
