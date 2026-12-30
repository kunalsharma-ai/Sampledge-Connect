'use client';
import { isNight } from '@sampledge/contracts';

/**
 * How many less urgent things made a sound in this browser today, with the news of the panel around it. SampConnect's
 * server keeps its own count of what it sends, and is not told about surveys (lib/panel-news.ts), so the limit for all
 * of them together is kept here.
 */
const keyOf = (userId: string) => `sampconnect.soft-sounds.${userId}`;
const today = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

function count(userId: string, now: Date): number {
  try {
    const v = JSON.parse(localStorage.getItem(keyOf(userId)) ?? 'null') as {
      day?: string;
      n?: number;
    } | null;
    return v?.day === today(now) ? Number(v.n) || 0 : 0;
  } catch {
    return 0;
  }
}
/** Takes one of today's sounds; false when they are used up, or at night. */
export function takeSoftSound(userId: string, perDay: number, now = new Date()): boolean {
  const n = count(userId, now);
  if (n >= perDay || isNight(now.getHours())) return false;
  try {
    localStorage.setItem(keyOf(userId), JSON.stringify({ day: today(now), n: n + 1 }));
  } catch {
    /* storage blocked: the server's own limit still holds */
  }
  return true;
}
