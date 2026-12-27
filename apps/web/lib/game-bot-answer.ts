/**
 * One move by the computer. In a file of its own: the worker must not import the file that starts
 * it (game-bot.ts), because `next build` never finishes on that loop.
 */
import { computerMove, seededRandom, type Difficulty, type RoomKind } from '@sampledge/contracts';

export interface BotAsk {
  kind: RoomKind;
  g: unknown;
  seat: number;
  level: Difficulty;
  seed: number;
}
export const answer = (a: BotAsk): unknown =>
  computerMove(a.kind, a.g, a.seat, a.level, seededRandom(a.seed));
