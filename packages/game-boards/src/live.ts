import {
  LIVE_BEAT_MS,
  LIVE_BTN,
  LIVE_HZ,
  LIVE_STEP_MS,
  DUELS,
  GRID,
  NO_PAD,
  PUCK,
  RING,
  liveBot,
  isDuel,
  gridOrder,
  gridSteer,
  liveCreate,
  liveDuel,
  liveWinners,
  liveStep,
  puckTurn,
  type BotsState,
  type Difficulty,
  type DuelId,
  type DuelState,
  type GridState,
  type LiveFx,
  type LiveGameId,
  type LiveInput,
  type LivePad,
  type LiveSim,
  type LiveSnap,
  type PuckState,
  type RoboState,
} from '@sampledge/contracts';
import { Sound, el, reduced, root } from './kit.js';
import { puckPaint, roboPaint, SEATS } from './live-paint.js';
import { botsPaint, gridPaint } from './live-paint-more.js';
import { DUEL_BOARDS } from './duel-boards.js';
import { getLook } from './look.js';

/**
 * A live game on the screen (docs/games-live.md): the picture that came last from the server,
 * played on to "now" with what this player has done since. So the own mallet or robot answers at
 * once, and the server's picture puts right whatever was guessed wrong, softly.
 */
export interface LiveBoardOptions {
  host: HTMLElement;
  game: LiveGameId;
  /** Which of them this player is. */
  seat: number;
  /** In seat order. */
  names: string[];
  /** What the player's hands do now, some thirty times a second. */
  send?(m: LiveInput & { n: number }): void;
  /** Against the computer, on this device only. */
  practice?: { level: Difficulty; over(won: boolean | null): void };
  /** The app's own sound switch. Without it the board shows its own button. */
  muted?(): boolean;
  /** Highest the picture may be, in px (a screen's height on the web). */
  maxHeight?: number;
}
export interface LiveBoardView {
  snap(s: LiveSnap): void;
  dispose(): void;
}

const SEND_MS = 33;
/** The guess goes no further than this ahead of the server. */
const AHEAD_MS = 350;
const NOTHING: LiveInput = { x: 0, y: 0, b: 0 };
const SOUNDS: Partial<Record<LiveFx[1], string>> = {
  hit: 'knock',
  wall: 'rail',
  goal: 'flag',
  punch: 'land',
  block: 'block',
  bolt: 'air',
  break: 'hurt',
  ko: 'stage',
  jump: 'jump',
  go: 'bell',
  boost: 'air',
  orb: 'coin',
  lap: 'bell',
  finish: 'stage',
  dash: 'air',
  fall: 'hurt',
  swish: 'swish',
  slash: 'slash',
  parry: 'clang',
  smash: 'smash',
  tag: 'gate',
  fire: 'fire',
  ice: 'ice',
  zap: 'zap',
  burn: 'burn',
  boom: 'boom',
  shot: 'shot',
  crate: 'crash',
  flap: 'flap',
  throw: 'throw',
  land: 'rail',
  ward: 'shield',
  roar: 'roar',
  catch: 'gem',
};
/** Told by the server only: a guess must not cheer. */
const SURE = new Set<LiveFx[1]>([
  'goal',
  'ko',
  'break',
  'fall',
  'lap',
  'finish',
  'orb',
  'slash',
  'smash',
  'catch',
  'boom',
]);

const CSS = `
.gb-live{align-items:center;gap:8px}
.gb-live-stage{position:relative;overflow:hidden;border-radius:18px;box-shadow:0 14px 34px rgba(15,23,42,.35);touch-action:none;background:#0f172a;max-width:100%}
.gb-live-stage canvas{display:block;width:100%;height:100%}
.gb-live-stage[data-game=puckclash]{cursor:none}
/* The cards lie at the bottom. */
.gb-live-stage[data-game=kingdomcards] .gb-sound{bottom:auto;top:8px;right:50%;transform:translateX(50%)}
.gb-live-bar{display:flex;align-items:center;gap:8px;width:100%;font-weight:500;font-size:14px;color:#0f172a;background:#fff;border-radius:14px;padding:7px 12px;box-shadow:0 2px 10px rgba(15,23,42,.12)}
.gb-live-bar .who{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:7px}
.gb-live-bar .who span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gb-live-bar .who.r{flex-direction:row-reverse}
.gb-live-bar i{flex:none;width:12px;height:12px;border-radius:50%}
.gb-live-bar b{font-size:22px;line-height:1;font-variant-numeric:tabular-nums}
.gb-live-bar .t{flex:none;font-variant-numeric:tabular-nums;font-size:13px;color:#fff;background:#0f172a;border-radius:9px;padding:5px 9px;min-width:48px;text-align:center}
.gb-live-bar .t.hot{background:#dc2626}
.gb-live-say{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;text-align:center;color:#fff;font-weight:500;pointer-events:none;padding:12px;text-shadow:0 2px 10px rgba(2,6,23,.85)}
.gb-live-say.up{justify-content:flex-start}
.gb-live-say.dim{background:rgba(2,6,23,.55)}
.gb-live-say>div{display:flex;flex-direction:column;align-items:center;gap:6px}
.gb-live-say:not(.dim)>div{background:rgba(2,6,23,.62);border-radius:18px;padding:12px 22px}
.gb-live-say strong{font-size:clamp(24px,8cqw,46px);line-height:1.1}
.gb-live-say span{font-size:14px;font-weight:500}
.gb-live-say button{pointer-events:auto;margin-top:6px}
.gb-live-stage{container-type:inline-size}
.gb-live-hint{font-size:12.5px;font-weight:500;color:#fff;background:rgba(15,23,42,.78);border-radius:999px;padding:5px 14px;text-align:center}
.gb-live-pad{display:none;width:100%;justify-content:space-between;gap:10px}
.gb-live-pad>div{display:grid;grid-template-columns:repeat(2,1fr);gap:9px}
.gb-live-pad button{min-width:62px;height:54px;border-radius:16px!important;font-size:14px!important;font-weight:500;background:#e2e8f0;color:#0f172a;box-shadow:0 4px 0 #94a3b8;touch-action:none;-webkit-user-select:none;user-select:none}
.gb-live-pad .go{height:104px;font-size:24px!important}
.gb-live-pad .txt{font-size:15px!important}
.gb-live-pad button.on{transform:translateY(3px);box-shadow:0 1px 0 #94a3b8}
.gb-live-pad .main{background:#4f46e5;color:#fff;box-shadow:0 4px 0 #312e81}
.gb-live-pad .hot{background:#ea580c;color:#fff;box-shadow:0 4px 0 #7c2d12}
.gb-live-pad .l1{background:#f43f5e;color:#fff;box-shadow:0 4px 0 #9f1239}
.gb-live-pad .l2{background:#22d3ee;box-shadow:0 4px 0 #0e7490}
.gb-live-pad .l3{background:#a3e635;box-shadow:0 4px 0 #4d7c0f}
.gb-live-pad .l4{background:#facc15;box-shadow:0 4px 0 #a16207}
.gb-live-list{display:grid;grid-template-columns:1fr auto;align-items:center;gap:6px 10px;width:100%;background:#fff;color:#0f172a;border-radius:14px;padding:7px 10px;box-shadow:0 2px 10px rgba(15,23,42,.12);font-weight:500;font-size:13px}
.gb-live-list ol{display:flex;flex-wrap:wrap;gap:5px;margin:0;padding:0;list-style:none;min-width:0}
.gb-live-list li{display:flex;align-items:center;gap:5px;max-width:150px;border-radius:999px;background:#eef2f7;padding:3px 9px 3px 5px}
.gb-live-list li.me{background:#0f172a;color:#fff}
.gb-live-list li.out{opacity:.5;text-decoration:line-through}
.gb-live-list li span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gb-live-list i{flex:none;width:12px;height:12px;border-radius:50%}
.gb-live-list b{font-variant-numeric:tabular-nums}
.gb-live-list .t{flex:none;font-variant-numeric:tabular-nums;color:#fff;background:#0f172a;border-radius:9px;padding:5px 9px;text-align:center}
.gb-live-list .t.hot{background:#dc2626}
.gb-live-stick{width:132px;height:132px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#f8fafc,#cbd5e1);box-shadow:inset 0 0 0 3px #94a3b8,0 4px 0 #94a3b8;position:relative;touch-action:none}
.gb-live-stick i{position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#a5b4fc,#4338ca);box-shadow:0 5px 12px rgba(15,23,42,.4)}
.gb-live-pad .big{width:132px;height:132px;border-radius:50%!important;font-size:20px!important}
/* The corner stays free for the chat button. */
.gb-live-pad.still{padding-right:54px}
.gb-live-pad.still>div:first-child{display:none}
.gb-live-pad.still>div{flex:1;grid-template-columns:1fr 1fr 1.7fr}
.gb-live-pad.still>div:has(button:nth-child(4)){grid-template-columns:repeat(4,1fr)}
.gb-live-pad.still button{height:84px;min-width:0}
.gb-live-pad .wide{grid-column:1/-1;min-width:124px}
.gb-live-pad>.three{grid-template-columns:repeat(3,1fr);gap:7px}
.gb-live-pad>.three button{min-width:0;width:100%;padding:0 3px;font-size:13px!important}
.gb-live-pad>.three{flex:0 1 176px;min-width:0}
.gb-live-pad:has(>.three)>div:first-child{flex:0 1 124px;min-width:0;gap:7px}
.gb-live-pad:has(>.three) .go{min-width:0;width:100%}
@media (max-width:480px){.gb-live-bar{gap:6px;padding-inline:8px;font-size:12.5px}.gb-live-bar b{font-size:20px}}
.gb-live-pad>div:has(.big),.gb-live-pad>div.gb-live-stick{display:block}
@media (pointer:coarse){.gb-live-pad{display:flex}.gb-live-keys{display:none}}
@media (max-width:480px){.gb-live-pad{display:flex}}
`;

/** Keys that are on their way to a chat box or a field are not for the game. */
const typing = (t: EventTarget | null, board: HTMLElement) =>
  t instanceof HTMLElement &&
  (t.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) ||
    t.closest('[role=dialog]')?.contains(board) === false);

/** What the board and its picture are called for those who can't see them. */
const NAMES: Record<LiveGameId, [string, string]> = {
  puckclash: ['Puck Clash table', 'The table, seen from above'],
  roboring: ['Robo Ring', 'The ring'],
  gridrivals: ['Grid Rivals race', 'The circuit, seen from above'],
  lastbot: ['Last Bot Standing', 'The platform, seen from above'],
  ...(Object.fromEntries(Object.entries(DUEL_BOARDS).map(([id, b]) => [id, b.name])) as Record<
    DuelId,
    [string, string]
  >),
};
const PAINT = {
  puckclash: puckPaint,
  roboring: roboPaint,
  gridrivals: gridPaint,
  lastbot: botsPaint,
  ...(Object.fromEntries(Object.entries(DUEL_BOARDS).map(([id, b]) => [id, b.paint])) as Record<
    DuelId,
    typeof puckPaint
  >),
};
const place = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || (n > 10 && n < 14) ? 0 : n % 10]}`; // prettier-ignore

export function mountLive(o: LiveBoardOptions): LiveBoardView {
  const { game, seat } = o;
  const puck = game === 'puckclash';
  const race = game === 'gridrivals';
  const bots = game === 'lastbot';
  const duel = liveDuel(game);
  /** One of games-duels.ts: its own buttons, everything else in common. */
  const rules = isDuel(game) ? DUELS[game] : null;
  const own = isDuel(game) ? DUEL_BOARDS[game] : null;
  const sticks = bots || !!own?.stick;
  const box = root(o.host, NAMES[game][0]);
  box.classList.add('gb-live');
  if (!document.getElementById('gb-live-css')) {
    const st = document.createElement('style');
    st.id = 'gb-live-css';
    st.textContent = CSS;
    document.head.append(st);
  }
  const sound = new Sound(o.muted);
  const calm = () => reduced() || getLook().calm;
  const paint = PAINT[game]({ seat, names: o.names, calm, narrow: o.host.clientWidth < 520 });

  // ---------------------------------------------------------------- what is on the page
  const bar = el('div', duel ? 'gb-live-bar' : 'gb-live-list');
  // Robo Ring: left is left. Puck Clash: you first.
  const left = puck ? seat : 0;
  const points = o.names.map(() => el('b'));
  const dot = (i: number) => {
    const d = el('i');
    d.style.background = SEATS[i % SEATS.length]!.body;
    return d;
  };
  const who = (i: number, right: boolean) => {
    const w = el('div', right ? 'who r' : 'who');
    w.append(dot(i), el('span', '', i === seat ? 'You' : o.names[i]), points[i]!);
    return w;
  };
  const clock = el('div', 't', '');
  if (puck) bar.style.maxWidth = '460px';
  const list = el('ol');
  const rows = o.names.map((n, i) => {
    const li = el('li', i === seat ? 'me' : '');
    if (!duel) li.append(dot(i), el('span', '', i === seat ? 'You' : n), points[i]!);
    return li;
  });
  if (duel) bar.append(who(left, false), clock, who(1 - left, true));
  else {
    list.append(...rows);
    bar.append(list, clock);
  }
  const stage = el('div', 'gb-live-stage');
  stage.dataset.game = game;
  stage.style.aspectRatio = String(paint.ratio);
  const tall = o.maxHeight ? `${o.maxHeight}px` : 'min(68dvh, 100dvh - 370px)';
  stage.style.width = `min(100%, calc(max(240px, ${tall}) * ${paint.ratio.toFixed(4)}))`;
  const canvas = el('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', NAMES[game][1]);
  const say = el('div', 'gb-live-say');
  say.setAttribute('aria-live', 'polite');
  stage.append(canvas, say, sound.button());
  box.append(bar, stage);
  const c = canvas.getContext('2d')!;

  // ---------------------------------------------------------------- the player's hands
  const held = new Set<string>();
  let touch = { x: 0, y: 0, b: 0 };
  let hand = { x: PUCK.w / 2, y: PUCK.h - 25 };
  let fresh = 0;
  const KEYS: Record<string, string> = {
    arrowleft: 'l', a: 'l', arrowright: 'r', d: 'r', arrowup: 'u', w: 'u', arrowdown: 'd', s: 'd',
    j: 'punch', ' ': 'punch', x: 'punch', k: 'bolt', c: 'bolt', l: 'd',
  }; // prettier-ignore
  // The race and the bots have one button; up is for speed, not to jump.
  const buttons = () => {
    if (own) return own.keys.reduce((b, [k, bit]) => (held.has(k) ? b | bit : b), touch.b);
    return oldButtons();
  };
  const oldButtons = () =>
    touch.b |
    (held.has('u') && !bots ? (race ? LIVE_BTN.punch : LIVE_BTN.jump) : 0) |
    (held.has('d') && !bots ? LIVE_BTN.guard : 0) |
    (held.has('punch') ? LIVE_BTN.punch : 0) |
    (held.has('bolt') ? LIVE_BTN.bolt : 0);
  const now = (): LiveInput => {
    if (!puck) {
      const x = touch.x || Number(held.has('r')) - Number(held.has('l'));
      const y =
        sticks || own?.updown ? touch.y || Number(held.has('d')) - Number(held.has('u')) : 0;
      return { x, y, b: buttons() };
    }
    return { ...(seat ? puckTurn(hand) : hand), b: 0 };
  };
  const onKey = (e: KeyboardEvent) => {
    const typed = e.key.toLowerCase();
    const k = own?.map[typed] ?? KEYS[typed];
    if (!k) return;
    const down = e.type === 'keydown';
    if (down && (typing(e.target, box) || e.ctrlKey || e.metaKey || e.altKey)) return;
    // A focused button keeps its space bar.
    if (down && e.key === ' ' && e.target instanceof HTMLButtonElement) return;
    if (down) {
      e.preventDefault();
      held.add(k);
    } else held.delete(k);
    if (!puck) push();
  };
  const letGo = () => {
    held.clear();
    touch = { x: 0, y: 0, b: 0 };
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', letGo);
  if (puck) {
    const follow = (e: PointerEvent) => {
      if (e.type === 'pointerdown') stage.setPointerCapture(e.pointerId);
      const r = canvas.getBoundingClientRect();
      const p = paint.at((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      // A finger covers what it touches: the mallet goes ahead of it.
      hand = { x: p.x, y: p.y - (e.pointerType === 'touch' ? 9 : 0) };
      keep();
      e.preventDefault();
    };
    stage.addEventListener('pointerdown', follow);
    stage.addEventListener('pointermove', follow);
    box.append(
      el('div', 'gb-live-hint gb-live-keys', 'Move the mouse, or use the arrow keys or W A S D'),
    );
  } else {
    const pad = el('div', 'gb-live-pad');
    const key = (text: string, label: string, cls: string, on: (down: boolean) => void) => {
      const b = el('button', cls, text);
      b.setAttribute('aria-label', label);
      const set = (down: boolean) => (e: Event) => {
        e.preventDefault();
        b.classList.toggle('on', down);
        on(down);
        push();
      };
      b.addEventListener('pointerdown', (e) => {
        // Sliding off the button lets it go, as on a real one.
        set(true)(e);
      });
      for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, set(false));
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      return b;
    }; // prettier-ignore
    const btn = (bit: number) => (down: boolean) => {
      touch.b = down ? touch.b | bit : touch.b & ~bit;
    };
    const go = (x: number) => (down: boolean) => {
      if (down) touch.x = x;
      else if (touch.x === x) touch.x = 0;
    };
    const move = el('div');
    const acts = el('div');
    if (sticks) {
      const knob = el('i');
      move.className = 'gb-live-stick';
      move.setAttribute('role', 'application');
      move.setAttribute('aria-label', 'Stick: drag to move');
      move.append(knob);
      const drag = (e: PointerEvent) => {
        e.preventDefault();
        const end = e.type !== 'pointerdown' && e.type !== 'pointermove';
        if (e.type === 'pointerdown') move.setPointerCapture(e.pointerId);
        else if (!end && !move.hasPointerCapture(e.pointerId)) return;
        const r = move.getBoundingClientRect();
        const dx = end ? 0 : (e.clientX - r.left) / r.width - 0.5;
        const dy = end ? 0 : (e.clientY - r.top) / r.height - 0.5;
        const m = Math.max(0.3, Math.hypot(dx, dy));
        touch.x = dx / m;
        touch.y = dy / m;
        knob.style.transform = `translate(${touch.x * 34}px, ${touch.y * 34}px)`;
      };
      for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const)
        move.addEventListener(t, drag);
      if (!own) acts.append(key('Dash', 'Dash', 'main big', btn(LIVE_BTN.punch)));
    } else {
      const rise = (y: number) => (down: boolean) => {
        if (down) touch.y = y;
        else if (touch.y === y) touch.y = 0;
      };
      if (own?.updown) move.append(key('▲', 'Up', 'go', rise(-1)), key('▼', 'Down', 'go', rise(1)));
      else if (!own?.still)
        move.append(key('◀', 'Left', 'go', go(-1)), key('▶', 'Right', 'go', go(1)));
      if (own) {
        // Below, the same for all duels.
      } else if (race)
        acts.append(
          key('Brake', 'Brake', 'go txt', btn(LIVE_BTN.guard)),
          key('Boost', 'Boost', 'go txt main', btn(LIVE_BTN.punch)),
        );
      else
        acts.append(
          key('Jump', 'Jump', '', btn(LIVE_BTN.jump)),
          key('Bolt', 'Throw a bolt', 'hot', btn(LIVE_BTN.bolt)),
          key('Block', 'Block', '', btn(LIVE_BTN.guard)),
          key('Punch', 'Punch', 'main', btn(LIVE_BTN.punch)),
        );
    }
    if (own) {
      if (own.buttons.length > 4) acts.className = 'three';
      for (const [text, label, cls, bit] of own.buttons)
        acts.append(key(text, label, cls, btn(bit)));
    }
    if (own?.still) pad.classList.add('still');
    pad.append(move, acts);
    const hint = own
      ? own.hint
      : race
        ? '← → steer · Space or ↑ boost · ↓ brake'
        : bots
          ? 'Arrow keys or W A S D move · Space dash'
          : '← → move · ↑ jump · J punch · K bolt · L or ↓ block';
    box.append(pad, el('div', 'gb-live-hint gb-live-keys', hint));
  }
  const keep = () => {
    hand.x = Math.min(PUCK.w - PUCK.mallet, Math.max(PUCK.mallet, hand.x));
    hand.y = Math.min(PUCK.h - PUCK.mallet, Math.max(PUCK.h / 2 + PUCK.mallet, hand.y));
  };

  // ---------------------------------------------------------------- to the server
  const sent: { n: number; at: number; p: LiveInput }[] = [];
  // Counts on after the board is opened again, so an old answer isn't taken for a new one.
  let n = Math.floor(Date.now() / 50) % 1_000_000_000;
  let sentAt = -1e9;
  const push = (beat = false) => {
    if (!o.send) return;
    const t = performance.now();
    const p = now();
    const last = sent.at(-1)?.p;
    const same = last && last.x === p.x && last.y === p.y && last.b === p.b;
    const pressed = !!last && last.b !== p.b;
    if (same && t - sentAt < LIVE_BEAT_MS) return;
    if (!pressed && beat && t - sentAt < SEND_MS - 4) return;
    n += 1;
    sentAt = t;
    sent.push({ n, at: t, p });
    if (sent.length > 90) sent.shift();
    o.send({ n, x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, b: p.b });
  };
  const beat = o.send ? setInterval(() => push(true), SEND_MS) : 0;

  // ---------------------------------------------------------------- from the server
  let base: LiveSnap | null = null;
  let baseAt = 0;
  let trip = 60;
  let heard = 0;
  let sure = -1;
  let last = -1;

  // Against the computer the game runs here.
  const fresh0 = () =>
    liveCreate(game, { seats: o.names.length, track: Math.floor(Math.random() * 2520) });
  let sim: LiveSim | null = o.practice ? fresh0() : null;
  let foes: LiveInput[] = o.names.map(() => NOTHING);
  let mine = 0;
  let carry = 0;
  let told = false;

  const padOf = (s: LiveSim, i: number): LivePad => {
    // The other one goes on doing what they do.
    if (puck) {
      const m = (s as PuckState).m[i]!;
      return { x: m.x + m.vx / LIVE_HZ, y: m.y + m.vy / LIVE_HZ, b: 0, hit: 0 };
    }
    if (rules) return { ...rules.pad(s as DuelState, i), hit: 0 };
    if (race) {
      const q = (s as GridState).c[i]!;
      return { ...NO_PAD, x: q.v > 10 ? gridSteer(s as GridState, q, 8) : 0 };
    }
    if (bots) {
      const q = (s as BotsState).b[i]!;
      return { ...NO_PAD, x: q.vx / 111, y: q.vy / 111 };
    }
    const r = (s as RoboState).r[i]!;
    const x = r.act === 'idle' ? Math.max(-1, Math.min(1, r.vx / 78)) : 0;
    return { x, y: 0, b: r.guard ? LIVE_BTN.guard : 0, hit: 0 };
  };
  const guess = (t: number): LiveSim | null => {
    if (!base) return null;
    const s = structuredClone(base.s);
    if (base.wait || s.phase === 'over') return s;
    const ahead = Math.min(AHEAD_MS, t - baseAt + trip);
    const steps = Math.round(ahead / LIVE_STEP_MS);
    let k = sent.findIndex((x) => x.n >= base!.n[seat]!);
    let was = k < 0 ? 0 : sent[k]!.p.b;
    for (let i = steps; i > 0; i--) {
      const at = t - (i - 1) * LIVE_STEP_MS;
      while (k >= 0 && k + 1 < sent.length && sent[k + 1]!.at <= at) k += 1;
      const p = k < 0 ? now() : sent[k]!.p;
      const pads: LivePad[] = [];
      pads[seat] = { ...p, hit: p.b & ~was };
      if (!duel) o.names.forEach((_, q) => q !== seat && (pads[q] = padOf(s, q)));
      else pads[1 - seat] = i > steps - 8 ? padOf(s, 1 - seat) : { ...padOf(s, 1 - seat), x: puck ? (s as PuckState).m[1 - seat]!.x : 0, ...(puck ? { y: (s as PuckState).m[1 - seat]!.y } : {}) }; // prettier-ignore
      was = p.b;
      liveStep(game, s, pads);
    }
    return s;
  };

  // What was guessed wrong goes away over a few pictures instead of jumping.
  const spots = (s: LiveSim): { x: number; y: number }[] =>
    rules
      ? rules.spots(s as DuelState)
      : race
        ? (s as GridState).c
        : bots
          ? (s as BotsState).b
          : puck
            ? [(s as PuckState).puck, ...(s as PuckState).m]
            : (s as RoboState).r;
  let shown: { x: number; y: number }[] | null = null;
  let off: { x: number; y: number }[] = [];
  let shownPhase = '';
  let renew = false;

  const happen = (f: LiveFx, quiet: boolean) => {
    paint.fx(f);
    if (quiet) return;
    // Beat Stage: whoever hits a note plays it.
    if (f[1] === 'note') sound.tone(f[2], Math.floor(f[3] / 100) === seat ? 0.09 : 0.02, 0.38);
    const name = SOUNDS[f[1]];
    if (name) sound.play(name);
  };

  // ---------------------------------------------------------------- the picture
  let raf = 0;
  let before = 0;
  const size = () => {
    const k = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(stage.clientWidth * k);
    const h = Math.round(stage.clientHeight * k);
    if (w && h && (canvas.width !== w || canvas.height !== h)) {
      canvas.width = w;
      canvas.height = h;
    }
  };
  const seen = new ResizeObserver(size);
  seen.observe(stage);

  /** The step in which this player came home. */
  let homeAt: number | null = null;
  let saying = '';
  const tell = (big: string, small = '', dim = false, button?: [string, () => void]) => {
    const key = `${big}|${small}|${dim}|${button?.[0] ?? ''}`;
    if (key === saying) return;
    saying = key;
    say.className = `gb-live-say${dim ? ' dim' : big ? '' : ' up'}`;
    say.replaceChildren();
    if (!big && !small) return;
    const card = el('div');
    say.append(card);
    if (big) card.append(el('strong', '', big));
    if (small) card.append(el('span', '', small));
    if (button) {
      const b = el('button', 'gb-chip main', button[0]);
      b.onclick = button[1];
      card.append(b);
    }
  };
  const name = (i: number) => (i === seat ? 'You' : o.names[i]!);
  const words = (s: LiveSim, t: number) => {
    if (o.send && t - heard > 1_800)
      return tell('', base ? 'The connection is slow. Trying again…' : 'Connecting…', true);
    if (base?.wait) {
      const secs = Math.ceil(base.wait.ms / 1000);
      return base.wait.seat === seat
        ? tell('', 'Connecting…', true)
        : tell('', `Waiting for ${o.names[base.wait.seat]}… ${secs} s`, true);
    }
    if (s.phase === 'over') {
      const button: [string, () => void] | undefined = o.practice ? ['Play again', again] : undefined;
      if (!duel) {
        const top = liveWinners(s);
        const big = top.includes(seat)
          ? top.length > 1
            ? 'You share the win! 🏆'
            : 'You win! 🏆'
          : top.length
            ? `${top.map(name).join(' and ')} ${top.length > 1 ? 'win' : 'wins'}`
            : 'A draw!';
        const small = race
          ? gridOrder(s as GridState).map((i, k) => `${k + 1}. ${name(i)}`).join('  ·  ')
          : s.score.map((n, i) => `${name(i)} ${n}`).join('  ·  ');
        return tell(big, small, true, button);
      }
      const text = s.won === null ? 'A draw!' : s.won === seat ? 'You win! 🏆' : `${name(s.won)} wins`;
      return tell(
        text,
        `${s.score[seat]} : ${s.score[1 - seat]}`,
        true,
        button,
      );
    } // prettier-ignore
    if (s.phase === 'ready')
      return tell(
        puck || race || own?.single ? 'Get ready' : `Round ${(s as RoboState | BotsState).round}`,
        s.wait < 40 ? 'Go!' : '',
      );
    if (race) {
      const g = s as GridState;
      const me = g.c[seat]!;
      if (me.place && s.t - (homeAt ??= s.t) < 150)
        return tell(
          `${place(me.place)} place!`,
          me.place === 1 ? 'Nobody was faster' : 'Well driven',
        );
      if (g.rest !== null && !me.place)
        return tell('', `The first car is home: ${Math.ceil(g.rest / LIVE_HZ)} s left`);
      return tell('');
    }
    if (bots && s.phase === 'point') {
      const l = (s as BotsState).last;
      return tell(l === seat ? 'Last one standing!' : 'Round over', l === null ? 'Nobody takes the round' : l === seat ? 'The round is yours' : `${name(l)} takes the round`); // prettier-ignore
    }
    if (bots) {
      const me = (s as BotsState).b[seat]!;
      return tell('', !me.on && me.fell < 150 ? 'You are out until the next round' : '');
    }
    if (own && s.phase === 'point') {
      const l = (s as DuelState).last;
      if (own.single)
        return tell(l === null ? 'Time!' : l === seat ? 'You win! 🏆' : `${name(l)} wins`);
      return tell(s.left <= 0 ? 'Time!' : 'K.O.!', l === null ? 'Nobody takes the round' : l === seat ? 'The round is yours' : `${name(l)} takes the round`); // prettier-ignore
    }
    if (own) return tell(own.say?.(s as DuelState, seat) ?? '');
    if (s.phase === 'point') {
      if (puck) {
        const f = s.fx.findLast((x) => x[1] === 'goal');
        const by = f ? (f[3] < PUCK.h / 2 ? 0 : 1) : seat;
        return tell('Goal!', by === seat ? 'You scored' : `${name(by)} scored`);
      }
      const l = (s as RoboState).last;
      const ko = (s as RoboState).r.some((r) => r.hp <= 0);
      return tell(ko ? 'K.O.!' : 'Time!', l === null ? 'Nobody takes the round' : l === seat ? 'The round is yours' : `${name(l)} takes the round`); // prettier-ignore
    }
    if (puck && (s as PuckState).gold && s.left > LIVE_HZ * 28) return tell('Next goal wins!');
    tell('');
  };
  const put = (e: HTMLElement, text: string) => {
    if (e.textContent !== text) e.textContent = text;
  };
  const facts = (s: LiveSim) => {
    if (race) {
      const g = s as GridState;
      const order = gridOrder(g);
      order.forEach((i, k) => {
        put(points[i]!, g.c[i]!.place ? place(g.c[i]!.place) : `${k + 1}`);
        rows[i]!.style.order = String(k);
      });
      const lap = Math.min(GRID.laps, Math.max(1, g.c[seat]!.lap + 1));
      put(clock, g.c[seat]!.place ? 'Finished' : `Lap ${lap} of ${GRID.laps}`);
      g.c.forEach((q, i) => rows[i]!.classList.toggle('out', q.out));
      return;
    }
    points.forEach((p, i) => put(p, String(s.score[i])));
    if (bots) (s as BotsState).b.forEach((q, i) => rows[i]!.classList.toggle('out', q.out));
    const left = Math.max(0, Math.ceil(s.left / LIVE_HZ));
    const text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    put(clock, text);
    clock.classList.toggle('hot', left <= 10 && s.phase !== 'over');
  };

  const again = () => {
    sim = fresh0();
    foes = o.names.map(() => NOTHING);
    homeAt = null;
    carry = 0;
    last = -1;
    sure = -1;
    told = false;
    shown = null;
  };
  const practice = (dt: number) => {
    const s = sim!;
    carry = Math.min(carry + dt, 200);
    while (carry >= LIVE_STEP_MS) {
      carry -= LIVE_STEP_MS;
      const p = now();
      const pads: LivePad[] = [];
      foes = foes.map((was, i) => {
        if (i === seat) return was;
        const next = liveBot(game, s, i, o.practice!.level, was);
        pads[i] = { ...next, hit: next.b & ~was.b };
        return next;
      });
      pads[seat] = { ...p, hit: p.b & ~mine };
      mine = p.b;
      liveStep(game, s, pads);
    }
    if (s.phase === 'over' && !told) {
      told = true;
      const top = liveWinners(s);
      o.practice!.over(top.length ? top.includes(seat) : null);
    }
    return s;
  };

  const idle = liveCreate(game, { seats: o.names.length });
  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(100, t - (before || t));
    before = t;
    // Arrow keys push the mallet along.
    if (puck) {
      const kx = Number(held.has('r')) - Number(held.has('l'));
      const ky = Number(held.has('d')) - Number(held.has('u'));
      if (kx || ky) {
        fresh = Math.min(1, fresh + dt / 160);
        const v = ((110 + 130 * fresh) * dt) / 1000 / Math.hypot(kx, ky);
        hand = { x: hand.x + kx * v, y: hand.y + ky * v };
        keep();
      } else fresh = 0;
    }
    const s = sim ? practice(dt) : guess(t);
    if (s && own?.play) own.play(s as DuelState, sound);
    words(s ?? idle, t);
    if (!s) return;
    const place = spots(s);
    if (shown && base && !sim) {
      if (shownPhase !== s.phase || shown.length !== place.length) off = [];
      else if (renew)
        off = place.map((p, i) => {
          const d = { x: shown![i]!.x - p.x, y: shown![i]!.y - p.y };
          return Math.hypot(d.x, d.y) > (puck || bots ? 30 : race ? 50 : RING.w / 5)
            ? { x: 0, y: 0 }
            : d;
        });
      const fade = Math.exp(-dt / 65);
      place.forEach((p, i) => {
        const d = off[i];
        if (!d) return;
        d.x *= fade;
        d.y *= fade;
        p.x += d.x;
        p.y += d.y;
      });
      renew = false;
    }
    shown = place.map((p) => ({ x: p.x, y: p.y }));
    shownPhase = s.phase;
    // Sounds and sparks, each once.
    if (last < 0) last = sure = s.fn;
    const known = base && !sim ? base.s : s;
    for (const f of known.fx) if (f[0] > sure && SURE.has(f[1])) happen(f, false);
    sure = Math.max(sure, known.fn);
    for (const f of s.fx) if (f[0] > last && !SURE.has(f[1])) happen(f, false);
    last = Math.max(last, s.fn);
    facts(s);
    if (document.hidden || !canvas.width) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    paint.draw(c, canvas.width, canvas.height, s, dt, t);
  };
  raf = requestAnimationFrame(frame);

  return {
    snap(m) {
      const t = performance.now();
      heard = t;
      // An older picture that took a detour.
      if (base && m.s.t < base.s.t && m.s.fn <= base.s.fn && m.s.phase !== 'over' && base.s.t - m.s.t < 60) return; // prettier-ignore
      const used = sent.find((x) => x.n === m.n[seat]!);
      // Never less than one step; a hiccup counts only a little.
      if (used && !m.wait)
        trip += (Math.min(500, Math.max(LIVE_STEP_MS, t - used.at)) - trip) * 0.12;
      base = m;
      baseAt = t;
      renew = true;
      // The server's count starts again when another process takes over.
      if (m.s.fn < last - 12) last = sure = m.s.fn;
    },
    dispose() {
      cancelAnimationFrame(raf);
      if (beat) clearInterval(beat);
      seen.disconnect();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', letGo);
      sound.close();
      o.host.replaceChildren();
    },
  };
}
