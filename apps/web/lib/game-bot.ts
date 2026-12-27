/**
 * The computer's moves, worked out beside the page (docs/games-ai.md): a strong chess level thinks
 * for over a second, and the board must keep moving meanwhile. Where a worker can't start, the
 * same code runs in the page.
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

let worker: Worker | null | undefined;
let n = 0;
const waiting = new Map<number, { ask: BotAsk; done(m: unknown): void }>();
/** The worker is no use here: answer what is waiting ourselves, and don't try again. */
const giveUp = () => {
  worker?.terminate();
  worker = null;
  for (const w of waiting.values()) w.done(answer(w.ask));
  waiting.clear();
};
export function askComputer(ask: BotAsk): Promise<unknown> {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL('./game-bot-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<{ id: number; move: unknown }>) => {
        waiting.get(e.data.id)?.done(e.data.move);
        waiting.delete(e.data.id);
      };
      worker.onerror = giveUp;
    } catch {
      worker = null;
    }
  }
  if (!worker) return Promise.resolve(answer(ask));
  const id = ++n;
  return new Promise((done) => {
    waiting.set(id, { ask, done });
    worker!.postMessage({ id, ask });
    // No answer long after the longest think: do it here.
    setTimeout(() => waiting.has(id) && giveUp(), 6000);
  });
}
