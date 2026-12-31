import { describe, expect, it } from 'vitest';
import {
  BRAIN_GAMES,
  BRAIN_PUZZLES,
  BRAIN_SECTION,
  DIVISION_GAMES,
  HUB_GAMES,
  HUB_GAME_BY_ID,
  NO_CENTER_FILTER,
  categoryTitle,
  centerCategories,
  categoriesOf,
  filterCenter,
  gameMinutes,
  gameOpenIn,
  gamesOfDivision,
  isFiltering,
  peopleRecord,
  playsAlone,
  sectionOfGame,
  type CenterFacts,
} from './index.js';

const none: CenterFacts = { plays: new Map(), recent: [], favourites: new Set() };
const both = { brain: true };
const games = gamesOfDivision('games', HUB_GAMES, both);
const brain = gamesOfDivision('brain', HUB_GAMES, both);

describe('two divisions', () => {
  it('puts every listed game in exactly one', () => {
    const all = [...games, ...brain].map((g) => g.id);
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBe(HUB_GAMES.filter((g) => !g.retired).length + BRAIN_GAMES.length);
    for (const g of games) expect(sectionOfGame(g.id), g.id).toBe('games');
    for (const g of brain) expect(sectionOfGame(g.id), g.id).toBe('brain');
  });
  it('has real puzzles, each on a shelf that is shown', () => {
    for (const id of Object.keys(BRAIN_PUZZLES)) expect(HUB_GAME_BY_ID[id], id).toBeTruthy();
    for (const d of ['games', 'brain'] as const) {
      const shelves = centerCategories(d).map((c) => c.id);
      for (const g of d === 'games' ? games : brain) {
        expect(shelves, g.id).toContain(categoriesOf(g)[0]);
        expect(categoryTitle(g), g.id).not.toBe('');
      }
    }
  });
  it('knows an id by its whole name', () => {
    expect(BRAIN_SECTION.test('memory')).toBe(true);
    expect(BRAIN_SECTION.test('memorygrid')).toBe(false);
    expect(BRAIN_SECTION.test('teamsudoku')).toBe(false);
    expect(sectionOfGame('brain-quickcalc')).toBe('brain');
  });
  it('keeps the puzzles for people without Brain Arena', () => {
    const only = gamesOfDivision('games', HUB_GAMES, { brain: false }).map((g) => g.id);
    expect(only).toContain('sudoku');
    expect(gameOpenIn(['games'], 'sudoku')).toBe(true);
    expect(gameOpenIn(['games'], 'brain-quickcalc')).toBe(false);
  });
});

describe('search and filters', () => {
  const find = (f: Partial<typeof NO_CENTER_FILTER>, list = games, facts = none) =>
    filterCenter(list, { ...NO_CENTER_FILTER, ...f }, facts).map((g) => g.id);
  it('shows all of them without a filter', () => {
    expect(isFiltering(NO_CENTER_FILTER)).toBe(false);
    expect(isFiltering({ ...NO_CENTER_FILTER, q: '  ' })).toBe(false);
    expect(find({})).toHaveLength(games.length);
  });
  it('puts filters together', () => {
    const quick = find({ time: 'quick', players: 'two', category: 'casual' });
    expect(quick.length).toBeGreaterThan(0);
    for (const id of quick) {
      const g = HUB_GAME_BY_ID[id]!;
      expect(gameMinutes(g)).toBeLessThanOrEqual(3);
      expect(g.modes).toContain('two');
      expect(g.category).toBe('casual');
    }
  });
  it('finds by name first, and nothing for nonsense', () => {
    expect(find({ q: 'chess' })[0]).toMatch(/chess/);
    expect(find({ q: 'sudoku' }, brain)[0]).toBe('sudoku');
    expect(find({ q: 'zzqx' })).toEqual([]);
  });
  it('uses what was really played', () => {
    const facts = {
      ...none,
      plays: new Map([
        ['ludo', 4],
        ['chess', 9],
      ]),
      favourites: new Set(['ludo']),
    };
    expect(find({ show: 'popular' }, games, facts)).toEqual(['chess', 'ludo']);
    expect(find({ show: 'favourites' }, games, facts)).toEqual(['ludo']);
    expect(find({ show: 'popular' })).toEqual([]);
  });
  it('reads seconds as seconds', () => {
    expect(gameMinutes({ minutes: '45 s' })).toBe(0.75);
    expect(gameMinutes({ minutes: '2-5 min' })).toBe(2);
    expect(games.some(playsAlone)).toBe(true);
  });
});

describe('the record against people', () => {
  it('counts winners, defeats and runs, newest first', () => {
    expect(peopleRecord(['win', 'win', 'loss', 'win', 'win', 'win', 'draw', 'left'])).toEqual({
      played: 7,
      wins: 5,
      losses: 1,
      draws: 1,
      winRate: 83,
      lossRate: 17,
      run: 2,
      bestRun: 3,
      form: ['win', 'win', 'loss', 'win', 'win'],
    });
  });
  it('has no rate before the first result', () => {
    expect(peopleRecord([])).toMatchObject({ played: 0, winRate: null, lossRate: null });
  });
});

it('every game stands in exactly one half', () => {
  const ids = [...DIVISION_GAMES.games, ...DIVISION_GAMES.brain].map((g) => g.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toHaveLength(HUB_GAMES.length + BRAIN_GAMES.length);
  expect(DIVISION_GAMES.brain.map((g) => g.id)).toContain('sudoku');
  expect(DIVISION_GAMES.games.map((g) => g.id)).not.toContain('sudoku');
});
