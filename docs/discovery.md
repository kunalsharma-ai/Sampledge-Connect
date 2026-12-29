# People discovery

How people find each other in SampConnect Network, and how they bring in people who aren't on
SampConnect yet. It works on web and phone, for personal accounts and for work accounts (through
their Network identity).

**What SampConnect does not do.** It never searches, scrapes or imports people from LinkedIn,
Instagram, Facebook, X, LINE, Google or any other platform. Those platforms' APIs don't give
other people's data to outside apps, their terms forbid scraping, and storing strangers' personal
data without consent breaks privacy law (GDPR, India's DPDP Act). Everything below searches only
SampConnect accounts, using only what each person chose to share.

## Search bar

Social → People opens with one big search bar at the top, like LinkedIn and Instagram, on web and
phone. It finds anyone on SampConnect, in any organization, not only your own.

- **One box for everything.** A name, an @Connect ID, or words from a designation, company,
  industry, skill, school or city. Every word has to match somewhere, so "product globex" finds
  a Product Manager at Globex and "priya pune" finds Priya in Pune. Each result says what it
  matched (`matchedOn`: Connect ID, name, designation, company…).
- **Suggestions as you type** (`GET /v1/network/discover/typeahead?q=&limit=`, at most 10, its
  own rate limit `network_typeahead`, 180 a minute per person; the apps wait ~200 ms between
  keystrokes). Picking a person opens their profile card (web) or profile (phone) with Connect,
  Follow, Message, counts and lists.
- **Enter or "See all results"** runs the full search below with filters, facets and paging
  (`GET /v1/network/discover`, `network_search`, 60 a minute). Enter searches everyone; a
  suggestion is only opened when picked or chosen with the arrow keys.
- **Recent**: when the box is empty it shows your recent searches and the people you opened
  (`GET|POST|DELETE /v1/network/recent-searches[/:id]`, at most 12, private, synced to your
  devices with the `recentSearches` scope). People who are now blocked or suspended drop out.
- **Your counts** under the bar (Connections, Followers, Following, Requests, Sent) open those
  lists. Followers and Following are separate tabs.

Privacy is the same as People search below: names and Connect IDs only match people who allow
**Find me by name**, details only match people who allow **Find me in people search** (or your
connections), per-field privacy hides a detail from matching, and blocks either way hide people
completely. Members of an organization are found outside it only once they have a SampConnect
Network identity (they linked one, or their organization lists members; see Listing work
members).

### Colleagues

Members of your own organization are always found by name and details (they're in your directory
already), even if they never opened the Social side. When a search's words match a colleague's
name and they have no Network identity yet, the search makes a **colleagues-only** one
(`colleaguesOnly`, at most 10 per search): it is hidden from everyone outside the organization (no
name search, people search or suggestions) until the person opens SampConnect Network themselves,
which gives it the usual privacy. Guests, deactivated members, members who turned off **Show me in
SampConnect Network**, and organizations with SampConnect Network off are left out. Messages and
calls with a colleague open in your work account.

## Everyone

People → **Everyone** (the first tab), and Network → Discover in the panels' dashboards, are the same list
(`components/network/everyone.tsx`): every name from A to Z with one button beside it, Connect, Accept or Message.

- A bar with the letters jumps to one of them (`#` is everything that doesn't start with A to Z). There are cards instead of
  names, and Recently joined instead of A to Z, for who prefers that.
- `GET /v1/connect/people?q=&letter=&sort=name|newest&title=&company=&interest=&city=&limit=&cursor=` answers from indexes
  (`network_profiles.directory`) with a cursor, so there is no upper limit. Rate limit `network_typeahead`.
- Who is in it: personal accounts, work accounts that opened the Social side or are listed by their organization, and members
  of MADP's panels ([panel network](panel-network.md)). Who is not: people with **Find me by name** or **Find me in people
  search** off, colleagues-only identities, organizations with SampConnect Network off, anybody blocked either way,
  suspended or under 18.
- The filters only match what everyone may see, so a search can't tell what a profile hides.

## People search

People → Find people. A name or Connect ID, plus any of these filters: country, state or region,
city, designation, company, industry, department, skill, school or college, connection degree
(1st, 2nd, 3rd) and #OpenToWork.

- `GET /v1/network/discover?q=&country=&region=&city=&title=&company=&industry=&department=&skill=&school=&degree=&openToWork=true&page=`
  returns `DiscoverPage` (`@sampledge/contracts` → `discovery.ts`): people with their
  relationship, a `card` (designation, company, department, industry, location, school, skills)
  and which filters they `matched`, the total (up to 500) and facets (top countries, cities,
  industries, companies) to narrow down with one tap.
- Text filters match the start of any word ("prod" finds "Senior Product Manager"); country is
  an ISO code.
- Ranked by exact Connect ID, name, degree and mutual connections, then same company, industry
  and city as you.

### Privacy

Search uses only what the viewer is allowed to see on that person's profile:

- Per-field privacy from the rich profile (Location, Work, Education, Skills): a "Connections
  only" part neither shows on the card nor matches a filter for anyone else.
- Profile audience (connections or selected people), "hidden from" lists and private accounts
  (only followers and connections) make the card empty for everyone else.
- Network privacy: **Find me in people search** (`discoverableInSearch`, on by default) and
  **Find me by name** (`discoverableByName`). With search off, only your connections find you by
  details.
- Blocks either way, suspended accounts and members of organizations that turned SampConnect
  Network off never appear.
- Exact email and phone lookups stay in `GET /v1/network/search` and Contacts.

### The index

Each network profile keeps `discovery` (built by `DiscoveryIndexer`,
`apps/api/src/network/discovery-index.ts`): lowercased copies for matching, display values, and
the audience of each part. It is rebuilt whenever the profile, network privacy or the
organization profile (title, department) changes, and profiles without one are indexed in the
background on start (and every 15 minutes). Work identities fall back to their organization
title, department and organization name.

Profiles gained structured fields for this: `place` (country code, state, city; privacy:
Location), `industry` (privacy: Work, from `INDUSTRIES` or typed) and `department` on each
experience. Edit them in Edit profile → Contact (location) and Work (industry, department).

## People you may know

`GET /v1/network/suggestions` returns `SuggestedPerson[]`: each with a `card`, `reasons` (strongest
first) and `reason` in words: "12 mutual connections", "Joined from your invite", "Also works at
Globex", "Also studied at IIT Bombay", "Also in Fintech", "Also a Product Manager", "Also in Pune",
"Shares your skills", "Follows you".

Candidates are friends of friends, people who follow you, people from your invites, and people
with your company, organization, school, industry, designation or city (who allow search).
Reasons use only what you may see on their profile. People who turned off **Show me in People
you may know** (`showInSuggestions`) never appear. `DELETE /v1/network/suggestions/:userId` is
"Not interested".

## Find them outside

When search finds no one (or not the right person), the screen offers **Search LinkedIn** and
**Search Google**, built by `findOutsideLinks()` from the name, designation, company and city you
typed. They open in the person's own browser; SampConnect never fetches, reads or stores what
those sites show. **Add to To invite** keeps the person on your private list.

## Invites

- **Your invite link** (`GET /v1/network/invites/personal`): one per person, never expires,
  works for everyone you share it with, with a QR code (the Scan Profile renderer). Everyone who
  signs up with it, or opens it with an existing account, is connected with you.
  `POST /v1/network/invites/personal/reset` makes a new link and stops the old one.
- **Ready messages** (`inviteMessages()`): LinkedIn (under the 300-character connection-note
  limit), WhatsApp, email, SMS and one for LINE, Telegram or Instagram DMs. Share buttons
  (`inviteShareLinks()`) open WhatsApp, LinkedIn, LINE, Telegram, X, Facebook, email and SMS with
  the message filled in.
- **Tracking**: invites record who joined (`joins`, with `newAccount`). The invite page shows
  invites sent, people who joined, people connected, and the list of who joined through you. The
  inviter gets an `invite_joined` notification.

## To invite

A private list of people you want on SampConnect (`/v1/network/prospects`, only the owner sees
it): name, a LinkedIn profile link you pasted (only `linkedin.com/in/...` links are kept),
designation, company, optional email and mobile, a note, and a reminder.

- Status: **To invite**, **Invited** (after `POST /v1/network/prospects/:id/invite` or marking
  it by hand), **Joined** (they signed up with your invite, or with the email you saved), and
  **Connected**.
- Invite by LinkedIn, WhatsApp, link (a link and ready message to send yourself), email or text
  (sent by the server through SMTP or the SMS provider when set up).
- Reminders: a `prospect_reminder` notification when it's time (swept every minute).

## Listing work members

Administration → SampConnect Network → **List members in SampConnect Network** (`listMembers`,
off by default). When on, every full member (never guests) gets a Network identity, so people in
other organizations can find, follow and connect with them by name, designation, department and
company. New members are listed within the hour.

Each member decides for themselves in Edit profile → Privacy → **Show me in SampConnect Network**
(`PUT /v1/network/link/listing {listed}` from the work session). Off hides them from name search,
people search and suggestions.

A work identity that hasn't filled its own Network profile is found by what its organization
profile shares (current job, industry, location, skills, education), each part with the
organization profile's privacy setting, so a member who filled their work profile is findable
the moment they join the Network. Anything they later fill in their Network profile wins.
