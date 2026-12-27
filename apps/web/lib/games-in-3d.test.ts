import {
  BRAIN_GAMES,
  DIFFICULTIES,
  GAME_KINDS,
  GAME_RULES,
  HUB_GAMES,
  PARTY_RULES,
  brainRules,
  classicScene,
  seededRandom,
  soloRules,
  type GameRun,
  type RoomRules,
  type Scene,
} from '@sampledge/contracts';
import { MODELS, WORLDS, planOf, styleOf } from '@sampledge/game-boards/three';
import { describe, expect, it } from 'vitest';

/** Every game must fit on the 3D table: finite places, and every tap of the flat board there too. */
function check(name: string, game: string, scene: Scene) {
  const style = styleOf(game);
  for (const wide of [true, false]) {
    const p = planOf(scene, style, ['#4f46e5'], '#333333', wide, (t, font, width) => ({
      lines: Math.max(1, Math.ceil((t.length * font * 0.55) / Math.max(width, 0.1))),
      wide: Math.min(width, t.length * font * 0.55),
    }));
    const places = [p.w, p.d, ...p.spots.flatMap((s) => [s.x, s.z, s.u, s.w, s.d])];
    expect(places.every(Number.isFinite), name).toBe(true);
    expect(new Set(p.spots.map((s) => s.id)).size, `${name}: one place each`).toBe(p.spots.length);
    const taps = (scene.grids ?? []).flatMap((g) => g.cells).filter((c) => c.action !== undefined);
    const there = p.spots.filter((s) => s.action !== undefined);
    expect(there.length, `${name}: taps`).toBeGreaterThanOrEqual(taps.length);
  }
}

describe('games on the 3D table', () => {
  it('lays out every solo game and Brain Arena exercise that is a scene, at every level', () => {
    const list = [
      ...HUB_GAMES.filter((g) => g.solo).map((g) => [g.id, g.solo!, soloRules(g.solo!)] as const),
      ...BRAIN_GAMES.map((g) => [g.id, g.id, brainRules(g.id)] as const),
    ];
    let n = 0;
    for (const [id, game, r] of list)
      for (const d of DIFFICULTIES) {
        if (!r) continue;
        check(`${id} ${d}`, game, (r.scene as (s: unknown, ms: number) => Scene)(r.create(42, d), 0)); // prettier-ignore
        n++;
      }
    expect(n).toBeGreaterThan(300);
    // Hundreds of puzzles are dealt here, and some take a while to make.
  }, 30_000);
  it('lays out the first table games and the party games', () => {
    let n = 0;
    for (const kind of GAME_KINDS) {
      const r = GAME_RULES[kind];
      const board = r.view(r.setup(2, seededRandom(3)) as never, 0);
      const scene = classicScene(kind, board, {
        seat: 0,
        canPlay: true,
        names: ['Asha', 'Ben'],
        done: false,
      });
      if (!scene) continue;
      check(kind, kind, scene);
      n++;
    }
    expect(n).toBeGreaterThanOrEqual(8);
    for (const [kind, r] of Object.entries(PARTY_RULES) as [string, RoomRules][]) {
      const seats = kind === 'fleet' ? 2 : 3;
      const s = r.setup(seats, seededRandom(1), { now: 0, settings: {} });
      const local = { now: 0, names: ['A', 'B', 'C'], local: {}, myTurn: true };
      check(kind, kind, r.scene(r.view(s, 0), 0, local));
    }
  });
});

describe('moving games in 3D', () => {
  it('has a model for everything that stands in every world', () => {
    for (const [id, world] of Object.entries(WORLDS)) {
      const r = soloRules(id)!;
      for (const d of ['easy', 'expert'] as const) {
        let s = r.create(7, d);
        for (let t = 0; t < 40; t++) {
          const f = { s: s as GameRun, p: s as GameRun, k: 1, time: t, tick: t, aim: null };
          for (const x of world.things(f))
            if (x.only !== '2d') expect(MODELS[x.m], `${id}: ${x.m}`).toBeTypeOf('function');
          const v = world.camera(f);
          expect([v.x, v.y, v.z, v.tx, v.ty, v.tz].every(Number.isFinite), id).toBe(true);
          if (r.status(s).done) break;
          s = r.apply(s, { t: (t + 1) * 250, tick: true });
        }
      }
    }
  });
});
