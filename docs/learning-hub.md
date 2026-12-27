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

### The phone

The phone's screen shows the web page `/world` in a web view, so the globe and the facts are the
same. The page holds public facts only and needs no sign-in; the app passes its look and switches in
the address, and the page answers `games` or `leave`. Back goes back inside the hub first.

## Data

Static files in `apps/web/public/learn`, cached by the browser under `LEARN_DATA_VERSION`; no
database and no API calls. A visitor loads about 275 KB (compressed) of borders and facts, then one
picture (56 to 527 KB); cities, rivers and the night picture load when used.

| File                                      | Built by                             | From                                                                                               |
| ----------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `geo/world.json`, `geo/physical.json`     | `scripts/learning/build-data.mjs`    | Natural Earth                                                                                      |
| `data/countries.json`, `data/cities.json` | the same                             | Natural Earth, World Bank, CLDR, world-countries, IANA time zones, and our reviewed geography data |
| `img/*.webp`                              | `scripts/learning/build-imagery.mjs` | NASA Blue Marble and Black Marble                                                                  |

To refresh: follow the steps at the top of each script, then raise `LEARN_DATA_VERSION`. The build
prints what is missing per field. world-countries is under the ODbL: its records stay credited, and
the derived file stays open under the same licence.

## Console

Feature management → Learning Hub: `learning.hub` (the section) and `learning.globe` (3D).

## Tests

`packages/contracts/src/learning.test.ts` checks the real files (every record, points in countries
from all continents, neutral areas, answers). `apps/web/e2e/learning-hub.spec.ts` runs the app: both
maps, search, and that countries from six continents have the same page.

## Next

Regions of every country and coverage in the Console, then culture, food, history and monuments,
then knowledge topics, then quizzes and learning paths, then the content desk in the Console.
