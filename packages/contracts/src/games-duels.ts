/** The live duels by id (docs/games-duels.md): rules in one file each, all behind `DuelRules`. */
import type { DuelId } from './games-live-base.js';
import type { DuelRules } from './games-duel-kit.js';
import { bladeduel } from './games-duel-blade.js';
import { dodgestorm } from './games-duel-dodge.js';
import { fortfight } from './games-duel-fort.js';
import { skyjoust } from './games-duel-joust.js';
import { monstermash } from './games-duel-monster.js';
import { tagtitans } from './games-duel-tag.js';
import { tankarena } from './games-duel-tank.js';
import { wizardclash } from './games-duel-wizard.js';

export * from './games-duel-blade.js';
export * from './games-duel-dodge.js';
export * from './games-duel-fort.js';
export * from './games-duel-joust.js';
export * from './games-duel-kit.js';
export * from './games-duel-monster.js';
export * from './games-duel-tag.js';
export * from './games-duel-tank.js';
export * from './games-duel-wizard.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- every game has a state of its own
export const DUELS: Record<DuelId, DuelRules<any>> = {
  tagtitans,
  bladeduel,
  wizardclash,
  tankarena,
  skyjoust,
  fortfight,
  monstermash,
  dodgestorm,
};
