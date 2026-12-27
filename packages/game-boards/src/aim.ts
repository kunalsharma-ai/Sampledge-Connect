/**
 * Aiming, the same in every game with a shot (docs/games-sports.md → Aiming): pull back on the
 * picture and let go, or ← → to turn, ↑ ↓ for power and Space to shoot, or the buttons.
 */
import type { GameRun } from '@sampledge/contracts';
import { H, W, holdButton } from './kit.js';

export interface Aim {
  /** `around`: the direction in radians. `ahead`: left to right, −1..1. */
  turn: number;
  /** 0..1 */
  power: number;
  /** Where the shot starts, −1..1 (striker, bowling ball), and the spin on it. */
  at: number;
  spin: number;
  /** Being pulled back right now. */
  pulled: boolean;
}
export interface AimRules<S> {
  kind: 'around' | 'ahead';
  /** Is it your shot? */
  ready(s: S): boolean;
  /** Where the aim starts when it becomes your shot. */
  start(s: S, was: Aim): Partial<Aim>;
  shot(a: Aim, s: S): object;
  /** The start can be moved sideways; the shot can be spun. */
  slide?: string;
  spin?: string;
  /** How far left or right a full pull turns (1 = all the way). */
  wide?: number;
  /** Word on the button. */
  word: string;
}
type Hold = 'left' | 'right' | 'more' | 'less' | 'in' | 'out';
const KEYS: Record<string, Hold> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'more',
  ArrowDown: 'less',
  a: 'out',
  d: 'in',
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function aimer<S extends GameRun>(
  rules: AimRules<S>,
  o: { act(a: object): void; locked(): boolean; state(): S | null },
) {
  const aim: Aim = { turn: 0, power: 0.55, at: 0, spin: 0, pulled: false };
  const holds = new Map<Hold, number>();
  let mine = false;
  let from: { x: number; y: number } | null = null;
  let before: Aim | null = null;
  const pad = document.createElement('div');
  pad.className = 'gb-pad gb-aim';
  const sliders: { el: HTMLInputElement; key: 'at' | 'spin' }[] = [];
  const shoot = () => {
    const s = o.state();
    if (!s || !mine || o.locked()) return;
    o.act(rules.shot(aim, s));
    mine = false;
  };
  const hold = (h: Hold) => (down: boolean) => {
    if (down) holds.set(h, performance.now());
    else holds.delete(h);
  };
  const side = () => document.createElement('div');
  const [left, mid, right] = [side(), side(), side()];
  left.append(holdButton('◀', 'Aim left', hold('left')), holdButton('▶', 'Aim right', hold('right'))); // prettier-ignore
  for (const [key, words] of [['at', rules.slide], ['spin', rules.spin]] as const) {
    if (!words) continue;
    const label = document.createElement('label');
    label.className = 'gb-slider';
    const el = document.createElement('input');
    Object.assign(el, { type: 'range', min: '-1', max: '1', step: '0.02', value: '0' });
    el.setAttribute('aria-label', words);
    el.oninput = () => (aim[key] = Number(el.value));
    label.append(words, el);
    mid.append(label);
    sliders.push({ el, key });
  } // prettier-ignore
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'gb-key main';
  go.textContent = rules.word;
  go.onclick = shoot;
  right.append(holdButton('−', 'Less power', hold('less')), holdButton('＋', 'More power', hold('more')), go); // prettier-ignore
  pad.append(left, mid, right);
  return {
    pad,
    aim: () => (mine ? aim : null),
    /** Every frame. */
    step(dt: number) {
      const s = o.state();
      const now = !!s && !s.over && !o.locked() && rules.ready(s);
      if (now && !mine) Object.assign(aim, { pulled: false }, rules.start(s!, aim));
      if (!now) from = null;
      mine = now;
      go.disabled = !now;
      for (const x of sliders) if (Number(x.el.value) !== aim[x.key]) x.el.value = String(aim[x.key]); // prettier-ignore
      if (!mine) return;
      const t = performance.now();
      // Slow at first for a fine aim, then quicker.
      const rate = (h: Hold) => {
        const since = holds.get(h);
        return since === undefined ? 0 : (dt / 1000) * (t - since < 350 ? 0.35 : 1.4);
      };
      const turn = rate('right') - rate('left');
      aim.turn = rules.kind === 'around' ? aim.turn + turn * 0.9 : clamp(aim.turn + turn * 0.5, -1, 1);
      aim.power = clamp(aim.power + (rate('more') - rate('less')) * 0.5, 0.05, 1);
      if (rules.slide) aim.at = clamp(aim.at + (rate('in') - rate('out')) * 0.8, -1, 1);
    }, // prettier-ignore
    key(key: string, down: boolean): boolean {
      if (key === ' ' || key === 'Enter') {
        if (down) shoot();
        return true;
      }
      const h = KEYS[key.length === 1 ? key.toLowerCase() : key];
      if (!h || ((h === 'in' || h === 'out') && !rules.slide)) return false;
      hold(h)(down);
      return true;
    },
    clear: () => holds.clear(),
    down(at: { x: number; y: number }) {
      if (!mine) return;
      from = at;
      before = { ...aim };
    },
    move(at: { x: number; y: number }) {
      if (!from || !mine) return;
      const [dx, dy] = [from.x - at.x, from.y - at.y];
      const far = Math.hypot(dx, dy);
      aim.pulled = far > 14;
      if (!aim.pulled) return;
      if (rules.kind === 'around') {
        aim.turn = Math.atan2(dy, dx);
        aim.power = clamp((far - 14) / (H * 0.42), 0.05, 1);
      } else {
        aim.turn = clamp((dx / (W * 0.3)) * (rules.wide ?? 1), -1, 1);
        aim.power = clamp((-dy - 10) / (H * 0.42), 0.05, 1);
      }
    },
    up(cancel = false) {
      if (!from) return;
      from = null;
      if (aim.pulled && !cancel && aim.power > 0.06) shoot();
      else if (before) Object.assign(aim, before, { pulled: false });
      aim.pulled = false;
    },
  };
}
