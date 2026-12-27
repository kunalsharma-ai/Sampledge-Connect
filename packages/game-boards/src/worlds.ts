/** Every game drawn from a world (src/world.ts), by the `game` its state names. */
import type { GameRun } from '@sampledge/contracts';
import type { World } from './world.js';
import { bounceWorld, stormWorld, templeWorld, voyageWorld } from './worlds/action.js';
import {
  coinQuestWorld,
  hopHomeWorld,
  skyGliderWorld,
  treasureDiveWorld,
} from './worlds/adventure.js';
import { badmintonWorld, bagWorld, bowlWorld, carromWorld, golfWorld, hoopWorld, pingpongWorld, poolWorld } from './worlds/sports.js'; // prettier-ignore

export const WORLDS = {
  templedash: templeWorld,
  starvoyager: voyageWorld,
  skybounce: bounceWorld,
  stormsurvivor: stormWorld,
  pool: poolWorld,
  carrom: carromWorld,
  minigolf: golfWorld,
  bowling: bowlWorld,
  hoops: hoopWorld,
  bullseye: bagWorld,
  pingpong: pingpongWorld,
  badminton: badmintonWorld,
  coinquest: coinQuestWorld,
  skyglider: skyGliderWorld,
  treasuredive: treasureDiveWorld,
  hophome: hopHomeWorld,
} as unknown as Record<string, World<GameRun>>;
