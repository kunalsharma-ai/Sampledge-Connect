# My Learning Hub

A place to be curious inside SampConnect, on the **Connect** side only: 18 subjects with facts, things to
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

Daily Global News (`packages/contracts/src/learning-news.ts`, `apps/api/src/learning/news.service.ts`,
`news-feed.ts`, `components/learning/news.tsx`). One server at a time reads free RSS and Atom feeds every
few hours and keeps the headline, the publisher, its date, the feed's own first lines and the link.

- Only feeds whose terms allow this on a company's site come with the app (`LEARN_NEWS_SOURCES` says
  which and where the terms are). BBC, UN News, WHO and most newspapers are left out for that reason.
- Categories come from the source and from words in the headline: rules, no AI. Nothing is translated;
  an English article in another language's feed is filed under English.
- The same headline or address is kept once. Older than the days set, blocked words, sexual content and
  pages that are gone (404) are not shown. **Most opened** counts different people, never invented.
- **Language**: `ip-country.ts` looks the country up in a file that comes with the image
  (`scripts/learning/build-ip-country.mjs`), offers the languages of that country and forgets it. No
  address is stored, sent on or logged, and nobody is told where they seem to be. A choice always wins,
  is kept with the person and works on all devices. Nothing in those languages: English is shown and
  the page says so.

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
  whole book. Selecting, copying, the menu, dragging and printing are switched off. That stops easy
  copying, not a screenshot or somebody who types it off, and the page doesn't claim more.
- A place is a chapter and the share of its letters, so it is the same on every screen and letter size.
  Progress, bookmarks, saved, favourite, finished and history are kept with the person (`learn_reading`),
  seen by nobody else, and deleted with the account.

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

Planets, moons, the galaxy and beyond in 3D: [solar-system.md](solar-system.md).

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

## Console

Feature management: `learning.hub` (the section), `learning.globe` (3D) and `learning.quiz` (quizzes,
challenges, journeys' quiz step and the leaderboard), for everybody, a plan or one client. Features & modules → **My Learning Hub**, for people with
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

- **News**: on or off, how often the feeds are read, days an article stays, languages, categories,
  languages offered per country, sources (each with its state, the console's own ones after trying the
  feed), blocked words, and every article to hide or to put on top.
- **E-books**: on or off, new books a week, languages looked for, genres people see, chapters one person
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

## Not yet

National emblem, national day, animal, bird and flower, and live exchange rates: there is no source we
can check for all countries yet. The hub says so instead of guessing.
