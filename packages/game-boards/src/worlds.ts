/** Every game drawn from a world (src/world.ts), by the `game` its state names. */
import type { GameRun } from '@sampledge/contracts';
import type { World } from './world.js';
import { bounceWorld, stormWorld, templeWorld, voyageWorld } from './worlds/action.js';

export const WORLDS = {
  templedash: templeWorld,
  starvoyager: voyageWorld,
  skybounce: bounceWorld,
  stormsurvivor: stormWorld,
} as unknown as Record<string, World<GameRun>>;
