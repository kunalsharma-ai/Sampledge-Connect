/** Mahjong Pairs (docs/games-sports.md → Mahjong Pairs): tiles with depth, our own faces. */
import {
  TICKS_PER_SEC,
  TILE_LAYOUTS,
  tileFree,
  tilesTicks,
  type TilesState,
} from '@sampledge/contracts';
import { chips } from './action.js';
import { H, W, disc, oval, rr, sky, text, type Ctx } from './kit.js';
import type { Painter } from './realtime.js';

const RED = '#c81e3a';
const BLUE = '#1d4f91';
const GREEN = '#15803d';
const DOTS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[0, -1], [0, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  7: [[-1, -1], [0, -1], [1, -1], [-1, 0.4], [1, 0.4], [-1, 1.2], [1, 1.2]],
  8: [[-1, -1.2], [1, -1.2], [-1, -0.4], [1, -0.4], [-1, 0.4], [1, 0.4], [-1, 1.2], [1, 1.2]],
  9: [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]],
}; // prettier-ignore
/** Draws a face in a box `w` × `h` around 0, 0. */
export function tileFace(c: Ctx, f: number, w: number, h: number) {
  const n = (f % 9) + 1;
  if (f < 9) {
    const r = n === 1 ? w * 0.3 : n < 5 ? w * 0.15 : w * 0.115;
    DOTS[n]!.forEach(([x, y], i) => {
      const color = [BLUE, GREEN, RED][(i + n) % 3]!;
      disc(c, x * w * 0.27, y * h * 0.29, r, color);
      disc(c, x * w * 0.27, y * h * 0.29, r * 0.55, '#fffdf5');
      disc(c, x * w * 0.27, y * h * 0.29, r * 0.3, color);
    });
  } else if (f < 18) {
    // Canes, each with two knots.
    DOTS[n]!.forEach(([x, y], i) => {
      const [cx, cy, l] = [x * w * 0.27, y * h * 0.29, n === 1 ? h * 0.6 : n < 5 ? h * 0.34 : h * 0.23]; // prettier-ignore
      rr(c, cx - w * 0.05, cy - l / 2, w * 0.1, l, w * 0.05, n % 2 && i === n >> 1 ? RED : GREEN);
      rr(c, cx - w * 0.075, cy - w * 0.03, w * 0.15, w * 0.06, 2, '#bbf7d0');
    });
  } else if (f < 27) {
    text(c, String(n), 0, -h * 0.13, h * 0.46, BLUE);
    rr(c, -w * 0.28, h * 0.2, w * 0.56, h * 0.06, 2, RED);
    rr(c, -w * 0.18, h * 0.31, w * 0.36, h * 0.06, 2, RED);
  } else if (f < 31) {
    // The four winds: a compass needle.
    const k = f - 27;
    c.save();
    c.rotate((k * Math.PI) / 2);
    c.beginPath();
    c.moveTo(0, -h * 0.36);
    c.lineTo(w * 0.17, h * 0.05);
    c.lineTo(-w * 0.17, h * 0.05);
    c.fillStyle = [RED, GREEN, BLUE, '#7c3aed'][k]!;
    c.fill();
    c.restore();
    disc(c, 0, 0, w * 0.17, '#fffdf5');
    text(c, 'NESW'[k]!, 0, 1, h * 0.24, '#1f2937');
  } else {
    // Five flowers with 4 to 8 petals.
    const petals = f - 27;
    const color = ['#db2777', '#ea580c', '#7c3aed', '#0284c7', '#ca8a04'][f - 31]!;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      oval(c, Math.sin(a) * w * 0.2, -Math.cos(a) * w * 0.2, w * 0.1, w * 0.17, color, a);
    }
    disc(c, 0, 0, w * 0.1, '#fde047');
  }
}

export const tilesPainter = (): Painter<TilesState> => {
  let cursor: number | null = null;
  const frame = (s: TilesState) => {
    const spots = TILE_LAYOUTS[s.table];
    const [wide, high] = [Math.max(...spots.map((t) => t.x)) / 2 + 1, Math.max(...spots.map((t) => t.y)) / 2 + 1]; // prettier-ignore
    const w = Math.min(56, (W - 60) / wide, ((H - 96) / high) * 0.86);
    const h = w / 0.86;
    const at = (i: number) => {
      const t = spots[i]!;
      return { x: W / 2 + (t.x / 2 - wide / 2) * w - t.z * w * 0.1, y: 78 + (H - 92 - high * h) / 2 + (t.y / 2) * h - t.z * h * 0.12, w, h }; // prettier-ignore
    };
    return { spots, at };
  };
  const free = (s: TilesState, i: number) =>
    s.faces[i]! >= 0 && tileFree(TILE_LAYOUTS[s.table], (j) => s.faces[j]! >= 0, i);
  return {
    label: 'Mahjong Pairs',
    mood: 'calm',
    scene: 'tiles',
    keys: { ArrowLeft: 1, a: 1, ArrowRight: 2, d: 2, ArrowUp: 4, w: 4, ArrowDown: 8, s: 8, ' ': 16, Enter: 16, h: 32, x: 64 }, // prettier-ignore
    pad: [
      ['💡 Hint', 'Show a pair', 32, 'left'],
      ['🔀 Shuffle', 'Shuffle the tiles', 64, 'right'],
    ],
    tap(bit, s) {
      if (bit === 32) return { hint: true };
      if (bit === 64) return { mix: true };
      if (bit === 16) return cursor === null || !free(s, cursor) ? null : { pick: cursor };
      // Arrows step to the nearest free tile that way.
      const { spots, at } = frame(s);
      const from = cursor === null ? { x: W / 2, y: H / 2 } : at(cursor);
      const [dx, dy] = [bit === 2 ? 1 : bit === 1 ? -1 : 0, bit === 8 ? 1 : bit === 4 ? -1 : 0];
      let best = Infinity;
      let next = cursor;
      spots.forEach((_, i) => {
        if (i === cursor || !free(s, i)) return;
        const q = at(i);
        const along = (q.x - from.x) * dx + (q.y - from.y) * dy;
        const off = Math.abs((q.x - from.x) * dy) + Math.abs((q.y - from.y) * dx);
        if (along > 4 && along + off * 2 < best) [best, next] = [along + off * 2, i];
      });
      cursor = next;
      return null;
    },
    press({ x, y }, s) {
      const { spots, at } = frame(s);
      let hit: number | null = null;
      spots.forEach((t, i) => {
        if (s.faces[i]! < 0) return;
        const q = at(i);
        if (x < q.x || x > q.x + q.w || y < q.y || y > q.y + q.h) return;
        if (hit === null || t.z > spots[hit]!.z) hit = i;
      });
      cursor = null;
      return hit === null ? null : { pick: hit };
    },
    choose(i) {
      cursor = null;
      return { pick: i };
    },
    focus: () => cursor,
    say(e, sp, s) {
      if (e.k === 'gem' && s.chain > 1) sp.label(W / 2, H * 0.4, `${s.chain} quick pairs!`, '#fde047'); // prettier-ignore
      else if (e.k === 'dice') sp.label(W / 2, H * 0.4, e.x ? 'No pairs left: shuffled for you' : 'Shuffled', '#a5f3fc'); // prettier-ignore
    },
    fx(e, sp, s) {
      if (e.k === 'gem') {
        const { at } = frame(s);
        for (const i of [e.x, e.y]) {
          const q = at(i);
          sp.burst(q.x + q.w / 2, q.y + q.h / 2, ['#fde047', '#a5f3fc', '#fda4af'], 9, 120);
        }
        if (s.chain > 1) sp.label(W / 2, H * 0.4, `${s.chain} quick pairs!`, '#fde047');
      } else if (e.k === 'dice') sp.label(W / 2, H * 0.4, e.x ? 'No pairs left: shuffled for you' : 'Shuffled', '#a5f3fc'); // prettier-ignore
    },
    draw({ c, s, time, dt, sparks }) {
      sky(c, ['#0b3b34', '#0f5148', '#0b3b34']);
      for (let i = 0; i < 26; i++) oval(c, (i * 137) % W, (i * 211) % H, 60, 30, 'rgba(255,255,255,.018)', i); // prettier-ignore
      const { spots, at } = frame(s);
      const order = spots.map((_, i) => i).filter((i) => s.faces[i]! >= 0);
      order.sort((a, b) => spots[a]!.z - spots[b]!.z || spots[b]!.x - spots[a]!.x || spots[a]!.y - spots[b]!.y); // prettier-ignore
      for (const i of order) {
        const q = at(i);
        const open = free(s, i);
        const deep = q.w * 0.12;
        rr(c, q.x + deep + 2, q.y + deep + 3, q.w - 2, q.h - 2, 7, 'rgba(0,0,0,.28)');
        rr(c, q.x + deep, q.y + deep, q.w - 2, q.h - 2, 7, '#0f9f6e');
        rr(c, q.x + deep / 2, q.y + deep / 2, q.w - 2, q.h - 2, 7, '#e7dcc0');
        const hot = s.pick === i;
        const shown = s.hint?.includes(i) && Math.sin(time / 140) > -0.2;
        rr(c, q.x, q.y, q.w - 2, q.h - 2, 7, hot ? '#fde68a' : shown ? '#bae6fd' : open ? '#fffdf5' : '#d9d2bd'); // prettier-ignore
        c.save();
        c.translate(q.x + q.w / 2 - 1, q.y + q.h / 2 - 1);
        if (!open) c.globalAlpha = 0.55;
        tileFace(c, s.faces[i]!, q.w - 8, q.h - 8);
        c.restore();
        if (hot || cursor === i) {
          c.lineWidth = 3;
          c.strokeStyle = cursor === i ? '#6366f1' : '#f59e0b';
          c.beginPath();
          c.roundRect(q.x, q.y, q.w - 2, q.h - 2, 7);
          c.stroke();
        }
      }
      sparks.draw(c, dt);
    },
    hud({ c, s }) {
      const left = Math.max(0, Math.ceil((tilesTicks(s) - s.tick) / TICKS_PER_SEC));
      chips(
        c,
        [[String(s.pts), 'points'], [String(s.faces.filter((f) => f >= 0).length), 'tiles left'], [String(s.hints), 'hints'], [String(s.mixes), 'shuffles']],
        [`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, 'time left', left < 20],
      ); // prettier-ignore
    },
  };
};
