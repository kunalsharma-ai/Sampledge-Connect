/**
 * The Brain & Skills Arena game registry (docs/brain-arena.md → Adding games).
 *
 * Each arena area exports its games and rules from its own file and adds ONE line to each list
 * below. Nothing else needs to change: the Games solo pipeline (start, save, finish → replay →
 * rewards) picks the rules up through `brainRules()`, and the arena screens list the games.
 */
import type { BrainCategoryId, BrainGame, BrainRules } from './brain-arena.js';
import { GEO_BRAIN_GAMES, GEO_BRAIN_RULES } from './brain-geo.js';
import { LOGO_BRAIN_GAMES, LOGO_BRAIN_RULES } from './brain-logos.js';
import { MATH_BRAIN_GAMES, mathRules } from './brain-math.js';
import { TYPING_BRAIN_GAMES, typingRules } from './brain-typing.js';
import { BRAIN_ASML_GAMES, BRAIN_ASML_RULES } from './brain-asml.js';
import { CENTER_BRAIN_GAMES, CENTER_BRAIN_RULES } from './brain-center.js';
import { PACK_BRAIN_GAMES, packRules } from './brain-packs.js';

const ARENA_GAMES: BrainGame[] = [
  ...TYPING_BRAIN_GAMES,
  ...MATH_BRAIN_GAMES,
  ...GEO_BRAIN_GAMES,
  ...LOGO_BRAIN_GAMES,
  ...BRAIN_ASML_GAMES,
  ...CENTER_BRAIN_GAMES,
  ...PACK_BRAIN_GAMES,
  // Other arena areas add their games here (one line each).
];

/**
 * Every arena game can also be a brain battle (docs/brain-arena.md → Brain battles): a Games hub
 * room of kind `brainbattle` where everyone plays the same round and the best checked score wins.
 */
export const BRAIN_GAMES: BrainGame[] = ARENA_GAMES.map((g) => ({
  ...g,
  modes: [...new Set([...g.modes, 'computer', 'two', 'group'] as const)],
  players: { min: 2, max: 8 },
  room: 'brainbattle',
  settings: { ...(g.settings ?? {}), game: g.id },
}));

/**
 * Rules by rules id (`brain-x` or `brain-x/<variant>`). Areas with fixed rules per id add a
 * record here; areas whose rules depend on the variant add a resolver.
 */
const BRAIN_RULE_TABLES: Record<string, BrainRules>[] = [
  GEO_BRAIN_RULES,
  LOGO_BRAIN_RULES,
  BRAIN_ASML_RULES,
  CENTER_BRAIN_RULES,
  // Other arena areas add their rules records here (one line each).
];
const BRAIN_RULE_RESOLVERS: ((game: string, variant: string | null) => BrainRules | null)[] = [
  // Workspace content packs first (they reuse the maths and typing engines).
  packRules,
  (g, v) => (g === 'brain-typing' ? typingRules(v) : null),
  (g, v) => mathRules(g, v),
];

export const BRAIN_GAME_BY_ID: Record<string, BrainGame> = Object.fromEntries(
  BRAIN_GAMES.map((g) => [g.id, g]),
);
export const brainGame = (id: string): BrainGame | null => BRAIN_GAME_BY_ID[id] ?? null;

/** Games in an arena category (its own and those also listed there). */
export function brainGamesIn(cat: BrainCategoryId): BrainGame[] {
  return BRAIN_GAMES.filter((g) => g.arena === cat || g.also?.includes(cat));
}

/** Rules for a rules id, or null when it isn't an arena game. */
export function brainRules(rulesId: string): BrainRules | null {
  if (!rulesId.startsWith('brain-')) return null;
  for (const t of BRAIN_RULE_TABLES) if (t[rulesId]) return t[rulesId]!;
  const slash = rulesId.indexOf('/');
  const game = slash < 0 ? rulesId : rulesId.slice(0, slash);
  const variant = slash < 0 ? null : rulesId.slice(slash + 1);
  for (const t of BRAIN_RULE_TABLES) if (t[game]) return t[game]!;
  for (const f of BRAIN_RULE_RESOLVERS) {
    const r = f(game, variant);
    if (r) return r;
  }
  return null;
}

/** The variant part of a rules id (`brain-typing/en-words-60` → `en-words-60`). */
export const brainVariantOf = (rulesId: string): string | null => {
  const i = rulesId.indexOf('/');
  return i < 0 ? null : rulesId.slice(i + 1);
};
