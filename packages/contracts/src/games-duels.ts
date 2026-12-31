/** The live duels by id (docs/games-duels.md): rules in one file each, all behind `DuelRules`. */
import type { DuelId } from './games-live-base.js';
import type { DuelRules } from './games-duel-kit.js';
import { bladeduel } from './games-duel-blade.js';
import { dodgestorm } from './games-duel-dodge.js';
import { headfootball } from './games-duel-football.js';
import { fortfight } from './games-duel-fort.js';
import { skyjoust } from './games-duel-joust.js';
import { monstermash } from './games-duel-monster.js';
import { orbitduel } from './games-duel-orbit.js';
import { paintwars } from './games-duel-paint.js';
import { tagtitans } from './games-duel-tag.js';
import { tankarena } from './games-duel-tank.js';
import { tugtitans } from './games-duel-tug.js';
import { wizardclash } from './games-duel-wizard.js';
import { towerguard } from './games-duel-tower.js';
import { armylanes } from './games-duel-army.js';
import { kingdomcards } from './games-duel-cards.js';
import { hexempire } from './games-duel-hex.js';
import { kitchenrush } from './games-duel-kitchen.js';
import { escaperooms } from './games-duel-escape.js';
import { shadowheist } from './games-duel-heist.js';
import { beatstage } from './games-duel-beat.js';

export * from './games-duel-blade.js';
export * from './games-duel-dodge.js';
export * from './games-duel-football.js';
export * from './games-duel-fort.js';
export * from './games-duel-joust.js';
export * from './games-duel-kit.js';
export * from './games-duel-monster.js';
export * from './games-duel-orbit.js';
export * from './games-duel-paint.js';
export * from './games-duel-tag.js';
export * from './games-duel-tank.js';
export * from './games-duel-tug.js';
export * from './games-duel-wizard.js';
export * from './games-duel-tower.js';
export * from './games-duel-army.js';
export * from './games-duel-cards.js';
export * from './games-duel-hex.js';
export * from './games-duel-kitchen.js';
export * from './games-duel-escape.js';
export * from './games-duel-heist.js';
export * from './games-duel-beat.js';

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
  tugtitans,
  orbitduel,
  paintwars,
  headfootball,
  towerguard,
  armylanes,
  kingdomcards,
  hexempire,
  kitchenrush,
  escaperooms,
  shadowheist,
  beatstage,
};
