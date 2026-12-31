/** Tower Guard, Army Lanes, Kingdom Cards and Hex Empire (docs/games-duels.md). */
import {
  ARMY,
  CARDS,
  DECK,
  HEX,
  HEX_CELLS,
  TOWER,
  TOWER_KINDS,
  TOWER_TOP,
  TROOPS,
  foeCold,
  foeKind,
  hexRead,
  towerAim,
  towerAt,
  towerCost,
  towerReach,
  type ArmyState,
  type CardsState,
  type HexState,
  type TowerState,
  type Troop,
} from '@sampledge/contracts';
import type { Ctx } from './kit.js';
import { SEATS, ball, round, type LivePaint, type PaintOptions } from './live-paint.js';
import { Backdrop, INK, Show, TAU, cloud, crownShape, down, ease, face, glow, heart, hud, mix, oval, person, shape, some, text, type P2 } from './duel-art.js'; // prettier-ignore

const same = (x: number, y: number) => ({ x, y });
const GOLD = '#facc15';
const SKIN = ['#f2c29b', '#b97a50'] as const;
const coin = (c: Ctx, x: number, y: number, r: number) => {
  ball(c, x, y, r, '#fef9c3', '#eab308');
  c.strokeStyle = '#a16207';
  c.lineWidth = r * 0.22;
  c.beginPath();
  c.arc(x, y, r * 0.92, 0, 7);
  c.stroke();
};
/** A small dark plate with words on it. */
const plate = (c: Ctx, t: string, x: number, y: number, size: number, color = '#fff') => {
  c.font = `500 ${size}px Poppins, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const w = c.measureText(t).width + size * 1.1;
  c.fillStyle = 'rgba(15,23,42,.82)';
  round(c, x - w / 2, y - size * 0.98, w, size * 1.42, size * 0.6);
  c.fill();
  text(c, t, x, y + size * 0.1, size, color, 'center', false);
};
const life = (c: Ctx, x: number, y: number, w: number, k: number, color: string) => {
  c.fillStyle = 'rgba(15,23,42,.75)';
  c.fillRect(x - w / 2 - 0.4, y - 0.4, w + 0.8, 2.2);
  c.fillStyle = color;
  c.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, k)), 1.4);
};
const tree = (c: Ctx, x: number, y: number, r: number, color = '#15803d') => {
  oval(c, x + r * 0.3, y + r * 0.35, r * 1.1, r * 0.5, 'rgba(15,40,20,.25)');
  c.fillStyle = '#78350f';
  c.fillRect(x - r * 0.15, y - r * 0.5, r * 0.3, r * 0.9);
  ball(c, x, y - r, r * 0.95, '#86efac', color);
};

// ---------------------------------------------------------------- Tower Guard

function castle(c: Ctx, x: number, y: number, k: number, color: string, dark: string) {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  oval(c, 0, 1, 17, 4, 'rgba(15,23,42,.3)');
  c.strokeStyle = INK;
  c.lineWidth = 0.8;
  for (const s of [-1, 1]) {
    c.fillStyle = s < 0 ? '#e2e8f0' : '#cbd5e1';
    c.fillRect(s * 11 - 4, -17, 8, 18);
    c.strokeRect(s * 11 - 4, -17, 8, 18);
    shape(c, [[s * 11 - 5.4, -17], [s * 11, -27], [s * 11 + 5.4, -17]], color, 0.8);
  }
  c.fillStyle = '#f1f5f9';
  c.fillRect(-8, -13, 16, 14);
  c.strokeRect(-8, -13, 16, 14);
  for (let n = -1; n < 2; n++) c.fillRect(n * 5.6 - 1.8, -16, 3.6, 3.4);
  c.fillStyle = dark;
  c.beginPath();
  c.moveTo(-3.6, 1);
  c.lineTo(-3.6, -5);
  c.arc(0, -5, 3.6, Math.PI, 0);
  c.lineTo(3.6, 1);
  c.fill();
  c.restore();
} // prettier-ignore

export function towerPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const top = 17;
  const W = TOWER.w * 2;
  const H = TOWER.h + top;
  const sway = [0, 0];
  const foe = (c: Ctx, x: number, y: number, kind: number, cold: number, k: number, time: number, id: number) => {
    const step = o.calm() ? 0 : Math.sin(time / (kind === 1 ? 60 : kind ? 150 : 100) + id);
    const r = [3.6, 3.2, 5.6][kind]!;
    const [a, b] = cold ? ['#e0f2fe', '#38bdf8'] : ([['#bbf7d0', '#16a34a'], ['#fbcfe8', '#be185d'], ['#ddd6fe', '#6d28d9']] as const)[kind]!;
    oval(c, x, y + r * 0.75, r * 1.05, r * 0.42, 'rgba(15,23,42,.3)');
    for (const s of [-1, 1]) oval(c, x + s * r * 0.45, y + r * 0.7 - Math.max(0, step * s) * 1.1, r * 0.34, r * 0.28, INK);
    const up = y - Math.abs(step) * 0.7;
    if (kind === 1) for (const s of [-1, 1]) shape(c, [[x + s * 0.8, up - r * 0.6], [x + s * r * 1.05, up - r * 1.75], [x + s * r * 0.95, up - r * 0.3]], b, 0.5);
    if (kind === 2) for (const s of [-1, 1]) shape(c, [[x + s * 2, up - r * 0.8], [x + s * 5.6, up - r * 1.5], [x + s * 4.6, up - r * 0.4]], '#fef3c7', 0.5);
    oval(c, x, up, r + 0.5, r + 0.5, INK);
    ball(c, x, up, r, a, b);
    for (const s of [-1, 1]) {
      oval(c, x + s * r * 0.36, up - r * 0.12, r * 0.27, r * 0.33, '#fff');
      oval(c, x + s * r * 0.36, up - r * 0.05, r * 0.13, r * 0.18, INK);
    }
    c.strokeStyle = INK;
    c.lineWidth = 0.5;
    c.beginPath();
    c.arc(x, up + r * 0.3, r * 0.3, 0.2, 2.9);
    c.stroke();
    if (k < 1) life(c, x, up - r * (kind ? 1.9 : 1.6), r * 2.1, k, k > 0.5 ? '#4ade80' : k > 0.25 ? GOLD : '#f43f5e');
  }; // prettier-ignore
  const tower = (c: Ctx, x: number, y: number, kind: number, level: number, a: number, kick: number, time: number) => {
    const size = 1 + (level - 1) * 0.13;
    c.save();
    c.translate(x, y);
    c.scale(size, size);
    oval(c, 0, 1.4, 7.6, 3, 'rgba(15,23,42,.32)');
    const col = ['', '#b45309', '#475569', '#0284c7'][kind]!;
    shape(c, [[-5.4, 1.6], [-4.2, -7], [4.2, -7], [5.4, 1.6]], down(c, -7, 2, [0, '#e2e8f0'], [1, '#94a3b8']), 0.7);
    c.fillStyle = col;
    round(c, -5.4, -9.4, 10.8, 3.2, 1.2);
    c.fill();
    c.stroke();
    if (kind === 1) {
      c.save();
      c.translate(0, -11);
      c.rotate(a);
      c.strokeStyle = '#7c2d12';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(1 - kick * 1.5, 0, 4.4, -1.2, 1.2);
      c.stroke();
      c.strokeStyle = '#fef3c7';
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(-4 + kick * 5, 0);
      c.lineTo(6 + kick * 5, 0);
      c.stroke();
      c.restore();
    } else if (kind === 2) {
      c.save();
      c.translate(0, -11);
      c.rotate(a);
      c.fillStyle = '#1e293b';
      c.strokeStyle = INK;
      c.lineWidth = 0.6;
      round(c, -3.4 - kick * 2, -2.6, 11, 5.2, 2);
      c.fill();
      c.stroke();
      oval(c, 7 - kick * 2, 0, 1.2, 2.7, '#64748b');
      c.restore();
    } else {
      glow(c, 0, -13, 9, '125,211,252', 0.5 + kick * 0.5);
      const f = o.calm() ? 0 : Math.sin(time / 400) * 0.8;
      shape(c, [[0, -20 + f], [3.4, -14 + f], [0, -8.6 + f], [-3.4, -14 + f]], '#bae6fd', 0.7);
      shape(c, [[0, -20 + f], [3.4, -14 + f], [0, -14 + f]], '#fff');
    }
    c.restore();
    for (let n = 0; n < level; n++) crownShape(c, x + (n - (level - 1) / 2) * 4.2, y + 4.8, 1.7);
  }; // prettier-ignore
  return {
    ratio: W / H,
    at: same,
    fx([, what, x, y]) {
      if (what === 'boom') {
        g.burst(x, y, 16, 60, ['#fde68a', '#fb923c', '#475569'], 1.3);
        g.ring(x, y, TOWER_KINDS[2].wide, '#fed7aa', 260);
      } else if (what === 'hit') g.burst(x, y, 9, 40, [GOLD, '#fef9c3'], 1);
      else if (what === 'crate') g.burst(x, y, 14, 44, ['#d6b48a', '#fff'], 1.2);
      else if (what === 'boost') {
        g.burst(x, y - 6, 20, 54, [GOLD, '#fff'], 1.1);
        g.ring(x, y - 4, 14, GOLD, 360);
      } else if (what === 'break') {
        show.hit(1.2);
        sway[x > TOWER.w ? 1 : 0] = 1;
        g.burst(x, y - 8, 30, 80, ['#f43f5e', '#fda4af', '#fff'], 1.4);
      } else if (what === 'tag') g.ring(x, y, 16, '#f0abfc', 380);
      else if (what === 'ko') show.hit(1.6);
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as TowerState;
      const k = w / W;
      const bg = back.get(w, h, 'tower', (d) => {
        d.scale(k, k);
        d.fillStyle = '#0f172a';
        d.fillRect(0, 0, W, H);
        d.translate(0, top);
        for (const i of [0, 1]) {
          d.save();
          if (i) {
            d.translate(W, 0);
            d.scale(-1, 1);
          }
          d.beginPath();
          d.rect(0, 0, TOWER.w, TOWER.h);
          d.clip();
          d.fillStyle = down(d, 0, TOWER.h, [0, i ? '#fcd9a0' : '#a7e3a1'], [1, i ? '#e9a95b' : '#5fb565']);
          d.fillRect(0, 0, TOWER.w, TOWER.h);
          for (let n = 0; n < 90; n++) oval(d, some(n) * TOWER.w, some(n + 100) * TOWER.h, 1.2 + some(n + 3) * 1.6, 0.5, n % 2 ? 'rgba(255,255,255,.2)' : 'rgba(20,60,20,.13)');
          const road = (width: number, color: string) => {
            d.strokeStyle = color;
            d.lineWidth = width;
            d.lineJoin = d.lineCap = 'round';
            d.beginPath();
            for (const [x, y] of TOWER.road) d.lineTo(x, y);
            d.stroke();
          };
          road(13.5, i ? '#a4622a' : '#8a6a3b');
          road(11.6, i ? '#fbe7c0' : '#ecd6a4');
          for (let n = 0; n < 60; n++) {
            const q = towerAt(n * 45);
            oval(d, q.x + (some(n) - 0.5) * 8, q.y + (some(n + 9) - 0.5) * 8, 0.9, 0.5, 'rgba(120,80,30,.35)');
          }
          for (const [x, y] of TOWER.spots) {
            oval(d, x, y + 1.4, 8, 4.2, 'rgba(15,23,42,.24)');
            oval(d, x, y + 0.6, 7.6, 3.9, '#94a3b8');
            oval(d, x, y, 6.6, 3.2, '#cbd5e1');
          }
          for (const [x, y, r] of [[6, 14, 3.6], [84, 15, 3.4], [6, 46, 3.2], [84, 66, 3.6], [8, 99, 3.8], [86, 98, 3.2]] as const) tree(d, x, y, r, i ? '#c2410c' : '#15803d');
          d.restore();
        }
        d.fillStyle = '#0f172a';
        d.fillRect(TOWER.w - 0.9, 0, 1.8, TOWER.h);
      }); // prettier-ignore
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(jx, top + jy);
      s.p.forEach((r, i) => {
        const X = (x: number) => (i ? W - x : x);
        const col = SEATS[i]!;
        sway[i] = Math.max(0, sway[i]! - dt / 400);
        const shake = o.calm() ? 0 : Math.sin(time / 20) * sway[i]! * 1.4;
        castle(c, X(46) + shake, 106, 0.62, col.body, col.dark);
        const mine = i === o.seat && s.phase !== 'over';
        const at = TOWER.spots[r.at]!;
        if (mine) {
          const t = r.b[r.at]!;
          const reach = t[0] ? towerReach(t) : 0;
          if (reach) {
            c.fillStyle = 'rgba(255,255,255,.16)';
            c.strokeStyle = 'rgba(255,255,255,.75)';
            c.lineWidth = 0.6;
            c.save();
            c.beginPath();
            c.rect(i ? TOWER.w + 1 : 0, 0, TOWER.w - 1, TOWER.h);
            c.clip();
            c.beginPath();
            c.arc(X(at[0]), at[1], reach, 0, 7);
            c.fill();
            c.stroke();
            c.restore();
          }
        }
        // Who stands further down is in front.
        const all: [number, () => void][] = r.f.map((f, n) => {
          const p = towerAt(f[0]);
          return [p.y, () => foe(c, X(p.x), p.y, foeKind(f), foeCold(f), f[1] / f[2], time, n * 2)];
        });
        r.b.forEach((t, n) => {
          const [x, y] = TOWER.spots[n]!;
          if (!t[0]) return;
          const f = towerAim(r, n);
          const p = f ? towerAt(f[0]) : { x: 46, y: 50 };
          const a = Math.atan2(p.y - (y - 11), X(p.x) - X(x));
          const since = TOWER_KINDS[t[0]]!.every - t[2];
          const kick = t[2] && since < 9 ? 1 - since / 9 : 0;
          all.push([y, () => {
            tower(c, X(x), y, t[0], t[1], a, kick, time);
            // What it shot is still on its way.
            if (!f || !t[2] || since > 7) return;
            const q = since / 7;
            const sx = mix(X(x), X(p.x), q);
            const sy = mix(y - 11, p.y - 2, q);
            if (t[0] === 1) {
              c.strokeStyle = '#7c2d12';
              c.lineWidth = 1.1;
              c.beginPath();
              c.moveTo(sx, sy);
              c.lineTo(sx - Math.cos(a) * 6, sy - Math.sin(a) * 6);
              c.stroke();
            } else if (t[0] === 2) ball(c, sx, sy, 2, '#94a3b8', '#0f172a');
            else {
              c.strokeStyle = `rgba(186,230,253,${1 - q * 0.6})`;
              c.lineWidth = 2;
              c.beginPath();
              c.moveTo(X(x), y - 14);
              c.lineTo(X(p.x), p.y);
              c.stroke();
            }
          }]);
        }); // prettier-ignore
        c.save();
        c.beginPath();
        c.rect(-5, 0, W + 10, TOWER.h + 5);
        c.clip();
        all.sort((a, b) => a[0] - b[0]).forEach(([, draw]) => draw());
        c.restore();
        if (mine) {
          const b = o.calm() ? 0 : Math.sin(time / 170) * 0.9;
          c.strokeStyle = '#fff';
          c.lineWidth = 1.3;
          c.setLineDash([4, 2.4]);
          c.beginPath();
          c.ellipse(X(at[0]), at[1], 10.4 + b * 0.4, 5.6 + b * 0.3, 0, 0, 7);
          c.stroke();
          c.setLineDash([]);
          const t = r.b[r.at]!;
          const next = t[0] ? towerCost(t, t[0]) : null;
          const note = !t[0] ? 'Build here' : next ? `Level ${t[1] + 1}: ${next}` : t[1] >= TOWER_TOP ? 'Top level' : ''; // prettier-ignore
          plate(c, note, Math.min(W - 16, Math.max(16, X(at[0]))), at[1] - (t[0] ? 24 + t[1] * 2 : 9) + (at[1] < 26 ? 36 : 0), 5.4, next && r.gold >= next ? '#fde047' : '#fff'); // prettier-ignore
        }
      });
      g.draw(c, dt, 40);
      c.translate(0, -top);
      // Hearts and coins, over both halves.
      s.p.forEach((r, i) => {
        const x = (d: number) => (i ? W - d : d);
        heart(c, x(6), 5.4, 2.8, '#f43f5e');
        text(c, String(r.hearts), x(11), 8.2, 7, '#fff', i ? 'right' : 'left', false);
        coin(c, x(6), 12.6, 2.5);
        text(c, String(r.gold), x(11), 15, 6.6, '#fde68a', i ? 'right' : 'left', false);
        const ready = !r.rest && r.gold >= TOWER.raid;
        if (i === o.seat) text(c, ready ? 'Raid ready' : 'Raid', x(TOWER.w - 14), 15, 5.4, ready ? '#f0abfc' : '#64748b', i ? 'left' : 'right', false); // prettier-ignore
      });
      plate(c, `Wave ${Math.max(1, s.wave)}`, TOWER.w, 8.6, 6);
      c.restore();
    },
  };
}

// ---------------------------------------------------------------- Army Lanes

const HELM = (c: Ctx, color: string, dark: string) => {
  shape(c, [[-6, -5], [-5.8, -10.4], [0, -13.2], [5.6, -10.8], [6, -7], [1, -7.4], [-1.6, -4.6]], color, 0.7); // prettier-ignore
  shape(
    c,
    [
      [-1, -12.8],
      [-8, -16.6],
      [-6.6, -11],
    ],
    dark,
    0.6,
  );
};
export function armyPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const rim = o.narrow ? 12 : 16;
  const W = ARMY.w + rim * 2;
  const top = o.narrow ? 28 : 24;
  const gap = o.narrow ? 32 : 27;
  const H = top + gap * 3 + 8;
  const lane = (l: number) => top + gap * (l + 1) - 5;
  const hurt = [0, 0];
  const troop = (c: Ctx, u: Troop, i: number, x: number, y: number, time: number, moving: boolean) => {
    const kind = TROOPS[u[2]]!;
    const col = SEATS[i]!;
    const f = i ? -1 : 1;
    const since = kind.every - u[4];
    const blow = u[4] && since < 14 ? Math.sin((since / 14) * Math.PI) : 0;
    const big = u[2] === 3;
    const size = (big ? 0.72 : 0.48) * (o.narrow ? 1.12 : 1);
    oval(c, x, y + 0.6, big ? 9 : u[2] === 2 ? 9 : 5.4, big ? 2.6 : 1.8, 'rgba(20,40,10,.3)');
    c.save();
    c.translate(x, y);
    c.scale(f * size, size);
    const walk = moving && !o.calm() ? time / (u[2] === 2 ? 55 : big ? 190 : 95) + u[0] : 0;
    if (u[2] === 2) {
      // The horse.
      const hop = moving ? Math.abs(Math.sin(walk)) * 2.5 : 0;
      c.translate(0, -hop);
      c.lineCap = 'round';
      for (const [q, n] of [[-9, 0], [-6, 2], [6, 1], [9, 3]] as const) {
        const a = moving ? Math.sin(walk + n * 1.6) * 5 : 0;
        for (const [lw, cl] of [[4.4, INK], [3.1, '#7c3f12']] as const) {
          c.strokeStyle = cl;
          c.lineWidth = lw;
          c.beginPath();
          c.moveTo(q, -14);
          c.lineTo(q + a, -1);
          c.stroke();
        }
      }
      shape(c, [[-13, -20], [-20, -12], [-16, -20]], '#3b1d08', 0.7);
      c.strokeStyle = INK;
      c.lineWidth = 0.9;
      c.fillStyle = down(c, -26, -10, [0, '#b45309'], [1, '#7c3f12']);
      c.beginPath();
      c.ellipse(-1, -18, 14, 7, 0, 0, 7);
      c.fill();
      c.stroke();
      shape(c, [[7, -20], [14, -35], [19, -35], [25, -27], [22, -25], [17, -28], [13, -14]], '#a24a0c', 0.9);
      shape(c, [[8, -22], [13, -36], [16, -36], [11, -21]], '#3b1d08');
      oval(c, 18.4, -31.6, 1, 1.1, INK);
      shape(c, [[-8, -25.6], [6, -25.6], [7, -15], [-9, -15]], col.body, 0.7);
      c.translate(-1, -13);
    }
    const st = (n: number): P2 => [Math.cos(walk + n) * -6, Math.min(0, Math.sin(walk + n) * -4)];
    const seated = u[2] === 2;
    const archer = u[2] === 1;
    person(
      c,
      {
        hip: seated ? 13 : 18.5,
        lean: blow * 0.22 + (moving ? 0.08 : 0),
        hf: archer ? [11, 1] : [9 + blow * 6, big ? -10 + blow * 16 : 5 - blow * 3],
        hb: archer ? [mix(3, -3, u[4] > 20 ? 0 : 1), 1] : [6, 7],
        ff: seated ? [5, 1] : moving ? st(0) : [4.5, 0],
        fb: seated ? [2, 1] : moving ? st(Math.PI) : [-4.5, 0],
        aim: archer ? 0 : big ? -1.1 + blow * 1.7 : 0,
      },
      {
        skin: big ? '#a3b18a' : SKIN[i]!,
        top: col.body,
        topDark: col.dark,
        legs: big ? '#5b3413' : '#475569',
        boot: '#3b1d08',
        glove: big ? '#a3b18a' : '#cbd5e1',
        bulk: big ? 1.7 : 1.1,
        head(d) {
          if (big) d.scale(1.2, 1.2);
          face(d, big ? '#a3b18a' : SKIN[i]!);
          if (big) {
            shape(d, [[1, -1.6], [2, -4], [3, -1.6]], '#fff', 0.4);
            shape(d, [[-6, -8], [0, -12.4], [5.6, -9], [0, -9.4]], '#3f2a14', 0.6);
          } else if (archer) shape(d, [[-6.4, -2], [-6.4, -9.4], [-9.4, -14], [-1, -12.6], [5.4, -9.4], [0, -8], [-3, -1]], col.dark, 0.7);
          else HELM(d, '#cbd5e1', col.body);
        },
        hold(d) {
          d.lineCap = 'round';
          if (archer) {
            d.strokeStyle = '#7c2d12';
            d.lineWidth = 1.8;
            d.beginPath();
            d.arc(-5, 0, 10, -1.1, 1.1);
            d.stroke();
            d.strokeStyle = '#f8fafc';
            d.lineWidth = 0.6;
            d.beginPath();
            d.moveTo(-0.6, -9);
            d.lineTo(-7, 0);
            d.lineTo(-0.6, 9);
            d.stroke();
          } else if (big) {
            shape(d, [[-3, -2], [24, -5.4], [29, 0], [24, 5.4], [-3, 2]], '#92541c', 1);
            for (const q of [16, 22]) oval(d, q, 0, 1.4, 1.4, '#e2e8f0');
          } else {
            d.strokeStyle = INK;
            d.lineWidth = 2.6;
            d.beginPath();
            d.moveTo(-16, 1);
            d.lineTo(20, -1);
            d.stroke();
            d.strokeStyle = '#d6a75c';
            d.lineWidth = 1.4;
            d.stroke();
            shape(d, [[19, -4], [29, -1.4], [19, 1.6]], '#f1f5f9', 0.7);
          }
        },
      },
    );
    c.restore();
    life(c, x, y - (big ? 41 : u[2] === 2 ? 30 : 26) * (o.narrow ? 1.1 : 1) * (big ? 0.9 : 1), big ? 13 : 9, u[1] / kind.hp, i ? '#fb923c' : '#818cf8');
    if (archer && u[4] && since < 12) {
      const q = since / 12;
      const ax = x + f * mix(6, kind.reach - 6, q);
      const ay = y - 12 - Math.sin(q * Math.PI) * 5;
      c.strokeStyle = '#7c2d12';
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(ax, ay);
      c.lineTo(ax - f * 5, ay + (0.5 - q) * 2);
      c.stroke();
    }
  }; // prettier-ignore
  return {
    ratio: W / H,
    at: same,
    fx([, what, x0, l]) {
      const x = x0 + rim;
      const y = lane(l) - 9;
      if (what === 'punch') g.burst(x, y, 5, 34, ['#fff', GOLD], 0.9);
      else if (what === 'land') g.burst(x, y, 16, 50, ['#fff', '#cbd5e1', '#94a3b8'], 1.4);
      else if (what === 'smash') {
        show.hit(0.7);
        hurt[x0 > ARMY.w / 2 ? 1 : 0] = 1;
        g.burst(x, y, 12, 60, ['#e2e8f0', '#94a3b8', '#fb923c'], 1.3);
      } else if (what === 'tag' || what === 'roar') g.ring(x, y + 6, 11, '#fff', 300);
      else if (what === 'ko') {
        show.hit(1.8);
        for (const q of [0, 1, 2])
          g.burst(x, lane(q) - 12, 34, 110, ['#e2e8f0', '#94a3b8', GOLD, '#fb923c'], 2);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as ArmyState;
      const k = w / W;
      const bg = back.get(w, h, 'army', (d) => {
        d.scale(k, k);
        d.fillStyle = down(d, 0, top + 4, [0, '#7dd3fc'], [1, '#e0f2fe']);
        d.fillRect(0, 0, W, H);
        for (const [x, y, r] of [[52, 13, 4], [W - 60, 11, 5], [W / 2, 17, 3.4]] as const) cloud(d, x, y, r, '#fff');
        for (let n = 0; n < 10; n++) shape(d, [[n * 24 - 22, top + 4], [n * 24, top - 5 - some(n) * 9], [n * 24 + 22, top + 4]], n % 2 ? '#7fbf86' : '#94cf97');
        d.fillStyle = down(d, top, H, [0, '#8fd17f'], [1, '#4f9c4c']);
        d.fillRect(0, top + 2, W, H);
        for (const l of [0, 1, 2]) {
          const y = lane(l);
          d.fillStyle = '#b98f55';
          round(d, 2, y - 6, W - 4, 11.4, 4);
          d.fill();
          d.fillStyle = '#ecd6a4';
          round(d, 2, y - 5.4, W - 4, 9.6, 4);
          d.fill();
          for (let n = 0; n < 26; n++) oval(d, 6 + some(n + l * 40) * (W - 12), y - 4 + some(n + l * 40 + 9) * 7, 1.3, 0.6, 'rgba(120,80,30,.3)');
        }
        for (let n = 0; n < 40; n++) oval(d, some(n) * W, lane(n % 3) + 7 + some(n + 5) * 6, 1.6, 0.6, n % 2 ? '#a3e08f' : '#3f8a41');
        for (let n = 0; n < 7; n++) tree(d, 34 + n * ((W - 68) / 6), lane(n % 2) + 9.5, 2.6);
      }); // prettier-ignore
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(jx * 1.3, jy * 1.3);
      // One wall over all three roads, with a gate for each.
      s.p.forEach((r, i) => {
        const col = SEATS[i]!;
        hurt[i] = Math.max(0, hurt[i]! - dt / 260);
        const x = i ? W - rim + 1 : rim - 1;
        const f = i ? 1 : -1;
        const push = o.calm() ? 0 : Math.sin(time / 18) * hurt[i]!;
        c.save();
        c.translate(x + push, 0);
        c.scale(f, 1);
        const y0 = lane(0) - 25;
        c.fillStyle = r.hp <= 0 ? '#64748b' : '#cbd5e1';
        c.strokeStyle = INK;
        c.lineWidth = 0.9;
        c.fillRect(-3, y0, 30, H);
        c.strokeRect(-3, y0, 30, H);
        for (let n = 0; n < (H - y0) / 7; n++) for (let q = 0; q < 3; q++) {
          c.fillStyle = 'rgba(71,85,105,.22)';
          round(c, -1 + q * 8 + (n % 2) * 3, y0 + 3 + n * 7, 6, 4, 1);
          c.fill();
        }
        for (const l of [0, 1, 2]) {
          const y = lane(l);
          c.fillStyle = col.dark;
          c.beginPath();
          c.moveTo(-3.6, y + 4);
          c.lineTo(-3.6, y - 14);
          c.quadraticCurveTo(6, y - 16, 7, y - 5);
          c.lineTo(7, y + 4);
          c.fill();
        }
        shape(c, [[-5, y0], [3, y0 - 14], [11, y0]], col.body, 0.9);
        if (r.hp > 0 && r.hp < 45) for (const l of [0, 2]) glow(c, 3, lane(l) - 20, 9, '251,146,60', 0.6 + Math.sin(time / 90 + l) * 0.2);
        c.restore();
      }); // prettier-ignore
      const X = (i: number, d: number) => rim + (i ? ARMY.w - d : d);
      const me = s.p[o.seat]!;
      if (s.phase !== 'over') {
        // The road the next soldiers take.
        const y = lane(me.lane);
        c.fillStyle = `rgba(${SEATS[o.seat]!.glow},${0.3 + (o.calm() ? 0 : Math.sin(time / 200) * 0.08)})`;
        round(c, rim, y - 5.4, ARMY.w, 9.6, 3);
        c.fill();
        const f = o.seat ? -1 : 1;
        for (let n = 0; n < 3; n++) {
          const at = X(o.seat, 9 + n * 6 + (o.calm() ? 0 : (time / 110) % 6));
          shape(
            c,
            [
              [at, y - 4],
              [at + 3.6 * f, y - 0.6],
              [at, y + 2.8],
            ],
            '#fff',
            0.6,
          );
        }
      }
      for (const l of [0, 1, 2])
        s.p.forEach((r, i) => {
          for (const u of r.u)
            if (u[3] === l) troop(c, u, i, X(i, u[0]), lane(l) + (i ? 1.6 : 0), time, s.phase === 'play' && !u[4]); // prettier-ignore
        });
      g.draw(c, dt, 60);
      if (s.phase === 'play' && s.left < ARMY.rush && s.left > ARMY.rush - 130) plate(c, 'Double bread!', W / 2, top + 2, 7, '#fde047'); // prettier-ignore
      c.restore();
      hud(
        c,
        w,
        s.p.map((r) => ({
          bar: r.hp / ARMY.castle,
          small: r.bread / ARMY.bread,
          note: `Bread ${Math.floor(r.bread)}`,
        })),
      );
    },
  };
}

// ---------------------------------------------------------------- Kingdom Cards

const CARD_LOOK = [
  ['#c7d2fe', '#4f46e5'],
  ['#d9f99d', '#4d7c0f'],
  ['#fecaca', '#b91c1c'],
  ['#e2e8f0', '#475569'],
  ['#fed7aa', '#ea580c'],
  ['#fbcfe8', '#db2777'],
  ['#ddd6fe', '#5b21b6'],
  ['#a5f3fc', '#0e7490'],
] as const;
/** The picture on a card, 20 by 20 round 0,0. */
function cardPicture(c: Ctx, n: number) {
  c.lineCap = c.lineJoin = 'round';
  const line = (dots: readonly P2[], w: number, color: string) => {
    for (const [lw, cl] of [[w + 1.2, INK], [w, color]] as const) {
      c.strokeStyle = cl;
      c.lineWidth = lw;
      c.beginPath();
      for (const [x, y] of dots) c.lineTo(x, y);
      c.stroke();
    }
  }; // prettier-ignore
  if (n === 0) {
    shape(c, [[-1.6, 3], [-1.6, -7.4], [0, -10], [1.6, -7.4], [1.6, 3]], '#f8fafc', 0.8);
    line([[-4.4, 3.6], [4.4, 3.6]], 2, GOLD);
    line([[0, 4.6], [0, 8]], 1.8, '#92400e');
  } else if (n === 1) {
    for (const x of [-4.6, 0, 4.6]) {
      line([[x, 8], [x, -5]], 1.1, '#92400e');
      shape(c, [[x - 2, -4.6], [x, -9.4], [x + 2, -4.6]], '#f1f5f9', 0.7);
      shape(c, [[x - 2, 8.6], [x, 5], [x + 2, 8.6]], '#ef4444', 0.5);
    }
  } else if (n === 2) {
    shape(c, [[-9, 1], [-7, -8], [-2, -3], [2, -9], [4, -3], [10, -2], [9.4, 1.6], [4, 2.4], [6, 8.6], [-4, 8.6], [-3, 3]], '#ef4444', 0.9);
    shape(c, [[-3, 8.6], [-1.6, 3.4], [3, 3.2], [4, 8.6]], '#fde68a', 0.5);
    oval(c, 4.6, -1.2, 1.2, 1.2, '#fef08a');
    oval(c, 4.9, -1.2, 0.5, 0.9, INK);
    shape(c, [[9.4, 1], [13, 3.4], [9.6, 4], [7, 2]], '#fb923c');
  } else if (n === 3) {
    c.strokeStyle = INK;
    c.lineWidth = 0.8;
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) {
      c.fillStyle = (r + q) % 2 ? '#94a3b8' : '#cbd5e1';
      const x = -9 + q * 6 - (r % 2) * 2.4;
      round(c, Math.max(-9, x), -3 + r * 4, Math.min(5.6, 9 - x), 3.6, 0.8);
      c.fill();
      c.stroke();
    }
    c.fillStyle = '#e2e8f0';
    for (const x of [-9, -2.6, 4]) {
      c.fillRect(x, -8, 4.4, 4.4);
      c.strokeRect(x, -8, 4.4, 4.4);
    }
  } else if (n === 4) {
    for (const [k, cl] of [[1, '#ef4444'], [0.68, '#fb923c'], [0.38, '#fef08a']] as const) {
      c.beginPath();
      c.moveTo(0, 9);
      c.bezierCurveTo(-9 * k, 9, -9 * k, 9 - 9 * k, -3 * k, 9 - 13 * k);
      c.quadraticCurveTo(-1 * k, 9 - 9 * k, 0, 9 - 18.6 * k);
      c.quadraticCurveTo(3 * k, 9 - 12 * k, 5 * k, 9 - 11 * k);
      c.bezierCurveTo(9 * k, 9 - 5 * k, 7 * k, 9, 0, 9);
      c.fillStyle = cl;
      c.fill();
      if (k === 1) {
        c.strokeStyle = INK;
        c.lineWidth = 0.8;
        c.stroke();
      }
    }
  } else if (n === 5) {
    shape(c, [[-1.8, -8], [1.8, -8], [1.8, -3], [6.6, 4], [5, 8.6], [-5, 8.6], [-6.6, 4], [-1.8, -3]], '#fce7f3', 0.9);
    shape(c, [[-4.2, 2], [4.2, 2], [6, 4.4], [4.6, 7.8], [-4.6, 7.8], [-6, 4.4]], '#ec4899');
    heart(c, 0, 4.6, 2.1, '#fff');
    c.fillStyle = '#92400e';
    c.fillRect(-2.2, -10, 4.4, 2.6);
  } else if (n === 6) {
    shape(c, [[-7, 8.6], [-6.6, -1], [0, -9.6], [6.6, -1], [7, 8.6]], '#4c1d95', 0.9);
    oval(c, 0, -0.6, 4.4, 4.6, '#1e1b3a');
    for (const x of [-1.8, 1.8]) oval(c, x, -0.8, 1.1, 0.8, '#fef08a');
    ball(c, 5.4, 6.4, 3, '#cffafe', '#0891b2');
  } else {
    oval(c, 0, -1.6, 7.6, 8.2, INK);
    oval(c, 0, -1.6, 6.9, 7.5, GOLD);
    oval(c, 0, -1.6, 5.2, 5.8, down(c, -8, 5, [0, '#ecfeff'], [1, '#22d3ee']));
    line([[-2.6, -1], [1.6, -5]], 1, '#fff');
    line([[0, 6.6], [0, 9.6]], 2, '#b45309');
  }
} // prettier-ignore
function card(c: Ctx, n: number, x: number, y: number, w: number, o: { dim?: boolean; back?: string; name?: boolean; pay?: boolean } = {}) {
  const h = w * 1.36;
  const [light, dark] = CARD_LOOK[n]!;
  c.fillStyle = 'rgba(2,6,23,.35)';
  round(c, x - w / 2 + w * 0.03, y - h / 2 + w * 0.06, w, h, w * 0.13);
  c.fill();
  c.fillStyle = '#fffbeb';
  c.strokeStyle = o.back ?? INK;
  c.lineWidth = w * 0.05;
  round(c, x - w / 2, y - h / 2, w, h, w * 0.13);
  c.fill();
  c.stroke();
  c.fillStyle = down(c, y - h / 2, y + h / 2, [0, light], [1, dark]);
  round(c, x - w * 0.43, y - h / 2 + w * 0.07, w * 0.86, h - w * 0.14 - (o.name ? w * 0.24 : 0), w * 0.09);
  c.fill();
  c.save();
  c.translate(x, y - (o.name ? w * 0.05 : 0));
  c.scale(w / 30, w / 30);
  cardPicture(c, n);
  c.restore();
  if (o.name) text(c, DECK[n]!.name, x, y + h / 2 - w * 0.1, w * 0.205, '#1e293b', 'center', false);
  if (o.pay) {
    shape(c, [[x - w * 0.46, y - h * 0.56], [x - w * 0.24, y - h * 0.4], [x - w * 0.46, y - h * 0.24], [x - w * 0.68, y - h * 0.4]].map(([a, b]) => [a! + w * 0.08, b!] as P2), '#0891b2', w * 0.04);
    text(c, String(DECK[n]!.cost), x - w * 0.38, y - h * 0.345, w * 0.24, '#fff', 'center', false);
  }
  if (o.dim) {
    c.fillStyle = 'rgba(15,23,42,.4)';
    round(c, x - w / 2, y - h / 2, w, h, w * 0.13);
    c.fill();
  }
} // prettier-ignore

export function cardsPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const W = o.narrow ? 160 : 200;
  const H = o.narrow ? 150 : 128;
  const mid = W / 2;
  const floor = o.narrow ? 84 : 74;
  const kx = (i: number) => (i ? W - (o.narrow ? 24 : 34) : o.narrow ? 24 : 34);
  const lunge = [0, 0];
  let flash = 0;
  let color = '#fff';
  const ruler = (c: Ctx, i: number, s: CardsState, time: number, won: boolean, lost: boolean) => {
    const r = s.p[i]!;
    const col = SEATS[i]!;
    const f = i ? -1 : 1;
    const x = kx(i) + lunge[i]! * 9 * f;
    const sore = r.sore < 16 ? 1 - r.sore / 16 : 0;
    // The throne behind.
    c.fillStyle = col.dark;
    c.strokeStyle = INK;
    c.lineWidth = 0.9;
    round(c, kx(i) - 11, floor - 46, 22, 46, 5);
    c.fill();
    c.stroke();
    c.fillStyle = col.body;
    round(c, kx(i) - 8, floor - 42, 16, 30, 4);
    c.fill();
    crownShape(c, kx(i), floor - 48, 4);
    oval(c, x, floor + 0.6, 13, 3, 'rgba(15,23,42,.35)');
    c.save();
    c.translate(x - sore * 4 * f, floor);
    c.scale(f, 1);
    if (lost) {
      c.translate(-8, 0);
      c.rotate(-1.2);
    } else if (won) c.translate(0, o.calm() ? 0 : -Math.abs(Math.sin(time / 140)) * 6);
    const cast = r.q.length ? 1 : 0;
    const wave = o.calm() ? 0 : Math.sin(time / 260 + i) * 1.2;
    person(
      c,
      { hip: 18, lean: sore * -0.3 + lunge[i]! * 0.3, hf: won ? [7, -20] : [mix(8, 12, cast), mix(6, -4, cast) + wave], hb: won ? [-7, -19] : [-4, 8], ff: [5, 0], fb: [-4, 0], aim: won ? -1.4 : -0.5 - cast * 0.4 },
      {
        skin: SKIN[i]!,
        top: col.body,
        topDark: col.dark,
        legs: '#f8fafc',
        boot: '#78350f',
        glove: '#fef3c7',
        bulk: 1.3,
        head(d) {
          d.scale(1.12, 1.12);
          face(d, SKIN[i]!, sore > 0.2);
          if (i) shape(d, [[-6, -3], [-8, 6], [-3, 7], [-3.4, -2]], '#18181b', 0.6);
          else shape(d, [[-4.4, -1.4], [5.4, -2.4], [4.4, 3.6], [0, 5.4], [-3.4, 3]], '#d97706', 0.7);
          crownShape(d, 0, -12, 5.4);
        },
        chest(d) {
          d.fillStyle = '#fff';
          round(d, -7, -16.4, 14, 3.6, 1.8);
          d.fill();
          for (const q of [-4, 0, 4]) oval(d, q, -14.6, 0.6, 0.9, INK);
          oval(d, 0.6, -7, 1.9, 2.4, GOLD);
        },
        hold(d) {
          d.strokeStyle = INK;
          d.lineWidth = 2.6;
          d.beginPath();
          d.moveTo(-5, 0);
          d.lineTo(12, 0);
          d.stroke();
          d.strokeStyle = GOLD;
          d.lineWidth = 1.5;
          d.stroke();
          ball(d, 14, 0, 2.7, '#fff', col.body);
        },
      },
    );
    c.restore();
    if (r.burn && !lost) for (let n = 0; n < 3; n++) {
      const q = o.calm() ? 0.5 : (time / 420 + n * 0.33) % 1;
      oval(c, x - 6 + n * 6, floor - 8 - q * 22, 2.6 * (1 - q) + 0.6, 4 * (1 - q) + 0.8, n % 2 ? '#fb923c' : '#fde047');
    }
    if (r.wall) {
      const n = Math.ceil(r.wall / 2);
      for (let q = 0; q < n; q++) {
        c.fillStyle = q % 2 ? '#94a3b8' : '#cbd5e1';
        c.strokeStyle = INK;
        c.lineWidth = 0.7;
        round(c, x + f * 15 - 4, floor - 7 - q * 7, 8, 6.6, 1.2);
        c.fill();
        c.stroke();
      }
    }
    if (r.mirror) {
      c.globalAlpha = Math.min(1, r.mirror / 14);
      oval(c, x + f * 17, floor - 20, 4, 19, GOLD);
      oval(c, x + f * 17, floor - 20, 2.9, 17, '#a5f3fc');
      oval(c, x + f * 16.4, floor - 25, 0.8, 7, '#fff');
      c.globalAlpha = 1;
    }
  }; // prettier-ignore
  return {
    ratio: W / H,
    at: same,
    fx([, what, x0]) {
      const i = x0 > 0 ? 1 : 0;
      const x = kx(i);
      const y = floor - 22;
      const say = (cl: string, n: number, colors: string[]) => {
        flash = 1;
        color = cl;
        show.hit(n);
        g.burst(x, y, 20 + n * 16, 60 + n * 30, colors, 1.4);
      };
      if (what === 'slash') {
        lunge[1 - i] = 1;
        say('#c7d2fe', 0.7, ['#fff', '#c7d2fe']);
      } else if (what === 'roar') say('#ef4444', 1.8, ['#ef4444', '#fb923c', '#fef08a']);
      else if (what === 'fire') say('#fb923c', 0.8, ['#fb923c', '#fef08a']);
      else if (what === 'dash') say('#a78bfa', 0.4, ['#22d3ee', '#a78bfa']);
      else if (what === 'shot') g.burst(mid, y - 10, 12, 60, ['#d9f99d', '#fff'], 1);
      else if (what === 'break') g.ring(x, y, 20, '#fecaca', 340);
      else if (what === 'block')
        g.burst(x + (i ? -15 : 15), y, 16, 60, ['#cbd5e1', '#64748b'], 1.5);
      else if (what === 'ward') g.ring(x + (i ? -15 : 15), y, 16, '#e2e8f0', 340);
      else if (what === 'parry') {
        g.ring(x + (i ? -17 : 17), y, 24, '#67e8f9', 420);
        g.burst(x + (i ? -17 : 17), y, 18, 70, ['#cffafe', '#fff'], 1);
      } else if (what === 'orb') g.burst(x, y, 24, 40, ['#f9a8d4', '#fff', '#4ade80'], 1.4);
      else if (what === 'ko') say('#fff', 1.6, [GOLD, '#fff', '#fca5a5']);
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as CardsState;
      const k = w / W;
      flash = Math.max(0, flash - dt / 300);
      for (const i of [0, 1]) lunge[i] = Math.max(0, lunge[i]! - dt / 260);
      const bg = back.get(w, h, 'cards', (d) => {
        d.scale(k, k);
        d.fillStyle = down(d, 0, floor, [0, '#312e81'], [1, '#6d28d9']);
        d.fillRect(0, 0, W, H);
        for (let n = 0; n < 6; n++) {
          const x = (n + 0.5) * (W / 6);
          d.fillStyle = 'rgba(255,255,255,.07)';
          d.fillRect(x - 4, 0, 8, floor);
          if (n > 0 && n < 5) {
            d.fillStyle = down(d, 22, 52, [0, '#fde68a'], [1, '#f472b6']);
            d.beginPath();
            const a = n * (W / 6);
            d.moveTo(a - 5, 54);
            d.lineTo(a - 5, 34);
            d.arc(a, 34, 5, Math.PI, 0);
            d.lineTo(a + 5, 54);
            d.fill();
            d.strokeStyle = '#1e1b4b';
            d.lineWidth = 1;
            d.stroke();
            glow(d, a, 40, 14, '253,230,138', 0.35);
          }
        }
        d.fillStyle = down(d, floor - 4, H, [0, '#7f1d1d'], [0.25, '#451a03'], [1, '#1c0a02']);
        d.fillRect(0, floor - 4, W, H);
        shape(d, [[mid - 60, floor - 4], [mid + 60, floor - 4], [mid + 84, floor + 8], [mid - 84, floor + 8]], '#b91c1c');
        d.fillStyle = GOLD;
        d.fillRect(mid - 84, floor + 7.4, 168, 1);
      }); // prettier-ignore
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(jx * 1.4, jy * 1.4);
      const end = s.phase === 'over' ? s.won : s.phase === 'point' ? s.last : null;
      for (const i of [0, 1]) ruler(c, i, s, time, end === i, end === 1 - i);
      // What is on its way, with the time it still needs round it.
      s.p.forEach((r, i) => {
        r.q.forEach(([n, wait], q) => {
          const size = 15;
          const x = mid + (i ? 1 : -1) * (10 + (q % 2) * 17);
          const y = floor - 26 + (q > 1 ? 21 : 0) - (o.narrow ? 6 : 0);
          const full = DECK[n]!.wind;
          const hot = DECK[n]!.hit >= 5 && i !== o.seat && !o.calm() ? 1 + Math.sin(time / 90) * 0.05 : 1; // prettier-ignore
          card(c, n, x, y, size * hot, { back: SEATS[i]!.body });
          c.fillStyle = 'rgba(15,23,42,.8)';
          round(c, x - 7.5, y + 11.4, 15, 2.6, 1.3);
          c.fill();
          c.fillStyle = SEATS[i]!.light;
          round(c, x - 7.1, y + 11.8, Math.max(1.8, 14.2 * (1 - wait / full)), 1.8, 0.9);
          c.fill();
        });
      });
      g.draw(c, dt, 50);
      if (flash > 0) {
        c.globalAlpha = flash * 0.16;
        c.fillStyle = color;
        c.fillRect(-5, -5, W + 10, floor + 5);
        c.globalAlpha = 1;
      }
      const me = s.p[o.seat]!;
      const foe = s.p[1 - o.seat]!;
      // The other one's cards lie open too.
      const small = 9.5;
      foe.hand.forEach((n, q) => {
        // Beside the own ones where there is room, else above them.
        const x = o.narrow
          ? kx(1 - o.seat) + (q - 1.5) * (small + 1.6)
          : mid + (o.seat ? -1 : 1) * (W / 2 - 9.5 - (q % 2) * (small + 1.6));
        card(c, n, x, floor + (o.narrow ? 10.5 : 18 + (q >> 1) * 15), small, {
          dim: foe.mana < DECK[n]!.cost,
        });
      });
      const y0 = floor + (o.narrow ? 45 : 32);
      const cw = o.narrow ? 32 : 29;
      const x0 = mid;
      for (let n = 0; n < CARDS.mana; n++) {
        const x = x0 + (n - 4.5) * 6.4;
        const y = y0 - cw * 0.68 - 6.4;
        const fill = Math.max(0, Math.min(1, me.mana - n));
        shape(
          c,
          [
            [x, y - 3.8],
            [x + 2.6, y],
            [x, y + 3.8],
            [x - 2.6, y],
          ],
          'rgba(15,23,42,.75)',
          0.5,
        );
        if (fill > 0.05) shape(c, [[x, y - 3.4 * fill], [x + 2.3 * fill, y], [x, y + 3.4 * fill], [x - 2.3 * fill, y]], fill >= 1 ? '#22d3ee' : '#0e7490'); // prettier-ignore
      }
      me.hand.forEach((n, q) => {
        const can = me.mana >= DECK[n]!.cost && me.q.length < CARDS.table;
        const x = x0 + (q - 1.5) * (cw + (o.narrow ? 5 : 6));
        card(c, n, x, y0 - (can ? 1.2 : 0), cw, { dim: !can, name: true, pay: true, ...(can ? { back: GOLD } : {}) }); // prettier-ignore
        if (!o.narrow) plate(c, String(q + 1), x + cw * 0.36, y0 - cw * 0.5, 4.6);
      });
      c.restore();
      hud(
        c,
        w,
        s.p.map((r) => ({
          bar: r.hp / CARDS.hp,
          small: r.mana / CARDS.mana,
          smallColor: ['#67e8f9', '#0891b2'] as const,
          note: `${Math.max(0, r.hp)} hearts`,
        })),
      );
    },
  };
}

// ---------------------------------------------------------------- Hex Empire

export function hexPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const R = 9.6;
  const DX = R * Math.sqrt(3);
  const DY = R * 1.5;
  const rim = 6;
  const top = 15;
  const W = DX * (HEX.cols + 0.5) + rim * 2;
  const H = DY * (HEX.rows - 1) + R * 2 + top + rim + 3;
  const mid = (n: number) => {
    const row = Math.floor(n / HEX.cols);
    return {
      x: rim + DX * ((n % HEX.cols) + 0.5 + (row % 2) * 0.5),
      y: top + R + DY * row,
    };
  };
  const six = (c: Ctx, x: number, y: number, r: number) => {
    c.beginPath();
    for (let i = 0; i < 6; i++) c.lineTo(x + Math.cos((i + 0.5) * (TAU / 6)) * r, y + Math.sin((i + 0.5) * (TAU / 6)) * r); // prettier-ignore
    c.closePath();
  };
  /** Where the cursors are on the screen: they glide. */
  const seen: { x: number; y: number }[] = [];
  /** A field that changed hands lights up. */
  const lit = new Array<number>(HEX_CELLS).fill(0);
  let was = '';
  const TOPS = [
    ['#a5b4fc', '#6366f1', '#3730a3'],
    ['#fdba74', '#f97316', '#9a3412'],
    ['#d9e8c0', '#b4cf90', '#7f9b5c'],
  ] as const;
  return {
    ratio: W / H,
    at: same,
    fx([, what, n]) {
      const p = mid(n);
      if (what === 'ko') {
        show.hit(1.8);
        g.burst(p.x, p.y, 70, 120, [GOLD, '#fff', '#f87171'], 1.9);
        g.ring(p.x, p.y, 36, GOLD, 560);
      } else if (what === 'catch') {
        g.burst(p.x, p.y, 26, 64, [GOLD, '#fff'], 1.3);
        g.ring(p.x, p.y, 16, '#fff', 380);
      } else if (what === 'slash') {
        show.hit(0.35);
        g.burst(p.x, p.y, 12, 50, ['#fff', '#fca5a5'], 1.1);
      } else if (what === 'block') g.burst(p.x, p.y, 12, 44, ['#94a3b8', '#fff'], 1.1);
      else if (what === 'tag') g.ring(p.x, p.y, 24, '#fff', 380);
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as HexState;
      const k = w / W;
      const f = hexRead(s.g);
      f.forEach((q, n) => {
        const before = was.charCodeAt(n * 2);
        if (was && (before - 48) % 3 !== q.who) lit[n] = 1;
        else lit[n] = Math.max(0, lit[n]! - dt / 420);
      });
      was = s.g;
      const bg = back.get(w, h, 'hex', (d) => {
        d.scale(k, k);
        d.fillStyle = down(d, 0, H, [0, '#0e7490'], [1, '#155e75']);
        d.fillRect(0, 0, W, H);
        for (let n = 0; n < 46; n++) {
          d.strokeStyle = 'rgba(207,250,254,.2)';
          d.lineWidth = 0.8;
          d.beginPath();
          d.arc(some(n) * W, some(n + 60) * H, 2.4, 3.5, 5.9);
          d.stroke();
        }
      });
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(jx, jy);
      c.lineJoin = 'round';
      // First what is under the land, then the land itself.
      f.forEach((_, n) => {
        const p = mid(n);
        c.fillStyle = 'rgba(8,47,73,.5)';
        six(c, p.x, p.y + 3.6, R + 0.6);
        c.fill();
      });
      f.forEach((q, n) => {
        const p = mid(n);
        const [light, body, dark] = q.kind === 'rock' ? (['#cbd5e1', '#94a3b8', '#475569'] as const) : TOPS[q.who]!; // prettier-ignore
        const up = lit[n]! * (o.calm() ? 0 : 2.2);
        c.fillStyle = dark;
        six(c, p.x, p.y + 2, R - 0.3);
        c.fill();
        c.fillStyle = down(c, p.y - R - up, p.y + R - up, [0, light], [1, body]);
        six(c, p.x, p.y - up, R - 0.5);
        c.fill();
        if (lit[n]) {
          c.globalAlpha = lit[n]! * 0.7;
          c.fillStyle = '#fff';
          c.fill();
          c.globalAlpha = 1;
        }
        if (q.kind === 'rock') {
          shape(c, [[p.x - 7, p.y + 4], [p.x - 2.6, p.y - 7], [p.x + 0.6, p.y - 1.4], [p.x + 3, p.y - 5], [p.x + 7, p.y + 4]], '#64748b', 0.6); // prettier-ignore
          shape(
            c,
            [
              [p.x - 4.2, p.y - 3],
              [p.x - 2.6, p.y - 7],
              [p.x - 0.8, p.y - 3.6],
            ],
            '#fff',
          );
        } else if (q.kind === 'castle')
          castle(c, p.x, p.y + 0.6 - up, 0.38, TOPS[q.who]![1], TOPS[q.who]![2]); // prettier-ignore
        else if (q.kind === 'town')
          for (const [dx, dy, z] of [
            [-4, -1.6, 1],
            [3.6, -2.2, 0.85],
          ] as const) {
            c.fillStyle = '#fef3c7';
            c.strokeStyle = INK;
            c.lineWidth = 0.4;
            c.fillRect(p.x + dx - 2.2 * z, p.y + dy - 2.4 * z - up, 4.4 * z, 3.8 * z);
            c.strokeRect(p.x + dx - 2.2 * z, p.y + dy - 2.4 * z - up, 4.4 * z, 3.8 * z);
            shape(c, [[p.x + dx - 3 * z, p.y + dy - 2.2 * z - up], [p.x + dx, p.y + dy - 5.6 * z - up], [p.x + dx + 3 * z, p.y + dy - 2.2 * z - up]], q.who === 2 ? '#dc2626' : TOPS[q.who]![2], 0.4); // prettier-ignore
          }
        if (q.men && q.kind !== 'rock') {
          const low = q.kind === 'land' ? 2.4 : 6.6;
          const size = o.narrow ? 7 : 6.2;
          text(
            c,
            String(q.men),
            p.x,
            p.y + low - up + (q.kind === 'land' ? 0 : -0.2),
            size,
            '#fff',
          );
        }
      });
      // Both cursors; the own one brighter.
      for (const i of [1 - o.seat, o.seat]) {
        const r = s.p[i]!;
        const to = mid(r.at);
        const at = (seen[i] ??= { ...to });
        const q = 1 - Math.exp(-dt / 45);
        at.x = mix(at.x, to.x, q);
        at.y = mix(at.y, to.y, q);
        const b = o.calm() ? 0 : Math.sin(time / 160) * 0.5;
        c.lineWidth = i === o.seat ? 2.2 : 1.4;
        c.strokeStyle = INK;
        six(c, at.x, at.y, R + 0.4 + b);
        c.stroke();
        c.lineWidth = i === o.seat ? 1.4 : 0.8;
        c.strokeStyle = i === o.seat ? '#fef08a' : SEATS[i]!.light;
        c.stroke();
        if (i === o.seat && s.phase !== 'over') {
          const y = at.y - R - 2.4 + b;
          if (at.y > top + R * 2) shape(c, [[at.x - 3, y - 3.6], [at.x + 3, y - 3.6], [at.x, y]], '#fff', 0.7); // prettier-ignore
        }
      }
      g.draw(c, dt);
      // Land and soldiers of each.
      const men = [0, 1].map((i) => f.reduce((n, q) => n + (q.who === i ? q.men : 0), 0));
      const all = Math.max(1, s.score[0]! + s.score[1]!);
      const long = W * 0.34;
      c.fillStyle = 'rgba(15,23,42,.8)';
      round(c, W / 2 - long / 2 - 1, 4, long + 2, 6.4, 3.2);
      c.fill();
      const a = long * ease(s.score[0]! / all);
      c.fillStyle = SEATS[0]!.body;
      round(c, W / 2 - long / 2, 5, Math.max(4.4, a), 4.4, 2.2);
      c.fill();
      c.fillStyle = SEATS[1]!.body;
      round(c, W / 2 - long / 2 + a, 5, Math.max(4.4, long - a), 4.4, 2.2);
      c.fill();
      for (const i of [0, 1])
        text(c, `${men[i]} soldiers`, i ? W - 5 : 5, 10, 6, SEATS[i]!.light, i ? 'right' : 'left', false); // prettier-ignore
      c.restore();
    },
  };
}
