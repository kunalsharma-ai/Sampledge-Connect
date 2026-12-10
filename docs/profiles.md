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

## Opening a profile

- Web: click anyone's photo or name in a chat, the chat header or the member list. Your own
  profile is **My profile** in the side bar, or click your name at the bottom of the side bar.
- Phone: tap a person; your own profile is the card at the top of **More**.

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

| Call                           | What it does                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------- |
| `GET /v1/profiles/:userId`     | Someone's profile; parts the viewer may not see are null and listed in `hidden` |
| `GET /v1/me/profile/full`      | Your profile with `privacy` and `visibility`                                    |
| `PATCH /v1/me/profile/full`    | Change any field or section; omitted fields stay, `""` or `null` clears         |
| `PUT` / `DELETE /v1/me/banner` | Cover photo (PNG, JPEG or WebP data URL, 1500×500, up to 600 KB)                |
| `PUT /v1/me/email`             | Change the sign-in email (`currentPassword` required)                           |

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
