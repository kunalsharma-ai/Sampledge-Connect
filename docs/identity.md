# Work and social on one profile

One account, one profile, one page. There used to be two sides with a switch between them
(CareerSpace and SocialSphere). Kunal had it removed on 2026-12-29: "Please make it simple." The names
live on only in the code and the stored fields.

Tabs on the web: About, Career (overview, portfolio, timeline, credentials), Posts, Highlights, My
activity, Friends, Streaks & badges and, on your own, Scan Profile. Other people get a tab only when
something is in it. A profile in a panel has no tabs ([panel network](panel-network.md)).

## Photo, cover, links and look

There is one photo and one cover: the main ones. Where somebody had set one only for a side, it is shown
when there is no main one; nothing stored was deleted, and the calls (`/v1/me/mode-photo`,
`/v1/me/mode-banner`, `modes.defaultMode`) still answer for older apps.

Edit profile → Photos → **Colours and links of your profile** has up to two link buttons (`modes.link`,
follows the **Websites** audience) and one look (`modes.look.social`, else `career`): 12 palettes, your own
accent, cards, corners, a pattern and ready-made looks (`MODE_LOOK_PRESETS`).

## Privacy

Every part keeps its own audience (Settings → Edit profile → Privacy). New parts: **Projects** and
**Awards** (default Everyone). Career summary, top skills and skill groups follow **Headline and
bio** and **Skills**. Hidden parts are never sent; the timeline is built only from what the viewer
may see. Company logos follow **Work**, project files follow **Projects**.

## Endorsements

Connections can endorse a skill that is on your list (`PUT /v1/me/endorsements/:userId {skill}`)
and take it back (`DELETE /v1/me/endorsements/:userId/:skill`). One per person per skill
(collection `profile_endorsements`, migration `105-profile-identity`). You can't endorse yourself;
people outside your connections, or who can't see the full profile, get 403. Counts are real; no
number is ever made up.

## Help me write

The guided writer asks six short questions and builds a summary on the device
(`composeCareerAbout`), with no AI. **Polish with AI** shows only when the workspace has its own AI
model and you may use it (`POST /v1/ai/profile-writer`; AI is owner-only, see docs/ai.md). The
prompt keeps your facts and adds nothing new.

## Portfolio files

Project images, videos and documents, and company logos, are uploaded with
`POST /v1/me/profile/uploads` (scope `profile:<you>`, up to 50 MB, images/video/PDF/Office), then the
usual `PUT /v1/uploads/:id/content` and `POST /v1/uploads/:id/complete`. Saving the profile checks
every new file is your own finished upload; files you remove are erased (storage quota is freed).
Viewers get signed links in `media`.

## Friends and highlights

- **Friends** are connections plus people who follow each other. Visitors also see mutual friends.
- **Highlights** are saved moments (travel, occasions, friends, family, ...): a title, emoji, ring
  colour, cover, 1 to 30 photos or videos with captions, and their own audience. Create, edit,
  reorder and delete; files are uploaded like post files and erased with the highlight unless a
  post still uses them. At most 50.
- **My activity** lists posts, photos, videos, stories (yours only), comments, reactions, reposts,
  poll votes, community joins and games, newest first, filtered by type and date. Visitors only
  see activity on public posts.
- **Interests & hobbies** (interests, hobbies, topics), **Communities** (public ones for visitors),
  **Social achievements** (from real counts: posts, friends, communities, games; never
  professional), **Streaks** (from the streaks engine, with its own privacy), and **Social
  insights** (your own, counted from what you did).
- **Who sees what**: each part has Everyone / Friends & connections / Only me. Activity and
  social stats start as Only me. Colleagues count as connections.
- **Preview** (your own profile) shows all of it with somebody else's eyes, built by the server.

Data lives with your Network identity (`social_spheres`, `social_highlights`, migration
106-social-sphere). Writes need a Network profile.

## External accounts

One list on the profile, professional profiles (LinkedIn, GitHub, Behance, a portfolio, company
site) and social handles (Instagram, WhatsApp, YouTube, Discord) together. The editor keeps them in
two groups; X, a website and a custom link can be moved between the groups. Each account has its own
audience.

Each account has a handle or https link, an optional note, a custom name (custom links) and its
own audience (Everyone / Friends / Only me). The server only sends a handle to people its audience
allows, and the public Scan Profile card only shows Everyone handles. Links are manual (no
sign-in with the platform, no verification claim) and open with `noopener noreferrer nofollow`.

## API

| Call                                        | What it does                                                                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `PATCH /v1/me/profile/full`                 | Also takes `careerSummary`, `topSkills`, `skillCategories`, `projects`, `awards`, `modes` (default side, link, look) |
| `POST /v1/me/profile/uploads`               | Upload ticket for a project file or company logo                                                                     |
| `PUT` / `DELETE /v1/me/mode-photo/:mode`    | Photo for one side / back to the main photo                                                                          |
| `PUT /v1/me/endorsements/:userId`           | Endorse one of their skills                                                                                          |
| `DELETE /v1/me/endorsements/:userId/:skill` | Take an endorsement back                                                                                             |
| `POST /v1/ai/profile-writer`                | Polish a summary or headline (`{text: null}` without a model)                                                        |
| `GET /v1/profiles/:id/social`               | Highlights, friends, streaks and more (`?preview=1`: your own, as a visitor)                                         |
| `GET /v1/profiles/:id/social/activity`      | Activity page (`kind`, `since`, `before`, `limit`, `preview`)                                                        |
| `PATCH /v1/me/social`                       | Section audiences, interests, hobbies, topics                                                                        |
| `POST /v1/me/social/highlights`             | New highlight; `PATCH`/`DELETE .../:id` edit or delete, `PUT .../order` reorder                                      |

`GET /v1/profiles/:id` and `GET /v1/me/profile/full` add `identity`, `endorsements` and `media`.

## Stages

1. Career, portfolio, awards, endorsements, writer. 2. Social pages and external
   accounts (done). 3.
   Recommendations, post labels, privacy dashboard, preview as visitor. 4. Insights per side,
   share cards and QR, cross-posting with approval. 5. Profile Complete tick and Identity Verified
   badge. Plan: https://claude.ai/artifact/4ADazVq7dDr1p4zmKFcaiC
