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
  type Mood,
} from './kit.js';
import { aimer, type Aim, type AimRules } from './aim.js';
import { getLook } from './look.js';
import type { Scene3d, SceneId } from './three/index.js';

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
  /** Your aim, while it is your shot. */
  aim: Aim | null;
}
export interface Painter<S extends GameRun> {
  label: string;
  draw(f: Frame<S>): void;
  /** The score line and banners, drawn over the 2D and the 3D picture alike. */
  hud?(f: Frame<S>): void;
  /** Its 3D scene (packages/game-boards/src/three), when it has one. */
  scene?: SceneId;
  mood?: Mood;
  /** Sends where the finger or held mouse is instead of holding keys towards it. */
  point?(at: { x: number; y: number }, s: S): object;
  /** What to send when it lifts. */
  lift?: object;
  /** Sparks and labels for something that just happened. */
  fx?(e: AdventureEvent, sparks: Sparks, s: S): void;
  /** Labels in 3D instead of `fx`, when that puts things where they are in the 2D picture. */
  say?(e: AdventureEvent, sparks: Sparks, s: S): void;
  /** Buttons under the picture: [label, name, key bit, place, main?]. */
  pad: [string, string, number, 'left' | 'right', boolean?][];
  keys: Record<string, number>;
  /** Touching the picture: key bits to hold for a finger at x, y (null = none). */
  touch?(at: { x: number; y: number }, s: S): number;
  /** One press = one move instead of held keys (Hop Home). */
  tap?(bit: number, s: S): object | null;
  /** A touch on the picture = one move. */
  press?(at: { x: number; y: number }, s: S): object | null;
  /** The same for thing number `i` of a 3D picture, and the thing the keyboard stands on. */
  choose?(i: number): object | null;
  focus?(): number | null;
  swipe?: boolean;
  /** Buttons that send one move each time, also with their keys (Space is ' '). No label: keys only. */
  moves?: { label: string; name: string; keys: string[]; act(s: S): object; main?: boolean }[];
  /** Look and sound sit beside the buttons, not over the picture (docs/gaming-center.md). */
  tools?: boolean;
  /** Games with a shot: pull back and let go (aim.ts). */
  aim?: AimRules<S>;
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
  /** Keys of `moves` that are down: a held key is one move. */
  const pressed = new Set<string>();
  let finger = 0;
  let sent = 0;
  let at: { x: number; y: number } | null = null;
  let pointed = '';
  let pointedAt = 0;
  const heard = new Set<string>();
  const shots = paint.aim ? aimer(paint.aim, { act: (a) => o.act(a), locked: () => o.locked(), state: () => live }) : null; // prettier-ignore
  const mask = () => [...held.values()].reduce((a, b) => a | b, finger);
  const press = (from: string, bit: number, down: boolean) => {
    if (paint.tap) {
      if (!down || o.locked() || !live || live.over) return;
      const a = paint.tap(bit, live);
      if (a) o.act(a);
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
      if (!paint.tap && !shots && mask() !== sent) {
        sent = mask();
        o.act({ keys: sent });
      }
      // Worked out every frame: the hero moves under a finger that stays still.
      if (at && paint.touch) finger = paint.touch(at, live);
      if (paint.point && time - pointedAt > 45) {
        const go = at ? paint.point(at, live) : pointed ? paint.lift! : null;
        const key = at && go ? JSON.stringify(go) : '';
        if (go && key !== pointed) {
          pointed = key;
          pointedAt = time;
          o.act(go);
        }
      }
      if (Math.floor(t / STEP_MS) > live.tick) {
        prev = live;
        live = rules.apply(live, { tick: true, t: Math.max(t, live.lastT) }) as S;
      }
    }
    shots?.step(dt);
    sound.music(getLook().music && !o.locked() && !live.over, paint.mood);
    for (const e of live.ev) {
      const key = `${e.at}.${e.k}.${e.x}.${e.y}`;
      if (heard.has(key)) continue;
      heard.add(key);
      sound.play(e.k);
      if (scene && paint.say) paint.say(e, sparks, live);
      else paint.fx?.(e, sparks, live);
    }
    if (live.over && !over && !o.locked()) {
      over = true;
      o.ended();
    }
    const upTo = live.over ? live.tick : Math.min(live.tick, t / STEP_MS - 1);
    const span = live.tick - prev.tick;
    const k = span > 0 ? Math.max(0, Math.min(1, (upTo - prev.tick) / span)) : 1;
    const f = { c, s: live, p: prev, k, dt, time, tick: Math.max(0, upTo), sparks, aim: shots?.aim() ?? null }; // prettier-ignore
    if (scene) {
      scene.update({ ...f, dt: dt / 1000, cursor: paint.focus?.() ?? null });
      c.clearRect(0, 0, W, H);
      sparks.draw(c, dt);
    } else paint.draw(f);
    paint.hud?.(f);
    if (live.over) {
      c.fillStyle = 'rgba(15,23,42,.45)';
      c.fillRect(0, 0, W, H);
      rr(c, W / 2 - 170, H / 2 - 42, 340, 84, 24, live.over === 'won' ? '#16a34a' : '#e11d48');
      text(c, live.over === 'won' ? '🏁 You made it!' : '💫 Good try!', W / 2, H / 2, 34);
    }
  });
  el.append(stage.el);
  let gone = false;
  let scene: Scene3d<S> | null = null;
  const flat = () => {
    scene?.dispose();
    scene = null;
    box?.remove();
    box = null;
    if (!gone) stage.start();
  };
  let box: HTMLDivElement | null = null;
  const want3d = !!paint.scene && !!o.load3d && getLook().view === '3d';
  if (want3d) {
    box = document.createElement('div');
    box.className = 'gb-3d';
    const wait = document.createElement('div');
    wait.className = 'gb-load';
    wait.textContent = 'Loading the 3D scene…';
    stage.el.prepend(box);
    stage.el.append(wait);
    o.load3d!()
      .then(async (m) => {
        // The world is built from the position, so wait for the first one.
        while (!live && !gone) await new Promise((r) => setTimeout(r, 30));
        if (gone) return;
        scene = m.openScene<S>(paint.scene!, box!, live!, {
          look: getLook(),
          frame: () => stage.frame(performance.now()),
          onLost: () => {
            flat();
          },
        });
        stage.fit();
        box!.classList.add('on');
      })
      .catch(() => {
        if (gone) return;
        flat();
      })
      .finally(() => wait.remove());
  }
  stage.el.append(sound.button());
  const go = (m: NonNullable<Painter<S>['moves']>[number]) => {
    if (!o.locked() && live && !live.over) o.act(m.act(live));
  };
  if (paint.pad.length || paint.moves || paint.tools) {
    const pad = document.createElement('div');
    pad.className = 'gb-pad';
    const sides = { left: document.createElement('div'), right: document.createElement('div') };
    for (const [label, name, bit, side, main] of paint.pad)
      sides[side].append(holdButton(label, name, (d) => press(name, bit, d), main ? 'main' : ''));
    if (paint.tools) {
      const tools = document.createElement('div');
      tools.className = 'gb-tools';
      sides.left.append(tools);
    }
    for (const m of paint.moves?.filter((x) => x.label) ?? [])
      sides.right.append(holdButton(m.label, m.name, (d) => d && go(m), m.main ? 'main' : ''));
    pad.append(sides.left, sides.right);
    el.append(pad);
  }
  if (shots) el.append(shots.pad);
  if (paint.touch || paint.point || shots) {
    const move = (e: PointerEvent) => {
      if (!e.buttons) return;
      at = stage.at(e);
      if (e.type === 'pointerdown') shots?.down(at);
      else shots?.move(at);
    };
    stage.el.addEventListener('pointerdown', (e) => {
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      try {
        // Keeps following when the finger slides off the picture.
        stage.el.setPointerCapture(e.pointerId);
      } catch {
        // the pointer is already gone
      }
      move(e);
    });
    stage.el.addEventListener('pointermove', move);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      stage.el.addEventListener(t, () => {
        shots?.up(t === 'pointercancel');
        at = null;
        finger = 0;
      });
  }
  if (paint.press) {
    // The whole picture is there to be touched: its buttons move up beside the score.
    el.classList.add('gb-top');
    stage.el.addEventListener('pointerdown', (e) => {
      if (e.target instanceof HTMLButtonElement || o.locked() || !live || live.over) return;
      const p = stage.at(e);
      const i = scene?.pick?.(p.x / W, p.y / H);
      const a = i === undefined ? paint.press!(p, live) : i === null ? null : paint.choose!(i);
      if (a) o.act(a);
    });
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
    pressed.clear();
    shots?.clear();
    at = null;
    finger = 0;
  };
  window.addEventListener('blur', blur);
  if (!want3d) stage.start();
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
      // The picture may already be a few steps past the checked copy: catch it up, so nothing
      // on screen ever jumps back.
      else if (live.tick > s.tick && !s.over)
        s = rules.apply(s, { tick: true, t: Math.max(s.lastT, live.tick * STEP_MS) }) as S;
      live = s;
    },
    key(key, down) {
      if (shots) return shots.key(key, down);
      const move = paint.moves?.find((m) => m.keys.includes(key.length === 1 ? key.toLowerCase() : key)); // prettier-ignore
      if (move) {
        if (down && !pressed.has(key)) go(move);
        if (down) pressed.add(key);
        else pressed.delete(key);
        return true;
      }
      const bit = paint.keys[key.length === 1 ? key.toLowerCase() : key];
      if (bit === undefined) return false;
      press(`key-${key.toLowerCase()}`, bit, down);
      return true;
    },
    dispose() {
      gone = true;
      window.removeEventListener('blur', blur);
      scene?.dispose();
      stage.stop();
      sound.close();
      el.remove();
    },
  };
}
