# CareerSpace and SocialSphere

One account, one profile, two sides:

- **CareerSpace** ("Build Your Professional Identity"): career summary, experience with key
  contributions, skills used and company logos, education, skills with top pins, groups and
  endorsements, portfolio projects, career timeline, certifications and awards.
- **SocialSphere** ("Express Your Social Identity"): the social profile (stats, posts, status,
  interests). Stage 2 adds highlights, content tabs, streaks and badges, friends and close friends.

A toggle sits under the profile header (web `components/profile/identity-toggle.tsx`, phone
`components/profile/IdentityToggle.tsx`). There is no separate menu item: profiles still open from a
photo or name, and your own from the account card.

## Which side opens first

`modes.defaultMode` is `auto`, `career` or `social`. With `auto`, you, colleagues in your workspace
and connections land on CareerSpace, everyone else on SocialSphere (`landingMode` in
`packages/contracts/src/identity.ts`). The server sends the answer as `identity.landing`. Visitors can
always switch; the web remembers their choice for the session.

## Photos per side

Each side shows your main photo unless you upload one just for that side
(`PUT /v1/me/mode-photo/career|social`, raw PNG/JPEG/WebP). `DELETE` goes back to the main photo.
The server sends the links as `identity.photos`. Avatar Studio avatars can be used by rasterising
them and uploading through the same call (planned once Avatar Studio merges).

## Each side's own cover, link and look

Settings → Edit profile → CareerSpace & SocialSphere has a card per side:

- **Cover**: `PUT /v1/me/mode-banner/career|social?x=&y=&zoom=&fit=` (raw picture, framed like the
  main cover); `DELETE` goes back to the main cover. Sent as `identity.banners` (follows the
  **Cover photo** audience).
- **Link**: a button under your name on that side (`modes.link`, sent as `identity.links`, follows
  the **Websites** audience).
- **Look** (`modes.look`): 12 palettes (`MODE_PALETTES`), your own accent, cards (soft, glass,
  outline, bold colour), corners (rounded, sharp, extra round) and a background pattern, plus 11
  ready-made looks (`MODE_LOOK_PRESETS`). Web applies it with CSS variables on the profile
  (`lookStyle`, `.sc-look` rules in globals.css); the phone colours the toggle, cover bar, link,
  CareerSpace cards and draws the pattern (`LookPattern`).

Visitors see whichever side is open with its own photo, cover, link and look.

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

## SocialSphere

SocialSphere is the social side only. It never shows a job title, company, headline, education,
skills or professional stats: those live in CareerSpace. The social header shows the photo,
cover, name, @handle, bio, mood, birthday, followers, following, friends and mutual friends (your
own profile shows live stories instead of mutual), and only the social handles.

Tabs: Overview, Posts, Highlights, My activity, Friends, Streaks & badges, Social handles and
(your own) Scan Profile.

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
- **Preview as visitor** (your own SocialSphere) reloads it as someone with no tie to you, with
  handles limited to Everyone.

Data lives with your Network identity (`social_spheres`, `social_highlights`, migration
106-social-sphere). Writes need a Network profile.

## External accounts

Professional and social accounts are kept apart. CareerSpace shows **Professional Networks &
External Profiles** (LinkedIn, GitHub, Behance, Dribbble, Medium, ResearchGate, ORCID, portfolio,
company site); SocialSphere shows **Social Media & Social Handles** (Instagram, Snapchat, WhatsApp,
Facebook, TikTok, YouTube, Threads, Pinterest, Reddit, Discord, Telegram, Twitch, BeReal, Tumblr).
X, a website and a custom link ask which side they belong to and can be moved; the same platform
can be on both sides as separate accounts. Nothing is copied between sides.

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
| `GET /v1/profiles/:id/social`               | SocialSphere summary (`?preview=1`: your own, as a visitor)                                                          |
| `GET /v1/profiles/:id/social/activity`      | Activity page (`kind`, `since`, `before`, `limit`, `preview`)                                                        |
| `PATCH /v1/me/social`                       | Section audiences, interests, hobbies, topics                                                                        |
| `POST /v1/me/social/highlights`             | New highlight; `PATCH`/`DELETE .../:id` edit or delete, `PUT .../order` reorder                                      |

`GET /v1/profiles/:id` and `GET /v1/me/profile/full` add `identity`, `endorsements` and `media`.

## Stages

1. Modes, CareerSpace, portfolio, awards, endorsements, writer. 2. SocialSphere and external
   accounts per side (done). 3.
   Recommendations, post labels, privacy dashboard, preview as visitor. 4. Insights per side,
   share cards and QR, cross-posting with approval. 5. Profile Complete tick and Identity Verified
   badge. Plan: https://claude.ai/artifact/4ADazVq7dDr1p4zmKFcaiC
