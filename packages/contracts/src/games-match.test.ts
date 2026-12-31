import { describe, expect, it } from 'vitest';
import {
  BATTLE_AGAIN_MS,
  BATTLE_FULL_MS,
  BATTLE_GONE_MS,
  BRAIN_GAMES,
  COUNTDOWN_MS,
  DIFFICULTIES,
  HUB_GAMES,
  HUB_GAME_BY_ID,
  MATCH_GONE_MS,
  QUICK_AFTER_MS,
  QUICK_BEGIN_MS,
  RACE_KINDS,
  ROOM_RULES,
  againstComputer,
  applyRoomAction,
  battleGame,
  battleWaitMs,
  computerScore,
  findRoomCode,
  gamerNameProblem,
  listedHubGames,
  madeUpPlayer,
  matchTextProblem,
  matchTurnMs,
  matchableGame,
  moveTextProblem,
  newRoom,
  playerIdOf,
  ratingWindow,
  roomGame,
  roomView,
  soloRules,
  teamGame,
  type HubGame,
  type RoomMatch,
  type RoomRecord,
  type Scene,
  matchRating,
  type RoomMatchView,
} from './index.js';

const T0 = Date.parse('2026-12-29T10:00:00Z');
const at = (ms: number) => new Date(T0 + ms);
const all = [...listedHubGames(HUB_GAMES), ...BRAIN_GAMES] as HubGame[];

const match = (): RoomMatch => ({
  source: 'random',
  code: null,
  listed: false,
  rated: true,
  players: {},
  known: [],
  chat: [],
  again: [],
  connect: [],
  nextRoomId: null,
});
/** A started match between `a` and `b`. */
function started(game: HubGame, extra: Record<string, unknown> = {}): RoomRecord {
  const r: RoomRecord = {
    ...newRoom({
      game,
      mode: 'two',
      hostId: 'a',
      visibility: 'private',
      invite: [],
      settings: { difficulty: 'easy', quick: true, ...extra },
      max: 2,
      teamNames: ['A', 'B'],
      title: null,
      seed: 7,
      now: at(0),
    }),
    match: match(),
    turnMs: matchTurnMs(game.room!),
  };
  return applyRoomAction(r, 'b', { action: 'join' }, at(0), { open: true }).room;
}
const act = (r: RoomRecord, who: string, move: unknown, ms: number) =>
  applyRoomAction(r, who, { action: 'move', move }, at(ms)).room;
const tick = (r: RoomRecord, ms: number, gone?: string[]) =>
  applyRoomAction(r, 'a', { action: 'tick' }, at(ms), { gone }).room;

/** Plays a question game by trying every button and keeping the best. */
function play(rulesId: string, seed: number, step = 1500) {
  const rules = soloRules(rulesId)!;
  let s = rules.create(seed, 'easy');
  const log: unknown[] = [];
  for (let t = step; !rules.status(s).done && log.length < 200; t += step) {
    const found: Record<string, unknown>[] = [];
    const walk = (v: unknown): void => {
      if (!v || typeof v !== 'object') return;
      for (const [k, x] of Object.entries(v))
        if (k === 'action' && x && typeof x === 'object') found.push(x as never);
        else walk(x);
    };
    walk(rules.scene(s, t) as Scene);
    let best: { s: unknown; a: unknown; v: number } | null = null;
    for (const f of found) {
      const a = { ...f, t };
      try {
        const n = rules.apply(s, a);
        const v = rules.status(n).score;
        if (!best || v > best.v) best = { s: n, a, v };
      } catch {
        // not allowed now
      }
    }
    if (!best) throw new Error('stuck');
    s = best.s;
    log.push(best.a);
  }
  return { log, status: rules.status(s), ms: log.length * step };
}

describe('every game with somebody', () => {
  it('can be played with a person, and with a computer where one can play alone', () => {
    for (const g of all) {
      expect(g.room, g.id).toBeTruthy();
      expect(
        g.modes.some((m) => m === 'two' || m === 'group'),
        g.id,
      ).toBe(true);
      if (g.solo) expect(g.modes, g.id).toContain('computer');
    }
    // Only the four for people who know each other, and the two a company makes for itself.
    expect(
      all
        .filter((g) => !matchableGame(g))
        .map((g) => g.id)
        .sort(),
    ).toEqual(
      ['brain-orgquiz', 'brain-orgtyping', 'guesswho', 'sketch', 'thisorthat', 'truths'].sort(),
    );
    expect(roomGame(HUB_GAME_BY_ID.sketch, true)).toBe(false);
    expect(roomGame(HUB_GAME_BY_ID.sketch, false)).toBe(true);
  });

  it('starts for two in every game that can be matched, and one leaving ends it', () => {
    for (const g of all.filter(matchableGame)) {
      let r = started(g);
      expect(r.status, g.id).toBe('active');
      expect(roomView('x', r, 'a', at(5)).board, g.id).toBeTruthy();
      expect(r.deadlineAt, g.id).toBeLessThan(T0 + 20 * 60_000);
      r = applyRoomAction(r, 'a', { action: 'leave' }, at(1000)).room;
      expect(r.status, g.id).toBe('finished');
      // Nobody had played yet: nothing won or lost.
      expect(r.result, g.id).toMatchObject({ winners: [], unfinished: true });
    }
  });
});

describe('races', () => {
  const vocab = HUB_GAME_BY_ID.vocab!;
  it('replays each run and the best score wins', () => {
    let r = started(vocab);
    const st = r.state as { rules: string; seed: number; difficulty: string };
    expect(st).toMatchObject({ rules: 'vocab', difficulty: 'easy' });
    const run = play(st.rules, st.seed);
    expect(run.status.done).toBe(true);
    r = act(r, 'a', { begin: true }, 1000);
    r = act(r, 'b', { begin: true }, 1500);
    // Not longer than the time that went by, not half a game.
    expect(() => act(r, 'a', { log: run.log }, 3000)).toThrow(/clock/);
    expect(() => act(r, 'a', { log: run.log.slice(0, 2) }, 40_000)).toThrow(/Finish/);
    r = act(r, 'a', { log: run.log }, 1000 + run.ms);
    expect((r.state as { runs: unknown[] }).runs[0]).toMatchObject({ score: run.status.score });
    // The other one now has a little time left, not fifteen minutes.
    expect(r.deadlineAt).toBe(T0 + 1000 + run.ms + QUICK_AFTER_MS);
    r = tick(r, 1000 + run.ms + QUICK_AFTER_MS);
    expect(r.result?.winners).toEqual(['a']);
  });
  it('a player who never starts is out after a minute', () => {
    let r = started(vocab);
    r = act(r, 'a', { begin: true }, 1000);
    // The minute counts from the end of 3-2-1.
    expect(r.deadlineAt).toBe(T0 + COUNTDOWN_MS + QUICK_BEGIN_MS);
    r = tick(r, COUNTDOWN_MS + QUICK_BEGIN_MS);
    expect((r.state as { runs: { summary: string }[] }).runs[1]!.summary).toBe('Didn’t start');
    expect(r.status).toBe('active');
  });
  it('a player whose connection is gone has no score, the other keeps playing', () => {
    let r = act(started(vocab), 'a', { begin: true }, 1000);
    r = act(r, 'b', { begin: true }, 1000);
    r = tick(r, 61_000, ['b']);
    expect(r.status).toBe('active');
    r = act(r, 'a', { forfeit: true }, 62_000);
    expect(r).toMatchObject({ status: 'finished', result: { winners: [] } });
  });
  it('the short clock is the same in the 3D arena and in brain battles', () => {
    for (const id of ['neonrush', 'brain-riddles']) {
      const g = all.find((x) => x.id === id)!;
      expect(RACE_KINDS).toContain(g.room);
      let r = started(g);
      expect(r.deadlineAt, id).toBe(T0 + COUNTDOWN_MS + QUICK_BEGIN_MS);
      r = act(r, 'a', { begin: true }, 10);
      r = act(r, 'b', { begin: true }, 10);
      r = act(r, 'a', { forfeit: true }, 5000);
      expect(r.deadlineAt, id).toBe(T0 + 5000 + QUICK_AFTER_MS);
      // Rooms with friends keep their long clock.
      const long = started(g, { quick: false });
      expect(long.deadlineAt! - T0, id).toBeGreaterThan(5 * 60_000);
    }
  });
});

describe('the clock of a match', () => {
  it('whoever does not move in time loses', () => {
    let r = started(HUB_GAME_BY_ID.tictactoe!);
    const first = r.seats[ROOM_RULES.tictactoe!.toMove(r.state as never)[0]!]!;
    const other = r.seats.find((u) => u !== first)!;
    r = act(r, first, { cell: 0 }, 1000);
    r = act(r, other, { cell: 1 }, 2000);
    expect(roomView('x', r, first, at(2000)).toMove).toEqual([first]);
    expect(tick(r, 61_000).status).toBe('active');
    r = tick(r, 62_000);
    expect(r.result).toMatchObject({ winners: [other], reason: 'ran out of time' });
  });
  it('shuffling a fleet does not buy time', () => {
    let r = started(HUB_GAME_BY_ID.fleet!);
    const end = r.turnAt!;
    r = act(r, 'a', { shuffle: true }, 50_000);
    expect(r.turnAt).toBe(end);
    r = act(r, 'b', { ready: true }, 60_000);
    r = tick(r, end - T0);
    expect(r.result?.winners).toEqual(['b']);
  });
  it('a lost connection ends it for them; when everybody is gone nobody wins', () => {
    let r = started(HUB_GAME_BY_ID.fourinrow!);
    const first = r.seats[ROOM_RULES.connect4!.toMove(r.state as never)[0]!]!;
    const other = r.seats.find((u) => u !== first)!;
    r = act(r, first, { col: 0 }, 100);
    r = act(r, other, { col: 1 }, 200);
    const both = tick(r, MATCH_GONE_MS, ['a', 'b']);
    expect(both.result).toMatchObject({ winners: [], unfinished: true });
    r = tick(r, MATCH_GONE_MS, [first]);
    expect(r.result).toMatchObject({ winners: [other], reason: 'lost the connection' });
  });
  it('rooms without a match keep their rules', () => {
    const g = HUB_GAME_BY_ID.tictactoe!;
    const r = newRoom({
      game: g, mode: 'two', hostId: 'a', visibility: 'private', invite: [], settings: {}, max: 2,
      teamNames: [], title: null, seed: 1, now: at(0),
    }); // prettier-ignore
    expect(() => applyRoomAction(r, 'b', { action: 'join' }, at(0))).toThrow(/invite-only/);
  });
});

describe('the computer', () => {
  it('its score goes up with the level in puzzles, and decides who won', () => {
    expect(DIFFICULTIES.map((d) => computerScore('sudoku', d))).toEqual(
      [...DIFFICULTIES.map((d) => computerScore('sudoku', d)!)].sort((a, b) => a - b),
    );
    const mark = computerScore('sudoku', 'easy')!;
    const st = { done: true, won: true, score: mark, summary: 'Solved' };
    expect(againstComputer('sudoku', 'easy', st)).toMatchObject({ won: false });
    expect(againstComputer('sudoku', 'easy', { ...st, score: mark + 1 }).won).toBe(true);
    // No comparable score: the game's own goal.
    expect(computerScore('brain-typing/en-words-60', 'easy')).toBeNull();
    expect(againstComputer('brain-typing/en-words-60', 'easy', st).won).toBe(true);
  });
  it('can be beaten by a good run on every level it was measured for', () => {
    for (const id of ['vocab', 'brain-riddles', 'brain-stroop', 'brain-people'])
      expect(play(id, 7).status.score, id).toBeGreaterThan(computerScore(id, 'easy')!);
  });
});

describe('words in a match', () => {
  it('stops contact details and rude words, also in pieces', () => {
    for (const bad of [
      'call 9876543210',
      '98 76 54 32 10',
      '9.8.7.6.5.4.3.2',
      'nine eight seven six five four three two',
      '९८७६५४३२१०',
      'www.example.com',
      'join t.me/abc',
      'mail me a@b.com',
      'follow @ravi.kumar',
      'add me on insta',
      'WhatsApp?',
      'what app: whats app',
      'site dot com',
      'you ch u t i y a',
      'f u c k off',
      'fuuuuck',
      'sh1t',
      'x'.repeat(161),
    ])
      expect(matchTextProblem(bad), bad).not.toBeNull();
    expect(matchTextProblem('4321', ['98765'])).not.toBeNull();
  });
  it('leaves ordinary talk alone', () => {
    for (const ok of [
      'Good luck!',
      'nice one, 10-0 😂',
      'I scored 12500 points',
      'bus hit the class assignment',
      'grape and peacock',
      'no no no',
      'accha khela bhai',
      'बहुत बढ़िया',
      'kal 5 baje?',
    ])
      expect(matchTextProblem(ok), ok).toBeNull();
    expect(moveTextProblem({ cell: 4, word: 'tiger' })).toBeNull();
    expect(moveTextProblem({ word: 'www.abc.com' })).not.toBeNull();
  });
});

it('made-up player names are allowed names and always the same', () => {
  for (let n = 0; n < 4000; n += 37) {
    const p = madeUpPlayer(n * 1_000_003);
    expect(gamerNameProblem(p.name), p.name).toBeNull();
    expect(madeUpPlayer(n * 1_000_003)).toEqual(p);
  }
  expect(ratingWindow(0)).toBe(100);
  expect(ratingWindow(10_000)).toBe(600);
});

describe('Battle Rooms', () => {
  const lobby = (id: string, max: number, mode: 'group' | 'teams' = 'group', fill = true) => ({
    ...newRoom({
      game: all.find((g) => g.id === id)!,
      mode,
      hostId: 'a',
      visibility: 'private',
      invite: [],
      settings: { difficulty: 'easy', quick: true },
      max,
      teamNames: ['Blue', 'Orange'],
      title: null,
      seed: 7,
      now: at(0),
    }),
    match: { ...match(), source: 'open' as const },
    turnMs: 60_000,
    deadlineAt: T0 + 30 * 60_000,
    battle: { fill, ready: [], startAt: null, until: T0 + 30 * 60_000 },
  });
  const step = (
    r: RoomRecord,
    who: string,
    action: 'join' | 'leave' | 'ready' | 'tick' | 'start',
    ms: number,
  ) => applyRoomAction(r, who, { action }, at(ms), { open: true }).room;
  const joined = (r: RoomRecord) =>
    r.members.filter((m) => m.status === 'joined').map((m) => m.userId);

  it('which games are for three and more, and for teams', () => {
    for (const g of all.filter(battleGame)) expect(matchableGame(g), g.id).toBe(true);
    expect(battleGame(HUB_GAME_BY_ID.chess)).toBe(false);
    expect(battleGame(HUB_GAME_BY_ID.ludo)).toBe(true);
    expect(teamGame(HUB_GAME_BY_ID.ludo)).toBe(false);
    expect(teamGame(HUB_GAME_BY_ID.sketch)).toBe(false);
    expect(
      all.filter((g) => teamGame(g) && !BRAIN_GAMES.includes(g as never)).length,
    ).toBeGreaterThan(20);
    expect(BRAIN_GAMES.some((g) => teamGame(g as HubGame))).toBe(true);
  });

  it('every one of them starts for four, two against two as well', () => {
    for (const g of all.filter(battleGame)) {
      let r: RoomRecord = lobby(g.id, Math.min(4, g.players.max), teamGame(g) ? 'teams' : 'group');
      for (const u of ['b', 'c', 'd'].slice(0, r.max - 1)) r = step(r, u, 'join', 0);
      r = step(r, 'a', 'tick', BATTLE_FULL_MS);
      expect(r.status, g.id).toBe('active');
      expect(r.seats, g.id).toHaveLength(r.max);
      expect(roomView('x', r, 'd', at(6000)).board, g.id).toBeTruthy();
    }
  });

  it('full: it begins by itself after a moment, and a fifth one is refused', () => {
    let r: RoomRecord = lobby('ludo', 4);
    expect(r.battle!.startAt).toBeNull();
    r = step(r, 'b', 'join', 1000);
    expect(r.battle!.startAt).toBe(T0 + 1000 + battleWaitMs(2));
    r = step(r, 'c', 'join', 5000);
    expect(r.battle!.startAt).toBe(T0 + 5000 + battleWaitMs(3));
    r = step(r, 'd', 'join', 6000);
    expect(r.deadlineAt).toBe(T0 + 6000 + BATTLE_FULL_MS);
    expect(() => step(r, 'e', 'join', 6500)).toThrow(/full/);
    expect(step(r, 'a', 'tick', 7000).status).toBe('lobby');
    r = step(r, 'a', 'tick', 6000 + BATTLE_FULL_MS);
    expect(r).toMatchObject({ status: 'active', seats: ['a', 'b', 'c', 'd'] });
  });

  it('the first turn has its whole time, and missing it costs a place, not the game', () => {
    let r: RoomRecord = lobby('ludo', 3);
    for (const u of ['b', 'c']) r = step(r, u, 'join', 0);
    r = step(r, 'a', 'tick', BATTLE_FULL_MS);
    expect(r.deadlineAt).toBe(r.turnAt);
    const over = r.turnAt! - T0;
    expect(step(r, 'b', 'tick', over - 1000)).toBe(r);
    const next = step(r, 'b', 'tick', over);
    expect(next.status).toBe('active');
    expect(joined(next)).toEqual(['b', 'c']);
  });

  it('free places: it waits a while, then begins with those who came', () => {
    let r: RoomRecord = step(lobby('ludo', 4), 'b', 'join', 0);
    r = step(r, 'c', 'join', 1000);
    // They are at their devices.
    r = { ...r, members: r.members.map((m) => ({ ...m, seenAt: at(20_000).toISOString() })) };
    r = step(r, 'a', 'tick', 1000 + battleWaitMs(3));
    expect(r).toMatchObject({ status: 'active', seats: ['a', 'b', 'c'] });
  });

  it('everybody ready: at once', () => {
    let r: RoomRecord = step(lobby('ludo', 4, 'group', false), 'b', 'join', 0);
    // A room for people with the code waits for them.
    expect(r.battle!.startAt).toBeNull();
    r = step(r, 'a', 'ready', 100);
    expect(r.status).toBe('lobby');
    r = step(r, 'b', 'ready', 200);
    expect(r.status).toBe('active');
  });

  it('a rematch waits a little for the rest, and begins at once when all came', () => {
    const ready = (r: RoomRecord, who: string, ms: number) =>
      applyRoomAction(r, who, { action: 'join' }, at(ms), { open: true, ready: true }).room;
    let r: RoomRecord = lobby('vocab', 4, 'teams');
    r.battle!.ready = ['a'];
    r = ready(r, 'b', 100);
    expect(r).toMatchObject({ status: 'lobby', deadlineAt: T0 + 100 + BATTLE_AGAIN_MS });
    r = ready(r, 'c', 200);
    expect(r.battle!.startAt).toBeNull();
    expect(ready(r, 'd', 300).status).toBe('active');
  });

  it('the host goes: the room lives on. Who is not there loses the place', () => {
    let r: RoomRecord = step(step(lobby('ludo', 4), 'b', 'join', 0), 'c', 'join', 0);
    r = step(r, 'a', 'leave', 1000);
    expect(r).toMatchObject({ status: 'lobby', hostId: 'b' });
    r.members.find((m) => m.userId === 'c')!.seenAt = at(BATTLE_GONE_MS).toISOString();
    r = step(r, 'c', 'tick', BATTLE_GONE_MS + 10);
    expect(joined(r)).toEqual(['c']);
    expect(r).toMatchObject({ hostId: 'c', status: 'lobby' });
    expect(r.battle!.startAt).toBeNull();
    expect(step(r, 'c', 'leave', 60_000).status).toBe('cancelled');
  });

  it('two teams: filled evenly, never uneven, scores added up', () => {
    let r: RoomRecord = lobby('vocab', 4, 'teams');
    r = step(r, 'b', 'join', 0);
    r = step(r, 'c', 'join', 0);
    expect(r.members.map((m) => m.team)).toEqual([0, 1, 0]);
    expect(r.battle!.startAt).toBeNull();
    expect(() => step(r, 'a', 'start', 10)).toThrow(/same number/);
    expect(() => applyRoomAction(r, 'b', { action: 'team', team: 0 }, at(10))).toThrow(/full/);
    r = step(r, 'd', 'join', 0);
    r = step(r, 'a', 'tick', BATTLE_FULL_MS);
    expect(r.seats).toEqual(['a', 'c', 'b', 'd']);
    const s = r.state as { runs: unknown[] };
    [10, 5, 9, 20].forEach((score, i) => {
      if (i < 3) s.runs[i] = { score, won: true, summary: '' };
    });
    r = act(r, 'd', { forfeit: true }, 10_000);
    expect(r.result).toMatchObject({ teamScores: [15, 9], winningTeams: [0], winners: ['a', 'c'] });
  });

  it('a team that leaves has lost; one missing player ends nothing', () => {
    let r: RoomRecord = lobby('vocab', 4, 'teams');
    for (const u of ['b', 'c', 'd']) r = step(r, u, 'join', 0);
    r = step(r, 'a', 'tick', BATTLE_FULL_MS);
    r = step(r, 'b', 'leave', 9000);
    expect(r.status).toBe('active');
    r = step(r, 'd', 'leave', 9500);
    expect(r.result).toMatchObject({ winners: ['a', 'c'], winningTeams: [0] });
  });
});

describe('rated or not', () => {
  const m = { source: 'random', rated: true } as RoomMatchView;
  const base = { status: 'active', seats: ['a', 'b'], result: null } as const;
  const say = (over: object) => matchRating({ ...base, seats: ['a', 'b'], ...over } as never);
  it('says nothing before the match begins', () => {
    expect(say({ status: 'lobby', match: m })).toBeNull();
  });
  it('two who were matched count, the fourth match in a day does not', () => {
    expect(say({ match: m })?.rated).toBe(true);
    expect(say({ match: { ...m, rated: false } })).toMatchObject({
      rated: false,
      why: expect.stringContaining('3 rated matches'),
    });
  });
  it('rooms, invitations, more than two and friendly matches do not', () => {
    for (const source of ['open', 'code', 'invite'])
      expect(say({ match: { ...m, source, rated: false } })?.rated, source).toBe(false);
    expect(say({ match: null })?.rated).toBe(false);
    expect(say({ match: m, seats: ['a', 'b', 'c'] })?.rated).toBe(false);
    expect(say({ competition: { type: 'friendly' } })?.rated).toBe(false);
    expect(say({ competition: { type: 'ranked' } })?.rated).toBe(true);
  });
  it('a match nobody finished does not', () => {
    expect(say({ status: 'finished', match: m, result: { unfinished: true } })?.rated).toBe(false);
  });
});

describe('a room code, however it comes', () => {
  it('reads the code, the link and the whole invitation', () => {
    const link = 'https://connect.example.invalid/app?s=games&room=ABC234';
    for (const t of [
      'ABC234',
      ' abc 234 ',
      'ABC-234',
      link,
      `${link}&x=1`,
      `Play Chess with me on SampConnect. Open Games, go to the Gaming Arena and enter the room code ABC234, or use this link: ${link}`,
      'Room code: abc234',
    ])
      expect(findRoomCode(t), t).toBe('ABC234');
    for (const t of ['', 'ABC23', 'ABC2345', 'hello there', 'https://connect.example.invalid/app'])
      expect(findRoomCode(t), t).toBeNull();
  });
  it('reads a Player ID as people type it', () => {
    expect(playerIdOf('sc 2345-abcd')).toBe('SC-2345-ABCD');
    expect(playerIdOf('SC-2345-ABC')).toBeNull();
    expect(playerIdOf('scoobydooo')).toBeNull();
  });
});
