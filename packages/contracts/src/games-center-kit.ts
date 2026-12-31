/** Small helpers the games of the Gaming Center share (docs/games-center.md). */
import { happen, type GameRun } from './games-adventure.js';
import { isInt } from './games-solo.js';

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const towards = (a: number, b: number, step: number) =>
  a < b ? Math.min(b, a + step) : Math.max(b, a - step);
export const dist = (ax: number, ay: number, bx: number, by: number) =>
  Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
export const hearts = (n: number) => '♥'.repeat(Math.max(0, n)) || '0';
/** Good moments in a row are worth more, up to five times. */
export const times = (n: number) => Math.min(5, 1 + Math.floor(n / 5));

/** Chance inside a run: part of the position, so a replay rolls the same. */
export interface Rolls {
  roll: number;
}
export const startRoll = (seed: number, salt: number) =>
  (Math.imul(seed ^ salt, 2654435761) ^ salt) >>> 0;
export function roll(s: Rolls): number {
  s.roll = (Math.imul(s.roll, 1103515245) + 12345) >>> 0;
  return ((s.roll >>> 8) & 0xffff) / 65536;
}
export const pick = (s: Rolls, n: number) => Math.min(n - 1, Math.floor(roll(s) * n));
export function win(s: GameRun, extra: number) {
  s.over = 'won';
  s.pts += extra;
  happen(s, 'stage', 400, 250);
}
export function lose(s: GameRun) {
  s.over = 'lost';
  happen(s, 'lost', 400, 250);
}
export const isPoint = (a: Record<string, unknown>) => isInt(a.x, 0, 800) && isInt(a.y, 0, 500);
