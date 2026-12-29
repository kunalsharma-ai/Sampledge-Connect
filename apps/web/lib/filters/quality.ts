/**
 * Keeps the camera smooth on slow devices and easy on the battery: when frames take too long to
 * make, the filters do less, step by step, and pick up again when there is room.
 */
export const FILTER_LEVELS = [
  /** The face is looked at in every frame. */
  { id: 'full', every: 1, maxHeight: 0 },
  { id: 'balanced', every: 2, maxHeight: 720 },
  { id: 'light', every: 3, maxHeight: 480 },
] as const;
export type FilterLevel = (typeof FILTER_LEVELS)[number];

const TOO_SLOW_MS = 30;
const EASY_MS = 13;
const DOWN_AFTER_MS = 1500;
const UP_AFTER_MS = 12_000;

export class QualityGovernor {
  private step = 0;
  private average = 0;
  private since = 0;
  private direction = 0;
  /** Going up again takes longer after every time it didn't last. */
  private patience = UP_AFTER_MS;

  /** `floor`: never better than this step (battery saver). */
  constructor(private floor = 0) {}
  setFloor(floor: number) {
    this.floor = floor;
  }
  get level(): FilterLevel {
    return FILTER_LEVELS[Math.max(this.step, this.floor)]!;
  }

  /** `ms`: how long this frame took to make. */
  frame(ms: number, now: number) {
    this.average = this.average ? this.average * 0.92 + ms * 0.08 : ms;
    const direction = this.average > TOO_SLOW_MS ? 1 : this.average < EASY_MS ? -1 : 0;
    if (direction !== this.direction) {
      this.direction = direction;
      this.since = now;
      return;
    }
    const held = now - this.since;
    if (direction === 1 && held > DOWN_AFTER_MS && this.step < FILTER_LEVELS.length - 1) {
      this.step++;
      this.patience = Math.min(this.patience * 2, 120_000);
    } else if (direction === -1 && held > this.patience && this.step > 0) this.step--;
    else return;
    this.since = now;
    this.average = 0;
    this.direction = 0;
  }
}

interface Battery {
  level: number;
  charging: boolean;
  addEventListener(type: string, fn: () => void): void;
}
/** Calls back when a battery gets low or is charged again. Only Chromium browsers tell. */
export async function watchBattery(low: (is: boolean) => void): Promise<void> {
  const get = (navigator as { getBattery?: () => Promise<Battery> }).getBattery;
  if (!get) return;
  const b = await get.call(navigator).catch(() => null);
  if (!b) return;
  const tell = () => low(!b.charging && b.level <= 0.2);
  for (const e of ['levelchange', 'chargingchange']) b.addEventListener(e, tell);
  tell();
}
