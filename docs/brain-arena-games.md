# Brain & Skills Arena: attention, memory, logic and language games

Sections 5-8 of Kunal's Brain & Skills Arena brief (2026-12-18). The arena itself (Work side of
the Work | Social switch, categories, registry, boards, stats) is described with the shell; this
page covers the games these four sections add.

## Games

| Arena category                | New games                                                                                                                                                                                                                                                                                                                                                       | Existing hub games listed too                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Attention & observation       | Find the difference, Spot the hidden object, Number finder, Colour attention, Focus master, Pattern recognition, Object counting, Visual memory test, Distraction control                                                                                                                                                                                       | Pattern match (odd one out)                                                                    |
| Reaction                      | Reaction & attention (tap only on green)                                                                                                                                                                                                                                                                                                                        |                                                                                                |
| Memory                        | Number memory, Picture memory, Word recall, Pattern memory, Spatial memory, Sound recognition, Object arrangement, Reverse sequence, Remember the position, Rapid recall                                                                                                                                                                                        | Sequence memory, Memory match (card matching)                                                  |
| Logic / Intelligence / Tricky | Tricky riddles, Lateral thinking, Logical reasoning, Maths trick questions, Sequence completion (letters, days, months), Odd one out, Pattern identification (3 × 3 grid), Word puzzles, Brain teasers (daily), Visual logic, Hidden rule, Matchstick puzzles, Truth and lie, Detective cases, Decision puzzles, Beat the clock, One question challenge (daily) |                                                                                                |
| Language & knowledge          | Word finder, Spell check challenge, Correct spelling finder, Synonyms & antonyms, Missing letters, Sentence completion, Grammar challenge, Word association                                                                                                                                                                                                     | Word power (vocabulary), Word scramble, GK / Science / History / Technology / Business quizzes |

Existing games are listed by id (`BRAIN_ASML_REUSED`), never copied. Number sequences belong to
the maths arena, so Sequence completion here uses letters, days and months only.

Added 2026-12-27 (`brain-mind.ts`): Shape rotation, Fold and punch, Switch, Multitask, Risk and reward, Space
and astronomy, Famous people, Historical events, Science lab. Shapes and bets are made and checked by code, so
there is always exactly one right answer.

## How they work

- **One engine** (`packages/contracts/src/brain-kit.ts`, `puzzleRules`): a run is a list of
  items. An item can have something to study first (a picture, a list, or timed flashes), then a
  question answered by a button, typed text, tapping cells in order (`tap`) or as a set (`set`),
  or tapping a stream of signals (`stream`). Each item carries its explanation, shown after
  every answer.
- **Pure and replayable.** `create(seed, difficulty)` builds the same items every time, so the
  server replays the action log (`replaySolo` through the arena registry) before a score counts.
  Actions carry `t` (play ms): answers after the time limit, "time's up" before it, skipping a
  flash early, taps on frames that weren't showing and duplicate taps are all refused.
- **Low server load.** Everything runs on the device; the server only replays once at the end.
  Nothing is stored per question.
- **Scoring.** A right answer pays the level's points (Beginner 60 … Impossible 220) plus up to
  50 % for speed (when the question has a clock) and a small streak bonus (max +30 %). Wrong
  multiple-choice answers take off a quarter of the points (no guessing for free); slips in
  tap games lower that item's points. `right`/`wrong` and `stats()` (accuracy, average seconds,
  best streak) go on the score row.
- **Difficulty ladder.** Beginner, Easy, Medium, Hard, Expert, Impossible. Higher levels change
  the game, not only the clock: bigger grids, lookalike decoys, subtle themes (clocks, moon
  phases), rule switches (Colour attention, Distraction control), compound rules (Hidden rule),
  two-stick moves (Matchstick), more people (Truth and lie). **Impossible ends the run at the
  first mistake** (Beat the clock is one run against a shorter clock instead).
- **Every answer is checked.** Written questions (riddles, lateral, maths tricks, teasers,
  detective, decisions, odd one out, sentences, grammar, associations, spellings) live in
  `brain-logic-content.ts` and `brain-language-content.ts` with the answer and why. Generated
  puzzles are checked by code: truth-and-lie puzzles try every case and keep only those with
  exactly one solution; matchstick puzzles try every stick move and keep only those with exactly
  one true result; hidden-rule examples must rule out every other option; missing-letter words
  must be the only common word that fits.
- **No IQ claims.** Nothing shows an IQ number. Scores are practice scores.
- **Sound recognition** uses `Scene.sound` (a short tune made on the device: Web Audio on the
  web, a generated WAV through expo-audio on the phone) with a Play again button.

## Files

- Contracts: `brain-kit.ts` (engine + scene), `brain-attention.ts`, `brain-memory.ts`,
  `brain-logic.ts` + `brain-logic-content.ts`, `brain-language.ts` + `brain-language-content.ts`,
  `brain-asml.ts` (catalogue `BRAIN_ASML_GAMES`, rules `BRAIN_ASML_RULES`, reused ids), one line
  each in `brain-registry.ts`. Tests: `brain-games.test.ts` (every game on every level wins with
  perfect answers, replays to the same score, loses with wrong ones, Impossible stops at the
  first mistake; content checks).
- Web: drawn by the existing `components/games/scene-view.tsx` (+ `scene-sound.tsx`).
- Phone: `components/games/SceneView.tsx` (+ `lib/tune.ts`).

## Not done yet

- Other languages for the language games (English only for now).
- Multiplayer battles for these games (section 10 of the brief).
- Admin editing of the written question sets (section 11): they live in code today.
