# Brain & Skills Arena: Geography & Flags

Two areas of the Brain & Skills Arena ([brain-arena.md](brain-arena.md)) on the Connect side:
**Geography & Country Guessing** (`geography`) and **Flags & World Knowledge** (`flags`).

## Games

| Game                   | Id                     | Ways to play                                                                                                                                             |
| ---------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guess the Country      | `brain-geo-country`    | Choose, Type it. Clues one by one (population, languages, currency, borders, continent, a fact, outline, capital, flag); each extra clue costs 12 points |
| World Map Explorer     | `brain-geo-map`        | Find the country, Capitals (tap the country of a capital), Neighbours (select every bordering country), Continents, Oceans (pin in the sea)              |
| Capital City Challenge | `brain-geo-capital`    | Country → capital, Capital → country                                                                                                                     |
| Landmark Finder        | `brain-geo-landmark`   | Which country?, Name it. 32 original illustrations                                                                                                       |
| Country Outline        | `brain-geo-outline`    | Shape only; Impossible turns it                                                                                                                          |
| Currency Finder        | `brain-geo-currency`   | Country → currency, Currency → country                                                                                                                   |
| Language Finder        | `brain-geo-language`   | Language → country, Country → language                                                                                                                   |
| Continent Challenge    | `brain-geo-continent`  | Hard and up show only the flag                                                                                                                           |
| Neighbours Challenge   | `brain-geo-neighbours` | Who borders it?, Odd one out                                                                                                                             |
| World Knowledge        | `brain-geo-world`      | Mixed (also listed under Knowledge and Flags)                                                                                                            |
| Guess the Flag         | `brain-flag-guess`     | Type the name (every level), Streak run (one mistake ends it), Whole world, Europe, Asia, Africa, The Americas, Oceania                                  |
| Find the Flag          | `brain-flag-match`     | Country → pick its flag; same regions                                                                                                                    |
| Flag Sprint            | `brain-flag-sprint`    | One clock for the game; wrong answers cost 3 seconds; reach the level's target                                                                           |
| Flag Pairs             | `brain-flag-pairs`     | Boards of flags to match to names                                                                                                                        |

Rules ids are `<id>/<variant>` (`brain-flag-guess/af`); without a variant the first one plays.

## Levels

`GEO_LEVELS` in `packages/contracts/src/brain-geo.ts`. Levels change the rules, not only the clock:

|            | Questions | Choices        | Clock | Countries  | Answers                | Lives | Wrong |
| ---------- | --------- | -------------- | ----- | ---------- | ---------------------- | ----- | ----- |
| Beginner   | 8         | 3              | none  | famous     | choose                 | –     | 0     |
| Easy       | 10        | 4              | none  | well known | choose                 | –     | 0     |
| Medium     | 12        | 4              | 20 s  | all        | choose                 | –     | 0     |
| Hard       | 15        | 6, look-alikes | 15 s  | all        | choose                 | –     | −25   |
| Expert     | 15        | 6, look-alikes | 12 s  | all        | typed                  | 5     | −25   |
| Impossible | 20        | 8, look-alikes | 8 s   | all        | typed, strict spelling | 3     | −50   |

Impossible adds a twist: one corner of the flag (sometimes in grey), a turned outline, a map with
no borders. Running out of time loses the question (and a life) but never costs points. Points:
100 a question (less for extra clues) + speed bonus + streak bonus, times the level (×1 to ×5).
After each answer the board shows the right answer and an explanation; the next question's clock
starts when you press Next. At the end every question is listed with its explanation.

Typed answers accept aliases (USA, Ivory Coast, Burma, Turkey…), second capitals (La Paz, Cape
Town, Kiev) and small typos (one from 5 letters, two from 10; one on Impossible). An exact name
always wins, so "Niger" is never read as "Nigeria".

## Scoring on the server

Every game is a pure seeded state machine (`geoRules(game, variant)`), played on the device and
replayed by the server through the Games solo pipeline (`replaySolo` → `computeGameReward`). The
rules refuse answers faster than 150 ms, timeouts before the clock ran out, answers during the
review, and treat late answers as timed out. `correct / qs.length` is the accuracy the rewards use
(Flag Sprint keeps only the questions it reached; Flag Pairs counts rounds). `stats()` gives
correct, wrong, accuracy, average answer time, best streak and score for the result screen.

## Data

- `brain-geo-data.ts`: the 195 countries (193 UN members + Vatican City and Palestine). Started
  from `countries-list` (MIT), reviewed by hand: capital notes (Bolivia, South Africa, Sri Lanka,
  Eswatini, Benin…), Israel/Palestine/Nauru never asked as capital questions, unit-of-account
  currencies removed, Bulgaria on the Euro. Land borders computed from Natural Earth shared
  borders (Somaliland merged into Somalia, N. Cyprus into Cyprus, Spain–Morocco added) and checked
  symmetric by a test. Populations are rounded and only shown as "about"; comparisons use countries
  at least 2.5× apart. Transcontinental countries are never asked as continent questions.
- `GEO_FLAG_LOOKALIKES`: groups of flags that look alike (wrong choices on Hard and up).
- `brain-geo-landmarks.ts` + `brain-geo-landmark-art.ts`: landmarks in one country only, with
  original SVG art drawn for SampConnect (no photos to license).
- `apps/web/public/brain/geo/world.json` (map, ~200 KB gzipped) and `outlines.json`: Natural
  Earth 1:50m (public domain), Natural Earth projection; tiny countries get a tappable dot.
- Flags: the app's existing `country-flag-icons` (MIT, 3:2), copied to `/flags` at build time
  (`apps/web/scripts/copy-flags.mjs`); web and phone load `/flags/<CODE>.svg` from the server.
- Rebuild the map with `scripts/brain-geo/build-map.mjs` (instructions in the file).

## Apps

- Web: `apps/web/components/brain/geo/` (`GeoBoard`, `WorldMap` with drag/scroll/pinch zoom and
  - / − / reset, `Flag`, `Outline`, `LandmarkArt`). Keys 1–9 choose, Enter = Next.
- 3D: globe, waving flags, outline and landmark come from the shared exhibits (games-hub.md → 3D and 2D).
- Phone: `apps/mobile/src/components/brain/geo/GeoRun.tsx` and `GeoBoard.tsx` (react-native-svg; flags, map and
  outlines load from the server's public files).
- Apps without the board fall back to the rules' plain scene (emoji flags, buttons, typed box).

## Not done yet

Admin editing of the country/question data (Brain Arena content management), multiplayer geography
battles (the Battles area), more languages for country names.
