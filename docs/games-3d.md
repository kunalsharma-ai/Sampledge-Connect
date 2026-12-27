# 3D games (WebGL)

Three real 3D games in the Games hub (category **3D & WebGL**, kinds _3D_ and _WebGL_), drawn
with Three.js, or flat when you pick 2D (games-hub.md → 3D and 2D). Kunal's brief, 2026-12-18 (section 6).

| Game               | What you do                                                                                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Neon Rush 3D**   | Three-lane neon runner through seven zones (two are bonus rounds). Walls, low bars to jump, sliding blocks, laser gates; orbs build a ×5 combo, ×2 and shield pick-ups.              |
| **Color Clash 3D** | 20 rounds over 4 levels with spinning 3D objects: exact match, odd one out (colour, shape or pattern), what comes next, and "left object with the right one's colour/shape/pattern". |
| **Mind Matrix 3D** | 16 challenges over 4 levels on a floating tile matrix: light sequences, pattern recall, "same shape turned" (mirror images are traps) and counting stacked cubes.                    |

All six levels apply (Beginner → Impossible). Impossible changes the mechanics, not just the
clock: Neon Rush has no shields and two-lane lasers from the first zone; Color Clash hides the
target after 1.4 s and has the most look-alikes; Mind Matrix sequences are tapped back in reverse
and two mirror images appear among the shapes.

**Colour is never the only cue** (Color Clash): every colour has a name and its own symbol
(● Red, ■ Blue, ▲ Green, ★ Yellow, ◆ Purple, ✚ Orange, ♥ Pink, ⬢ Teal), shown on the 3D label
and on the answer buttons under the board ("2 ● Red · Cube · Dots").

## Ludo Royal

Ludo's 3D board (`packages/game-boards/src/three/ludo-royal.ts`, `ludo-pieces.ts`, `ludo-textures.ts`; web and phone) uses the
wooden table, tokens, die and camera from Kunal's `ludo-royal-3d.zip`. Only the drawing was taken: the
rules, the die and the computers are the hub's own, so results stay verified and the same game runs
in rooms. No WebGL, or reduced graphics: the flat board. The phone app draws a flat animated board
(`packages/game-boards/src/ludo.ts`).

## Controls

- Neon Rush: ← → or A / D to steer, ↑ / W / Space to jump; swipe or tap on touch; on-screen
  buttons.
- Color Clash and Mind Matrix: click or tap objects and tiles, or press number keys; drag to turn
  the view in Mind Matrix; answer buttons under the board.
- Game keys give way to the shared game shortcuts (docs/shortcuts.md) only when the board doesn't
  use the key, and never fire while typing (e.g. in the players' chat).

## How scoring stays honest (and the server stays light)

The rules are pure and deterministic in `packages/contracts/src/games-3d.ts` (`WEBGL_RULES`), so
they work like every other solo hub game: the device keeps a short move log, the server replays it
once at the end (`replaySolo`), checks the clock and records the score (rewards, leaderboards,
streaks, history; duplicate finishes are ignored).

- Neon Rush simulates in fixed 20 ms steps with whole numbers only (centimetres, steps; no
  floating-point maths that could differ between a browser and the server). The course is a pure
  function of the seed (`nrRow`), so nothing about it is stored. A moving obstacle is always
  followed by a calm row, and a test drives every course to the finish on all six levels.
- Color Clash / Mind Matrix rounds are generated from the seed; tests check every round has exactly
  one right answer. Answers faster than 180 ms are refused; nothing can be answered while the lights
  are still showing.
- Real-time games count down 3 · 2 · 1 again when you resume, so a run never restarts mid-obstacle.

## Multiplayer: Arena

`Two players` and `Group` (2–8) open an **Arena** room (`ARENA_RULES.arena`, room kind `arena`):
everyone plays the same seed and level within 10 minutes, one go each. The device sends
`{begin}` when the run starts, a `{live: score}` line every 5 s (shown as "live", never recorded)
and the whole log once at the end; the room replays it with the shared rules and keeps only the
checked score. Refused: runs that claim more play time than has passed, runs that took much less
than the time since `begin` (started over to fish for a better score), unfinished or forged runs.
`{forfeit}` gives up. Best checked score wins; results, points and notifications use the normal
room flow. The host picks the level when creating the room. The players' chat for each game is the
usual game chat.

## Performance and safety

- Three.js is only downloaded when a 3D game opens (`React.lazy` → `components/games/webgl/webgl-board.tsx`),
  and all scenes are one chunk on top of that.
- `packages/game-boards/src/three/kit.ts`: adaptive quality (pixel ratio 1 / 1.25 / 2 from the GPU, cores and memory, then
  corrected from the measured frame time), the loop stops when the tab is hidden or the game is
  scrolled away, instanced scenery and pooled particles (no allocations per frame), full cleanup of
  geometries, materials, textures and the WebGL context when you leave or pause.
- No WebGL 2: the same run in 2D (`packages/game-boards/src/flat-3d.ts`). A lost GPU context shows "Reload 3D
  view" (the game is saved).
- Phone app: the same pictures in the board page, with score lines and answers of its own
  (`packages/game-boards/src/runs.ts`).

## Code

- Rules + Arena: `packages/contracts/src/games-3d.ts`, tests `games-3d.test.ts`.
- Catalogue entries, category `arcade3d`, card art: `games-hub.ts`, `games-art.ts`.
- Pictures: `packages/game-boards/src/three/` (`neon-rush.ts`, `color-clash.ts`, `mind-matrix.ts`).
- Web: `apps/web/components/games/webgl/webgl-board.tsx`, `arena-run.tsx`, hooks in `play.tsx`.
- API test: `apps/api/test/games-3d.test.ts`.
