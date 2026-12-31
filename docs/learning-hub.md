# My Library: Knowledge Hub, My Notes and Discovery Hub

Four sections of SampConnect, side by side under **My Library** in the menu, the same code in the full app,
on the phone and inside the panels:

- **Knowledge Hub** (`reading`): Daily News, E-Books and My Reading. See [Knowledge Hub](#knowledge-hub).
- **My Notes** (`my-notes`): general notes, and everything somebody kept from their books. See [My Notes](#my-notes).
- **Discovery Hub** (`learning`): Explore World, Explore Solar System, Amazing Facts and Interactive
  Exploration. The rest of this page is about it, unless it says otherwise.
- **Language Universe** (`languages`): courses to learn a language. See [language-universe.md](language-universe.md).

They were one section, "My Learning Hub", until December 2026. Nothing was removed: saved things, progress,
points and bookmarks are kept where they were, only the pages stand elsewhere. Each has its own landing page,
menu (`hub-bar.tsx`), search and way back (`learning-screen.tsx`, `LEARN_HUBS`). A category made in the
console names its hub, so a new one, or a third hub, needs no new screens. A panel can switch each off
alone: `knowledge-hub` and `discovery-hub`, and `learning-hub` for both (`panel-network.ts`).

The Discovery Hub is a place to be curious, on the **Connect** side only: 18 subjects with facts, things to
try, short readings and quizzes, and next to them the world: a 3D globe anybody can turn, a page for
every country, region and city, a library of heritage, food, culture, history, people, nature,
inventions, science and space, and quizzes, learning journeys and badges to practise with.

## Rules

- **Global.** Everybody sees the same map, the same page and the same depth for every country,
  wherever they live. There is no home country: the globe opens on the side where it is midday.
  A field exists for all countries or for none.
- **Nothing invented.** A fact without a source shows "Information not yet available". Each card
  names its source, figures name their year, and the page lists licences and the checked date.
- **Neutral borders.** One map for everyone. Disputed borders are dashed, disputed areas say who
  administers and who claims them, and Crimea is drawn in no country.
- **Private.** Search and answers run on the device. What somebody saves, opens or answers is theirs
  alone: no workspace admin and no console can read it. The server also counts how often a category or
  a country is opened, without a name.
- **Nothing pretended.** "Popular this week" needs at least `LEARN_TREND_LEAST` real opens; points and
  badges come only from rounds the server marked. A certificate says that a journey was finished here and
  that it is not an accredited qualification.

## Parts

| Part                                                   | Where                                                                |
| ------------------------------------------------------ | -------------------------------------------------------------------- |
| Records, sources, modules, rankings, pick of the day   | `packages/contracts/src/learning.ts`                                 |
| Reading borders, which country is at a point, the sun  | `packages/contracts/src/learning-map.ts`                             |
| Search and answers (rules, no AI)                      | `packages/contracts/src/learning-search.ts`                          |
| Categories' colours, first page, what the console sets | `packages/contracts/src/learning-design.ts`                          |
| Library records, kinds, planets, topics                | `packages/contracts/src/learning-library.ts`                         |
| Quizzes, streaks, badges, what is kept per person      | `packages/contracts/src/learning-me.ts`                              |
| Facts, paths, articles and corrections                 | `learning-facts.ts`, `learning-paths.ts`, `learning-content.ts`      |
| API, migrations 160 and 171                            | `apps/api/src/learning/`                                             |
| The 18 subjects' text                                  | `scripts/learning/subjects/`, built into `data/subjects/`            |
| Screens                                                | `apps/web/components/learning/`                                      |
| Console                                                | `apps/web/components/platform/learning-desk.tsx`, `learning-tab.tsx` |
| Highlights, notes, lists, front page, landing page     | `learning-read.ts`, `read.service.ts`, migration 177                 |
| Covers and artwork                                     | `learning-covers.ts`, `cover.tsx`, `scripts/learning/covers/`        |
| Phone                                                  | `apps/mobile/src/app/learning/`                                      |

`LEARN_MODULES` lists the 18 subjects and the 20 explorers and collections. `learning-screen.tsx` holds which page is open and leads
from one to the other; every page is a component of its own.

### Design

One system, in `kit.tsx` and `kit.css`; pages add no colours and no animations of their own.

- A category has a palette, a backdrop and a few floating signs (`LEARN_LOOKS`). `LearnPage` and
  `Tint` put its colours into `--lh-*`; a country has a palette by its code (`learnPaletteOf`). A test
  keeps every palette readable, light and dark.
- `Reveal`, `Words`, `Count`, `Press`, `Shelf`, `Tabs`, `Ring`, `Waiting` and `Cheer` are all the
  movement there is. They move only transform and opacity, and stop when the device, Appearance or the
  console asks for less.
- Each category has its own layout from these parts: a mosaic of monuments, a timeline of states, a
  year of holidays, bars that compare mountains, a solar system, cards that turn.

### Subjects

`subjects.tsx`. Each of the 18 (`LEARN_SUBJECTS`) has the same parts: facts, an illustration to move
(`labs.tsx`), two readings, an infographic, word cards, a quiz of ten from twelve questions, a **quick
session** (facts, the illustration, words, one after the other) and a **journey** of six steps
(`LEARN_PARTS`) that ends with the quiz. `subject-art.tsx` holds one drawing per subject.

- The text is in `scripts/learning/subjects/*.mjs`. Every fact, reading and chart names its source;
  `build-subjects.mjs` refuses one without, and prints how much there is. Knowledge cards are our own
  words. Figures that change carry their year.
- To add a fact: write it in the subject's file, run `build-subjects.mjs`, then `build-bank.mjs`, and raise
  `LEARN_DATA_VERSION`. Ids are what people saved, so they never change.
- **Fact of the day**, the day's session, quiz and illustration come from the date (`learnOfDay`), the same for
  everybody. **Picked for you** is worked out on the device from interests, what was opened and what
  was read, and says why each card is there.
- `share-card.tsx` draws a fact or a certificate as a picture on the device; nothing is uploaded.

### Library

`shelves.tsx`, `space.tsx`, `science.tsx` and the window in `library.tsx`. A record is a name, a short
text, its kind, countries, and what the shelf needs (years, size, IUCN status), all from Wikidata
(CC0); the topics of Science are our own words. World Heritage rows link to UNESCO by number, because
UNESCO's own list may not be copied. Things in a disputed area carry no country on the map.
Without a picture under a free licence a drawing in the category's colours takes its place; with one,
its maker and licence stand under it. **Report a mistake** sends a correction to the console.

### News

Daily Global News shows the last 7 days, the last 24 hours on top and "Earlier this week" below, and **no publisher's news is
stored** (Kunal, 2026-12-30). Only what our own team writes in MADP is saved, see "From our team" below. Code:
`packages/contracts/src/learning-news.ts`, `apps/api/src/learning/news.service.ts` (reading and answering),
`news-store.ts` (memory), `news-feed.ts` (RSS and Atom), `news-country.ts`, `news-body.ts`, and on the web
`news.tsx`, `news-country.tsx`, `news-photo.tsx`, `story.tsx` and `article.tsx`.

- **Way of the data**: publisher's feed, our server, its memory, the browser. Every API process has its own memory;
  after a restart it reads the feeds again. Nothing goes to MongoDB, Redis or a disk: no headline, text, picture,
  list or reading history. News and pictures are answered with `Cache-Control: no-store`, and the browser keeps
  nothing about a story. MongoDB holds only the sources, their switches, the policy, a person's choices (country,
  languages, follows) and, for eight days, the bare id of a story that the console hid or put on top. Migration 203
  removes what earlier versions kept.
- **Refresh**: each server reads the feeds every 30 minutes; the page asks again every 30 minutes while it is open,
  and on the button. A story leaves when it is 7 days old; "Breaking" is only of the last day. A story without a date is not taken. The same address
  or headline is shown once. A feed that fails keeps its stories until they are 7 days old, and the console says why.
- **Country**: found by rule from names in the headline and first lines, then from the source (`country`), then from
  the country a source mostly writes about (`mostly`). A country shows only its own stories; when there are none the
  page says so and fills nothing in. A default country is kept with the person.
- **Categories** come from the source and from words in the headline: rules, no AI. Country, category, language,
  publisher and search work together. Nothing is translated: what answers the same question in languages
  somebody did not choose stands in "In other languages" at the end of the page (`other=1`).
- **Sources**: only free feeds whose terms allow this without asking anybody; `LEARN_NEWS_SOURCES` says which, under
  which licence, where the terms are and when they were read. For India: BOOM, Factly (English, Telugu), 360info, India
  Development Review and Global Voices India. Public bodies: GOV.UK by department, the European Commission, and the US
  State Department, Federal Reserve and FDA. Left out: PIB and PMIndia (their servers refuse automated readers), RBI (links need written
  permission), Google News, the BBC, UN News, WHO and most newspapers. SciDev.Net allows it, but its feed answers our server with a check page; NIH
  refuses to show its terms to one.
- **Credit**: every story names its publisher, its time and a link to the original, and "Sources and credits" under the
  page lists every publisher with its licence. The whole text is here only where the licence allows it (`whole`).
- **Pictures**: the publisher's own only where its licence allows it (`pictures`), fetched by the server and never
  hot-linked. Otherwise a free-licence photo of a place in the country, marked "File photo" with its maker
  (`news-photos.json`, made by `scripts/learning/build-news-photos.mjs`), or our own artwork.
- **Safety**: only the source's own hosts are fetched, and every redirect is checked like the first address
  (`safe-fetch.ts`). A feed that declares entities is refused, and publishers' HTML is reduced to plain blocks.
- **From our team** (Kunal, 2026-12-30): news written in MADP → SampConnect → Daily News through
  `v1/panel-network/admin/news/*` (MADP's key; `learning-own-news.ts`, `own-news.service.ts`, `own-news.controller.ts`).
  It is saved in `learn_own_news`, its picture in `learn_own_news_pics` (migration 206), and stands among the others in
  every list, filter and search, in the full app and in the panels. It is a draft, planned, out, hidden or ended; the
  clock alone brings it out and it leaves after 7 days like every story, but stays in MADP and can go out again. Words
  are plain text, a link must be https, and a picture is a JPG, PNG or WebP under 900 KB that passed the security gate.
  Without a country it is shown in every country.
- **Sources from MADP**: the same routes switch a source on or off, add one, take an added one away, read the feeds now,
  and hide or pin a story. A new source needs an https feed outside our network that answers with stories, its licence,
  and the word of whoever adds it that the terms were read; the day is written down. Every change is in the platform's audit log.
- **Language**: `panel-network/ip-country.ts` looks the country up in a file that comes with the image
  (`apps/api/assets/geo`), offers the languages of that country and forgets it. No address is stored, sent on or
  logged. A choice always wins and works on all devices.

### Books

Free E-Book Library (`learning-books.ts`, `books.service.ts`, `book-import.service.ts`,
`book-desk.service.ts`, `components/learning/books.tsx` and `reader.tsx`). `learnBookRules(licence)`
alone decides what may be done with a book:

| Licence                          | Read               | Copy, print, download           |
| -------------------------------- | ------------------ | ------------------------------- |
| Public domain, with our own text | in our reader      | off in our reader               |
| Creative Commons, open access    | on the source site | as the source and licence allow |

Creative Commons forbids technical locks on what the licence allows, so those books are never put behind
ours. Public domain here means that everybody who wrote, translated or drew the book has been dead for more
than 80 years (`LEARN_PD_YEARS`), not only that it is free in the United States.

- **The first list** (`apps/api/assets/learning/books.json.gz`, made by
  `scripts/learning/build-books.mjs`): 1,100 classics and 4,274 links to open books. The classics' texts are
  then fetched one by one from Project Gutenberg's mirror, which takes two to three hours on a new
  server; a book shows as soon as its text is there. The server needs outgoing internet access.
- **Every week** new books are looked up in Gutenberg's catalogue, the Directory of Open Access Books and
  OpenStax. They wait for approval in the console.
- A text is taken apart into chapters and paragraphs (`book-text.ts`); Gutenberg's name and licence text
  are removed, as its terms ask. A text with words that need a person's eye waits for approval.
  `learnBookBarred` keeps sexual, hateful and extremist books out; academic and medical ones stay.
- **The reader** gets one chapter at a time, and only so many an hour (`partsAnHour`); there is no address of a
  whole book. Copying, the menu, dragging and printing are switched off. That stops easy
  copying, not a screenshot or somebody who types it off, and the page doesn't claim more.
- A place is a chapter and the share of its letters, so it is the same on every screen and letter size.
  Progress, bookmarks, saved, favourite, finished and history are kept with the person (`learn_reading`),
  seen by nobody else, and deleted with the account.

#### The pages (`page-look.ts`, `pages.tsx`, `pages.css`)

- **Every book has designed pages, old and new**, with nothing to set per book: colours and letters come from its cover
  (`learnCover`), the pattern from its genre (`MOTIFS`), the pictures of a chapter from `learnChapterArt`. They are our
  own renders. Books about grave subjects keep quiet pictures.
- **The text is never touched.** The opening of a chapter, the small pictures between paragraphs and the end of a chapter
  are drawn around the blocks and are hidden from screen readers where they only decorate.
- A reader chooses the design (as the book, garden, ocean, sunset, royal, old paper, starry or plain) and the colour of
  the page (light, warm, classic, sepia, dark). `page-look.test.ts` holds every pair to a contrast of 4.5.
- **Page numbers** are counted from the words (`learnPages`, 250 to a page), so they are the same on every screen.
- Pages turn only where movement is set to full. A chapter read to its end gets a tick (`learn_reading.read`).
- **Key points, words and a question** below a chapter are written by admins in MADP (`parts.aid`). A chapter without
  them shows nothing; nothing is made up by a machine.
- Books that open on their own site can't be designed here. Comics keep their own pages; the room around them has the
  book's colours.

#### The book in the hand (`leaf.ts`, `cover.tsx`, `feel.tsx`)

- **Opening and closing**: the book's own cover turns on its hinge, a few pages follow, and the text is there. A press goes
  straight on; nobody has to wait for it.
- **Turning a page** (`leaf.ts`): a copy of what is on the screen bends over a moving fold while the next page already lies
  below it, so words are never waited for. The copy is hidden from screen readers and gone after the turn.
- **Sounds** (`apps/web/public/sounds/book`): made by `scripts/make-book-sounds.py` from noise, so they belong to nobody
  else. On from the start (Kunal, 2026-12-31), with the switch always in sight, on a phone
  beside the page number; what somebody chooses, and the volume, are kept on the device. They come only after a press, and one that would be
  late is left out.
- **Without movement**: "Pages turn like paper" can be switched off, and it is off where the device or the organisation asks
  for less movement. Pages then change at once.

#### Full view (`full-view.tsx`)

**Full view** (key `F`, in the bar at the top, on phones at the bottom) puts the page of a text book or a comic
over the whole window and, where the browser allows it, over the whole display. An iPhone, or a dashboard that does
not pass full screen on, still gets the page over all of SampConnect (`useWholeScreen` in `lib/play-screen.ts`,
shared with the games). The bars wait outside: the mouse at an edge, a tap on the page or the Tab key brings them.
**Exit full view** stands on the page too, on a narrow one only for the first moments; Escape closes what is open first and then the view. The notepad
closes on the way in and comes back on the way out.

#### Pictures (`book-art.ts`, `book-art.service.ts`, `plates.tsx`)

A picture stands between two paragraphs. Highlights and places are counted in letters of the text, so no picture moves them.

1. **The book's own drawings.** The import used to drop them. They are kept where the source has them and the artist is
   known to be dead long enough (`OLD_HANDS`). Ornaments, initials and covers are left out by name and size.
2. **Photographs and paintings of what a paragraph names** (`apps/api/assets/learning/photos.json`), from Wikimedia
   Commons: public domain, CC0, CC BY and CC BY-SA only, each looked at by a person before it came into the list, with its
   maker and licence below it. `PhotoPlacer` puts one only after a paragraph with that very name, where the chapter is about
   it (twice in the paragraph or three times in the chapter; an animal or a thing both), once in a book, at
   most three in a chapter and never near another picture. A place needs a word like "in" or "to" before it. Names that may
   mean something else need one of the words in `with`. No name, no picture: empty space is never filled.
3. **Waiting**: gods, sacred figures and doubtful names (`wait`) are shown to nobody until the team says yes in MADP.
4. **The team's own** pictures and diagrams, from MADP.

A new book gets all of this by itself with the import, and a book that somebody opens gets its photographs at that moment.
Fetching texts and fetching drawings take turns, so neither waits for the other. A list with a higher `version` is laid over every book again; what the
team hid, moved or put in (`hand`) stays.

#### Cards (`learning-cards.ts`)

- **A line printed large**: a sentence of the chapter that says something general, at most one in 6,500 letters. English and
  Hindi only.
- **Names and dates of this chapter**, at its end; a name opens the search for it.

Every word is copied from the book by rules. Nothing is written or shortened. MADP can switch the cards off for a book.
Comics have neither pictures nor cards, only turning and sound; books that open on their own site can't be changed.

#### The notepad (`notepad.tsx`)

A card of its own beside the page where the reader is at least 720 px wide (`usePadRoom`): the page keeps its
frame and nothing touches. On anything narrower it takes the whole screen, outside the reader (a portal, or the app's own
bars would lie on it), and follows `visualViewport`, so a phone's keyboard never hides what is being written. A note belongs
to a page, a chapter or the whole book and is kept as a `learn_notes` row like any other note, so it is in My Notes too. It
saves itself 0.9 seconds after the last letter, when the page is left, and again every 5 seconds while the connection is away.
Search, expand, minimise, and delete after a second question. Private like highlights: no admin address returns it.

### Quizzes, journeys and yours

- A round is ten questions made from `bank.json` by `learnRound`: the same seed gives the same round.
  Signed in, the server makes and marks it (`learning.service.ts`), so the right answers never reach
  the page first. Without an account people practise on the device and nothing is counted.
- The daily challenge is one seed per date, the same for everybody, once a day.
- The **weekly challenge** has one question from each subject, one seed per week from Monday. It can be left and
  goes on where it stopped, because the server keeps the round.
- The **Knowledge leaderboard** counts right answers in the daily and weekly challenges of the month. Nobody
  is on it until they join (`prefs.board`), it follows the audience of a person's achievements, and
  leaving takes them off at once.
- Finished rounds count for the days in a row, points, badges and SampConnect streaks.
- A journey (`LEARN_PATHS`) leads to pages, topics and quizzes; a quiz step needs `LEARN_PASS` of ten.
- A finished journey has a certificate; its name and date come from the server.
- **My progress** has saved things, certificates, history (can be switched off, which empties it), goal, interests
  and results. It follows the person to every device and is erased with the account.

### The first page

The Earth in 3D stands first (`Earth` in `home.tsx`), as it did until 28 December 2026, with the ways into Solar System
Explorer, Earth Explorer and World Explorer beside it. Under it: the solar system, the explorers, the quick session with
the 18 subjects, then the sections in the console's order. The moving cards (`live-preview.tsx`) are drawn without WebGL,
so they cost no 3D context: a browser gives a page only a few.

### When 3D does not run

`use3d` in `world-map.tsx`: a globe that worked and was lost comes back by itself, twice. Otherwise the flat map stays,
says why, and offers **try 3D again**. With `learning.globe` off it says that 3D is switched off here.

### Explorers

`explorers.tsx`: every explorer as a moving card (`live-preview.tsx`, drawn by the browser's own layers, so a card takes
no 3D context), with kinds, a search, one discovery a day and what was saved. A card opens the globe with something to
find on it (`find` on the globe view) or a section of the solar system (`section:galaxy`).

### Earth Explorer

The globe as a planet (module `earth`): without borders, with day and night. What it adds:

| What                                                           | Where from                                    | How new                                              |
| -------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------- |
| Earthquakes, magnitude 2.5 and more                            | USGS summary feed, last 24 hours              | asked for every 5 minutes: "live"                    |
| Fires, storms, volcanoes, floods, ice                          | NASA EONET v3, open events of 30 days         | asked for every hour                                 |
| Satellite photo, rain, sea and land temperature, snow          | NASA GIBS, one picture of the whole Earth     | one day at a time, the day is shown                  |
| Mountains, volcanoes, rivers, lakes, deserts, forests, islands | our library (Wikidata)                        | reference                                            |
| Sun, day and night, seasons                                    | calculated (`sunAt`) for now or a chosen hour | calculated, and says so                              |
| Drifting clouds, satellites, trails                            | drawn                                         | decoration, and says so; off under a satellite photo |

- **The server asks, never the browser** (`earth.service.ts`): when somebody looks, once for everybody, into this
  server's memory. After a failure a service is left alone for a minute. Reports older than a day are let go when their
  service stays silent. The page says when each service last answered, or that it can't be reached. Nothing is made up.
- The server needs outgoing internet to `earthquake.usgs.gov`, `eonet.gsfc.nasa.gov` and `gibs.earthdata.nasa.gov`,
  like the news needs it for its feeds. No key, no account, no setting.
- Checked with the real services on 31 Dec 2026. Land and snow come from the VIIRS satellites: Terra and SNPP stopped
  sending pictures late in 2026. Planned burns are in NASA's list of fires and are named as such. An empty day is known by
  its size, per width. Terms: USGS is public domain, NASA's data is open; both ask for credit, which the page gives.
- `GET /v1/learning/earth` (signed in) gives reports and the time of each service. `GET /v1/learning/earth/pictures/:layer?w=2048|4096`
  gives a picture without a session, like the news pictures; the day is in `X-Picture-Day`. Only our own layers and sizes.
- What the services send is read by `readQuakes` and `readEonet` (`packages/contracts/src/learning-earth.ts`): places off
  the Earth, blasts, tags in names and links to other sites are dropped.
- Points on the globe are `globe-dots.ts` (one draw call; a point near a better known one waits until the globe is
  close). The same points are a list with a search, for reading and for the keyboard. The tour goes from one to the next.

### World Explorer

`world-map.tsx` drives either engine: `globe.ts` (three.js) or `flat-map.ts` (canvas). Both use
`map-paint.ts`, so styles (satellite, political, physical, terrain) and layers look the same. The
globe paints a sharp patch for the part on screen once the view rests, and stops drawing when
nothing moves. Without WebGL 2, or with the feature `learning.globe` off, people get the flat map.
Keyboard: arrows, `+`, `-`, `0`, Enter. With reduced motion nothing flies or spins.

- **Country markers** (`globe-marks.ts`): every country and territory beats in the colour of its continent
  (`continents.ts`). Pressing one opens it, also on islands too small to hit.
- **Population towers**: heights are to scale with the World Bank's figures, and a line on screen says so.
- **Continents**, **Tour** (all UN members and observers in a new order every time) and **Surprise me** are in
  the row below.
- A place opens a small card: capital, people, area and facts one at a time, each with its source.
  `learnAbout` in `learning-facts.ts` works them out from the records by one set of rules for all places, and
  leaves a sentence out when its figure is missing. **Read more** opens the panel.

Clouds, satellites, trails and the sky are decoration, and the menu says so.

Things to find (`finds.tsx`): landmarks, World Heritage, hidden places (World Heritage from the far end of the list, others
every day), mountains, rivers, islands and parks. **Compare** on a country's card puts two countries side by side
(`country-compare.tsx`): shapes at one scale, and figures with their year. A figure we don't have says so.

### Full screen

World Explorer and Solar Explorer fill the screen, over the app's menus. `immersive.tsx` and `immersive.css` are
the shared frame:

- `Immersive` covers the window (below calls and dialogs). The button top right goes on to the browser's own
  full screen where there is one.
- Bar, buttons, card, row and panel are areas of **one grid**, so they can't lie on each other. A panel takes
  the place of the card, and on phones also of the row. Phones on their side have a grid of their own.
- Everything can go: the eye button (or `H` in space) leaves only the picture; Escape brings the controls back.
- `useInset` measures what is covered, and `view-inset.ts` moves the picture's middle to the open part. Names
  are not written under a panel.

The tests measure this at every step (`overlaps` in `learning-hub.helper.ts`).

### Solar Explorer

Planets, moons, the galaxy and beyond in 3D: [solar-system.md](solar-system.md). The sea floor and the dive: [ocean-explorer.md](ocean-explorer.md). Real mountains and the climb: [mountain-explorer.md](mountain-explorer.md). Galaxies, nebulae, stars and black holes: [galaxy-explorer.md](galaxy-explorer.md). A warming Earth, rising seas and the weather: [climate-explorer.md](climate-explorer.md).

### Regions

Selecting a country loads its own file, `data/regions/<code>.json`: its states, provinces,
prefectures, counties or whatever it has, in its own words ("47 prefectures"), with borders, capital
and cities. Press a region on either map, in the panel, on the country's page (`regions.tsx`) or in
search. Rules:

- One recipe for all countries (`build-regions.mjs`). The list and the kind of region come from
  ISO 3166-2; seven countries use its second level because the first is only a grouping.
- A region that is also a place of its own (Hong Kong, Guadeloupe, Åland) links to that page. Regions
  that ISO lists under a country but whose status is disputed as a whole (Taiwan, Kosovo) only have
  their own page.
- Borders come from geoBoundaries or Natural Earth, whichever covers more of the list **and** keeps
  to the neutral world map. A shape that lies mostly in another country is not drawn. The panel says
  who made the borders and their year.
- A region in a disputed area carries the same neutral note as the world map.
- Capitals need two sources that agree, or a clear one, or are in the reviewed list `SEAT`.

### Topics

`topics.tsx` reads the country records from the other side, so every country is in them by the same
rule: **Languages** (official, recognized, widely spoken), **Currency** (no exchange rates) and
**World Clock** (every offset in use now, daylight saving, a slider, and up to 8 places to compare,
kept on the device only). **City pages** (`city-page.tsx`) exist for all cities in our list: time, sun,
sights nearby, money and languages of its country.

### The phone

The phone's screen shows the web page `/world` in a web view, so the globe and the facts are the
same. The app passes its look and switches in the address, and the page answers `games` or `leave`. `full` and
`window` tell it that an explorer opened or closed: the app then hides its bar and keeps the notch clear.
Back goes back inside the hub first. For what is personal the page asks the app, which makes the
request as the signed-in person: the page never gets a token, and `lib/learnBridge.ts` lets through
nothing but `/v1/learning/`.

## Data

Static files in `apps/web/public/learn`, cached by the browser under `LEARN_DATA_VERSION`; no
database and no API calls. A visitor loads about 275 KB (compressed) of borders and facts, then one
picture (56 to 527 KB); cities, rivers and the night picture load when used.

| File                                                             | Built by                                                       | From                                                                                               |
| ---------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `geo/world.json`, `geo/physical.json`                            | `scripts/learning/build-data.mjs`                              | Natural Earth                                                                                      |
| `data/countries.json`, `data/cities.json`                        | the same                                                       | Natural Earth, World Bank, CLDR, world-countries, IANA time zones, and our reviewed geography data |
| `data/regions/*.json`, `data/regions.json`, `data/coverage.json` | `scripts/learning/build-regions.mjs`                           | ISO 3166-2, CLDR, geoBoundaries, Natural Earth, GeoNames                                           |
| `data/<shelf>.json`, `data/places/*.json`, `data/symbols.json`   | `build-culture.mjs`, `build-knowledge.mjs`, `build-places.mjs` | Wikidata                                                                                           |
| `data/pictures.json`, `pics/*.webp`                              | `build-pictures.mjs`                                           | Wikimedia Commons: public domain, CC0, CC BY and CC BY-SA only                                     |
| `data/subjects/*.json`                                           | `build-subjects.mjs`                                           | our own text, with a source for every fact, reading and chart                                      |
| `data/{bank,facts,search,highlights}.json`                       | `build-bank.mjs` (last)                                        | the files above                                                                                    |
| `img/*.webp`                                                     | `scripts/learning/build-imagery.mjs`                           | NASA Blue Marble and Black Marble                                                                  |

To refresh: follow the steps at the top of each script, then raise `LEARN_DATA_VERSION`. The build
prints what is missing per field. world-countries is under the ODbL: its records stay credited, and
the derived file stays open under the same licence.

## Knowledge Hub

`knowledge.tsx` (landing page), `news.tsx`, `article.tsx`, `books.tsx`, `reader.tsx` and `my-reading.tsx`.

- **Highlights and notes** (`marking.tsx`): choose words in a book, take one of five colours, add
  a note. A highlight is kept as a place in the text (chapter, first and last letter), never as a browser
  selection, so it is there on every device. The server cuts the quoted words from its own copy. The same
  words marked again change the one that is there. A note can also be about a page, a chapter or all of it.
- **Copying stays off** in our books and it still works: words can be chosen, the copy event is stopped.
- **Notebooks and reading lists** hold notes, or books, in an order of one's own.
- **My Reading**: going on, saved, highlights, notes with search, history, how far, what one follows.
- **Private**: every read and write carries the person's own id. No console or admin address returns any of it;
  a test asks for them and gets 404. Deleted with the account.

### My Notes

`my-notes.tsx`, `GET /v1/learning/kept`. General notes, and the notes, highlights and bookmarks of all books as cards in one order, with search,
one book, one colour, one kind, collections (the notebooks) and a page of 24 at a time. The server reads only places and
dates of everything and the words only of the page that is shown. "A line from your past" is a highlight of an earlier
day; the day chooses it, so it is the same until midnight UTC. A card opens the book at its place.

A general note is about no book: a title, words and a colour, written with "New note" (`own-note.tsx`,
`POST /v1/learning/notes/own`, `kind` and `item` are `own`). It saves itself like the notepad, one save at a time, and is
shown only here: My Reading and the reader ask for notes on books.

What is kept in a book flies to the menu entry of My Notes (`fly.ts`), or to the notepad's button where the menu is not
on screen; not with less movement. A panel switches the section off alone (`my-notes`), and it closes together with
the Knowledge Hub, because without books there is nothing to go back to. Highlights and notes in My Reading stay as they were.

### Covers

No publisher's cover is copied and no picture is made by AI. 163 objects and 29 backgrounds are modelled and
rendered by our own scripts (Blender); `learnCover()` puts them together by rule: the title's words, then the
subjects, then the genre choose the objects; the genre gives the colours and letters; the book's id the rest.
A test makes the covers of all 5,374 books of the first list and allows no two alike. The best known have a cover
chosen by hand (`PICKED`). The title is drawn as text, measured with the font's real widths (`cover-type.ts`), so
it is never cut and stays sharp; movement is CSS only and stops when less movement is asked for.

To add an object: a function in `o5.py`, its name in `LEARN_ART`, its words in `WORDS`; then

```
cd scripts/learning/covers && python run.py out 600 30 name && python pack.py out ../../../apps/web/public/learning/covers/art
```

## Digital library

One library for every language, run from MADP → Digital library through `v1/panel-network/admin/library/*` (MADP's key;
`digital-library.controller.ts`, `digital-library.service.ts`). The older book code (`books.service.ts`) reads the same
collection, so nobody's bookmarks, highlights, notes or progress moved.

- **Languages, genres, age groups, collections and the upload template** are data (`learning-books.ts` has the first
  set). A shelf appears to members once it has a published book.
- **Books** are chapters (`parts`), pictures to turn (`pages`: comics, picture books, PDF) or a link. Only licences that
  allow it are kept here (`LEARN_LICENCES`); CC NC books open on their own site.
- **Files** arrive in pieces of at most 1 MB, are put together, looked through for scripts and viruses' usual tricks, and
  only then replace the old file. Chapters and pages keep their places, and a reader whose place is gone starts at the
  nearest one. Everything is in MongoDB; nothing is written to the server's disk.
- **Key points** of a chapter: `PUT books/:id/parts/:n/aid`, books made of chapters only. A replaced file keeps them, the
  chapters read and the page of every note with the chapter of the same name.
- **Pictures** of a chapter: `POST books/:id/art` (the file), `POST books/:id/parts/:n/art` (add, or `instead` of another),
  `PATCH` and `DELETE books/:id/parts/:n/art/:pic` (hide, show, words, place, remove). `PUT books/:id/cards` for the cards.
  A drawing or photograph is only ever hidden, so it can come back.
- **States**: draft, review, scheduled, published, hidden, archived, removed. `publishable` names what is missing.
- **What comes with the app** (`apps/api/data`): complete Wikisource books whose authors died more than 80 years ago,
  the Pepper&Carrot comics (CC BY) and links to StoryWeaver (CC BY). A removed book does not come back with the next
  version.
- **For children**: the Kids' Story World shows books with a children's age group only. Teens stay without the hub unless
  the panel rules allow it.
- `apps/api/test/digital-library.test.ts` and the last tests of `learning-library.spec.ts` cover it.

### Great books of India

The Bhagavad Gita, the Ramayan (Ramcharitmanas), the Mahabharat, the Ashtavakra Gita and Chanakya Niti in Hindi, and
the last two in English; the English Gita, Ramayan and Mahabharat were in the first library already. The shelf "Bharat
ke Mahan Granth" (`LEARN_GREAT_BOOKS`) shows Hindi and English side by side, first on the home page; migration 203 adds
it where the shelves were saved before.

- **Only old editions**: the texts come from books of 1890 to 1925, read from Hindi Wikisource and Internet Archive
  scans. No Gita Press, ISKCON, Osho or Gandhi translation is used: those are not free here. Tilak, Sapre, Dwivedi and
  Surendranath Tagore died more than 80 years ago. When Raghunathji, Baijnath, Jalim Singh and Meharchand died is not
  known; their editions are more than 120 years old and were accepted by the owner on 30 December 2026.
- **Checked by rule**: verse numbers without a gap (700 in the Gita, 298 in the Ashtavakra Gita, every doha of the seven
  kaands), the beats of every line of the Ramcharitmanas, and words no scan confirms. Nobody has read all of it.
- **What is ours**: the short Hindi meanings of the Ashtavakra Gita. What is left out is said in the book and in its credit.
- **Covers**: a chariot, a conch, a bow, a peacock feather and a palm-leaf book. No face of a god or a hero is drawn.
- To change a text: `scripts/learning/build-epics.mjs`. A running app only adds books it does not have; a book it has
  keeps its text.

## Console

Feature management: `learning.hub` (the section), `learning.globe` (3D) and `learning.quiz` (quizzes,
challenges, journeys' quiz step and the leaderboard), for everybody, a plan or one client. Features & modules → **My Library**, for people with
`content.manage`:

- **Look and first page**: names, texts, colours, order and visibility of the categories, own
  categories, sections of the first page, banner, featured countries and cities, country and flag of a
  day, movement and each effect. One policy (`LearnPolicySchema`); open hubs follow at once.
- **Articles**: with a source, a licence and the date they were compared. Draft, review, approved,
  published, archived; `LEARN_NEXT` is the only way through, and any change starts at draft again.
- **Corrections** people sent, without their names, and **Usage**, totals only.
- **Coverage and sources** (`learning-tab.tsx`, for every Console Admin): what is missing per country,
  how many regions have borders and a capital, how many entries the library has, and every source with
  its licence and last check. The same measure for all, counted from the files people read.

- **Knowledge Hub**: order and visibility of the landing page's rows, banners with their dates and where they
  lead, and book collections by genre and words or chosen one by one (`LearnKnowledgePolicySchema`).
- **News**: other names and more words for the categories, countries without news, on or off, languages, categories,
  languages offered per country, sources (each with its state, the console's own ones after trying the
  feed), blocked words, and every article to hide or to put on top.
- **E-books**: other names for the genres, countries without the library, on or off, new books a week, languages looked for, genres people see, chapters one person
  may open in an hour, and every book by state: look into it, publish or hide many at once, change
  genre, age, licence or words, editor's picks, add one, open reports, links that stopped working.

Every change is in the audit log. The facts of the world are files that come with a version. Only news and
books are fetched in the background; when a source fails, what is there stays and the console says why.

## Tests

`packages/contracts/src/learning.test.ts` and `learning-library.test.ts` check the real files (every
record, licence, picture, fact, question and path, neutral areas, and the regions of every country).
`apps/api/test/learning.test.ts` covers marking, privacy, articles and permissions,
`apps/mobile/src/lib/learnBridge.test.ts` what the page may ask the app, and
`apps/web/e2e/learning-hub.spec.ts` (`learning-globe.spec.ts` for the 3D globe,
`learning-subjects.spec.ts` for the subjects, a journey to its certificate, the weekly challenge and the leaderboard) runs the app: both maps, search, the same page for countries from
six continents, every category, a saved thing, a round and a path.

`learning-online.test.ts` (contracts), `apps/api/src/learning/sources.test.ts` and
`apps/api/test/learning-library.test.ts` cover news and books without opening the internet, and
`apps/web/e2e/learning-library.spec.ts` the screens and the reader, with an accessibility check of each.

`learning-covers.test.ts` checks the covers, `cover-type.test.ts` that every title fits, and
`apps/api/test/learning-read.test.ts` highlights, notes, lists and who may see them.
`apps/api/test/learning-news.test.ts` checks the country filter, the 7 days, other languages, a failing feed, the host lock and that no
publisher's headline is anywhere in MongoDB or Redis; `apps/api/test/own-news.test.ts` our own news and the sources from MADP.

## Not yet

National emblem, national day, animal, bird and flower, and live exchange rates: there is no source we
can check for all countries yet. The hub says so instead of guessing.
