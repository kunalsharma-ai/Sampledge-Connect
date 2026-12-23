import { CANVAS_RULES, STEP_MS, type AdventureEvent, type GameRun } from '@sampledge/contracts';
import {
  H,
  Sound,
  Sparks,
  Stage,
  W,
  holdButton,
  root,
  rr,
  text,
  type BoardOptions,
  type BoardView,
  type Ctx,
} from './kit.js';

export interface Frame<S> {
  c: Ctx;
  /** The position now, the one a step earlier and how far we are between them (0..1). */
  s: S;
  p: S;
  k: number;
  dt: number;
  time: number;
  /** Fractional step, for things that move by the clock. */
  tick: number;
  sparks: Sparks;
}
export interface Painter<S extends GameRun> {
  label: string;
  draw(f: Frame<S>): void;
  /** Sparks and labels for something that just happened. */
  fx?(e: AdventureEvent, sparks: Sparks, s: S): void;
  /** Buttons under the picture: [label, name, key bit, place, main?]. */
  pad: [string, string, number, 'left' | 'right', boolean?][];
  keys: Record<string, number>;
  /** Touching the picture: key bits to hold for a finger at x, y (null = none). */
  touch?(at: { x: number; y: number }, s: S): number;
  /** One press = one move instead of held keys (Hop Home). */
  tap?(bit: number): object;
  swipe?: boolean;
}

/** Runs one of the real-time games: the clock, input, sounds and effects are the same for all. */
export function realtimeBoard<S extends GameRun>(
  id: string,
  o: BoardOptions,
  paint: Painter<S>,
): BoardView<S> {
  const rules = CANVAS_RULES[id]!;
  const el = root(o.host, paint.label);
  const sound = new Sound(o.muted);
  const sparks = new Sparks();
  let live: S | null = null;
  let prev: S | null = null;
  let over = false;
  const held = new Map<string, number>();
  let finger = 0;
  let sent = 0;
  const heard = new Set<string>();
  const mask = () => [...held.values()].reduce((a, b) => a | b, finger);
  const press = (from: string, bit: number, down: boolean) => {
    if (paint.tap) {
      if (down && !o.locked()) o.act(paint.tap(bit));
      return;
    }
    if (down) held.set(from, bit);
    else held.delete(from);
  };
  const stage = new Stage((c, dt, time) => {
    if (!live || !prev) {
      c.fillStyle = '#0f172a';
      c.fillRect(0, 0, W, H);
      return;
    }
    const t = o.now();
    if (!o.locked() && !live.over) {
      if (!paint.tap && mask() !== sent) {
        sent = mask();
        o.act({ keys: sent });
      }
      if (Math.floor(t / STEP_MS) > live.tick) {
        prev = live;
        live = rules.apply(live, { tick: true, t: Math.max(t, live.lastT) }) as S;
      }
    }
    for (const e of live.ev) {
      const key = `${e.at}.${e.k}.${e.x}.${e.y}`;
      if (heard.has(key)) continue;
      heard.add(key);
      sound.play(e.k);
      paint.fx?.(e, sparks, live);
    }
    if (live.over && !over && !o.locked()) {
      over = true;
      o.ended();
    }
    const at = live.over ? live.tick : Math.min(live.tick, t / STEP_MS - 1);
    const span = live.tick - prev.tick;
    const k = span > 0 ? Math.max(0, Math.min(1, (at - prev.tick) / span)) : 1;
    paint.draw({ c, s: live, p: prev, k, dt, time, tick: Math.max(0, at), sparks });
    if (live.over) {
      c.fillStyle = 'rgba(15,23,42,.45)';
      c.fillRect(0, 0, W, H);
      rr(c, W / 2 - 170, H / 2 - 42, 340, 84, 24, live.over === 'won' ? '#16a34a' : '#e11d48');
      text(c, live.over === 'won' ? '🏁 You made it!' : '💫 Good try!', W / 2, H / 2, 34);
    }
  });
  el.append(stage.el);
  stage.el.append(sound.button());
  if (paint.pad.length) {
    const pad = document.createElement('div');
    pad.className = 'gb-pad';
    const sides = { left: document.createElement('div'), right: document.createElement('div') };
    for (const [label, name, bit, side, main] of paint.pad)
      sides[side].append(holdButton(label, name, (d) => press(name, bit, d), main ? 'main' : ''));
    pad.append(sides.left, sides.right);
    el.append(pad);
  }
  if (paint.touch) {
    const move = (e: PointerEvent) => {
      if (live && e.buttons) finger = paint.touch!(stage.at(e), live);
    };
    stage.el.addEventListener('pointerdown', move);
    stage.el.addEventListener('pointermove', move);
    for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const)
      stage.el.addEventListener(t, () => (finger = 0));
  }
  if (paint.swipe) {
    let from: { x: number; y: number } | null = null;
    stage.el.addEventListener('pointerdown', (e) => (from = stage.at(e)));
    stage.el.addEventListener('pointerup', (e) => {
      if (!from) return;
      const to = stage.at(e);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      from = null;
      const bit = Math.max(Math.abs(dx), Math.abs(dy)) < 24 ? 4 : Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 4 : 8; // prettier-ignore
      press('swipe', bit, true);
    });
  }
  // Keys can't stay stuck down when the window loses focus.
  const blur = () => {
    held.clear();
    finger = 0;
  };
  window.addEventListener('blur', blur);
  stage.start();
  return {
    set(s) {
      if (!live) {
        // Carrying on: straight to where the run was (the checked copy stops at your last move),
        // without playing what happened before you came back.
        sent = s.keys;
        s = rules.apply(s, { tick: true, t: Math.max(o.now(), s.lastT) }) as S;
        for (const e of s.ev) heard.add(`${e.at}.${e.k}.${e.x}.${e.y}`);
        prev = s;
      } else if (live.tick < s.tick) prev = live;
      live = s;
    },
    key(key, down) {
      const bit = paint.keys[key.length === 1 ? key.toLowerCase() : key];
      if (bit === undefined) return false;
      press(`key-${key.toLowerCase()}`, bit, down);
      return true;
    },
    dispose() {
      window.removeEventListener('blur', blur);
      stage.stop();
      sound.close();
      el.remove();
    },
  };
}
