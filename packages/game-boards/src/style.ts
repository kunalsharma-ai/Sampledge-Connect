import {
  CANVAS_RULES,
  SN,
  SN_BEARDS,
  SN_CUTS,
  SN_DONE_PCT,
  SN_FINISH,
  SR_TOOLS,
  STEP_MS,
  ST_PART_LABELS,
  ST_PEEKS,
  ST_ROUNDS,
  avatarDataUrl,
  snClient,
  snLeft,
  srDay,
  stOpen,
  stRound,
  tickSecs,
  type AvatarSpec,
  type GameRun,
  type SalonRushState,
  type SnClient,
  type SnipState,
  type StyleMatchState,
} from '@sampledge/contracts';
import { getLook, type BoardLook } from './look.js';
import type { Showroom, SnipPicture, SnipShot } from './three/index.js';
import {
  H,
  Sound,
  Sparks,
  Stage,
  W,
  disc,
  el,
  oval,
  root,
  rr,
  sky,
  text,
  type BoardOptions,
  type BoardView,
  type Ctx,
} from './kit.js';

/**
 * The clock and sounds for the boards made of buttons and pictures: `show` is called when the
 * position changes and ten times a second for the timers.
 */
function live<S extends GameRun>(
  id: string,
  o: BoardOptions,
  sound: Sound,
  show: (s: S, changed: boolean) => void,
  fx?: (kind: string, x: number, y: number, s: S) => void,
) {
  const rules = CANVAS_RULES[id]!;
  let s: S | null = null;
  let over = false;
  const heard = new Set<string>();
  const run = () => {
    if (!s) return;
    const t = o.now();
    let changed = false;
    if (!o.locked() && !s.over && Math.floor(t / STEP_MS) > s.tick) {
      const before = JSON.stringify({ ...s, tick: 0, lastT: 0 });
      s = rules.apply(s, { tick: true, t: Math.max(t, s.lastT) }) as S;
      changed = JSON.stringify({ ...s, tick: 0, lastT: 0 }) !== before;
    }
    events(s);
    show(s, changed);
    if (s.over && !over && !o.locked()) {
      over = true;
      o.ended();
    }
  };
  const events = (at: S) => {
    for (const e of at.ev) {
      const key = `${e.at}.${e.k}.${e.x}.${e.y}`;
      if (heard.has(key)) continue;
      heard.add(key);
      sound.play(e.k);
      fx?.(e.k, e.x, e.y, at);
    }
  };
  const timer = setInterval(run, 100);
  return {
    get state() {
      return s;
    },
    set(next: S) {
      if (!s) {
        // Carrying on: straight to where the run was, without replaying its sounds.
        if (!next.over) next = rules.apply(next, { tick: true, t: Math.max(o.now(), next.lastT) }) as S; // prettier-ignore
        for (const e of next.ev) heard.add(`${e.at}.${e.k}.${e.x}.${e.y}`);
      }
      s = next;
      events(next);
      show(next, true);
    },
    stop: () => clearInterval(timer),
  };
}
/** The 3D picture of one of these boards in `place`, if it is wanted and works here. */
function into3d<T extends { dispose(): void }>(
  o: BoardOptions,
  place: HTMLElement,
  open: (m: Three, box: HTMLElement, x: { look: BoardLook; onLost(): void }) => T,
  /** It opened, or it didn't (or stopped): the flat picture does the work. */
  change: (view: T | null) => void,
) {
  let view: T | null = null;
  let gone = false;
  const wanted = getLook().view === '3d' && !!o.load3d;
  const box = el('div', 'gb-3d');
  const stop = () => {
    view?.dispose();
    view = null;
    box.remove();
  };
  if (wanted) {
    const wait = el('div', 'gb-load', 'Loading the 3D scene…');
    place.prepend(box);
    place.append(wait);
    o.load3d!()
      .then((m) => {
        if (gone) return;
        view = open(m, box, {
          look: getLook(),
          onLost: () => {
            stop();
            if (!gone) change(null);
          },
        });
        box.classList.add('on');
        change(view);
      })
      .catch(() => {
        stop();
        if (!gone) change(null);
      })
      .finally(() => wait.remove());
  }
  return {
    wanted,
    get view() {
      return view;
    },
    dispose() {
      gone = true;
      stop();
    },
  };
}
type Three = typeof import('./three/index.js');
const CSS = `
.gb-room{position:relative}
.gb-room>.gb-3d{border-radius:20px;overflow:hidden}
.gs-on{aspect-ratio:16/9;border-radius:20px;overflow:hidden;background:#1e1147;box-shadow:0 10px 30px rgba(15,23,42,.25)}
.gs-on .gs-scene{position:absolute;inset:0;gap:0}
.gs-on .gs-card{background:none;box-shadow:none;border-radius:0;padding:14px 8px;color:#fff;text-shadow:0 1px 6px rgba(0,0,0,.7);font-size:16px}
.gs-on .gs-card img,.gs-on .gs-shut{opacity:0}
.sr-room.sr-on{aspect-ratio:8/5;padding:0;background:#fbd3e6}
.sr-on .sr-wait{position:absolute;left:14px;top:8px;z-index:1;pointer-events:none}
.sr-on .sr-wait .w{opacity:0;width:30px}
.sr-on .sr-chairs{position:absolute;inset:0;gap:0;margin:0}
.sr-on .sr-chair{background:none!important;border-radius:0!important;box-shadow:none!important;min-height:0;transform:none!important;justify-content:flex-end;padding:0 6px 12px!important}
.sr-on .sr-chair img,.sr-on .sr-chair .seat,.sr-on .sr-work{display:none}
.sr-on .sr-chair .gs-bar{position:absolute;left:12%;right:12%;top:27%;width:auto!important;box-shadow:0 1px 5px rgba(15,23,42,.35)}
.sr-on .sr-need{background:rgba(255,255,255,.86);border-radius:16px;padding:0 10px;box-shadow:0 3px 10px rgba(15,23,42,.22)}
.sr-on .sr-chair:focus-visible{outline:3px solid #db2777;outline-offset:-6px;border-radius:22px!important}
.gs-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;color:#0f172a}
.gs-pill{background:#0f172a;color:#fff;border-radius:999px;padding:6px 14px;font-weight:800;font-size:15px;font-variant-numeric:tabular-nums}
.gs-bar{flex:1;min-width:120px;height:10px;border-radius:9px;background:#e2e8f0;overflow:hidden}
.gs-bar>i{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,#22c55e,#84cc16);transition:width .1s linear}
.gs-bar.low>i{background:linear-gradient(90deg,#f43f5e,#fb923c)}
.gs-scene{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.gs-card{position:relative;border-radius:22px;padding:12px;background:linear-gradient(160deg,#fdf2f8,#ede9fe);box-shadow:0 8px 22px rgba(15,23,42,.14);text-align:center;font-weight:800;color:#4c1d95}
.gs-card img{display:block;width:100%;max-width:250px;aspect-ratio:1;margin:6px auto 0;border-radius:18px}
.gs-shut{display:grid;place-items:center;width:100%;max-width:250px;aspect-ratio:1;margin:6px auto 0;border-radius:18px;background:repeating-linear-gradient(45deg,#7c3aed 0 14px,#6d28d9 14px 28px);color:#fff;font-size:44px}
.gs-parts{display:grid;gap:8px}
.gs-part{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.gs-part b{width:68px;font-size:13px;color:#475569}
.gs-swatch{width:34px;height:34px;border-radius:11px;box-shadow:inset 0 0 0 1px rgba(15,23,42,.2)}
.gs-opt{width:62px;height:62px;padding:2px!important;border-radius:14px!important;background:#fff;border:3px solid #e2e8f0!important;overflow:hidden;display:grid;place-items:center;transition:transform .12s,border-color .12s}
.gs-opt:hover{transform:translateY(-2px)}
.gs-opt.on{border-color:#7c3aed!important;background:#f5f3ff}
.gs-opt.right{border-color:#16a34a!important;background:#dcfce7}
.gs-opt.wrong{border-color:#e11d48!important;background:#ffe4e6}
.gs-opt img{width:100%;height:100%;border-radius:10px;display:block}
.gs-toast{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;z-index:4}
.gs-toast span{background:rgba(15,23,42,.86);color:#fff;border-radius:20px;padding:14px 26px;font-size:24px;font-weight:900}
.sr-room{position:relative;border-radius:20px;overflow:hidden;padding:14px 14px 18px;background:linear-gradient(#fce7f3 0 62%,#c4b5fd 62% 64%,#e9d5ff 64%);box-shadow:0 8px 24px rgba(15,23,42,.2)}
.sr-wait{display:flex;gap:6px;align-items:center;min-height:52px;font-weight:800;color:#831843;font-size:14px;padding-right:44px;overflow:hidden}
.sr-wait .w{position:relative;width:46px;height:46px;flex:none;border-radius:50%;overflow:hidden;border:3px solid #22c55e}
.sr-wait img{width:100%;height:100%}
.sr-chairs{display:grid;gap:12px;margin-top:8px}
.sr-chair{position:relative;border-radius:22px!important;background:rgba(255,255,255,.78)!important;padding:10px!important;text-align:center;min-height:230px;color:#0f172a;display:flex;flex-direction:column;align-items:center;gap:6px;transition:transform .12s,box-shadow .12s}
.sr-chair:hover{transform:translateY(-2px);box-shadow:0 8px 20px rgba(15,23,42,.18)}
.sr-chair img{width:min(100%,150px);aspect-ratio:1;border-radius:18px}
.sr-chair .seat{font-size:60px;opacity:.35;margin:auto}
.sr-need{display:flex;gap:5px;font-size:20px;align-items:center;justify-content:center;min-height:36px}
.sr-need span{opacity:.35;filter:grayscale(1);transition:.2s}
.sr-need .now{opacity:1;filter:none;font-size:30px;background:#fff;border-radius:12px;padding:0 6px;box-shadow:0 3px 10px rgba(15,23,42,.2)}
.sr-need .done{opacity:1;filter:none}
.sr-work{position:absolute;left:50%;top:32%;font-size:52px;pointer-events:none;animation:gb-work .35s ease-in-out infinite alternate}
@keyframes gb-work{from{transform:translate(-70%,-10%) rotate(-18deg)}to{transform:translate(-30%,10%) rotate(18deg)}}
.sr-tools{display:grid;grid-template-columns:repeat(auto-fit,minmax(74px,1fr));gap:8px}
.sr-tool{display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 4px!important;border-radius:16px!important;background:#fff;border:3px solid #e2e8f0!important;color:#0f172a;font-weight:800;font-size:12px!important}
.sr-tool i{font-style:normal;font-size:28px;line-height:1.1}
.sr-tool.on{border-color:#db2777!important;background:#fdf2f8;transform:translateY(-3px)}
@media (max-width:560px){.sr-room.sr-on{aspect-ratio:1}.gs-on{aspect-ratio:4/3}.gs-on .gs-card{font-size:13px}.gs-scene{gap:8px}.gs-card{padding:8px;font-size:12px}.gs-opt{width:48px;height:48px}.gs-part b{width:54px;font-size:11px}.sr-chair{min-height:180px;padding:6px!important}.sr-need{font-size:15px;gap:2px}.sr-need .now{font-size:22px;padding:0 3px}.gb-chip{padding:8px 11px}}
`;
function styles() {
  if (document.getElementById('gs-css')) return;
  const st = el('style');
  st.id = 'gs-css';
  st.textContent = CSS;
  document.head.append(st);
}
const plain = (a: AvatarSpec): AvatarSpec => ({ ...a, background: 'gradient', bg1: '#fdf2f8', bg2: '#ddd6fe' }); // prettier-ignore

// ---------------------------------------------------------------- Snip Studio

const CELL = 17;
const OX = 46;
const OY = 26;
const cx = (x: number) => OX + x * CELL + CELL / 2;
const cy = (y: number) => OY + y * CELL + CELL / 2;

/** A tuft of hair: a soft curl whose lean depends on where it grows. */
function tuft(c: Ctx, x: number, y: number, fill: string, k = 1) {
  const lean = (x - 12) * 0.05;
  c.save();
  c.translate(cx(x) * k, cy(y) * k);
  c.rotate(lean + ((x * 7 + y * 13) % 5) * 0.12);
  c.beginPath();
  c.ellipse(0, 0, 9.5 * k, 12.5 * k, 0, 0, 7);
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,.16)';
  c.lineWidth = 1.6 * k;
  c.beginPath();
  c.arc(-2 * k, 1 * k, 5.5 * k, -2.2, -0.4);
  c.stroke();
  c.restore();
}
function person(c: Ctx, skin: string, k: number, time: number, mood: 'calm' | 'happy') {
  const x = (OX + 12 * CELL) * k;
  const y = (OY + 13 * CELL) * k;
  // Cape and neck.
  c.fillStyle = '#7c3aed';
  c.beginPath();
  c.moveTo(x - 160 * k, 500 * k);
  c.quadraticCurveTo(x - 130 * k, 400 * k, x - 34 * k, 384 * k);
  c.lineTo(x + 34 * k, 384 * k);
  c.quadraticCurveTo(x + 130 * k, 400 * k, x + 160 * k, 500 * k);
  c.fill();
  rr(c, x - 30 * k, y + 74 * k, 60 * k, 64 * k, 18 * k, skin);
  oval(c, x - 93 * k, y + 4 * k, 13 * k, 20 * k, skin);
  oval(c, x + 93 * k, y + 4 * k, 13 * k, 20 * k, skin);
  oval(c, x, y, 94 * k, 110 * k, skin);
  oval(c, x - 48 * k, y + 32 * k, 17 * k, 10 * k, 'rgba(244,63,94,.22)');
  oval(c, x + 48 * k, y + 32 * k, 17 * k, 10 * k, 'rgba(244,63,94,.22)');
  const blink = Math.floor(time / 140) % 26 === 0;
  for (const s of [-1, 1]) {
    if (blink) rr(c, x + s * 34 * k - 9 * k, y - 2 * k, 18 * k, 3 * k, 2, '#1f2937');
    else {
      oval(c, x + s * 34 * k, y - 2 * k, 11 * k, 13 * k, '#fff');
      disc(c, x + s * 34 * k + Math.sin(time / 900) * 3 * k, y, 6.5 * k, '#1f2937');
      disc(c, x + s * 34 * k + 2 * k, y - 3 * k, 2 * k, '#fff');
    }
    rr(c, x + s * 34 * k - 14 * k, y - 26 * k, 28 * k, 5 * k, 3 * k, '#3b2a20');
  }
  oval(c, x, y + 22 * k, 9 * k, 7 * k, 'rgba(120,53,15,.25)');
  c.strokeStyle = '#9f1239';
  c.lineWidth = 4.5 * k;
  c.lineCap = 'round';
  c.beginPath();
  c.arc(x, y + (mood === 'happy' ? 40 : 46) * k, 22 * k, 0.35, Math.PI - 0.35);
  c.stroke();
}
export function snipStudioBoard(o: BoardOptions): BoardView<SnipState> {
  styles();
  const box = root(o.host, 'Snip Studio');
  const sound = new Sound(o.muted);
  const sparks = new Sparks();
  const falling: { x: number; y: number; vy: number; vx: number; a: number }[] = [];
  let hand = { x: 270, y: 120 };
  let down = false;
  let snipAt = 0;
  const row = el('div', 'gb-row');
  const g = live<SnipState>('snipstudio', o, sound, (s, changed) => changed && buttons(s), (k, x, y, s) => {
    if (k === 'rub') sparks.burst(cx(x), cy(y), ['#fff', '#bae6fd'], 10, 90);
    else if (k === 'slip') sparks.label(cx(x), cy(y), 'Oops!', '#e11d48');
    else if (k === 'client') sparks.label(270, 210, `${s.marks.at(-1)} / 100`, '#16a34a');
    else if (k === 'gem') sparks.burst(270, 200, ['#fde047', '#f472b6', '#a78bfa'], 26, 220);
    else if (k === 'time') sparks.label(270, 210, 'Out of time', '#e11d48');
  }); // prettier-ignore
  const client = (s: SnipState): SnClient => snClient(s.seed, s.difficulty, s.client);
  const stage = new Stage((c, dt, time) => {
    const s = g.state;
    const deep = !!three?.view;
    if (deep) c.clearRect(0, 0, W, H);
    else sky(c, ['#fdf2f8', '#ede9fe']);
    if (!s) return;
    const cl = client(s);
    // The salon: tiles, mirror and lights.
    const colour = s.dyed === null ? cl.colour : cl.dyes[s.dyed]!;
    if (!deep) {
      c.fillStyle = 'rgba(124,58,237,.07)';
      for (let x = 0; x < 14; x++) for (let y = 0; y < 9; y++) if ((x + y) % 2) c.fillRect(x * 60, y * 60, 60, 60); // prettier-ignore
      rr(c, 20, 8, 500, 486, 40, 'rgba(255,255,255,.75)');
      for (let q = 0; q < 6; q++) disc(c, 30, 40 + q * 84, 8, Math.floor(time / 500 + q) % 2 ? '#fde047' : '#fef9c3'); // prettier-ignore
      person(c, cl.skin, 1, time, s.stage === 'finish' ? 'happy' : 'calm');
      for (let i = 0; i < cl.hair.length; i++)
        if (cl.hair[i] && !s.cut.includes(i)) tuft(c, i % SN.w, Math.floor(i / SN.w), colour);
    }
    if (s.stage === 'cut') {
      // The outline on the picture: the edge between hair to keep and everything else.
      c.setLineDash([7, 6]);
      c.lineDashOffset = -time / 60;
      c.strokeStyle = '#fff';
      c.lineWidth = 3.5;
      c.beginPath();
      const keep = (x: number, y: number) => x >= 0 && y >= 0 && x < SN.w && y < SN.h && cl.hair[y * SN.w + x] === 2; // prettier-ignore
      const loose = (x: number, y: number) => x >= 0 && y >= 0 && x < SN.w && y < SN.h && cl.hair[y * SN.w + x] === 1; // prettier-ignore
      for (let y = 0; y < SN.h; y++)
        for (let x = 0; x < SN.w; x++) {
          if (!keep(x, y)) continue;
          const l = OX + x * CELL;
          const t = OY + y * CELL;
          const line = (x1: number, y1: number, x2: number, y2: number) => (c.moveTo(x1, y1), c.lineTo(x2, y2)); // prettier-ignore
          if (loose(x - 1, y)) line(l, t, l, t + CELL);
          if (loose(x + 1, y)) line(l + CELL, t, l + CELL, t + CELL);
          if (loose(x, y - 1)) line(l, t, l + CELL, t);
          if (loose(x, y + 1)) line(l, t + CELL, l + CELL, t + CELL);
        }
      c.stroke();
      c.strokeStyle = '#db2777';
      c.lineWidth = 1.6;
      c.stroke();
      c.setLineDash([]);
    }
    if (s.stage === 'wash' && !deep)
      cl.bubbles.forEach((b, i) => {
        if (s.rubbed.includes(i)) return;
        const r = 24 + Math.sin(time / 260 + i) * 2;
        disc(c, cx(b.x), cy(b.y), r, 'rgba(224,242,254,.92)');
        c.strokeStyle = '#7dd3fc';
        c.lineWidth = 2.5;
        c.stroke();
        disc(c, cx(b.x) - 8, cy(b.y) - 8, 5, '#fff');
      });
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i]!;
      f.vy += dt * 0.0012;
      f.y += f.vy * dt;
      f.x += f.vx * dt;
      f.a += dt * 0.006;
      if (f.y > H + 20) {
        falling.splice(i, 1);
        continue;
      }
      if (!deep) oval(c, f.x, f.y, 7, 11, colour, f.a);
    }
    // The picture the client brought.
    rr(c, 548, 14, 238, 344, 20, '#fff');
    c.strokeStyle = '#ddd6fe';
    c.lineWidth = 4;
    c.stroke();
    text(c, 'The picture', 667, 38, 18, '#6d28d9');
    c.save();
    c.beginPath();
    c.roundRect(560, 54, 214, 236, 14);
    c.clip();
    c.fillStyle = '#ede9fe';
    c.fillRect(560, 54, 214, 236);
    c.translate(541, 50);
    person(c, cl.skin, 0.47, time + 700, 'happy');
    cl.hair.forEach(
      (v, i) => v === 2 && tuft(c, i % SN.w, Math.floor(i / SN.w), cl.dyes[cl.dye]!, 0.47),
    );
    c.restore();
    text(c, SN_FINISH[cl.finish[cl.wants]!]!, 744, 80, 34);
    text(c, SN_CUTS.find((x) => x.id === cl.cut)!.title, 667, 310, 16, '#475569');
    text(c, SN_BEARDS.find((x) => x.id === cl.beard)!.title, 667, 334, 16, '#475569');
    // Progress and time.
    const gone = Math.round(((cl.extra - snLeft(s)) * 100) / cl.extra);
    rr(c, 548, 370, 238, 118, 20, 'rgba(255,255,255,.9)');
    text(c, `Client ${Math.min(SN.clients, s.client + 1)} of ${SN.clients}`, 566, 392, 17, '#0f172a', 'left'); // prettier-ignore
    text(c, `${s.pts}`, 768, 392, 20, '#7c3aed', 'right');
    const bar = (y: number, v: number, fill: string, label: string) => {
      rr(c, 566, y, 202, 12, 6, '#e2e8f0');
      if (v > 0) rr(c, 566, y, Math.max(12, 202 * v), 12, 6, fill);
      text(c, label, 566, y + 22, 12, '#64748b', 'left', 700);
    };
    const left = cl.ticks - (o.now() / STEP_MS - s.from);
    const share = Math.max(0, Math.min(1, left / cl.ticks));
    bar(410, share, share < 0.25 ? '#f43f5e' : '#38bdf8', `${tickSecs(left)} seconds left`);
    bar(446, s.stage === 'wash' ? s.rubbed.length / SN.bubbles : gone / 100, '#22c55e', s.stage === 'wash' ? `Washing: ${s.rubbed.length} of ${SN.bubbles}` : `Trimmed ${gone}%  ·  slips ${s.slips}`); // prettier-ignore
    if (deep) {
      if (s.stage === 'cut') {
        c.strokeStyle = 'rgba(219,39,119,.8)';
        c.lineWidth = 2;
        c.beginPath();
        c.arc(hand.x, hand.y, CELL * 1.2, 0, 7);
        c.stroke();
      }
    } else if (s.stage === 'wash') text(c, '🧽', hand.x, hand.y, 44);
    else if (s.stage === 'cut') {
      c.save();
      c.translate(hand.x, hand.y);
      c.strokeStyle = 'rgba(219,39,119,.7)';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 0, CELL * 1.2, 0, 7);
      c.stroke();
      c.rotate(-0.6 + (time - snipAt < 120 ? 0.25 : 0));
      text(c, '✂️', 16, 14, 40);
      c.restore();
    }
    sparks.draw(c, dt);
    if (s.over) {
      c.fillStyle = 'rgba(15,23,42,.5)';
      c.fillRect(0, 0, W, H);
      rr(c, W / 2 - 180, H / 2 - 42, 360, 84, 24, s.over === 'won' ? '#16a34a' : '#e11d48');
      text(c, s.over === 'won' ? '💈 Happy clients!' : '✂️ More practice!', W / 2, H / 2, 32);
    }
  });
  let three: { view: SnipPicture | null; wanted: boolean; dispose(): void } | null = null;
  /** What the 3D picture shows now. */
  const shot = (): SnipShot | null => {
    const s = g.state;
    if (!s) return null;
    const cl = client(s);
    const key = `${s.client}.${s.cut.length}`;
    if (key !== grown.key) grown = { key, hair: cl.hair.map((v, i) => !!v && !s.cut.includes(i)) };
    return {
      hair: grown.hair,
      cols: SN.w,
      colour: s.dyed === null ? cl.colour : cl.dyes[s.dyed]!,
      skin: cl.skin,
      happy: s.stage === 'finish',
      bubbles: s.stage === 'wash' ? cl.bubbles.filter((_, i) => !s.rubbed.includes(i)) : [],
      hand,
      tool: s.stage === 'wash' ? 'sponge' : s.stage === 'cut' ? 'scissors' : null,
      snip: performance.now() - snipAt < 120,
      falling,
    };
  };
  let grown: { key: string; hair: boolean[] } = { key: '', hair: [] };
  const work = (at: { x: number; y: number }) => {
    const s = g.state;
    if (!s || s.over || o.locked()) return;
    const cl = client(s);
    if (s.stage === 'wash') {
      const i = cl.bubbles.findIndex((b, k) => !s.rubbed.includes(k) && Math.hypot(cx(b.x) - at.x, cy(b.y) - at.y) < 30); // prettier-ignore
      if (i >= 0) o.act({ rub: i });
    } else if (s.stage === 'cut') {
      const mx = Math.floor((at.x - OX) / CELL);
      const my = Math.floor((at.y - OY) / CELL);
      const list: number[] = [];
      for (let y = my - 1; y <= my + 1; y++)
        for (let x = mx - 1; x <= mx + 1; x++) {
          const i = y * SN.w + x;
          if (x < 0 || y < 0 || x >= SN.w || y >= SN.h || !cl.hair[i] || s.cut.includes(i)) continue; // prettier-ignore
          if (Math.hypot(cx(x) - at.x, cy(y) - at.y) <= CELL * 1.2) list.push(i);
        }
      if (!list.length) return;
      snipAt = performance.now();
      for (const i of list) if (falling.length < 90) falling.push({ x: cx(i % SN.w), y: cy(Math.floor(i / SN.w)), vy: -0.05, vx: (Math.random() - 0.5) * 0.12, a: Math.random() * 3 }); // prettier-ignore
      o.act({ cut: list });
    }
  };
  stage.el.style.cursor = 'none';
  stage.el.addEventListener('pointerdown', (e) => {
    down = true;
    stage.el.setPointerCapture(e.pointerId);
    hand = stage.at(e);
    work(hand);
  });
  stage.el.addEventListener('pointermove', (e) => {
    const to = stage.at(e);
    if (down) {
      // Every tuft along the way, however fast the hand moves.
      const steps = Math.max(1, Math.ceil(Math.hypot(to.x - hand.x, to.y - hand.y) / 14));
      const from = hand;
      for (let k = 1; k <= steps; k++) work({ x: from.x + ((to.x - from.x) * k) / steps, y: from.y + ((to.y - from.y) * k) / steps }); // prettier-ignore
    }
    hand = to;
  });
  for (const t of ['pointerup', 'pointercancel'] as const)
    stage.el.addEventListener(t, () => (down = false));
  let drawn = '';
  function buttons(s: SnipState) {
    const cl = client(s);
    const ready = s.stage === 'cut' && cl.extra - snLeft(s) >= Math.ceil((cl.extra * SN_DONE_PCT) / 100); // prettier-ignore
    const key = `${s.client}.${s.stage}.${ready}.${s.over}`;
    if (key === drawn) return;
    drawn = key;
    const chip = (label: string, act: object, name = label, colour?: string) => {
      const b = el('button', 'gb-chip', colour ? '' : label);
      b.setAttribute('aria-label', name);
      if (colour) {
        const w = el('span', 'gs-swatch');
        w.style.cssText = `display:block;background:${colour}`;
        b.append(w);
      }
      b.onclick = () => !o.locked() && o.act(act);
      return b;
    };
    const hint = el('div', 'gb-row');
    hint.style.cssText = 'font-weight:700;align-items:center;width:100%';
    if (s.over) row.replaceChildren();
    else if (s.stage === 'wash')
      row.replaceChildren(Object.assign(hint, { textContent: '🫧 Rub away all the bubbles' })); // prettier-ignore
    else if (s.stage === 'cut') {
      const next = chip('Next: colour ▶', { next: true });
      next.classList.add('main');
      next.disabled = !ready;
      row.replaceChildren(next);
      if (!ready) row.prepend(Object.assign(hint, { textContent: '✂️ Drag over the hair outside the dotted line' })); // prettier-ignore
    } else if (s.stage === 'dye')
      row.replaceChildren(
        Object.assign(hint, { textContent: '🎨 Which colour is on the picture?' }),
        ...cl.dyes.map((d, i) => chip('', { dye: i }, `Colour ${i + 1}`, d)),
      );
    else
      row.replaceChildren(
        Object.assign(hint, { textContent: '✨ The finishing touch' }),
        ...cl.finish.map((f, i) => {
          const b = chip(SN_FINISH[f]!, { finish: i }, `Finish ${i + 1}`);
          b.style.fontSize = '26px';
          return b;
        }),
      );
  }
  const snd = sound.button();
  if (typeof snd !== 'string') snd.style.cssText = 'right:auto;left:10px';
  box.append(stage.el, row);
  stage.el.append(snd);
  three = into3d(
    o,
    stage.el,
    (m, b, x) => m.snipPicture(b, { x: cx, y: cy }, shot, { ...x, frame: () => stage.frame(performance.now()) }), // prettier-ignore
    (view) => (view ? stage.fit() : stage.start()),
  );
  if (!three.wanted) stage.start();
  return {
    set: g.set,
    key(key, isDown) {
      const s = g.state;
      const move = { ArrowLeft: [-CELL, 0], ArrowRight: [CELL, 0], ArrowUp: [0, -CELL], ArrowDown: [0, CELL] }[key]; // prettier-ignore
      if (move) {
        if (isDown) hand = { x: Math.max(0, Math.min(W, hand.x + move[0]!)), y: Math.max(0, Math.min(H, hand.y + move[1]!)) }; // prettier-ignore
        return true;
      }
      if (key === ' ' || key === 'Enter') {
        if (s?.stage !== 'wash' && s?.stage !== 'cut') return false;
        if (isDown) work(hand);
        return true;
      }
      const n = Number(key) - 1;
      if (s && Number.isInteger(n) && n >= 0 && (s.stage === 'dye' || s.stage === 'finish')) {
        const list = s.stage === 'dye' ? client(s).dyes : client(s).finish;
        if (isDown && n < list.length && !o.locked()) o.act({ [s.stage]: n });
        return true;
      }
      return false;
    },
    dispose() {
      g.stop();
      three?.dispose();
      stage.stop();
      sound.close();
      box.remove();
    },
  };
}

// ---------------------------------------------------------------- Style Match

const ZOOM: Partial<Record<string, string>> = {
  top: 'transform:scale(1.5);transform-origin:50% 100%',
  neckwear: 'transform:scale(2.4);transform-origin:50% 84%',
  glasses: 'transform:scale(2.4);transform-origin:50% 42%',
  headwear: 'transform:scale(1.4);transform-origin:50% 0%',
  hair: 'transform:scale(1.3);transform-origin:50% 20%',
};
export function styleMatchBoard(o: BoardOptions): BoardView<StyleMatchState> {
  styles();
  const box = root(o.host, 'Style Match');
  const sound = new Sound(o.muted);
  const top = el('div', 'gs-top');
  const pill = el('span', 'gs-pill');
  const bar = el('div', 'gs-bar');
  const fill = el('i');
  bar.append(fill);
  const lives = el('span', 'gs-pill');
  top.append(pill, bar, lives);
  const scene = el('div', 'gs-scene');
  const left = el('div', 'gs-card');
  const right = el('div', 'gs-card');
  scene.append(left, right);
  const parts = el('div', 'gs-parts');
  const row = el('div', 'gb-row');
  const wrap = el('div', 'gb-room');
  wrap.append(scene);
  box.append(top, wrap, parts, row);
  const snd = sound.button();
  wrap.append(snd);
  const pics = new Map<string, string>();
  const pic = (a: AvatarSpec, cutout = false) => {
    const key = `${cutout}${JSON.stringify(a)}`;
    let u = pics.get(key);
    if (!u) {
      if (pics.size > 80) pics.clear();
      pics.set(key, (u = avatarDataUrl(a, { cutout })));
    }
    return u;
  };
  let was = '';
  const show = (s: StyleMatchState) => {
    const r = stRound(s.seed, s.difficulty, s.round);
    const open = stOpen(s) || !!s.shown;
    const share = Math.max(0, 1 - (s.tick - s.from) / r.ticks);
    fill.style.width = `${share * 100}%`;
    bar.classList.toggle('low', share < 0.25);
    pill.textContent = `Look ${s.round + 1}/${ST_ROUNDS} · ${s.pts}`;
    lives.textContent = `❤️ ${s.lives}`;
    const key = JSON.stringify([s.round, s.picks, open, s.shown, s.peeks, s.over]);
    if (key === was) return;
    was = key;
    // Rebuilt only when it opens or shuts, so it doesn't flash with every pick.
    if (left.dataset.is !== `${s.round}.${open}`) {
      left.dataset.is = `${s.round}.${open}`;
      left.replaceChildren(document.createTextNode(`${r.event.emoji} ${r.event.title}`));
      if (open) {
        const img = el('img', 'gb-pop');
        img.src = pic(plain(r.look));
        img.alt = 'The look to copy';
        left.append(img);
      } else {
        left.append(el('div', 'gs-shut', '🙈'));
      }
    }
    const wearing = { ...r.before } as unknown as Record<string, unknown>;
    r.parts.forEach((p, i) => {
      const k = s.picks[i];
      if (k !== null && k !== undefined) wearing[p.part] = p.options[k];
    });
    const now = { ...(wearing as unknown as AvatarSpec), topAccent: '#FFFFFF' };
    const perfect = !!s.shown && s.shown.right === s.shown.of;
    const guest: AvatarSpec = perfect ? { ...now, expression: 'heart-eyes' } : now;
    if (three.view) {
      three.view.set([
        { pic: pic(r.look, true), shut: !open },
        { pic: pic(guest, true), happy: perfect },
      ]);
      if (perfect) three.view.cheer(1);
    }
    const img = el('img');
    img.src = pic(plain(guest));
    img.alt = 'Your guest now';
    right.replaceChildren(document.createTextNode('Your guest'), img);
    if (s.shown) {
      const t = el('div', 'gs-toast');
      t.append(el('span', 'gb-pop', s.shown.right === s.shown.of ? '🌟 Perfect look!' : `${s.shown.right} of ${s.shown.of} right`)); // prettier-ignore
      right.append(t);
      if (s.shown.right * 3 < s.shown.of * 2) right.classList.add('gb-shake');
    } else right.classList.remove('gb-shake');
    parts.replaceChildren(
      ...r.parts.map((p, i) => {
        const line = el('div', 'gs-part');
        line.append(el('b', '', ST_PART_LABELS[p.part]));
        p.options.forEach((opt, k) => {
          const b = el('button', 'gs-opt');
          const mine = s.picks[i] === k;
          if (s.shown) b.classList.toggle('right', k === p.right);
          if (s.shown && mine && k !== p.right) b.classList.add('wrong');
          b.classList.toggle('on', mine);
          b.setAttribute('aria-pressed', String(mine));
          b.setAttribute('aria-label', `${ST_PART_LABELS[p.part]}: ${p.part === 'topColor' ? `colour ${k + 1}` : opt.replace(/-/g, ' ')}`); // prettier-ignore
          if (p.part === 'topColor') {
            const sw = el('span', 'gs-swatch');
            sw.style.background = opt;
            b.append(sw);
          } else {
            const im = el('img');
            im.src = pic(plain({ ...r.before, topColor: '#94A3B8', [p.part]: opt }));
            im.alt = '';
            // Close up on the part that changes.
            im.style.cssText = ZOOM[p.part] ?? '';
            b.append(im);
          }
          b.disabled = !!s.shown || !!s.over;
          b.onclick = () => !o.locked() && o.act({ wear: [i, k] });
          line.append(b);
        });
        return line;
      }),
    );
    const peek = el('button', 'gb-chip', `👀 Peek (${ST_PEEKS - s.peeks})`);
    peek.disabled = open || s.peeks >= ST_PEEKS || !!s.over;
    peek.onclick = () => !o.locked() && o.act({ peek: true });
    const ready = el('button', 'gb-chip main', 'Ready ✓');
    ready.disabled = s.picks.some((x) => x === null) || !!s.shown || !!s.over;
    ready.onclick = () => !o.locked() && o.act({ check: true });
    row.replaceChildren(peek, ready);
  };
  const three = into3d<Showroom>(
    o,
    wrap,
    (m, b, x) => {
      wrap.classList.add('gs-on');
      return m.showroom(b, 'style', 2, { ...x, frame() {} }, wrap.clientWidth / wrap.clientHeight);
    },
    (view) => {
      wrap.classList.toggle('gs-on', !!view);
      was = '';
      if (g.state) show(g.state);
    },
  );
  const g = live<StyleMatchState>('stylematch', o, sound, show);
  return {
    set: g.set,
    key(key, down) {
      const s = g.state;
      if (!s || s.shown || (key !== 'Enter' && key.toLowerCase() !== 'p')) return false;
      // A focused button keeps its own Enter.
      if (key === 'Enter' && document.activeElement instanceof HTMLButtonElement) return false;
      if (down && !o.locked()) o.act(key === 'Enter' ? { check: true } : { peek: true });
      return true;
    },
    dispose() {
      g.stop();
      three.dispose();
      sound.close();
      box.remove();
    },
  };
}

// ---------------------------------------------------------------- Salon Rush

export function salonRushBoard(o: BoardOptions): BoardView<SalonRushState> {
  styles();
  const box = root(o.host, 'Salon Rush');
  const sound = new Sound(o.muted);
  const top = el('div', 'gs-top');
  const pill = el('span', 'gs-pill');
  const lives = el('span', 'gs-pill');
  const combo = el('span', 'gs-pill');
  combo.style.background = '#db2777';
  top.append(pill, lives, combo);
  const room = el('div', 'sr-room gb-room');
  const wait = el('div', 'sr-wait');
  const chairs = el('div', 'sr-chairs');
  room.append(wait, chairs, sound.button());
  const tools = el('div', 'sr-tools');
  box.append(top, room, tools);
  let tool = 0;
  let was = '';
  let day: ReturnType<typeof srDay> | null = null;
  const cards: { el: HTMLButtonElement; fill: HTMLElement; bar: HTMLElement; body: HTMLElement; key: string }[] = []; // prettier-ignore
  const use = (chair: number) => !o.locked() && o.act({ use: [tool, chair] });
  const pick = (i: number) => {
    tool = i;
    [...tools.children].forEach((b, k) => {
      b.classList.toggle('on', k === i);
      b.setAttribute('aria-pressed', String(k === i));
    });
  };
  const pics = new Map<string, string>();
  const pic = (id: string, a: AvatarSpec, cutout = false) => {
    const key = `${id}${cutout ? '.cut' : ''}`;
    if (!pics.has(key)) pics.set(key, avatarDataUrl(cutout ? a : plain(a), { cutout }));
    return pics.get(key)!;
  };
  let three: { view: Showroom | null; dispose(): void } | null = null;
  let seen = '';
  /** Who sits and who waits, in 3D. */
  const people = (s: SalonRushState) => {
    if (!three?.view || !day) return;
    const list = s.chairs.map((c) => {
      if (!c) return { pic: null };
      const guest = day!.guests[c.g]!;
      const happy = c.step >= guest.needs.length;
      return {
        pic: happy ? pic(`a${c.g}`, guest.after, true) : pic(`b${c.g}`, guest.before, true),
        busy: !happy && c.busy > s.tick && c.step > 0,
        happy,
      };
    });
    const key = `${s.chairs.map((c, i) => (c ? `${c.g}${list[i]!.busy}${list[i]!.happy}` : '')).join()}|${s.queue.map((q) => q.g).join()}`; // prettier-ignore
    if (key === seen) return;
    seen = key;
    list.forEach((x, i) => x.happy && three!.view!.cheer(i));
    three.view.set(list, s.queue.map((q) => pic(`b${q.g}`, day!.guests[q.g]!.before, true))); // prettier-ignore
  };
  const build = (d: NonNullable<typeof day>) => {
    chairs.style.gridTemplateColumns = `repeat(${d.chairs},1fr)`;
    for (let i = 0; i < d.chairs; i++) {
      const b = el('button', 'sr-chair');
      const bar = el('div', 'gs-bar');
      bar.style.cssText = 'width:90%;min-width:0;flex:none';
      const fill = el('i');
      bar.append(fill);
      const body = el('div');
      body.style.cssText = 'display:contents';
      b.append(bar, body);
      b.onclick = () => use(i);
      chairs.append(b);
      cards.push({ el: b, fill, bar, body, key: '' });
    }
    SR_TOOLS.slice(0, d.tools).forEach((t, i) => {
      const b = el('button', 'sr-tool');
      b.append(el('i', '', t.emoji), document.createTextNode(t.title));
      b.onclick = () => pick(i);
      tools.append(b);
    });
    pick(0);
    three = into3d<Showroom>(
      o,
      room,
      (m, b, x) => {
        room.classList.add('sr-on');
        return m.showroom(b, 'rush', d.chairs, { ...x, frame() {} }, room.clientWidth / room.clientHeight); // prettier-ignore
      },
      (view) => {
        room.classList.toggle('sr-on', !!view);
        seen = '';
        if (g.state) people(g.state);
      },
    );
  };
  const show = (s: SalonRushState) => {
    if (!day) build((day = srDay(s.seed, s.difficulty)));
    people(s);
    pill.textContent = `😊 ${s.served}/${day.guests.length} · ${s.pts}`;
    lives.textContent = `❤️ ${s.lives}`;
    combo.textContent = `🔥 ${s.combo}`;
    combo.style.visibility = s.combo > 1 ? 'visible' : 'hidden';
    const line = s.queue.map((q) => `${q.g}.${Math.floor((q.left * 4) / (day!.guests[q.g]!.patience * 2))}`).join(); // prettier-ignore
    if (line !== was) {
      was = line;
      wait.replaceChildren(
        el('span', '', s.queue.length ? '🛋️ Waiting' : '🛋️ Nobody waiting'),
        ...s.queue.map((q) => {
          const w = el('span', 'w');
          const left = q.left / (day!.guests[q.g]!.patience * 2);
          w.style.borderColor = left > 0.5 ? '#22c55e' : left > 0.25 ? '#f59e0b' : '#e11d48';
          const im = el('img');
          im.src = pic(`b${q.g}`, day!.guests[q.g]!.before);
          im.alt = 'Guest waiting';
          w.append(im);
          return w;
        }),
      );
    }
    s.chairs.forEach((c, i) => {
      const card = cards[i]!;
      const guest = c ? day!.guests[c.g]! : null;
      const share = c && guest ? Math.max(0, Math.min(1, c.left / guest.patience)) : 0;
      card.fill.style.width = `${share * 100}%`;
      card.bar.classList.toggle('low', share < 0.3);
      card.bar.style.visibility = c ? 'visible' : 'hidden';
      const busy = !!c && c.busy > s.tick && c.step > 0;
      const key = c ? `${c.g}.${c.step}.${busy}` : '';
      if (key === card.key && card.body.childNodes.length) return;
      const fresh = card.key.split('.')[0] !== key.split('.')[0];
      card.key = key;
      if (!c || !guest) {
        card.body.replaceChildren(el('span', 'seat', '💺'));
        card.el.setAttribute('aria-label', `Chair ${i + 1}: empty`);
        return;
      }
      const done = c.step >= guest.needs.length;
      const im = el('img', fresh || done ? 'gb-pop' : '');
      im.src = done ? pic(`a${c.g}`, guest.after) : pic(`b${c.g}`, guest.before);
      im.alt = '';
      const need = el('div', 'sr-need');
      guest.needs.forEach((t, k) => need.append(el('span', k < c.step ? 'done' : k === c.step ? 'now gb-bob' : '', k < c.step ? '✅' : SR_TOOLS[t]!.emoji))); // prettier-ignore
      card.body.replaceChildren(im, need);
      if (busy) card.body.append(el('span', 'sr-work', done ? '💖' : SR_TOOLS[guest.needs[c.step - 1]!]!.emoji)); // prettier-ignore
      card.el.setAttribute('aria-label', `Chair ${i + 1}: ${done ? 'all done' : `needs ${SR_TOOLS[guest.needs[c.step]!]!.title}`}`); // prettier-ignore
    });
  };
  const g = live<SalonRushState>('salonrush', o, sound, show, (k, x) => {
    const card = cards[x]?.el;
    if (k !== 'miss' || !card) return;
    card.classList.remove('gb-shake');
    void card.offsetWidth;
    card.classList.add('gb-shake');
  });
  // Chairs are 1-3 on the number row; tools have the letters next to each other.
  const letters = ['q', 'w', 'e', 'r', 't', 'y'];
  return {
    set: g.set,
    key(key, down) {
      const t = letters.indexOf(key.toLowerCase());
      if (t >= 0 && day && t < day.tools) {
        if (down) pick(t);
        return true;
      }
      const n = Number(key) - 1;
      if (day && Number.isInteger(n) && n >= 0 && n < day.chairs) {
        if (down) use(n);
        return true;
      }
      return false;
    },
    dispose() {
      g.stop();
      three?.dispose();
      sound.close();
      box.remove();
    },
  };
}
