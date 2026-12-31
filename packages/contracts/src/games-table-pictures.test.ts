import { describe, expect, it } from 'vitest';
import { keyboardShow } from './brain-keyboard.js';
import {
  checkMathAnswer,
  isMathKey,
  mathTable,
  mathTyped,
  type MathQuestion,
} from './brain-math.js';
import { classicScene, isPickUp } from './games-classic-scene.js';
import { ROOM_RULES } from './games-hub.js';
import { GAME_RULES, seededRandom } from './games-rules.js';
import { sceneHasTable } from './games-scene.js';
import { SPORTS_RULES } from './games-sports.js';

const ask = (q: Partial<MathQuestion>): MathQuestion =>
  ({ kind: 'number', prompt: '7 + 5', label: 'Add', answer: '12', ...q }) as MathQuestion;

describe('maths on the 3D table', () => {
  it('types an answer with the blocks and offers it only once there is one', () => {
    const q = ask({});
    const empty = mathTable(q, '', null);
    expect(empty.hero!.text).toBe('7 + 5 = ?');
    expect(empty.keys!.Enter).toBeUndefined();
    let v = '';
    for (const k of ['1', '3', 'del', '2']) v = mathTyped(v, k);
    const t = mathTable(q, v, null);
    expect(t.hero!.text).toBe('7 + 5 = 12');
    expect(checkMathAnswer(q, (t.keys!.Enter as { a: string }).a)).toBe(true);
    const actions = t.grids!.flatMap((g) => g.cells.map((c) => c.action)).filter(Boolean);
    expect(actions.filter(isMathKey)).toHaveLength(13);
    expect(actions).toContainEqual({ a: '12' });
  });
  it('joins two tapped numbers of a target puzzle with a plus', () => {
    expect(mathTyped(mathTyped('', '#3'), '#5')).toBe('3+5');
  });
  it('shows only the running line of a chain', () => {
    expect(mathTable(ask({}), '', '+ 4').grids).toBeUndefined();
  });
});

it('the 3D keyboard shows the next key with Shift and the last one going down', () => {
  expect(keyboardShow('A', null)).toMatchObject({ next: 'a', shift: true, down: null });
  expect(keyboardShow('b', { key: 'A', ok: false, at: 5 })).toMatchObject({
    next: 'b',
    shift: false,
    down: { id: 'a', ok: false, at: 5 },
  });
});

it('checkers offers picking up first, then the squares to go to', () => {
  const c = { seat: 0, canPlay: true, names: ['A', 'B'], done: false };
  const board = GAME_RULES.checkers.setup(2, Math.random);
  const acts = (picked: number | null) =>
    classicScene('checkers', board, { ...c, picked })!.grids![0]!.cells.flatMap((x) => x.action ?? []); // prettier-ignore
  const first = acts(null);
  expect(first.length).toBeGreaterThan(0);
  expect(first.every(isPickUp)).toBe(true);
  expect(acts((first[0] as { pickUp: number }).pickUp).some((a) => !isPickUp(a))).toBe(true);
  expect(classicScene('checkers', board, { ...c, canPlay: false })!.grids![0]!.cells.every((x) => !x.action)).toBe(true); // prettier-ignore
});

it('the 3D pitch gets the same kick as the score', () => {
  const r = SPORTS_RULES.penalty;
  for (let seed = 1; seed < 40; seed++) {
    let s = r.create(seed, 'hard');
    let t = 0;
    while (!r.status(s).done) {
      t += 400;
      const before = [s.you.length, s.them.length];
      s = r.apply(s, { ...(s.phase === 'aim' ? { aim: t % 6 } : s.phase === 'power' ? { shoot: true } : { dive: seed % 3 }), t }); // prettier-ignore
      if (s.you.length + s.them.length === before[0]! + before[1]!) continue;
      const stage = r.scene(s, t).stage!;
      if (stage.kind !== 'penalty') throw new Error('no stage');
      const mine = s.you.length > before[0]!;
      expect(stage.shot!.you).toBe(mine);
      expect(stage.shot!.end === 'goal').toBe((mine ? s.you : s.them).at(-1));
      expect(stage.shot!.n).toBe(s.you.length + s.them.length);
      if (stage.shot!.end === 'save') expect(stage.shot!.dive).toBe(stage.shot!.col);
    }
  }
});

it('the 3D cricket ball ends as the scorebook says', () => {
  const r = SPORTS_RULES.superover;
  for (let seed = 1; seed < 40; seed++) {
    let s = r.create(seed, 'medium');
    let t = 0;
    while (!r.status(s).done) {
      s = r.apply(s, { face: true, t });
      const ball = s.balls[s.i]!;
      t = s.release! + ball.travel + ((seed * 53) % 500) - 250;
      const [runs, wickets] = [s.runs, s.wickets];
      s = r.apply(s, { shot: ['drive', 'cut', 'pull', 'loft', 'leave'][seed % 5], t });
      expect(s.stroke!.runs).toBe(s.runs - runs);
      expect(['bowled', 'caught'].includes(s.stroke!.end)).toBe(s.wickets > wickets);
      t += 100;
    }
  }
});

it('a match with only scores to show has no 3D table; one with a board does', () => {
  const ctx = { names: ['A', 'B'], now: 1e12, local: {}, myTurn: false };
  const show = (kind: string, settings: Record<string, unknown> = {}) => {
    const r = ROOM_RULES[kind]!;
    const s = r.setup(2, seededRandom(1), { now: 1e12, settings });
    return sceneHasTable(r.scene!(r.view(s as never, 0), 0, ctx));
  };
  expect(show('live', { game: 'roboring' })).toBe(false);
  expect(show('live', { game: 'puckclash' })).toBe(false);
  expect(show('arena')).toBe(false);
  for (const kind of ['wordchain', 'dominoes', 'fleet']) expect(show(kind), kind).toBe(true);
});
