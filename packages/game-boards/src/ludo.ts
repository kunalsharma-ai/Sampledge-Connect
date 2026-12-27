import {
  LUDO_BASE,
  LUDO_GOAL,
  LUDO_HOME_COL,
  LUDO_SAFE,
  LUDO_TRACK,
  ludoAbs,
  ludoMoves,
  type LudoState,
} from '@sampledge/contracts';
import {
  H,
  Sound,
  Sparks,
  Stage,
  W,
  disc,
  el,
  root,
  rr,
  text,
  type BoardOptions,
  type BoardView,
  type Ctx,
} from './kit.js';
import { getLook, onLook } from './look.js';

/** What a Ludo board shows: the game everyone can see, who sits where, and your seat. */
export interface LudoBoardState {
  view: Pick<LudoState, 'quads' | 'tokens' | 'turn' | 'dice' | 'last' | 'finished'>;
  names: string[];
  seat: number | null;
  /** You may move now. */
  myTurn: boolean;
}
export const LUDO_HUES = ['#ef4444', '#22c55e', '#facc15', '#3b82f6'];
const DARK = ['#991b1b', '#166534', '#a16207', '#1e40af'];
const S = 31;
const X0 = (W - S * 15) / 2;
const Y0 = (H - S * 15) / 2;
/** Board square of a token: row and column (-1 = in its yard). */
export function ludoSpot(quad: number, i: number, p: number): [number, number] {
  if (p < 0) return LUDO_BASE[quad]![i]!;
  if (p <= 50) return LUDO_TRACK[ludoAbs(quad, p)]!;
  if (p < LUDO_GOAL) return LUDO_HOME_COL[quad]![p - 51]!;
  return ([[7, 6], [6, 7], [7, 8], [8, 7]] as [number, number][])[quad]!; // prettier-ignore
}

/** What changed between two positions: the number rolled, and tokens that moved. */
export function ludoChanges(before: LudoBoardState | null, next: LudoBoardState) {
  const v = next.view;
  const moves: { id: string; quad: number; i: number; from: number; to: number }[] = [];
  let roll: number | null = null;
  if (before) {
    v.tokens.forEach((toks, k) =>
      toks.forEach((to, i) => {
        const from = before.view.tokens[k]?.[i];
        if (from !== undefined && from !== to)
          moves.push({ id: `${k}.${i}`, quad: v.quads[k]!, i, from, to });
      }),
    );
    // A roll shows in the position (a move to pick) or only in its text (no move, turn over).
    const text = v.last?.text ?? '';
    const said = /^rolled (\d)/.exec(text);
    const was = before.view;
    const fresh = JSON.stringify([was.last, was.turn, was.dice]) !== JSON.stringify([v.last, v.turn, v.dice]); // prettier-ignore
    if (fresh && !moves.length) roll = said ? Number(said[1]) : /three sixes/.test(text) ? 6 : null;
  }
  return { roll, moves };
}
/** Squares a token passes on its way, one by one. */
export function ludoPath(quad: number, i: number, from: number, to: number): [number, number][] {
  if (from < 0 || to < from) return [ludoSpot(quad, i, to)];
  return Array.from({ length: to - from }, (_, k) => ludoSpot(quad, i, from + 1 + k));
}

/** The flat animated Ludo board: the phone's, and the web's when 3D isn't possible. */
export function ludoBoard(o: {
  host: HTMLElement;
  act(move: object): void;
  muted?(): boolean;
}): BoardView<LudoBoardState> {
  const box = root(o.host, 'Ludo');
  const sound = new Sound(o.muted);
  const sparks = new Sparks();
  let s: LudoBoardState | null = null;
  const at = new Map<string, { x: number; y: number; hop: number; path: [number, number][] }>();
  let shake = 0;
  let face = 1;
  const px = (r: number, c: number): [number, number] => [X0 + (c + 0.5) * S, Y0 + (r + 0.5) * S];
  const roll = el('button', 'gb-key main', '🎲 Roll');
  roll.onclick = () => o.act({ roll: true });

  function pawn(c: Ctx, x: number, y: number, q: number, k: number, ring: boolean, time: number) {
    if (ring) {
      c.strokeStyle = '#0f172a';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(x, y + 3, 15 + Math.sin(time / 160) * 2, 0, 7);
      c.stroke();
    }
    c.fillStyle = 'rgba(15,23,42,.25)';
    c.beginPath();
    c.ellipse(x, y + 9, 10 * k, 4 * k, 0, 0, 7);
    c.fill();
    c.fillStyle = DARK[q]!;
    c.beginPath();
    c.moveTo(x - 9 * k, y + 8 * k);
    c.quadraticCurveTo(x - 3 * k, y - 2 * k, x - 4 * k, y - 6 * k);
    c.lineTo(x + 4 * k, y - 6 * k);
    c.quadraticCurveTo(x + 3 * k, y - 2 * k, x + 9 * k, y + 8 * k);
    c.fill();
    disc(c, x, y - 9 * k, 7 * k, LUDO_HUES[q]!);
    c.strokeStyle = '#fff';
    c.lineWidth = 1.5;
    c.stroke();
    disc(c, x - 2 * k, y - 11 * k, 2 * k, 'rgba(255,255,255,.7)');
  }
  function die(c: Ctx, x: number, y: number, n: number, a: number) {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    rr(c, -26, -26, 52, 52, 12, '#fff');
    c.strokeStyle = '#cbd5e1';
    c.lineWidth = 2;
    c.stroke();
    const dots = [[], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]][n]!; // prettier-ignore
    for (const [dx, dy] of dots) disc(c, dx! * 13, dy! * 13, 5, n === 1 ? '#e11d48' : '#0f172a');
    c.restore();
  }
  const stage = new Stage((c, dt, time) => {
    c.fillStyle = '#1e293b';
    c.fillRect(0, 0, W, H);
    if (!s) return;
    const v = s.view;
    rr(c, X0 - 9, Y0 - 9, S * 15 + 18, S * 15 + 18, 16, '#92400e');
    rr(c, X0, Y0, S * 15, S * 15, 6, '#fff');
    ([[0, 0], [0, 9], [9, 9], [9, 0]] as const).forEach(([r, col], q) => {
      const x = X0 + col * S;
      const y = Y0 + r * S;
      const on = v.quads[v.turn] === q;
      rr(c, x, y, S * 6, S * 6, 6, LUDO_HUES[q]!);
      if (on) {
        c.strokeStyle = `rgba(255,255,255,${0.6 + Math.sin(time / 180) * 0.4})`;
        c.lineWidth = 5;
        c.strokeRect(x + 4, y + 4, S * 6 - 8, S * 6 - 8);
      }
      rr(c, x + S * 0.8, y + S * 0.8, S * 4.4, S * 4.4, 14, 'rgba(255,255,255,.92)');
      for (const [br, bc] of LUDO_BASE[q]!) disc(c, ...px(br, bc), 14, `${LUDO_HUES[q]}44`);
    }); // prettier-ignore
    LUDO_TRACK.forEach(([r, col], i) => {
      const x = X0 + col * S;
      const y = Y0 + r * S;
      c.fillStyle = i % 13 === 0 ? `${LUDO_HUES[i / 13]}aa` : '#fff';
      c.fillRect(x, y, S, S);
      c.strokeStyle = '#cbd5e1';
      c.lineWidth = 1;
      c.strokeRect(x + 0.5, y + 0.5, S - 1, S - 1);
      if (LUDO_SAFE.has(i)) text(c, '★', x + S / 2, y + S / 2 + 1, 18, i % 13 ? '#94a3b8' : '#fff');
    });
    LUDO_HOME_COL.forEach((list, q) =>
      list.forEach(([r, col]) => {
        c.fillStyle = LUDO_HUES[q]!;
        c.fillRect(X0 + col * S, Y0 + r * S, S, S);
        c.strokeStyle = 'rgba(255,255,255,.6)';
        c.strokeRect(X0 + col * S + 0.5, Y0 + r * S + 0.5, S - 1, S - 1);
      }),
    );
    const [mx, my] = px(7, 7);
    const h = S * 1.5;
    ([[-h, -h, -h, h], [-h, -h, h, -h], [h, -h, h, h], [-h, h, h, h]] as const).forEach((t, q) => {
      c.fillStyle = LUDO_HUES[q]!;
      c.beginPath();
      c.moveTo(mx, my);
      c.lineTo(mx + t[0], my + t[1]);
      c.lineTo(mx + t[2], my + t[3]);
      c.fill();
    }); // prettier-ignore
    text(c, '👑', mx, my, 24);
    // Players at the sides, next to their yards.
    s.names.forEach((name, k) => {
      const q = v.quads[k]!;
      const x = q === 0 || q === 3 ? 8 : W - 152;
      const y = q === 0 || q === 1 ? 24 : H - 84;
      const on = v.turn === k;
      rr(c, x, y, 144, 60, 14, on ? LUDO_HUES[q]! : 'rgba(255,255,255,.12)');
      const ink = on && q === 2 ? '#422006' : '#fff';
      text(c, name.length > 14 ? `${name.slice(0, 13)}…` : name, x + 72, y + 20, 15, ink);
      const home = v.tokens[k]!.filter((p) => p === LUDO_GOAL).length;
      for (let i = 0; i < 4; i++) disc(c, x + 42 + i * 20, y + 43, 6, i < home ? (on ? '#fff' : LUDO_HUES[q]!) : 'rgba(15,23,42,.35)'); // prettier-ignore
    });
    // The die, by the player whose turn it is.
    shake = Math.max(0, shake - dt);
    const q = v.quads[v.turn]!;
    const dx = q === 0 || q === 3 ? 80 : W - 80;
    die(c, dx + (shake ? Math.sin(time / 24) * 5 : 0), H / 2 - 8 - (shake ? Math.abs(Math.sin(time / 90)) * 30 : 0), shake ? 1 + (Math.floor(time / 60) % 6) : face, shake ? time / 60 : 0); // prettier-ignore
    if (v.last) {
      const words = `${s.names[v.last.seat] ?? ''} ${v.last.text}`.match(/.{1,17}(\s|$)/g) ?? [];
      words.slice(0, 3).forEach((l, i) => text(c, l.trim(), dx, H / 2 + 46 + i * 17, 13, '#e2e8f0', 'center', 600)); // prettier-ignore
    }
    const movable = s.myTurn && v.dice !== null && s.seat !== null && !shake ? ludoMoves(v as LudoState, s.seat, v.dice) : []; // prettier-ignore
    const together = new Map<string, number>();
    v.tokens.forEach((toks, k) =>
      toks.forEach((p, i) => {
        const pos = at.get(`${k}.${i}`);
        if (p === -2 || !pos) return;
        if (pos.path.length && !shake) {
          // One square at a time, with a little hop.
          const [r, col] = pos.path[0]!;
          const [tx, ty] = px(r, col);
          const d = Math.hypot(tx - pos.x, ty - pos.y);
          const step = dt * Math.max(0.24, d / 260);
          pos.hop = Math.min(1, d / S);
          if (d <= step || (!dt && d < 1)) {
            pos.x = tx;
            pos.y = ty;
            pos.path.shift();
            sound.play(pos.path.length ? 'step' : p === LUDO_GOAL ? 'home' : 'step');
            if (!pos.path.length && p === LUDO_GOAL) sparks.burst(tx, ty, [LUDO_HUES[v.quads[k]!]!, '#fde047', '#fff'], 30, 240); // prettier-ignore
          } else {
            pos.x += ((tx - pos.x) / d) * step;
            pos.y += ((ty - pos.y) / d) * step;
          }
        } else pos.hop = 0;
        // Tokens on one square stand side by side.
        const key = `${Math.round(pos.x)}.${Math.round(pos.y)}`;
        const n = together.get(key) ?? 0;
        together.set(key, n + 1);
        pawn(c, pos.x + (n % 2) * 9 - (n ? 4 : 0), pos.y - Math.sin(pos.hop * Math.PI) * 12 - Math.floor(n / 2) * 7, v.quads[k]!, n ? 0.85 : 1, k === s!.seat && movable.includes(i), time); // prettier-ignore
      }),
    );
    sparks.draw(c, dt);
  });
  stage.el.addEventListener('pointerdown', (e) => {
    if (!s?.myTurn || s.seat === null || s.view.dice === null) return;
    const p = stage.at(e);
    const near = ludoMoves(s.view as LudoState, s.seat, s.view.dice)
      .map((i) => ({
        i,
        d: Math.hypot(at.get(`${s!.seat}.${i}`)!.x - p.x, at.get(`${s!.seat}.${i}`)!.y - p.y),
      })) // prettier-ignore
      .sort((a, b) => a.d - b.d)[0];
    if (near && near.d < 30) o.act({ token: near.i });
  });
  const pad = el('div', 'gb-row');
  pad.append(roll);
  box.append(stage.el, pad);
  stage.el.append(sound.button());
  stage.start();
  return {
    set(next) {
      const v = next.view;
      const { roll: rolled, moves } = ludoChanges(s, next);
      if (rolled) {
        face = rolled;
        shake = stage.calm ? 0 : 650;
        sound.play('dice');
      } else if (v.dice) face = v.dice;
      v.tokens.forEach((toks, k) =>
        toks.forEach((p, i) => {
          if (at.has(`${k}.${i}`)) return;
          const [x, y] = px(...ludoSpot(v.quads[k]!, i, p));
          at.set(`${k}.${i}`, { x, y, hop: 0, path: [] });
        }),
      );
      for (const m of moves) {
        const pos = at.get(m.id)!;
        if (m.to < -1) continue;
        pos.path.push(...ludoPath(m.quad, m.i, m.from, m.to));
        if (m.to === -1) {
          sound.play('stomp');
          sparks.burst(pos.x, pos.y, [LUDO_HUES[m.quad]!, '#fff'], 22, 200);
        }
      }
      s = next;
      roll.disabled = !(next.myTurn && v.dice === null);
      roll.style.opacity = roll.disabled ? '.45' : '1';
      roll.textContent = next.myTurn ? (v.dice === null ? '🎲 Roll' : 'Pick a token') : `${next.names[v.turn] ?? 'Someone'}’s turn`; // prettier-ignore
    },
    key(key, down) {
      if (!s?.myTurn) return false;
      if (s.view.dice === null && (key === ' ' || key === 'Enter')) {
        if (down) o.act({ roll: true });
        return true;
      }
      const n = Number(key) - 1;
      if (s.view.dice !== null && s.seat !== null && n >= 0 && n < 4) {
        if (down && ludoMoves(s.view as LudoState, s.seat, s.view.dice).includes(n)) o.act({ token: n }); // prettier-ignore
        return true;
      }
      return false;
    },
    dispose() {
      stage.stop();
      sound.close();
      box.remove();
    },
  };
}

/** Ludo Royal in 3D or the flat board, whichever the look says; it follows a change at once. */
export function mountLudo(
  host: HTMLElement,
  load3d: BoardOptions['load3d'],
  act: (move: object) => void,
): BoardView<LudoBoardState> {
  let view: BoardView<LudoBoardState> | null = null;
  let last: LudoBoardState | null = null;
  let broken = false;
  let over = false;
  let turn = 0;
  let was = '';
  const show = (v: BoardView<LudoBoardState>) => {
    view = v;
    if (last) v.set(last);
  };
  const open = () => {
    const { view: want, quality } = getLook();
    const deep = want === '3d' && !broken && !!load3d;
    const key = deep ? quality : '2d';
    if (key === was || over) return;
    was = key;
    const mine = ++turn;
    view?.dispose();
    view = null;
    host.replaceChildren();
    if (!deep) return show(ludoBoard({ host, act }));
    const box = document.createElement('div');
    box.style.cssText = 'width:100%;aspect-ratio:1/1;max-height:640px;border-radius:20px;overflow:hidden;background:#1c262c'; // prettier-ignore
    host.append(box);
    const flat = () => {
      broken = true;
      open();
    };
    void (load3d() as Promise<typeof import('./three/index.js')>)
      .then((t) => {
        if (mine !== turn || over) return;
        if (t.webglSupport() === 'none') return flat();
        const v = t.mountLudoRoyal({ host: box, act, onLost: flat });
        show(v);
      })
      .catch(() => mine === turn && flat());
  };
  open();
  const off = onLook(open);
  return {
    set(s) {
      last = s;
      view?.set(s);
    },
    key: (k, down) => view?.key(k, down) ?? false,
    dispose() {
      over = true;
      off();
      view?.dispose();
    },
  };
}
