# Learning Hub

The world inside SampConnect, on the **Connect** side only: a 3D globe anybody can turn, a page for
every country and territory, their flags, and a search that answers simple questions.

## Rules

- **Global.** Everybody sees the same map, the same page and the same depth for every country,
  wherever they live. There is no home country: the globe opens on the side where it is midday.
  A field exists for all countries or for none.
- **Nothing invented.** A fact without a source shows "Information not yet available". Each card
  names its source, figures name their year, and the page lists licences and the checked date.
- **Neutral borders.** One map for everyone. Disputed borders are dashed, disputed areas say who
  administers and who claims them, and Crimea is drawn in no country.
- **Private.** Search and answers run on the device. Nobody's exploring is sent to the server.

## Parts

| Part                                                  | Where                                       |
| ----------------------------------------------------- | ------------------------------------------- |
| Records, sources, modules, rankings, pick of the day  | `packages/contracts/src/learning.ts`        |
| Reading borders, which country is at a point, the sun | `packages/contracts/src/learning-map.ts`    |
| Search and answers (rules, no AI)                     | `packages/contracts/src/learning-search.ts` |
| Screens                                               | `apps/web/components/learning/`             |
| Phone                                                 | `apps/mobile/src/app/learning/`             |

`LEARN_MODULES` lists the 20 modules of the plan. One without `ready` is shown under "Coming next"
and can't be pressed.

### World Explorer

`world-map.tsx` drives either engine: `globe.ts` (three.js) or `flat-map.ts` (canvas). Both use
`map-paint.ts`, so styles (satellite, political, physical, terrain) and layers look the same. The
globe paints a sharp patch for the part on screen once the view rests, and stops drawing when
nothing moves. Without WebGL 2, or with the feature `learning.globe` off, people get the flat map.
Keyboard: arrows, `+`, `-`, `0`, Enter. With reduced motion nothing flies or spins.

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
kept on the device only).

### The phone

The phone's screen shows the web page `/world` in a web view, so the globe and the facts are the
same. The page holds public facts only and needs no sign-in; the app passes its look and switches in
the address, and the page answers `games` or `leave`. Back goes back inside the hub first.

## Data

Static files in `apps/web/public/learn`, cached by the browser under `LEARN_DATA_VERSION`; no
database and no API calls. A visitor loads about 275 KB (compressed) of borders and facts, then one
picture (56 to 527 KB); cities, rivers and the night picture load when used.

| File                                                             | Built by                             | From                                                                                               |
| ---------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `geo/world.json`, `geo/physical.json`                            | `scripts/learning/build-data.mjs`    | Natural Earth                                                                                      |
| `data/countries.json`, `data/cities.json`                        | the same                             | Natural Earth, World Bank, CLDR, world-countries, IANA time zones, and our reviewed geography data |
| `data/regions/*.json`, `data/regions.json`, `data/coverage.json` | `scripts/learning/build-regions.mjs` | ISO 3166-2, CLDR, geoBoundaries, Natural Earth, GeoNames                                           |
| `img/*.webp`                                                     | `scripts/learning/build-imagery.mjs` | NASA Blue Marble and Black Marble                                                                  |

To refresh: follow the steps at the top of each script, then raise `LEARN_DATA_VERSION`. The build
prints what is missing per field. world-countries is under the ODbL: its records stay credited, and
the derived file stays open under the same licence.

## Console

Feature management → Learning Hub: `learning.hub` (the section) and `learning.globe` (3D).

### Coverage

Features & modules → Learning Hub coverage (`learning-tab.tsx`): per country, which facts are missing,
how many regions have borders and a capital, and how many cities we have. The same measure for all,
counted from the files people read.

## Tests

`packages/contracts/src/learning.test.ts` checks the real files (every record, points in countries
from all continents, neutral areas, answers, and the regions of every country). `apps/web/e2e/learning-hub.spec.ts` runs the app: both
maps, search, and that countries from six continents have the same page.

## Next

Heritage, culture, food, history and monuments, then knowledge topics, then quizzes and learning paths, then the content desk in the Console.
