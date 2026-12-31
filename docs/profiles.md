# Profiles

Every person in SampConnect has a rich profile, in an organization workspace and in
SampConnect Network alike: cover photo, profile photo, name, headline, bio, mood emoji,
pronouns, birthday, location, email, phone and social accounts (Instagram, Facebook,
LinkedIn, X, WhatsApp, GitHub, YouTube, TikTok, Telegram, Snapchat, Behance, Dribbble,
Medium and a website).

Beyond the basics, a profile holds everything the big social apps ask for:

- **Work** (LinkedIn): experience as a timeline (title, company, employment type, on-site/hybrid/
  remote, location, dates or "I work here now", description), licences and certifications with a
  credential link, up to 6 featured links, and an **#OpenToWork** badge with the roles you want.
- **Education**: school, degree, field, years, grade, activities.
- **More about you**: a category under your name (Instagram style, pick one or type your own),
  up to 5 websites, skills (up to 50), languages with proficiency, interests (Facebook style),
  and personal details: gender, relationship status and hometown.

Ready photos, covers, frames and the Wardrobe: [avatar-cover-studio.md](avatar-cover-studio.md).

## Opening a profile

There is no separate "My profile" menu item (Kunal, 2026-12-10): profiles open from photos and
names, like WhatsApp, Instagram, Facebook and X.

- Web: click anyone's photo or name in a chat, the chat header, the member list, a People row,
  a post or comment, or the status viewer. Your own profile opens from your photo or name at the
  bottom of the side bar (the status line under your name changes your availability), your photo
  on Home, or any of your own posts. Narrow screens: More → your name.
- Phone: tap a person, a post author or the name in the status viewer; your own profile opens
  from your photo or cover on the Profile tab and from the top of More.

### Open a profile from anywhere

Kunal (2026-12-18): clicking any person's name or photo, anywhere in the app, opens that
person's profile card (the first-glance card, with "View full profile"). One shared piece does
it, so new screens get it for free:

- Web (`packages/ui` `components/person.tsx`): the profile viewer mounts a
  `ProfileOpenerProvider`. Every `Avatar` that knows its `userId` (or is given `profileId`) and
  every `<PersonLink userId name />` then opens the card on click, Enter or Space (it gets
  `role="button"` and a focus ring; photos are announced "<name>, open profile", names keep
  their visible text as the accessible name (WCAG 2.5.3, checked by the a11y spec). `AvatarStack profiles` does the
  same for stacked faces (task assignees).
- A photo or name inside something already clickable (a chat row, a notification, a picker
  option, a menu item, a link, a label) stays plain, so that row keeps doing what it did. The
  check is the DOM ancestor list in `INTERACTIVE_ANCESTOR`; `data-no-profile` on a container
  turns it off for everything inside.
- Call screens (video, voice, Jitsi, incoming call) carry `data-no-profile`: a profile opened
  there would sit under the call (the PR #264 bug). Profiles also still close when a call
  screen comes up.
- Phone (`apps/mobile/src/components/PersonLink.tsx`): `ProfilePreviewProvider` fills
  `ProfileOpenerContext`; use `<PersonLink>` for names, `<PersonAvatar openProfile>` or
  `<PersonPress>` for photos, only where they are not inside another Pressable (a nested
  Pressable takes the tap from its row).
- Profiles over other windows (Kunal, 2026-12-31: the card opened behind Group info): a profile
  opened from inside a dialog is drawn on top of it, and closing it brings that dialog back.
  Message, a call, a status or another screen closes both. Own windows built on Radix (not
  `DialogContent`) that can open over a dialog pass `liftOverDialogs` as the `ref` of their
  backdrop and content (`packages/ui/src/layers.ts`).
- Privacy and blocks are the card's job: it shows only what that person allows, and a blocked
  person's card says so.
- Where profiles do not open on purpose: your own name shown as "You", the console (separate
  app, not workspace members), public pages (booking, invite, public profile card), meeting
  guests and Client Inbox clients (not SampConnect users), and pickers where a tap selects.

The profile page (web `components/profile/profile-page.tsx`, phone `RichProfileView`) shows the
cover, the photo with a status ring when they have statuses (tap to watch them; otherwise the
photo opens full size), name, handle, badges, headline, bio (Show more), facts, counts, actions
(Message, voice call, video call, share), social accounts, and tabs for Overview, Posts,
Contact & links and Achievements. Your own adds the card with what is missing for the blue tick (Blue tick) and
your Scan Profile (web: a **Scan Profile** tab with every Scan Profile feature; phone: a QR card
with Share, Design, Scan a code and Insights).

## Blue tick

A profile with all three parts complete has a blue tick behind the name: in lists, chats, statuses, games and on the profile.

| Part           | Needs                                                        |
| -------------- | ------------------------------------------------------------ |
| **Work**       | a headline, a job or a school, 3 skills                      |
| **Social**     | a photo, a few words about yourself, a city or country       |
| **Spare time** | 3 interests, a language, an avatar made in the Avatar Studio |

- It means "this profile is complete" and is **not an identity check**. No text calls it verified; a real check of somebody's
  identity would need a badge of its own.
- The rule is `profileParts` in `packages/contracts/src/profile-completion.ts`. The server reads it from the profile each time
  (`directory/profile-completion.service.ts`) and stores nothing, so the tick goes when something is taken away. The avatar is not
  asked of a member whose Avatar Studio MADP switched off.
- `GET /v1/profiles/complete?ids=` answers who among up to 100 people has it. On the web `BlueTick` collects the names on a
  screen into one question, and every `PersonLink` has it by itself.
- `GET /v1/me/profile/completion` is the card on My Space and the profile: what is done, and one button to what comes next.
  When the last thing is there, congratulations are shown once. There are no reminders by push or e-mail.
- The phone app does not show it yet.

## Basic information

`packages/contracts/src/profile-basics.ts`. Names, birthday, contact, place, education and work, as a panel's basic profile asks for them.
Members of MADP's panels never type them again: MADP sends them when somebody has joined. Others fill them in.

- **Career lines** (job title, company and its website, healthcare profession, speciality, department, industry, sector, level,
  experience and more) stand in the **Professional** card and are filled in the same way; the person adds experience, skills and
  education there. They are values of their own, so [people search](discovery.md) can filter by them.
- Who joined as a business or healthcare professional: their career lines are open to **everyone** from the start (Kunal,
  2026-12-30), once they agreed to terms that say so (`SAM_TERMS_VERSION`). A line they hid stays hidden. MADP says per line
  whether it may open (`open`); `firstAudience` decides. Consumers, patients and caregivers open them themselves.
- The **work e-mail** starts as Only me and can go to connections at most.
- Not in the phone app yet.
- Every other line starts as **Only me** and is opened one by one. Ways to reach somebody, the full names, the birthday, the
  children and the address can go to connections at most, never to everyone.
- What the person writes here wins over the panel until they take the panel's answer back.
- Stored encrypted, and not used by search unless the line is open to everyone.

## Attributes

A few words that say who somebody is ("Gamer", "Sales Executive"). They pick them, one stands first. MADP keeps the list.
Caregivers and people living with a condition appear only after they said yes to it themselves, and can leave any time.
A professional title is **self-declared** until MADP checked it.

## Status badge

One line at the photo: hiring, open to work, freelance and so on, from MADP's list or in own words. The person chooses the
shape, the colour, who sees it and until when. What a badge _means_ decides who is found with "Hiring" or "Open to work" and who
hears of a new [job](jobs.md). It never covers the face.

## Cover photo

The whole picture is kept (up to 2400 px on the long edge, 2.5 MB) with its **framing**:
`fit` (`cover` fills the banner, `contain` shows the whole picture on a blurred copy of itself),
`x`/`y` focus (0-100) and `zoom` (1-4). Every place shows the banner at 3:1 and draws it with
`coverRect` from `@sampledge/contracts` (profile-cover.ts), so the crop is the same on web,
phones and the Scan Profile card. Reposition any time without uploading again.

## Without a photo

Nobody is a grey circle. Until somebody uploads a photo they have a **default photo**: a person, their initials and the
small SampConnect logo on a gradient. Until they upload a cover they have a **default banner** in the same colours with a
quiet pattern and signature. An uploaded picture is shown as it is and takes their place by itself; when it is removed, they
come back.

- The colours are one of the sets in `packages/ui/src/identity.ts`, worked out from the **user id**. So they are the same in
  every section, on every device and after a change of name, and nothing is stored or asked from a server. With twenty sets
  some members share one. White words on `deep` and dark words on `light` keep a contrast of 4.5 (`identity.test.tsx`).
- `Avatar` draws it wherever a photo is missing or can't load. It needs the id: `userId`, `profileId`, or `who` where
  neither fits. Without an id (a group, a guest, a client) only initials show.
- Initials are whole letters of any script; below 44 pixels they grow and the logo goes, because it would be a smudge.
- `DefaultCover` is the banner (`ProfileCover` and the cards of the Network use it). SVG and CSS only, no picture is loaded.
- The native phone app has its own avatars and does not draw these yet.

## Followers, following and connections

The counts on a profile open the lists (web dialog, phone `/people-list/[kind]` with `userId`
`me` or an id): search, sort by recent, A to Z or mutual first, Mutual and Follows you badges,
Message, Follow / Follow back / Following, and Remove on your own connections. Lists of someone
whose profile is limited to you are refused. Work sessions get an empty list (followers live in
the Network).

## Social accounts

Add accounts from the 14 networks, edit them, reorder them (drag or arrows on web, arrows on
phones) and open each link to check it; the order you save is the order people see. Accounts are
typed links: SampConnect does not sign in to Instagram, LinkedIn or Facebook for you (LinkedIn's
OpenID sign-in does not return a profile link, and Meta's APIs need an approved business app).

Your own profile has **Edit profile** with eight tabs: Basics, Work, Education, More about you,
Photos, Contact & details, Social accounts and Privacy (the same on web and phone).

## Privacy

Each part has its own audience: **Everyone**, **Connections** or **Only me**.

| Part                                                                    | Default     |
| ----------------------------------------------------------------------- | ----------- |
| Profile photo, cover photo, headline and bio, location, social accounts | Everyone    |
| Work (experience, certifications, featured, open to work), education    | Everyone    |
| Websites, skills, languages, interests                                  | Everyone    |
| Email, phone number, birthday, personal details                         | Connections |

"Connections" are your accepted connections in SampConnect Network, and full members of your
organization in a workspace (guests are not connections). The phone number has its own audience
(it also decides who sees your number in [Contacts](contacts.md)); profiles saved before it
existed keep their "Email and phone" choice for it. The birth year shows only when you
tick **Show the year**. Your mood emoji shows beside your name for everyone who sees your name.

On top of that, **Who can see your full profile** is Everyone, My connections or Selected
people, and **Hide my profile from** limits chosen people whatever the audience says. A
limited viewer sees your name (and your photo if its own setting allows) and "This profile is
private".

## API

| Call                                       | What it does                                                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `GET /v1/profiles/:userId`                 | Someone's profile; parts the viewer may not see are null and listed in `hidden`                                 |
| `GET /v1/me/profile/full`                  | Your profile with `privacy` and `visibility`                                                                    |
| `PATCH /v1/me/profile/full`                | Change any field or section (`bannerFraming` repositions the cover); omitted fields stay, `""` or `null` clears |
| `PUT /v1/me/banner/image?x=&y=&zoom=&fit=` | Cover photo as raw bytes (PNG, JPEG or WebP, up to 2.5 MB) with its framing                                     |
| `PUT` / `DELETE /v1/me/banner`             | Cover photo as a data URL (older apps; up to 600 KB) / remove it                                                |
| `GET /v1/profiles/:userId/people?kind=&q=` | Followers, following or connections (`me` for yours)                                                            |
| `PUT /v1/me/email`                         | Change the sign-in email (`currentPassword` required)                                                           |

Career and social page calls (look and links, endorsements, portfolio uploads) are in docs/identity.md.

Network profiles also carry `stats` (posts, followers, following, connections).

Profile photos still use `PUT` / `DELETE /v1/me/avatar`. Cover photos are served like profile
photos (`/v1/avatars/<tenant>/<key>`, a new key per photo).

Every change sends `directory:updated` to everyone who can see it (and `network:changed` with
scope `profile` in the Network), so web and phones refresh at once. On phones, edits and photos
are queued offline and sent on reconnect; changing your email needs a connection.

Sections travel in `sections` on a profile and as top-level keys in the PATCH body (`experience`,
`education`, `certifications`, `featured`, `openToWork`, `category`, `websites`, `skills`,
`languages`, `interests`, `gender`, `relationship`, `hometown`); each list is replaced whole.
Links are tidied to `https://`. `sectionsPatch` and `sectionsProblem` in `@sampledge/contracts`
build the body and explain a refused entry ("Experience 1: fill in the company.") before anything
is queued offline.
