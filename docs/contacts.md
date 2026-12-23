# Contacts

**Contacts** is SampConnect's address book, like the contacts list in WhatsApp: everyone you know
on SampConnect in one A–Z list, with their mobile number when they share it with you, and
one-tap **chat**, **voice call** and **video call** buttons. It works in both accounts:

| Account                        | Who is in your Contacts                                                                |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| Work (organization workspace)  | Your colleagues: every active member of your organization                              |
| Personal / SampConnect Network | Your **friends** and **connections**, your **followers** and the people you **follow** |

Open it from the side bar (**Contacts**, right under Calls) on the web, and on the phone from the
**Contacts** shortcut at the top of the Connect tab or the Contacts tile in Profile.

## What you see

- One slim header row: the title, how many people, the search box and the buttons. The counts are on
  the filter chips only.
- **Your number** card: your own number with its flag, **Who sees it** (Everyone, Connections or
  Colleagues, Nobody) and, in the Network, **Let people who have my number find me**.
- **Favourites**: people you starred, as big round photos. Tap one to voice call them straight
  away. Star or unstar someone with the star on their row (web) or a long press (phone).
- **Filter chips** with counts: All, Favourites, Friends, Connections, Followers, Following and
  With number (a workspace shows All, Favourites and With number).
- The **A–Z list**, with a letter index on the web. Each row shows the photo with the live
  presence badge, the name and mood emoji, the number (`🇮🇳 +91 98765 43210`) or
  **🔒 Number private**, and why they are in your Contacts ("Friend · Follows you", or the
  colleague's job title and department).
- On the phone, tapping a number opens the phone's own dialler; a long press copies it. On the
  web, **Copy number** sits next to the star.

Chat and calls follow the rule for each account. In a workspace you can chat with and call any
colleague. In the Network only accepted connections can chat or call (the LinkedIn model), so
followers and people you follow show **Connect** instead, or **Requested** while a request waits.

## Search by name or mobile number

The search box takes a name, a Connect ID (`@ravi`) or a mobile number in any format:
`98765 43210`, `+91 98765-43210`, `098765 43210` or just part of it (`98765`).

1. **Your Contacts** are searched on the device, instantly and offline: names, Connect IDs and the
   digits of every number **you are allowed to see**. A hidden number never matches.
2. **Everyone else on SampConnect** (Network only, needs a connection):
   - by name or Connect ID, when they allow people to find them by name;
   - by **their exact, full number**, only when they turned on **Let people who have my number
     find me**. Part of a number never finds a stranger, so the search can't be used to walk
     through numbers. It is rate limited like People search.
3. Typed a full number nobody has? You get **Invite +61 412 345 678**, which opens the invite by
   text (phone) or your messages app (web) with the number filled in.

## Who can see your number

Your number follows your profile privacy (**Edit profile → Privacy → Phone number**, also on the
Your number card). The phone number now has its own audience, separate from your email:

| Setting               | Who sees your number in Contacts, on your profile and on your Scan Profile card |
| --------------------- | ------------------------------------------------------------------------------- |
| Everyone              | Everyone who can see your profile, including followers                          |
| Connections (default) | Network: accepted connections. Workspace: full members of your organization     |
| Nobody                | Only you                                                                        |

People who saved their privacy before this release keep the choice they made for "Email and
phone". On top of the audience, everything else on your profile still applies: **Who can see your
full profile**, **Hide my profile from**, a **private account** (only followers and connections),
and **blocking**. Someone you blocked, or who blocked you, disappears from Contacts and search in
both directions.

Finding you by number is a separate switch (Network → **Let people who have my number find me**,
off by default). It decides whether a stranger who types your full number finds _you_; it never
shows them your number unless your audience allows it.

## Find friends from your phone contacts (phone app, opt-in)

The orange **Find friends from my phone contacts** card checks the numbers in your phone's
address book, only when you tap it:

1. The phone asks for permission to read contacts (once).
2. Numbers are tidied to international form (E.164) on the phone, using your own number's country
   for numbers saved without a country code, and sent in pages of up to 500.
3. The server compares them and **forgets them**: nothing you send is stored. A number matches
   someone already in your Contacts whose number you may see, or someone who lets people find
   them by their number.
4. The matches show under **From your phone contacts**, with the name you saved them as. Only the
   matches are kept, on this phone, so the section opens offline. Tap the card again to refresh.

The check is limited to 10 runs an hour per person.

## Sync and offline

- Stars are saved on the device first and queued while offline (web: the browser's database;
  phone: the action queue), then sent in order. Every device updates live through
  `contacts:changed`.
- The list re-reads when someone edits their profile or privacy (`directory:updated`, now also
  sent to followers in the Network), when your connections, follows or blocks change
  (`network:changed`), and after a reconnect.
- The last list is cached, so Contacts opens offline with a banner. Changing who sees your number
  needs a connection.

## Phone numbers are stored in E.164

Every number is stored as `+<country code><number>` (for example `+919876543210`), so search and
address-book matching compare like with like. Profile edits (`PATCH /v1/me/profile`,
`PATCH /v1/me/profile/full`, `PATCH /v1/network/me`) convert what people type, using their
country for numbers without a code. Migration `074-contacts` converts numbers saved before; any it
can't read stay as they were until their owner edits them.

## API

| Call                                  | What it does                                                                           |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| `GET /v1/contacts`                    | `{ contacts, me, network }`: your list with what you may see, and your number card     |
| `GET /v1/contacts/search?q=&country=` | `{ contacts, discover, phone }`: your matches, other people, the typed number in E.164 |
| `POST /v1/contacts/match`             | `{ phones: string[] (≤500), country? }` → `{ matches: [{ phone, contact }], checked }` |
| `PUT /v1/contacts/favourites/:userId` | `{ favourite: boolean }`; idempotent; emits `contacts:changed`                         |

Who sees your number and whether it finds you are changed with the existing calls:
`PATCH /v1/me/profile/full` `{ privacy: { phone } }` and `PATCH /v1/network/me`
`{ privacy: { findableByPhone } }`. All four routes are allowed for Network sessions
(`NetworkGate`, and `apps/mobile/src/lib/networkSpace.ts`).

A contact (`Contact` in `@sampledge/contracts`) carries `phone` (E.164 or null), `phoneHidden`,
`sources` (`friend`, `connection`, `follower`, `following`, `colleague`), `favourite`,
`canMessage`, `canConnect` and `pending`. Helpers for clients: `contactMatches`, `phoneMatches`,
`groupContacts`, `filterContacts`, `contactCounts`, `normaliseAddressBook`, `toE164`.

## Where the code lives

- Contracts: `packages/contracts/src/contacts.ts`, `toE164` in `phone.ts`, the `phone` audience
  and `profilePrivacyOf` in `profile.ts`.
- API: `apps/api/src/contacts/` (no new collection: favourites are `users.contactFavourites`), the
  shared visibility rule `profileLimited` in `directory/rich-profile.controller.ts`.
- Web: `apps/web/components/workspace/contacts-screen.tsx`, `apps/web/lib/contacts.ts`.
- Phone: `apps/mobile/src/app/contacts.tsx`, `apps/mobile/src/state/useContacts.ts`,
  `expo-contacts` (permission text in `app.json`; needs a new device build).
- Tests: `apps/api/test/contacts.test.ts`, `packages/contracts/src/contacts.test.ts`.
