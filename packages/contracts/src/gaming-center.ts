/**
 * The Gaming Center (docs/gaming-center.md): one place with two divisions, Your Games and Brain
 * Arena. This is its catalogue: which game is in which division, and one search with filters
 * that work together, the same on the web and the phone.
 */
import type { BrainCategoryId } from './brain-arena.js';
import { BRAIN_CATEGORIES, BRAIN_CATEGORY_BY_ID } from './brain-arena.js';
import { BRAIN_PUZZLES, isBrainPuzzle, sectionOfGame } from './brain-puzzles.js';
import { BRAIN_GAMES, brainGame } from './brain-registry.js';
import {
  anyGameById,
  HUB_CATEGORIES,
  HUB_GAMES,
  gameGenres,
  type GameGenre,
  type HubGame,
  hasLevels,
} from './games-hub.js';

export const GAMING_CENTER = 'Gaming Center';
export type Division = 'games' | 'brain';
export const DIVISIONS = [
  { id: 'games', title: 'Your Games', tagline: 'Action, racing, sports, boards and fun' },
  { id: 'brain', title: 'Brain Arena', tagline: 'Maths, memory, logic, words and puzzles' },
] as const satisfies readonly { id: Division; title: string; tagline: string }[];

export const CENTER_TABS = [
  { id: 'play', title: 'Play' },
  { id: 'multiplayer', title: 'Multiplayer' },
  { id: 'tournaments', title: 'Tournaments' },
  { id: 'achievements', title: 'Achievements' },
  { id: 'leaderboard', title: 'Leaderboard' },
] as const;
export type CenterTab = (typeof CENTER_TABS)[number]['id'];

/** The kind shelf a game stands on: a Games category, or an arena of Brain Arena. */
export function centerCategories(
  division: Division,
): { id: string; title: string; emoji: string }[] {
  return division === 'games'
    ? HUB_CATEGORIES.map(({ id, title, emoji }) => ({ id, title, emoji }))
    : BRAIN_CATEGORIES.filter((c) => c.id !== 'daily' && c.id !== 'battles').map((c) => ({
        id: c.id,
        title: c.short,
        emoji: c.emoji,
      }));
}
/** The categories a game is found under; the first is its own. */
export function categoriesOf(g: HubGame): string[] {
  const b = brainGame(g.id);
  if (b) return [b.arena, ...(b.also ?? [])];
  return isBrainPuzzle(g.id) ? [BRAIN_PUZZLES[g.id]!] : [g.category];
}
export function categoryTitle(g: HubGame): string {
  const id = categoriesOf(g)[0]!;
  return sectionOfGame(g.id) === 'brain'
    ? (BRAIN_CATEGORY_BY_ID[id as BrainCategoryId]?.short ?? '')
    : (HUB_CATEGORIES.find((c) => c.id === id)?.title ?? '');
}

/**
 * The games of a division. `hub`: the Games catalogue as this person has it. Without Brain Arena
 * the puzzles stay in Your Games, so nobody loses a game.
 */
export function gamesOfDivision(
  division: Division,
  hub: readonly HubGame[],
  has: { brain: boolean; brainOff?: ReadonlySet<string> },
): HubGame[] {
  const listed = hub.filter((g) => !g.retired);
  if (division === 'games')
    return listed.filter((g) => !has.brain || sectionOfGame(g.id) === 'games');
  return [
    ...BRAIN_GAMES.filter((g) => !has.brainOff?.has(g.id)),
    ...listed.filter((g) => isBrainPuzzle(g.id)),
  ];
}

/** How long one game takes, in minutes ("45 s", "2-5 min", "3"). */
export function gameMinutes(g: Pick<HubGame, 'minutes'>): number {
  const n = Number.parseFloat(g.minutes);
  if (!Number.isFinite(n)) return 99;
  return /\bs\b/.test(g.minutes) ? n / 60 : n;
}
export const gameTimeLabel = (g: Pick<HubGame, 'minutes'>): string =>
  /[a-z]/i.test(g.minutes) ? g.minutes : `${g.minutes} min`;

const has = (g: HubGame, ...m: HubGame['modes']) => g.modes.some((x) => m.includes(x));
export const playsAlone = (g: HubGame) => has(g, 'solo', 'computer');
export const playsWithOthers = (g: HubGame) => has(g, 'two', 'group', 'teams');
/** "Solo · 2-8 players", from the modes a game really has. */
export function playersLabel(g: HubGame): string {
  const people = has(g, 'group', 'teams')
    ? `${Math.max(2, g.players.min)}-${g.players.max} players`
    : has(g, 'two')
      ? '2 players'
      : '';
  return [playsAlone(g) ? 'Solo' : '', people].filter(Boolean).join(' · ');
}

export const CENTER_PLAYERS = [
  { id: 'all', title: 'Any players' },
  { id: 'solo', title: 'Single player' },
  { id: 'computer', title: 'Against the computer' },
  { id: 'two', title: 'Two players' },
  { id: 'multi', title: 'Multiplayer (3 or more)' },
  { id: 'teams', title: 'Teams' },
] as const;
export const CENTER_TIMES = [
  { id: 'all', title: 'Any length' },
  { id: 'quick', title: 'Quick (up to 3 min)' },
  { id: 'medium', title: '4 to 8 min' },
  { id: 'long', title: 'Over 8 min' },
] as const;
export const CENTER_SHOW = [
  { id: 'all', title: 'All' },
  { id: 'recommended', title: 'Recommended' },
  { id: 'popular', title: 'Most played' },
  { id: 'new', title: 'New' },
  { id: 'favourites', title: 'Favourites' },
] as const;
export const CENTER_SORTS = [
  { id: 'best', title: 'Best match' },
  { id: 'popular', title: 'Most played' },
  { id: 'newest', title: 'Newest' },
  { id: 'quick', title: 'Quickest' },
  { id: 'az', title: 'A to Z' },
] as const;
type IdOf<T extends readonly { id: string }[]> = T[number]['id'];

export interface CenterFilter {
  q: string;
  category: string;
  players: IdOf<typeof CENTER_PLAYERS>;
  time: IdOf<typeof CENTER_TIMES>;
  show: IdOf<typeof CENTER_SHOW>;
  /** Games that have levels, or the ones with one level only. */
  levels: 'all' | 'levels' | 'one';
  kind: GameGenre | 'all';
  sort: IdOf<typeof CENTER_SORTS>;
}
export const NO_CENTER_FILTER: CenterFilter = {
  q: '',
  category: 'all',
  players: 'all',
  time: 'all',
  show: 'all',
  levels: 'all',
  kind: 'all',
  sort: 'best',
};
export const isFiltering = (f: CenterFilter): boolean =>
  (Object.keys(NO_CENTER_FILTER) as (keyof CenterFilter)[]).some((k) =>
    k === 'q' ? f.q.trim() !== '' : f[k] !== NO_CENTER_FILTER[k],
  );

/** What is known about the games beside the catalogue; all of it from real plays. */
export interface CenterFacts {
  plays: ReadonlyMap<string, number>;
  recent: readonly string[];
  favourites: ReadonlySet<string>;
}
/** The newest games: added last, at most sixteen. */
export function newestGames(games: readonly HubGame[]): HubGame[] {
  return games
    .filter((g) => g.addedAt)
    .sort((a, b) => b.addedAt!.localeCompare(a.addedAt!))
    .slice(0, 16);
}
/** From the categories somebody plays, games they have not played lately. A rule, not AI. */
export function recommendedGames(games: readonly HubGame[], facts: CenterFacts): HubGame[] {
  const liked = new Map<string, number>();
  for (const id of facts.recent) {
    const g = games.find((x) => x.id === id);
    if (g) for (const c of categoriesOf(g)) liked.set(c, (liked.get(c) ?? 0) + 1);
  }
  const score = (g: HubGame) => Math.max(...categoriesOf(g).map((c) => liked.get(c) ?? 0));
  return games
    .filter((g) => !facts.recent.includes(g.id))
    .sort(
      (a, b) =>
        score(b) - score(a) ||
        Number(!!b.featured) - Number(!!a.featured) ||
        (facts.plays.get(b.id) ?? 0) - (facts.plays.get(a.id) ?? 0),
    )
    .slice(0, 16);
}

const PLAYER_MODES = {
  solo: ['solo'],
  computer: ['computer'],
  two: ['two'],
  multi: ['group', 'teams'],
  teams: ['teams'],
} as const satisfies Record<string, readonly HubGame['modes'][number][]>;

/** Every filter counts together. */
export function filterCenter(
  games: readonly HubGame[],
  f: CenterFilter,
  facts: CenterFacts,
): HubGame[] {
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const text = (g: HubGame) =>
    [g.title, g.blurb, categoryTitle(g), ...g.tags, ...(brainGame(g.id)?.skills ?? [])]
      .join(' ')
      .toLowerCase();
  const shown =
    f.show === 'new'
      ? newestGames(games)
      : f.show === 'recommended'
        ? recommendedGames(games, facts)
        : f.show === 'popular'
          ? games.filter((g) => (facts.plays.get(g.id) ?? 0) > 0)
          : f.show === 'favourites'
            ? games.filter((g) => facts.favourites.has(g.id))
            : games;
  const list = shown.filter((g) => {
    const m = gameMinutes(g);
    return (
      (!words.length || words.every((w) => text(g).includes(w))) &&
      (f.category === 'all' || categoriesOf(g).includes(f.category)) &&
      (f.players === 'all' || has(g, ...PLAYER_MODES[f.players])) &&
      (f.time === 'all' || (m <= 3 ? 'quick' : m <= 8 ? 'medium' : 'long') === f.time) &&
      (f.levels === 'all' || hasLevels(g) === (f.levels === 'levels')) &&
      (f.kind === 'all' || gameGenres(g).includes(f.kind))
    );
  });
  const plays = (g: HubGame) => facts.plays.get(g.id) ?? 0;
  const titled = (g: HubGame) => (words.some((w) => g.title.toLowerCase().includes(w)) ? 1 : 0);
  const by: Record<CenterFilter['sort'], (a: HubGame, b: HubGame) => number> = {
    // A word in the name comes before a word in the description.
    best: (a, b) => titled(b) - titled(a) || (f.show === 'popular' ? plays(b) - plays(a) : 0),
    popular: (a, b) => plays(b) - plays(a),
    newest: (a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? ''),
    quick: (a, b) => gameMinutes(a) - gameMinutes(b),
    az: (a, b) => a.title.localeCompare(b.title),
  };
  return [...list].sort(by[f.sort]);
}

/** Every game of one half, puzzles included, in the shape of the Games list. */
export const DIVISION_GAMES: Record<Division, HubGame[]> = {
  games: HUB_GAMES.filter((g) => sectionOfGame(g.id) === 'games'),
  brain: [
    ...(BRAIN_GAMES as readonly { id: string }[]).map((g) => anyGameById(g.id)!),
    ...HUB_GAMES.filter((g) => isBrainPuzzle(g.id)),
  ],
};

/** The games of one arena of Brain Arena, for the Maths and IQ boards. */
export const gamesOfArena = (arena: BrainCategoryId): string[] =>
  DIVISION_GAMES.brain.filter((g) => categoriesOf(g)[0] === arena).map((g) => g.id);
