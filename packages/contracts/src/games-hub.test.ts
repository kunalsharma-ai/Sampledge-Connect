import { describe, expect, it } from 'vitest';
import {
  BOTS,
  DIFFICULTIES,
  HUB_GAMES,
  computerMoves,
  PARTY_RULES,
  ROOM_RULES,
  applyRoomAction,
  botMove,
  dailySeed,
  filterHubGames,
  gameGenres,
  gamerNameKey,
  gamerNameProblem,
  genresIn,
  makeSudoku,
  newRoom,
  replaySolo,
  roomScene,
  roomView,
  seededRandom,
  soloRules,
  sudokuCount,
  versusRules,
  type RoomRecord,
  HUB_GAME_BY_ID,
  type RoomActionRequest,
  type RoomRules,
} from './index.js';

const T0 = new Date('2026-12-16T10:00:00Z');

describe('catalogue', () => {
  it('every game has rules for every mode it lists', () => {
    for (const g of HUB_GAMES) {
      expect(g.modes.length, g.id).toBeGreaterThan(0);
      if (g.modes.includes('solo')) expect(soloRules(g.solo!), g.id).not.toBeNull();
      if (computerMoves(g)) {
        expect(BOTS[g.room!], g.id).toBeTypeOf('function');
        expect(soloRules(`vs:${g.id}`), g.id).not.toBeNull();
      }
      // Otherwise the computer is a score to beat in the solo rules.
      else if (g.modes.includes('computer')) expect(g.solo, g.id).toBeTruthy();
      if (g.modes.some((m) => m === 'two' || m === 'group' || m === 'teams'))
        expect(ROOM_RULES[g.room!], g.id).toBeDefined();
    }
    expect(new Set(HUB_GAMES.map((g) => g.id)).size).toBe(HUB_GAMES.length);
    expect(HUB_GAMES.length).toBeGreaterThanOrEqual(40);
  });
  it('filters by search, category and mode', () => {
    expect(filterHubGames(HUB_GAMES, { q: 'sudoku' }).map((g) => g.id)).toEqual([
      'sudoku',
      'teamsudoku',
    ]);
    expect(
      filterHubGames(HUB_GAMES, { category: 'team' }).every((g) => g.category === 'team'),
    ).toBe(true);
    expect(
      filterHubGames(HUB_GAMES, { mode: 'computer' }).every((g) => g.modes.includes('computer')),
    ).toBe(true);
  });
  it('every game has at least one kind and the kind filter uses it', () => {
    for (const g of HUB_GAMES) expect(gameGenres(g).length, g.id).toBeGreaterThan(0);
    const word = filterHubGames(HUB_GAMES, { genre: 'word' }).map((g) => g.id);
    expect(word).toContain('wordconnect');
    expect(word).not.toContain('chess');
    expect(gameGenres(HUB_GAMES.find((g) => g.id === 'chess')!)).toContain('strategy');
    const kinds = genresIn(HUB_GAMES).map((x) => x.id);
    expect(kinds).toEqual(expect.arrayContaining(['arcade', 'puzzle', 'brain', 'memory', 'word']));
    expect(kinds).toContain('webgl'); // the 3D games (games-3d.ts)
  });
  it('player names: length, rude words (also disguised), and a key that catches look-alikes', () => {
    expect(gamerNameProblem('Pixel Ninja')).toBeNull();
    expect(gamerNameProblem('ab')).toMatch(/3/);
    expect(gamerNameProblem('x'.repeat(21))).toMatch(/20/);
    expect(gamerNameProblem('Grape Peacock')).toBeNull();
    expect(gamerNameProblem('f u c k')).not.toBeNull();
    expect(gamerNameProblem('Admin')).not.toBeNull();
    expect(gamerNameKey('Pixel_Ninja')).toBe(gamerNameKey('pixel ninja'));
  });
  it('daily seeds are the same for everyone in a workspace on a day', () => {
    expect(dailySeed('t1', '2026-12-16', 'sudoku')).toBe(dailySeed('t1', '2026-12-16', 'sudoku'));
    expect(dailySeed('t1', '2026-12-16', 'sudoku')).not.toBe(
      dailySeed('t1', '2026-12-17', 'sudoku'),
    );
  });
});

describe('single-player games', () => {
  it('every solo game deals, draws and replays for every difficulty', () => {
    for (const g of HUB_GAMES.filter((x) => x.solo))
      for (const d of DIFFICULTIES) {
        const r = soloRules(g.solo!)!;
        const s = r.create(42, d);
        const scene = r.scene(s, 0);
        expect(scene, `${g.id} ${d}`).toBeTypeOf('object');
        expect(r.status(s).done, `${g.id} starts unfinished`).toBe(false);
      }
  });

  it('a Sudoku has exactly one solution and solving it wins', () => {
    const [puzzle, solution] = makeSudoku(7, 'hard');
    expect(sudokuCount(puzzle)).toBe(1);
    const log: unknown[] = [];
    let t = 0;
    puzzle.forEach((v, i) => {
      if (v) return;
      log.push({ sel: i, t: (t += 500) });
      log.push({ num: solution[i], t: (t += 500) });
    });
    const r = soloRules('sudoku')!;
    let s = r.create(7, 'hard');
    expect(s.puzzle).toEqual(puzzle);
    for (const a of log) s = r.apply(s, a);
    expect(r.status(s).won).toBe(true);
    const replay = replaySolo('sudoku', 7, 'hard', log);
    expect(replay.status.won).toBe(true);
    expect(replay.status.score).toBe(r.status(s).score);
  });

  it('refuses a made-up move during replay', () => {
    expect(() => replaySolo('sudoku', 7, 'easy', [{ num: 5 }])).toThrow();
    expect(() => replaySolo('lights', 1, 'easy', [{ tap: 99 }])).toThrow();
  });

  it('number merge, block drop and solitaire play to the end', () => {
    const rand = seededRandom(3);
    const merge = soloRules('merge')!;
    let m = merge.create(3, 'medium');
    for (let k = 0; k < 3000 && !merge.status(m).done; k++)
      m = merge.apply(m, { dir: ['up', 'left', 'down', 'right'][Math.floor(rand() * 4)] });
    expect(merge.status(m).done).toBe(true);
    expect(merge.status(m).score).toBeGreaterThan(0);

    const blocks = soloRules('blockdrop')!;
    let b = blocks.create(5, 'easy');
    for (let k = 0; k < 500 && !blocks.status(b).done; k++) b = blocks.apply(b, { m: 'drop' });
    expect(blocks.status(b).done).toBe(true);

    const sol = soloRules('solitaire')!;
    let c = sol.create(11, 'easy');
    for (let k = 0; k < 60; k++) c = sol.apply(sol.apply(c, { draw: true }), { auto: true });
    expect(sol.status(c).summary).toMatch(/cards home/);
  });

  it('timed games end only when the clock really ran out', () => {
    const r = soloRules('quickmath')!;
    const s = r.create(1, 'easy');
    expect(() => r.apply(s, { end: true, t: 10_000 })).toThrow();
    expect(r.status(r.apply(s, { end: true, t: 60_000 })).done).toBe(true);
    const re = soloRules('reaction')!;
    let x = re.create(1, 'easy');
    x = re.apply(x, { tap: true, t: 100 });
    expect(() => re.apply(x, { go: true, t: 200 })).toThrow();
  });

  it('crosswords place crossing words with clues', () => {
    const r = soloRules('crossword')!;
    const s = r.create(9, 'hard') as { entries: { word: string }[]; letters: string[] };
    expect(s.entries.length).toBeGreaterThanOrEqual(6);
    let st = s as unknown;
    for (let k = 0; k < s.entries.length; k++) {
      const cur = st as { entries: { word: string; solved: boolean }[] };
      const i = cur.entries.findIndex((e) => !e.solved);
      if (i < 0) break;
      st = r.apply(r.apply(st, { pick: i }), { answer: cur.entries[i]!.word });
    }
    expect(r.status(st).won).toBe(true);
  });
});

describe('against the computer', () => {
  for (const g of HUB_GAMES.filter(computerMoves))
    it(`${g.id}: the computer plays legal moves to the end`, () => {
      const rules = versusRules(g.room!, 2);
      const rand = seededRandom(5);
      let s = rules.create(5, 'medium');
      const log: unknown[] = [];
      for (let k = 0; k < 600 && !rules.status(s).done; k++) {
        // Seat 0 (the player) is played by an easy bot here.
        const toMove = ROOM_RULES[g.room!]!.toMove(s.g as never);
        let a: { seat?: number; move?: unknown; t: number; tick?: boolean };
        if (!toMove.length) a = { tick: true, t: ROOM_RULES[g.room!]!.deadline!(s.g as never)! };
        else if (toMove.includes(0)) a = { move: BOTS[g.room!]!(s.g, 0, 'easy', rand), t: k * 100 };
        else {
          const b = botMove(s, rand)!;
          a = { seat: b.seat, move: b.move, t: k * 100 };
        }
        a.t = Math.max(a.t, s.lastT);
        log.push(a);
        s = rules.apply(s, a);
      }
      expect(rules.status(s).done).toBe(true);
      expect(replaySolo(`vs:${g.id}`, 5, 'medium', log).status.done).toBe(true);
      // A whole game (up to 600 moves, chess searching every reply) takes ~3 s locally and
      // twice that on CI runners: give it room instead of vitest's 5 s default.
    }, 30_000);

  it('hard chess answers quickly', () => {
    const rules = versusRules('chess', 2);
    const s = rules.create(1, 'hard');
    const at = Date.now();
    const s2 = rules.apply(s, { move: { from: 52, to: 36 } });
    expect(botMove(s2, seededRandom(1))).not.toBeNull();
    expect(Date.now() - at).toBeLessThan(5000);
  });

  it('Impossible computers answer within a couple of seconds on a device', () => {
    for (const kind of ['chess', 'connect4', 'checkers'] as const) {
      const rules = versusRules(kind, 2);
      let s = rules.create(3, 'impossible');
      const rand = seededRandom(3);
      // A few opening moves each, the computer searching deepest.
      for (let k = 0; k < 6 && !rules.status(s).done; k++) {
        const toMove = ROOM_RULES[kind]!.toMove(s.g as never);
        const at = Date.now();
        const a = toMove.includes(0)
          ? { move: BOTS[kind]!(s.g, 0, 'beginner', rand), t: k }
          : { ...botMove(s, rand)!, t: k };
        expect(Date.now() - at, `${kind} move ${k}`).toBeLessThan(5000);
        s = rules.apply(s, a);
      }
    }
  }, 30_000);
});

function play(r: RoomRecord, who: string, req: RoomActionRequest, at = T0) {
  return applyRoomAction(r, who, req, at).room;
}
function room(
  game: string,
  mode: RoomRecord['mode'],
  invite: string[],
  extra: Partial<Parameters<typeof newRoom>[0]> = {},
) {
  const g = HUB_GAME_BY_ID[game]!;
  return newRoom({
    game: g,
    mode,
    hostId: 'u1',
    visibility: 'private',
    invite: invite.map((userId, i) => ({
      userId,
      team: mode === 'teams' ? (i % 2 === 0 ? 1 : 0) : null,
    })),
    settings: {},
    max: g.players.max,
    teamNames: ['Red', 'Blue'],
    title: null,
    seed: 77,
    now: T0,
    ...extra,
  });
}

describe('rooms', () => {
  it('two-player rooms start when the invite is accepted', () => {
    let r = room('fleet', 'two', ['u2']);
    expect(() => play(r, 'u3', { action: 'join' })).toThrow(/invite-only/);
    r = play(r, 'u2', { action: 'join' });
    expect(r.status).toBe('active');
    expect(r.seats).toEqual(['u1', 'u2']);
    // Fleets stay hidden from the other player.
    const v1 = roomView('r', r, 'u1', T0).board as { mine: number[][] };
    const v2 = roomView('r', r, 'u2', T0).board as { mine: number[][] };
    expect(v1.mine).not.toEqual(v2.mine);
    expect(JSON.stringify(roomView('r', r, 'u1', T0))).not.toContain(JSON.stringify(v2.mine));
  });

  it('declining a two-player invite closes the room; groups wait for the host', () => {
    expect(play(room('chess', 'two', ['u2']), 'u2', { action: 'decline' }).status).toBe(
      'cancelled',
    );
    let r = room('wordchain', 'group', ['u2', 'u3']);
    r = play(r, 'u2', { action: 'join' });
    expect(r.status).toBe('lobby');
    expect(() => play(r, 'u2', { action: 'start' })).toThrow(/host/);
    r = play(r, 'u1', { action: 'start' });
    expect(r.status).toBe('active');
    expect(r.seats).toEqual(['u1', 'u2']);
  });

  it('a stale or out-of-turn move is refused, and timers move the game on', () => {
    let r = room('wordchain', 'group', ['u2']);
    r = play(play(r, 'u2', { action: 'join' }), 'u1', { action: 'start' });
    expect(() => play(r, 'u2', { action: 'move', move: { word: 'apple' } })).toThrow(/turn/);
    const letter = (r.state as { letter: string }).letter;
    const v = r.version;
    r = play(r, 'u1', { action: 'move', move: { word: `${letter}ppleton` }, version: v });
    expect(() => play(r, 'u2', { action: 'move', move: { word: 'x' }, version: v })).toThrow(
      /moved on/,
    );
    const later = new Date(T0.getTime() + 31_000);
    r = applyRoomAction(r, 'u1', { action: 'tick' }, later).room;
    expect((r.state as { lives: number[] }).lives[1]).toBe(2);
  });

  it('trivia: simultaneous answers, server time decides speed, teams add up', () => {
    let r = room('teamquiz', 'teams', ['u2', 'u3', 'u4']);
    for (const u of ['u2', 'u3', 'u4']) r = play(r, u, { action: 'join' });
    r = play(r, 'u1', { action: 'start' });
    expect(r.status).toBe('active');
    const rules = PARTY_RULES.trivia;
    for (let q = 0; q < 12 && r.status === 'active'; q++) {
      for (const [k, u] of r.seats.entries())
        r = applyRoomAction(
          r,
          u,
          { action: 'move', move: { answer: k % 4, at: 0 } },
          new Date(T0.getTime() + q * 30_000 + 1000 + k),
        ).room;
      r = applyRoomAction(
        r,
        'u1',
        { action: 'tick' },
        new Date(T0.getTime() + q * 30_000 + 25_000),
      ).room;
    }
    expect(r.status).toBe('finished');
    expect(r.result!.teamScores).toHaveLength(2);
    expect(rules.outcome(r.state as never)).not.toBeNull();
  });

  it('every party game sets up, draws a scene for each player and survives a leaver', () => {
    for (const [kind, rules] of Object.entries(PARTY_RULES) as [string, RoomRules][]) {
      const n = kind === 'fleet' ? 2 : 3;
      const s = rules.setup(n, seededRandom(1), { now: T0.getTime(), settings: {} });
      for (const seat of Array.from({ length: n }, (_, k) => k)) {
        const scene = rules.scene(rules.view(s, seat), seat, {
          now: T0.getTime(),
          names: ['A', 'B', 'C'],
          local: {},
          myTurn: rules.toMove(s).includes(seat),
        });
        expect(scene, kind).toBeTypeOf('object');
      }
      if (rules.drop) expect(() => rules.drop!(s, n - 1), kind).not.toThrow();
    }
  });

  it('leaving mid-game: two players = the other wins; the host can remove someone', () => {
    let r = room('ludo', 'group', ['u2', 'u3']);
    r = play(play(play(r, 'u2', { action: 'join' }), 'u3', { action: 'join' }), 'u1', {
      action: 'start',
    });
    r = play(r, 'u1', { action: 'remove', userId: 'u3' });
    expect(r.status).toBe('active');
    r = play(r, 'u2', { action: 'leave' });
    expect(r.status).toBe('finished');
    expect(r.result!.winners).toEqual(['u1']);
  });

  it('lobbies expire after a day', () => {
    const r = room('chess', 'two', ['u2']);
    const out = applyRoomAction(
      r,
      'u1',
      { action: 'tick' },
      new Date(T0.getTime() + 25 * 3600_000),
    );
    expect(out.room.status).toBe('expired');
  });

  it('scene rooms render through roomScene', () => {
    let r = room('sketch', 'group', ['u2']);
    r = play(play(r, 'u2', { action: 'join' }), 'u1', { action: 'start' });
    const v = roomView('r', r, 'u1', T0);
    const scene = roomScene(v, {
      now: T0.getTime(),
      names: ['Kunal', 'Sara'],
      local: {},
      me: 'u1',
    });
    expect(scene?.buttons?.length).toBe(3);
    const v2 = roomView('r', r, 'u2', T0);
    expect((v2.board as { choices: unknown }).choices).toBeNull();
  });
});
