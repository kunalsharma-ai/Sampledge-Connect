/** Tag Titans, Blade Duel and Monster Mash: seen from the side, the camera follows the fight. */
import {
  BLADE,
  MON,
  PAIR,
  TAG,
  type Blader,
  type BladeState,
  type MonState,
  type Monster,
  type TagSide,
  type TagState,
} from '@sampledge/contracts';
import type { Ctx } from './kit.js';
import { SEATS, ball, round, type LivePaint, type PaintOptions } from './live-paint.js';
import { Backdrop, INK, Show, TAU, cloud, down, ease, face, glow, hud, limb, mix, oval, person, shape, some, stride, you, type Look, type P2, type Pose } from './duel-art.js'; // prettier-ignore

const same = (x: number, y: number) => ({ x, y });
type Seat = (typeof SEATS)[number];

// ---------------------------------------------------------------- Tag Titans

const GOLD = '#facc15';
const volt = (s: Seat, sore: boolean): Look => ({
  skin: '#f2c29b',
  top: s.body,
  topDark: s.dark,
  legs: '#334155',
  boot: '#f8fafc',
  glove: GOLD,
  bulk: 1,
  head(c) {
    // Hair like a flash.
    shape(c, [[-4, -9], [-8.5, -14], [-3.4, -12.4], [-3, -18], [0.4, -13], [4.6, -17], [4, -10]], GOLD, 0.7); // prettier-ignore
    face(c, '#f2c29b', sore);
    c.fillStyle = s.dark;
    c.globalAlpha *= 0.92;
    round(c, -5, -7.9, 11, 2.1, 1);
    c.fill();
    shape(
      c,
      [
        [-4.4, -7.4],
        [-10, -5],
        [-9.4, -8.4],
      ],
      s.dark,
    );
  },
  chest(c) {
    shape(c, [[1.6, -13], [-2.2, -7], [0.4, -7], [-1.4, -1.6], [3.8, -8.6], [1.2, -8.6]], GOLD, 0.4); // prettier-ignore
  },
});
const boulder = (s: Seat, sore: boolean): Look => ({
  skin: '#c48f68',
  top: s.body,
  topDark: s.dark,
  legs: '#44403c',
  boot: '#78716c',
  glove: '#a8a29e',
  bulk: 1.42,
  head(c) {
    c.scale(1.12, 1.12);
    face(c, '#c48f68', sore);
    // Beard and a stone helmet.
    c.fillStyle = '#7c2d12';
    c.beginPath();
    c.ellipse(1.4, -0.8, 4.4, 2.9, 0, 0, Math.PI);
    c.fill();
    shape(c, [[-5.6, -6.2], [-4.4, -11], [0, -12.6], [4.6, -11], [6.2, -6.6], [3, -7.6], [-2, -7.6]], '#a8a29e', 0.7); // prettier-ignore
    shape(
      c,
      [
        [-3.8, -10.6],
        [-8, -14.6],
        [-6.6, -8.4],
      ],
      '#f5f5f4',
      0.5,
    );
    shape(
      c,
      [
        [4, -10.8],
        [8.6, -14.6],
        [6.4, -8.6],
      ],
      '#f5f5f4',
      0.5,
    );
  },
  chest(c) {
    c.fillStyle = '#292524';
    c.fillRect(-6, -1.2, 12, 2.8);
    oval(c, 0, 0.2, 2.5, 2.5, GOLD);
    c.strokeStyle = 'rgba(255,255,255,.35)';
    c.lineWidth = 0.8;
    c.beginPath();
    c.arc(-3, -10, 3.4, 0.2, 2.6);
    c.moveTo(6.6, -9.2);
    c.arc(3.4, -10, 3.4, 0.4, 2.8);
    c.stroke();
  },
});
function tagPose(r: TagSide, time: number, cheer: boolean): Pose {
  const breath = Math.sin(time / 210 + r.x) * 0.5;
  const feet = stride(r.x, r.f, r.act === 'idle' && !r.guard ? r.vx : 0, r.a ? 5.5 : 4.4);
  const p: Pose = {
    hip: 18.5 + breath * 0.6,
    lean: 0.1,
    hf: [9.5, 1 + breath],
    hb: [6.5, 3 - breath],
    ...feet,
  };
  if (cheer) {
    p.hf = [5, -15 + Math.sin(time / 90) * 2.4];
    p.hb = [-6, -15 + Math.cos(time / 90) * 2.4];
    p.lean = 0;
  } else if (r.y > 0 && r.act === 'idle') {
    p.ff = [4, -7];
    p.fb = [-4, -3];
    p.hf = [8, -5];
  } else if (r.guard) {
    p.lean = -0.08;
    p.hf = [7, -6];
    p.hb = [7.5, 1];
  } else if (r.act === 'jab') {
    const from = r.a ? 8 : 5;
    const out = r.at < from ? -0.4 * (r.at / from) : r.at < from + 5 ? 1 : Math.max(0, 1 - (r.at - from - 5) / 9); // prettier-ignore
    const third = r.combo >= 2 && !r.used;
    const to: P2 = third ? [10 + 7 * out, -4 - 10 * out] : [9 + 10 * out, 0.5];
    if (r.combo % 2) {
      p.hb = to;
      p.hf = [6, 2];
    } else p.hf = to;
    p.lean = 0.1 + 0.26 * out;
    p.ff = [7 + 2 * out, 0];
    p.fb = [-6, 0];
  } else if (r.act === 'power' && !r.a) {
    // The flying kick.
    const k = ease((r.at - 3) / 5) * (r.at < 25 ? 1 : 0);
    p.lean = -0.95 * k;
    p.ff = [mix(4, 21, k), mix(0, -14, k)];
    p.fb = [mix(-4, 7, k), mix(0, -9, k)];
    p.hf = [mix(8, 2, k), 6];
    p.hb = [-5, 7];
  } else if (r.act === 'power') {
    const up = ease(r.at / 12);
    const hit = ease((r.at - 13) / 4);
    p.hip = 18.5 - 8 * hit;
    p.hf = [mix(4, 9, hit), mix(-17 * up, 14, hit)];
    p.hb = [mix(0, 6, hit), mix(-17 * up, 14, hit)];
    p.lean = -0.2 * up + 0.85 * hit;
    p.ff = [8, 0];
    p.fb = [-8, 0];
  } else if (r.act === 'hurt' || r.act === 'broken') {
    const k = r.act === 'hurt' ? 1 - r.at / 16 : 0.7 + Math.sin(time / 90) * 0.3;
    p.lean = -0.42 * k;
    p.head = -0.3 * k;
    p.hf = [6, 8];
    p.hb = [-4, 9];
  } else if (r.act === 'enter') {
    p.ff = [13, -9];
    p.fb = [-3, -4];
    p.hf = [-2, -9];
    p.hb = [-7, -4];
    p.lean = -0.3;
  }
  return p;
}
const lying = (at: number, up: boolean) =>
  -1.5 * ease(at / 9) * (up ? 1 - ease((at - 34) / 11) : 1);

export function tagPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const trail: { x: number; y: number; f: number; life: number; r: TagSide; i: number }[] = [];
  const g = show.glitter;
  const crowd = Array.from({ length: 74 }, (_, i) => ({
    x: (i % 37) * 8.4 - 46 + some(i) * 4,
    y: 46 + Math.floor(i / 37) * 11 + some(i + 9) * 4,
    hue: Math.floor(some(i + 3) * 360),
    skin: ['#f5cfa8', '#d9a077', '#9a6a48', '#6b4630'][i % 4]!,
  }));
  const fighter = (c: Ctx, r: TagSide, i: number, time: number, cheer: boolean) => {
    const s = SEATS[i]!;
    const sore = r.act === 'hurt' || r.act === 'broken' || r.act === 'down';
    const look = r.a ? boulder(s, sore) : volt(s, sore);
    c.save();
    c.scale(r.f, 1);
    if (r.act === 'down') {
      c.translate(0, -5 * ease(r.at / 9));
      c.rotate(lying(r.at, r.hp[r.a]! > 0));
    }
    const k = r.a ? 1.13 : 1;
    c.scale(k, k);
    person(c, tagPose(r, time, cheer), look);
    c.restore();
  };
  return {
    ratio: o.narrow ? 1.25 : 1.72,
    at: same,
    fx([, what, x, y]) {
      const Y = -y;
      if (what === 'punch') {
        show.hit(0.4);
        g.burst(x, Y, 12, 75, ['#fff', '#fde047', '#fb923c'], 0.9);
        g.ring(x, Y, 13, '#fff', 240);
      } else if (what === 'smash') {
        show.hit(0.9);
        g.burst(x, Y, 26, 115, ['#fff', '#fde047', '#f472b6'], 1.2);
        g.ring(x, Y, 26, '#fef08a', 340);
      } else if (what === 'boom') {
        show.hit(1);
        g.ring(x, -2, 62, '#fde68a', 420);
        g.ring(x, -2, 44, '#fff', 340);
        for (const d of [-1, 1]) g.burst(x + d * 22, -2, 12, 60, ['#d6d3d1', '#a8a29e'], 1.3);
      } else if (what === 'block') {
        g.burst(x, Y, 8, 45, ['#67e8f9', '#fff'], 0.8);
        g.ring(x, Y, 11, '#67e8f9', 240);
      } else if (what === 'break') g.burst(x, Y, 22, 80, ['#67e8f9', '#fff'], 1);
      else if (what === 'tag') {
        g.ring(x, Y, 24, GOLD, 380);
        g.burst(x, Y, 18, 70, [GOLD, '#fff'], 1);
      } else if (what === 'jump' || what === 'dash')
        g.burst(x, -1, 6, 26, ['#e7e5e4', '#fff'], 0.9);
      else if (what === 'ko') {
        show.hit(1.3);
        g.burst(x, Y, 64, 130, [GOLD, '#fff', '#f472b6', '#22d3ee'], 1.4);
        g.ring(x, Y, 60, '#fff', 700);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as TagState;
      const [a, b] = s.p as [TagSide, TagSide];
      const cam = show.follow(a.x, b.x, TAG.w + 24, o.narrow ? 112 : 140, o.narrow ? 74 : 92, dt);
      const [jx, jy] = show.jolt(dt, time);
      const k = w / cam.w;
      const floor = h * 0.8;
      // Evening over a harbour town.
      const sky = back.get(w * 1.16, h, 'tag', (d, W, H) => {
        d.fillStyle = down(d, 0, H * 0.8, [0, '#5b8def'], [0.45, '#f9a8d4'], [0.8, '#fed7aa'], [1, '#fff7ed']); // prettier-ignore
        d.fillRect(0, 0, W, H);
        glow(d, W * 0.62, H * 0.42, H * 0.5, '255,247,214', 0.95);
        oval(d, W * 0.62, H * 0.42, H * 0.09, H * 0.09, '#fffbeb');
        for (let i = 0; i < 6; i++) cloud(d, W * some(i + 1), H * (0.08 + 0.22 * some(i + 20)), H * (0.03 + 0.03 * some(i)), 'rgba(255,255,255,.65)'); // prettier-ignore
        for (let i = 0; i < 26; i++) {
          const bw = W / 24;
          const bh = H * (0.1 + 0.2 * some(i + 50));
          d.fillStyle = i % 2 ? '#a78bfa' : '#8b7ae0';
          d.globalAlpha = 0.55;
          d.fillRect(i * bw - 6, H * 0.62 - bh, bw * 0.94, bh + H * 0.2);
          d.globalAlpha = 0.9;
          d.fillStyle = '#fef3c7';
          for (let q = 0; q < 6; q++) if (some(i * 9 + q) > 0.5) d.fillRect(i * bw + (q % 3) * bw * 0.27, H * 0.63 - bh + Math.floor(q / 3) * H * 0.05, bw * 0.12, H * 0.02); // prettier-ignore
        }
      });
      c.drawImage(sky, -(cam.x / TAG.w) * w * 0.14, 0);
      c.save();
      c.translate(w / 2 + jx * 6, floor + jy * 5);
      c.scale(k, k);
      // The stands are further away.
      c.save();
      c.translate(-(cam.x - TAG.w / 2) * 0.45, 0);
      c.scale(0.8, 0.8);
      c.translate(-TAG.w / 2, 0);
      c.fillStyle = down(c, -52, 0, [0, '#4c3f91'], [1, '#2e2a5e']);
      c.fillRect(-80, -50, TAG.w + 160, 56);
      const wild = s.phase === 'point' || s.phase === 'over' ? 4 : 0.9;
      for (const q of crowd) {
        const hop = o.calm() ? 0 : Math.max(0, Math.sin(time / 170 + q.hue)) * wild;
        c.fillStyle = `hsl(${q.hue} 70% 62%)`;
        round(c, q.x - 3.6, -q.y - hop + 2, 7.2, 9, 2.6);
        c.fill();
        oval(c, q.x, -q.y - hop, 2.7, 2.9, q.skin);
      }
      c.fillStyle = '#fff';
      c.fillRect(-80, -34, TAG.w + 160, 1.2);
      for (let i = 0; i < 9; i++) {
        const col = SEATS[i % 2]!;
        c.fillStyle = col.body;
        round(c, i * 36 - 60, -31, 33, 13, 2);
        c.fill();
        c.fillStyle = 'rgba(255,255,255,.9)';
        shape(c, [[i * 36 - 42, -29.5], [i * 36 - 47, -24], [i * 36 - 43.6, -24], [i * 36 - 46, -19.6], [i * 36 - 39.6, -25.6], [i * 36 - 43, -25.6]], '#fff'); // prettier-ignore
      }
      c.restore();
      c.translate(-cam.x, 0);
      // The mat.
      shape(c, [[2, -8], [TAG.w - 2, -8], [TAG.w + 16, 15], [-16, 15]], down(c, -8, 15, [0, '#fde68a'], [0.5, '#fbbf24'], [1, '#f59e0b'])); // prettier-ignore
      c.fillStyle = '#4338ca';
      c.fillRect(-16, 15, TAG.w + 32, 7);
      c.fillStyle = '#312e81';
      c.fillRect(-70, 22, TAG.w + 140, 60);
      c.strokeStyle = 'rgba(255,255,255,.7)';
      c.lineWidth = 1.4;
      c.beginPath();
      c.ellipse(TAG.w / 2, 3, 38, 6.6, 0, 0, 7);
      c.stroke();
      const rope = (y: number, color: string) => {
        c.strokeStyle = color;
        c.lineWidth = 1.7;
        c.beginPath();
        c.moveTo(2, y);
        c.quadraticCurveTo(TAG.w / 2, y + 2, TAG.w - 2, y);
        c.stroke();
      };
      // Who waits outside stands behind the ropes and joins in.
      s.p.forEach((r, i) => {
        const rest = r.hp[1 - r.a]!;
        c.save();
        c.translate(i ? TAG.w - 14 : 14, -11);
        c.scale(0.8, 0.8);
        const mate: TagSide = { ...r, a: 1 - r.a, x: 0, y: 0, vx: 0, f: i ? -1 : 1, act: rest > 0 ? 'idle' : 'down', at: 20, guard: false }; // prettier-ignore
        const keen = rest > 0 && (Math.floor(time / 1300) + i) % 3 === 0;
        c.globalAlpha = rest > 0 ? 1 : 0.55;
        fighter(c, mate, i, time, keen || s.phase === 'over');
        c.restore();
      });
      rope(-17, '#f43f5e');
      rope(-26, '#fff');
      rope(-35, '#38bdf8');
      for (const [i, x] of [
        [0, 0],
        [1, TAG.w],
      ] as const) {
        c.fillStyle = SEATS[i]!.body;
        c.strokeStyle = INK;
        c.lineWidth = 0.8;
        round(c, x - 2.6, -41, 5.2, 34, 2);
        c.fill();
        c.stroke();
        ball(c, x, -42, 3.3, '#fff', GOLD);
      }
      for (const q of trail) {
        q.life -= dt;
        c.save();
        c.globalAlpha = Math.max(0, q.life / 170) * 0.4;
        c.translate(q.x, -q.y);
        fighter(c, q.r, q.i, time, false);
        c.restore();
      }
      while (trail[0] && trail[0].life <= 0) trail.shift();
      const order = a.act === 'jab' || a.act === 'power' ? [1, 0] : [0, 1];
      const winner = s.phase === 'over' ? s.won : s.phase === 'point' ? s.last : null;
      for (const i of order) {
        const r = s.p[i]!;
        oval(c, r.x, 1, (r.a ? 14 : 11) - Math.min(6, r.y / 9), 2.6, 'rgba(67,20,7,.35)');
        c.save();
        c.translate(r.x, -r.y);
        if (r.safe && r.act !== 'down') c.globalAlpha = 0.65 + 0.3 * Math.sin(time / 40);
        fighter(c, r, i, time, winner === i && r.act === 'idle');
        c.restore();
        if (r.act === 'power' && !r.a && r.at > 4 && r.at < 25 && dt && !o.calm())
          trail.push({ x: r.x, y: r.y, f: r.f, life: 170, r: { ...r }, i });
        if (r.guard) {
          c.strokeStyle = `rgba(103,232,249,${0.7 + 0.25 * Math.sin(time / 60)})`;
          c.lineWidth = 2.2;
          c.beginPath();
          c.arc(r.x, -20 - r.y, 21, r.f > 0 ? -0.9 : Math.PI - 0.9, r.f > 0 ? 0.9 : Math.PI + 0.9);
          c.stroke();
        }
        if (r.act === 'broken')
          for (let q = 0; q < 3; q++) {
            const t = time / 170 + (q * TAU) / 3;
            ball(c, r.x + Math.cos(t) * 9, -47 + Math.sin(t) * 2.4, 1.6, '#fff', GOLD);
          }
      }
      g.draw(c, dt, 130);
      const me = s.p[o.seat]!;
      you(c, me.x, -me.y - (me.a ? 57 : 53), 0.85, time, o.seat);
      c.restore();
      hud(
        c,
        w,
        s.p.map((r) => {
          const mate = r.hp[1 - r.a]!;
          const can = !r.cool && mate > 0;
          return {
            bar: r.hp[r.a]! / TAG.hp,
            bar2: mate / TAG.hp,
            small: r.en / TAG.en,
            note: mate > 0 ? `${PAIR[1 - r.a]!.name}${can ? ' is ready' : ''}` : '',
          };
        }),
      );
    },
  };
}

// ---------------------------------------------------------------- Blade Duel

const blader = (s: Seat, i: number, sore: boolean): Look => ({
  skin: i ? '#d9a077' : '#f2c29b',
  top: s.body,
  topDark: s.dark,
  legs: i ? '#451a03' : '#1e1b4b',
  boot: '#f5f5f4',
  glove: s.dark,
  bulk: 1,
  head(c) {
    face(c, i ? '#d9a077' : '#f2c29b', sore);
    if (i) {
      // A helmet with horns like a new moon.
      shape(c, [[-6.4, -4.6], [-5.6, -9], [0, -12], [5.6, -9.4], [6.6, -6.4], [0, -7.4]], '#7c2d12', 0.8); // prettier-ignore
      c.strokeStyle = GOLD;
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(1.4, -15.4, 5, 0.35, Math.PI - 0.35);
      c.stroke();
      shape(
        c,
        [
          [-6, -5],
          [-9, 0],
          [-5.4, -0.6],
        ],
        '#9a3412',
        0.6,
      );
    } else {
      // A wide straw hat.
      shape(
        c,
        [
          [-11.6, -6.6],
          [0.4, -14.8],
          [12, -6.6],
          [0.4, -8.2],
        ],
        '#eab308',
        0.8,
      );
      c.strokeStyle = 'rgba(120,53,15,.5)';
      c.lineWidth = 0.5;
      for (const x of [-6, -2, 3, 7]) {
        c.beginPath();
        c.moveTo(0.4, -14.6);
        c.lineTo(x * 1.3, -7.4);
        c.stroke();
      }
    }
  },
  chest(c) {
    c.fillStyle = s.light;
    c.fillRect(-4.6, -2.4, 9.2, 2.6);
    c.strokeStyle = 'rgba(255,255,255,.75)';
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(-3.6, -14.8);
    c.lineTo(1.6, -8);
    c.lineTo(4.4, -14.6);
    c.stroke();
  },
  hold(c) {
    // The blade points along +x.
    c.fillStyle = '#3f3f46';
    round(c, -5, -1, 7, 2, 1);
    c.fill();
    c.fillStyle = GOLD;
    c.fillRect(2, -2.6, 1.6, 5.2);
    c.beginPath();
    c.moveTo(3.6, -1.3);
    c.quadraticCurveTo(18, -3.4, 30, -1.2);
    c.lineTo(28.4, 0.7);
    c.quadraticCurveTo(17, -0.6, 3.6, 1.3);
    c.closePath();
    c.fillStyle = '#f8fafc';
    c.fill();
    c.strokeStyle = '#475569';
    c.lineWidth = 0.6;
    c.stroke();
    c.strokeStyle = '#94a3b8';
    c.beginPath();
    c.moveTo(4, 0.3);
    c.quadraticCurveTo(17, -1.4, 28, 0.1);
    c.stroke();
  },
});
function bladePose(r: Blader, time: number, won: boolean): Pose {
  const br = Math.sin(time / 260 + r.x) * 0.5;
  const p: Pose = {
    hip: 17.5 + br * 0.5,
    lean: 0.12,
    hf: [9, 5 + br],
    hb: [6, 7 + br],
    ...stride(r.x, r.f, r.act === 'idle' ? r.vx : 0, 6),
    aim: -0.7,
  };
  if (won) return { ...p, hf: [6, -14], hb: [-5, 6], aim: -1.4, lean: -0.05 };
  if (r.act === 'high') {
    const up = ease(r.at / 6);
    const cut = ease((r.at - 7) / 4);
    const end = ease((r.at - 14) / 9);
    p.hf = [mix(mix(4, 15, cut), 9, end), mix(mix(-13 * up, 5, cut), 5, end)];
    p.hb = [p.hf[0] - 4, p.hf[1] + 2];
    p.aim = mix(mix(-0.7 - 1.9 * up, 0.55, cut), -0.7, end);
    p.lean = mix(-0.1, 0.42, cut) * (1 - end) + 0.12 * end;
    p.ff = [mix(6, 13, cut) * (1 - end) + 6 * end, 0];
    p.fb = [-7, 0];
  } else if (r.act === 'low') {
    const back = ease(r.at / 11);
    const cut = ease((r.at - 13) / 5);
    const end = ease((r.at - 22) / 10);
    p.hip = 17.5 - 6 * back * (1 - end);
    p.hf = [mix(mix(9, -7, back), 16, cut) * (1 - end) + 9 * end, mix(5, 9, back)];
    p.hb = [p.hf[0] - 4, p.hf[1] + 1];
    p.aim = mix(mix(-0.7, 2.7, back), 0.25, cut) * (1 - end) - 0.7 * end;
    p.lean = 0.45 * (1 - end) + 0.12;
    p.ff = [11, 0];
    p.fb = [-9, 0];
  } else if (r.act === 'parry') {
    const on = r.at < 16 ? 1 : 1 - ease((r.at - 16) / 9);
    p.hf = [mix(9, 9, on), mix(5, -3, on)];
    p.hb = [p.hf[0] + 1, p.hf[1] - 6 * on];
    p.aim = mix(-0.7, -1.75, on);
    p.lean = -0.08 * on;
  } else if (r.act === 'dash') {
    p.lean = 0.62 * Math.sign(r.vx * r.f || 1);
    p.hip = 14;
    p.hf = [-8, 6];
    p.hb = [5, 6];
    p.aim = 2.7;
    p.ff = [12, -2];
    p.fb = [-13, -3];
  } else if (r.act === 'hurt' || r.act === 'stun') {
    const k = r.act === 'hurt' ? 1 - r.at / 26 : 0.8 + Math.sin(time / 110) * 0.2;
    p.lean = -0.45 * k;
    p.head = -0.25 * k;
    p.hf = [2, 9];
    p.hb = [-6, 7];
    p.aim = 1.1;
    p.ff = [7, 0];
  }
  return p;
}
export function bladePaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const petals = Array.from({ length: 34 }, (_, i) => ({ x: some(i) * 1.2, y: some(i + 40), v: 0.4 + some(i + 80) })); // prettier-ignore
  const arcs: { x: number; y: number; f: number; low: boolean; life: number; i: number }[] = [];
  const last = ['idle', 'idle'];
  let flash = 0;
  return {
    ratio: o.narrow ? 1.25 : 1.72,
    at: same,
    fx([, what, x, y]) {
      const Y = -y;
      if (what === 'slash') {
        show.hit(0.8);
        flash = 1;
        g.burst(x, Y, 22, 110, ['#fff', '#fecdd3', '#fb7185'], 1);
        g.ring(x, Y, 20, '#fff', 260);
      } else if (what === 'parry') {
        show.hit(0.5);
        g.burst(x, Y, 26, 130, ['#fff', '#fde047', '#fdba74'], 0.8);
        g.ring(x, Y, 24, '#fde047', 320);
      } else if (what === 'dash') g.burst(x, -1, 8, 34, ['#fce7f3', '#fff'], 1);
      else if (what === 'ko') {
        show.hit(1.2);
        g.burst(x, Y, 60, 110, ['#f9a8d4', '#fff', '#fde047'], 1.4);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as BladeState;
      const [a, b] = s.p as [Blader, Blader];
      const cam = show.follow(a.x, b.x, BLADE.w + 26, o.narrow ? 108 : 138, o.narrow ? 72 : 92, dt);
      const [jx, jy] = show.jolt(dt, time);
      const k = w / cam.w;
      const floor = h * 0.82;
      const sky = back.get(w * 1.2, h, 'blade', (d, W, H) => {
        d.fillStyle = down(d, 0, H * 0.85, [0, '#7dd3fc'], [0.5, '#e0f2fe'], [1, '#fdf2f8']);
        d.fillRect(0, 0, W, H);
        oval(d, W * 0.7, H * 0.3, H * 0.17, H * 0.17, '#fff1f2');
        glow(d, W * 0.7, H * 0.3, H * 0.42, '255,228,230', 0.9);
        // The far mountain and its snow.
        shape(
          d,
          [
            [W * 0.05, H * 0.75],
            [W * 0.33, H * 0.2],
            [W * 0.63, H * 0.75],
          ],
          '#a5b4fc',
        );
        shape(d, [[W * 0.246, H * 0.365], [W * 0.33, H * 0.2], [W * 0.416, H * 0.365], [W * 0.37, H * 0.33], [W * 0.33, H * 0.38], [W * 0.29, H * 0.33]], '#fff'); // prettier-ignore
        for (let i = 0; i < 9; i++) oval(d, W * (i / 8), H * 0.8, W * 0.12, H * (0.1 + 0.09 * some(i)), i % 2 ? '#bbf7d0' : '#a7f3d0'); // prettier-ignore
        // A temple with three roofs.
        for (let i = 0; i < 3; i++) {
          const y = H * (0.63 - i * 0.1);
          const r = W * (0.075 - i * 0.017);
          d.fillStyle = '#fff7ed';
          d.fillRect(W * 0.86 - r * 0.6, y, r * 1.2, H * 0.1);
          d.fillStyle = '#dc2626';
          d.fillRect(W * 0.86 - r * 0.6, y + H * 0.02, r * 0.12, H * 0.08);
          d.fillRect(W * 0.86 + r * 0.48, y + H * 0.02, r * 0.12, H * 0.08);
          shape(d, [[W * 0.86 - r * 1.15, y + H * 0.02], [W * 0.86 - r * 0.6, y - H * 0.035], [W * 0.86 + r * 0.6, y - H * 0.035], [W * 0.86 + r * 1.15, y + H * 0.02]], '#7c3aed'); // prettier-ignore
        }
      });
      c.drawImage(sky, -(cam.x / BLADE.w) * w * 0.18, 0);
      c.save();
      c.translate(w / 2 + jx * 5, floor + jy * 4);
      c.scale(k, k);
      // Cherry trees, nearer than the hills.
      c.save();
      c.translate(-(cam.x - 100) * 0.7 - 100, 0);
      for (const [x, big] of [
        [-6, 1],
        [64, 0.72],
        [150, 0.8],
        [216, 1.05],
      ] as const) {
        const sway = o.calm() ? 0 : Math.sin(time / 900 + x) * 1.5;
        limb(c, [x, 2], [x + 5 * big, -44 * big], 24 * big, 0.3, 5 * big, '#78350f');
        limb(c, [x + 3 * big, -26 * big], [x + 22 * big, -46 * big], 15 * big, 0.3, 3 * big, '#78350f'); // prettier-ignore
        for (let i = 0; i < 9; i++) {
          const q = i / 9;
          oval(c, x + (some(i + x) * 56 - 22) * big + sway, (-46 - some(i * 3 + x) * 24) * big, 13 * big, 10 * big, ['#f9a8d4', '#fbcfe8', '#f472b6'][i % 3]!, q); // prettier-ignore
        }
      }
      c.restore();
      c.translate(-cam.x, 0);
      // A wooden bridge.
      shape(c, [[-60, -7], [BLADE.w + 60, -7], [BLADE.w + 76, 13], [-76, 13]], down(c, -7, 13, [0, '#fdba74'], [1, '#c2703d'])); // prettier-ignore
      c.strokeStyle = 'rgba(120,53,15,.38)';
      c.lineWidth = 0.7;
      for (let x = -60; x < BLADE.w + 70; x += 13) {
        c.beginPath();
        c.moveTo(x, -7);
        c.lineTo(x + (x - 100) * 0.12, 13);
        c.stroke();
      }
      c.fillStyle = '#7c2d12';
      c.fillRect(-90, 13, BLADE.w + 180, 5);
      c.fillStyle = down(c, 18, 60, [0, '#38bdf8'], [1, '#0284c7']);
      c.fillRect(-90, 18, BLADE.w + 180, 60);
      c.strokeStyle = 'rgba(255,255,255,.5)';
      for (let i = 0; i < 9; i++) {
        const x = i * 34 - 60 + Math.sin(time / 700 + i) * 5;
        c.beginPath();
        c.moveTo(x, 23 + (i % 3) * 3);
        c.lineTo(x + 14, 23 + (i % 3) * 3);
        c.stroke();
      }
      s.p.forEach((r, i) => {
        if (last[i] !== r.act && (r.act === 'high' || r.act === 'low'))
          arcs.push({ x: r.x, y: 0, f: r.f, low: r.act === 'low', life: r.act === 'low' ? 430 : 300, i }); // prettier-ignore
        last[i] = r.act;
      });
      const order = a.act === 'high' || a.act === 'low' ? [1, 0] : [0, 1];
      const winner = s.phase === 'over' ? s.won : s.phase === 'point' ? s.last : null;
      for (const i of order) {
        const r = s.p[i]!;
        const sore = r.act === 'hurt' || r.act === 'stun' || r.act === 'down';
        oval(c, r.x, 1, 12, 2.4, 'rgba(67,20,7,.35)');
        c.save();
        c.translate(r.x, 0);
        c.scale(r.f, 1);
        if (r.act === 'dash') c.globalAlpha = 0.6;
        else if (r.safe && r.act !== 'down') c.globalAlpha = 0.7 + 0.3 * Math.sin(time / 38);
        if (r.act === 'down') {
          c.translate(0, -5 * ease(r.at / 12));
          c.rotate(-1.5 * ease(r.at / 12));
        }
        // The scarf blows behind.
        c.strokeStyle = SEATS[i]!.light;
        c.lineWidth = 2.6;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(-1, -33);
        for (let q = 1; q < 6; q++) c.lineTo(-1 - q * 3.6, -33 + q * 0.7 + Math.sin(time / 110 + q) * (o.calm() ? 0.4 : 1.5)); // prettier-ignore
        c.stroke();
        person(c, bladePose(r, time, winner === i && !sore), blader(SEATS[i]!, i, sore));
        c.restore();
        if (r.act === 'parry' && r.at <= 15) {
          c.strokeStyle = `rgba(253,224,71,${1 - r.at / 22})`;
          c.lineWidth = 1.8;
          c.beginPath();
          c.arc(r.x + r.f * 8, -28, 14 + r.at * 0.3, r.f > 0 ? -1 : Math.PI - 1, r.f > 0 ? 1 : Math.PI + 1);
          c.stroke();
        } // prettier-ignore
        if (r.act === 'stun')
          for (let q = 0; q < 3; q++) {
            const t = time / 170 + (q * TAU) / 3;
            ball(c, r.x + Math.cos(t) * 9, -46 + Math.sin(t) * 2.4, 1.6, '#fff', GOLD);
          }
      }
      // The way of the blade.
      for (const q of arcs) {
        q.life -= dt;
        const wait = q.low ? 210 : 175;
        if (q.life > wait || q.life < 0) continue;
        const t = q.life / wait;
        const r = s.p[q.i]!;
        c.save();
        c.translate(r.x, q.low ? -9 : -26);
        c.scale(q.f, q.low ? 0.4 : 1);
        c.globalAlpha = t;
        const grad = c.createRadialGradient(4, 0, 18, 4, 0, 38);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.75, '#fff');
        grad.addColorStop(1, `rgba(${SEATS[q.i]!.glow},.9)`);
        c.fillStyle = grad;
        c.beginPath();
        c.arc(4, 0, 37, -1.35, mix(0.9, -1, t));
        c.arc(4, 0, 22, mix(0.7, -1, t), -1.2, true);
        c.fill();
        c.restore();
      }
      while (arcs[0] && arcs[0].life < 0) arcs.shift();
      g.draw(c, dt, 90);
      const me = s.p[o.seat]!;
      you(c, me.x, -53, 0.85, time, o.seat);
      c.restore();
      if (!o.calm()) {
        c.fillStyle = '#f9a8d4';
        for (const q of petals) {
          const y = (q.y + (time / 9000) * q.v) % 1;
          const x = (q.x + Math.sin(time / 1300 + q.v * 9) * 0.03 - y * 0.2 + 1.2) % 1.2;
          oval(c, x * w, y * h, w * 0.006, w * 0.0035, '#f472b6', time / 500 + q.v * 9);
        }
        flash = Math.max(0, flash - dt / 130);
        if (flash) {
          c.fillStyle = `rgba(255,255,255,${flash * 0.28})`;
          c.fillRect(0, 0, w, h);
        }
      }
      hud(c, w, s.p.map((r) => ({ hearts: [r.hp, BLADE.hp], small: r.st / BLADE.st, smallColor: ['#bbf7d0', '#16a34a'] }))); // prettier-ignore
    },
  };
}

// ---------------------------------------------------------------- Monster Mash

const house = (c: Ctx, i: number, left: number) => {
  const wide = 17;
  const tall = [0, 11, 21, 32][left]!;
  const wall = ['#fda4af', '#93c5fd', '#fde68a', '#c4b5fd', '#a7f3d0', '#fdba74', '#f0abfc'][
    i % 7
  ]!;
  if (left < 3) {
    // Rubble.
    for (let q = 0; q < 6; q++) {
      c.fillStyle = q % 2 ? '#a8a29e' : wall;
      c.fillRect(-10 + q * 3.4, -2.5 - some(i * 7 + q) * 3, 4, 4);
    }
  }
  if (!tall) return;
  c.fillStyle = wall;
  c.strokeStyle = INK;
  c.lineWidth = 0.8;
  if (left === 3) {
    c.fillRect(-wide / 2, -tall, wide, tall);
    c.strokeRect(-wide / 2, -tall, wide, tall);
    shape(
      c,
      [
        [-wide / 2 - 2, -tall],
        [0, -tall - 9],
        [wide / 2 + 2, -tall],
      ],
      '#b45309',
      0.8,
    );
  } else {
    shape(c, [[-wide / 2, 0], [-wide / 2, -tall], [-4, -tall - 3], [-1, -tall + 2], [3, -tall - 2], [wide / 2, -tall + 1], [wide / 2, 0]], wall, 0.8); // prettier-ignore
  }
  c.fillStyle = '#fffbeb';
  for (let y = 0; y < left; y++)
    for (const x of [-5.5, 1.5]) {
      c.fillRect(x, -tall + 4 + y * 10, 4, 4.6);
      c.strokeRect(x, -tall + 4 + y * 10, 4, 4.6);
    }
};
function monster(c: Ctx, r: Monster, i: number, time: number, won: boolean) {
  const s = SEATS[i]!;
  const skin = i ? '#fb923c' : '#818cf8';
  const dark = i ? '#c2410c' : '#4338ca';
  const belly = i ? '#ffedd5' : '#e0e7ff';
  const bob = Math.sin(time / 240 + i) * 0.7;
  const walk = Math.abs(r.vx) > 8 && r.act === 'idle' ? r.x / 7 : 0;
  let lean = 0.06;
  let hf: P2 = [15, -26 + bob];
  let hb: P2 = [10, -24 - bob];
  let jaw = 0.12;
  if (won) {
    hf = [10, -52 + Math.sin(time / 90) * 3];
    hb = [-12, -52 + Math.cos(time / 90) * 3];
    jaw = 0.5;
  } else if (r.guard) {
    hf = [15, -36];
    hb = [13, -28];
    lean = -0.08;
  } else if (r.act === 'claw') {
    const out = r.at < 8 ? -0.5 * (r.at / 8) : r.at < 13 ? 1 : Math.max(0, 1 - (r.at - 13) / 11);
    if (r.combo % 2) hb = [12 + 16 * out, -30 + 4 * out];
    else hf = [14 + 17 * out, -34 + 12 * out];
    lean = 0.06 + 0.24 * out;
    jaw = 0.3;
  } else if (r.act === 'lift' || r.act === 'throw' || r.has) {
    const k = r.act === 'lift' ? ease(r.at / 20) : r.act === 'throw' ? 1 - ease((r.at - 3) / 6) : 1;
    hf = [mix(16, 7, k), mix(-8, -58, k)];
    hb = [mix(10, -6, k), mix(-8, -58, k)];
    if (r.act === 'throw') {
      hf = [mix(22, 7, k), mix(-30, -58, k)];
      hb = [mix(14, -6, k), mix(-32, -58, k)];
      lean = 0.3 * (1 - k);
    }
  } else if (r.act === 'stomp') lean = r.at < 18 ? -0.16 : 0.12;
  else if (r.act === 'beam') {
    lean = r.at < 18 ? -0.25 : 0.14;
    jaw = r.at < 18 ? 0.25 : 0.75;
    hf = [10, -20];
    hb = [-8, -20];
  } else if (r.act === 'hurt') {
    lean = -0.3 * (1 - r.at / 18);
    jaw = 0.5;
  }
  c.save();
  c.scale(r.f, 1);
  if (r.act === 'down') {
    c.translate(-4, -8 * ease(r.at / 11));
    c.rotate(-1.42 * ease(r.at / 11) * (r.hp > 0 ? 1 - ease((r.at - 40) / 11) : 1));
  }
  c.lineCap = c.lineJoin = 'round';
  // Tail.
  c.strokeStyle = INK;
  const tail = (w: number, color: string) => {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(-6, -12);
    c.quadraticCurveTo(-24, -4, -33, -13 + Math.sin(time / 260) * 3);
    c.stroke();
  };
  tail(9.6, INK);
  tail(8, dark);
  limb(c, [-3, -31], hb, 13, -1, 7, dark);
  // Legs.
  const foot = (x: number, color: string, k: number) => {
    const up = r.act === 'stomp' && k === 0 && r.at < 18 ? Math.sin((r.at / 18) * Math.PI) * 13 : Math.max(0, Math.sin(walk + k)) * 4; // prettier-ignore
    const dx = walk ? Math.cos(walk + k) * -4 : 0;
    limb(c, [x, -15], [x + 1 + dx, -4 - up], 7, 1, 10.5, color);
    c.fillStyle = color;
    c.strokeStyle = INK;
    c.lineWidth = 0.9;
    round(c, x - 6 + dx, -6 - up, 15, 6.4, 3);
    c.fill();
    c.stroke();
    for (const q of [0, 1, 2]) oval(c, x + 1.5 + q * 3 + dx, -1.4 - up, 1.2, 1.4, '#fff');
  };
  foot(-6, dark, Math.PI);
  c.save();
  c.translate(0, -14);
  c.rotate(lean);
  // Spikes along the back light up with rage.
  const hot = r.rage / MON.rage;
  for (let q = 0; q < 5; q++) {
    const y = -34 + q * 8;
    const x = -10.5 - Math.sin((q / 4) * Math.PI) * 3.4;
    shape(c, [[x + 4, y - 4], [x - 6.5, y - 1], [x + 4, y + 4]], hot >= 1 ? (Math.floor(time / 90) % 2 ? '#fff' : '#22d3ee') : q / 5 < hot ? '#22d3ee' : s.dark, 0.7); // prettier-ignore
  }
  c.fillStyle = skin;
  c.strokeStyle = INK;
  c.lineWidth = 1;
  c.beginPath();
  c.ellipse(0, -10, 13.5, 17.5, 0, 0, 7);
  c.fill();
  c.stroke();
  oval(c, 4.4, -8, 7.6, 13, belly);
  c.strokeStyle = 'rgba(30,27,58,.18)';
  for (const y of [-14, -8, -2]) {
    c.beginPath();
    c.arc(4.4, y - 4, 6, 0.5, 2.6);
    c.stroke();
  }
  // Head.
  c.translate(5, -27);
  c.rotate(-lean * 0.7);
  c.strokeStyle = INK;
  c.lineWidth = 1;
  if (i) {
    for (const x of [-6, 2]) shape(c, [[x, -7], [x - 3 + (x > 0 ? 4 : 0), -17], [x + 5, -8]], '#fef3c7', 0.8); // prettier-ignore
  } else
    shape(
      c,
      [
        [-8, -3],
        [-13, -12],
        [-3, -8],
      ],
      '#22d3ee',
      0.8,
    );
  c.save();
  c.translate(1, 3);
  c.rotate(jaw * 0.7);
  c.fillStyle = dark;
  round(c, -4, -1, 16, 6, 3);
  c.fill();
  c.stroke();
  c.restore();
  if (jaw > 0.2) {
    c.fillStyle = '#7f1d1d';
    shape(
      c,
      [
        [1, 2],
        [13, 2],
        [12, 3 + jaw * 9],
        [2, 4],
      ],
      '#7f1d1d',
    );
  }
  c.fillStyle = skin;
  c.beginPath();
  c.ellipse(-0.5, -2, 9.5, 8.4, 0, 0, 7);
  c.fill();
  c.stroke();
  round(c, 0, -4, 14.5, 7.6, 3.6);
  c.fill();
  c.stroke();
  c.fillStyle = skin;
  c.fillRect(0, -3.2, 6, 5.8);
  for (const x of [5, 8.6, 12])
    shape(
      c,
      [
        [x - 1.2, 3],
        [x + 1.2, 3],
        [x, 5.6],
      ],
      '#fff',
      0.3,
    );
  oval(c, 13, -1.8, 0.8, 0.8, INK);
  const shut = r.act === 'hurt' || r.act === 'down';
  if (shut) {
    c.beginPath();
    c.moveTo(0.5, -7);
    c.lineTo(4, -4.6);
    c.moveTo(4, -7);
    c.lineTo(0.5, -4.6);
    c.stroke();
  } else {
    oval(c, 2.6, -5.6, 2.6, 2.9, '#fff');
    oval(c, 3.4, -5.4, 1.3, 1.8, hot >= 1 ? '#dc2626' : INK);
    c.beginPath();
    c.moveTo(-0.6, -9.6);
    c.lineTo(5.8, -7.8);
    c.lineWidth = 1.5;
    c.stroke();
  }
  c.restore();
  foot(6, skin, 0);
  limb(c, [4, -33], hf, 13, -1, 7.8, skin);
  for (const [[x, y], color] of [
    [hb, dark],
    [hf, skin],
  ] as const) {
    oval(c, x, y, 5, 4.6, INK);
    oval(c, x, y, 4.2, 3.9, color);
    for (const q of [-1, 0, 1]) shape(c, [[x + 3, y + q * 2.6 - 1], [x + 7.4, y + q * 3], [x + 3, y + q * 2.6 + 1]], '#fff', 0.3); // prettier-ignore
  }
  c.restore();
}
export function monsterPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  return {
    ratio: o.narrow ? 1.25 : 1.72,
    at: same,
    fx([, what, x, y]) {
      const Y = -y;
      if (what === 'punch') {
        show.hit(0.5);
        g.burst(x, Y, 14, 85, ['#fff', '#fde047', '#fb923c'], 1.3);
        g.ring(x, Y, 18, '#fff', 260);
      } else if (what === 'smash') {
        show.hit(1);
        g.burst(x, Y, 30, 120, ['#fff', '#fde047', '#f472b6'], 1.6);
        g.ring(x, Y, 32, '#fef08a', 380);
      } else if (what === 'crate') {
        show.hit(0.45);
        g.burst(x, Y, 20, 70, ['#d6d3d1', '#fda4af', '#93c5fd', '#a8a29e'], 1.8);
      } else if (what === 'boom') {
        show.hit(1.1);
        g.burst(x, Y, 26, 95, ['#fef3c7', '#d6d3d1', '#fb923c'], 1.8);
        g.ring(x, Y, 40, '#fff', 420);
      } else if (what === 'burn') g.burst(x, Y, 9, 70, ['#67e8f9', '#fff'], 1.6);
      else if (what === 'roar') {
        show.hit(0.7);
        for (const r of [20, 36, 54]) g.ring(x, Y, r, '#a5f3fc', 520);
      } else if (what === 'block') g.ring(x, Y, 14, '#67e8f9', 260);
      else if (what === 'ko') {
        show.hit(1.5);
        g.burst(x, Y, 70, 140, [GOLD, '#fff', '#f472b6', '#22d3ee'], 2);
        g.ring(x, Y, 80, '#fff', 800);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as MonState;
      const [a, b] = s.p as [Monster, Monster];
      const cam = show.follow(a.x, b.x, MON.w + 10, o.narrow ? 146 : 178, o.narrow ? 100 : 122, dt);
      const [jx, jy] = show.jolt(dt, time);
      const k = w / cam.w;
      const floor = h * 0.84;
      const sky = back.get(w * 1.2, h, 'mon', (d, W, H) => {
        d.fillStyle = down(d, 0, H * 0.86, [0, '#38bdf8'], [0.6, '#bae6fd'], [1, '#fef9c3']);
        d.fillRect(0, 0, W, H);
        oval(d, W * 0.2, H * 0.24, H * 0.085, H * 0.085, '#fef08a');
        glow(d, W * 0.2, H * 0.24, H * 0.34, '254,240,138', 0.8);
        for (let i = 0; i < 7; i++) cloud(d, W * some(i + 5), H * (0.12 + 0.22 * some(i + 30)), H * (0.035 + 0.03 * some(i)), 'rgba(255,255,255,.9)'); // prettier-ignore
        for (let i = 0; i < 20; i++) {
          const bw = W / 17;
          const bh = H * (0.14 + 0.3 * some(i + 70));
          d.fillStyle = ['#7dd3fc', '#93c5fd', '#a5b4fc'][i % 3]!;
          round(d, i * bw * 0.9 - 8, H * 0.86 - bh, bw * 0.8, bh + 9, 4);
          d.fill();
          d.fillStyle = 'rgba(255,255,255,.55)';
          for (let q = 0; q < 15; q++) d.fillRect(i * bw * 0.9 - 8 + bw * (0.12 + (q % 3) * 0.22), H * 0.88 - bh + Math.floor(q / 3) * H * 0.055, bw * 0.11, H * 0.026); // prettier-ignore
        }
      });
      c.drawImage(sky, -(cam.x / MON.w) * w * 0.18, 0);
      c.save();
      c.translate(w / 2 + jx * 7, floor + jy * 6);
      c.scale(k, k);
      c.translate(-cam.x, 0);
      // Street.
      c.fillStyle = '#86efac';
      c.fillRect(-60, -6, MON.w + 120, 12);
      c.fillStyle = '#64748b';
      c.fillRect(-60, 4, MON.w + 120, 17);
      c.fillStyle = '#cbd5e1';
      c.fillRect(-60, 2.5, MON.w + 120, 3);
      c.fillStyle = '#fef9c3';
      for (let x = -50; x < MON.w + 50; x += 20) c.fillRect(x, 12, 10, 1.4);
      c.fillStyle = '#475569';
      c.fillRect(-60, 21, MON.w + 120, 60);
      s.h.forEach((n, i) => {
        c.save();
        c.translate(MON.houses[i]!, 0);
        c.scale(1.12, 1.12);
        house(c, i, n);
        c.restore();
      });
      // Little cars that hurry away.
      for (let i = 0; i < 4; i++) {
        const v = 14 + i * 5;
        const x = ((time / 1000) * v + i * 83) % (MON.w + 80) - 40; // prettier-ignore
        c.fillStyle = ['#ef4444', '#facc15', '#22c55e', '#fff'][i]!;
        c.strokeStyle = INK;
        c.lineWidth = 0.6;
        round(c, x, 13, 9, 3.6, 1.4);
        c.fill();
        c.stroke();
        round(c, x + 2, 10.6, 5, 3, 1.2);
        c.fill();
        c.stroke();
        oval(c, x + 2, 16.8, 1.2, 1.2, INK);
        oval(c, x + 7, 16.8, 1.2, 1.2, INK);
      }
      for (const q of s.waves) {
        const t = q.at / 46;
        c.globalAlpha = Math.min(1, t * 2);
        for (let i = 0; i < 4; i++) shape(c, [[q.x - Math.sign(q.v) * i * 5 - 3, 1], [q.x - Math.sign(q.v) * i * 5, -13 + i * 3], [q.x - Math.sign(q.v) * i * 5 + 3, 1]], i % 2 ? '#fde68a' : '#d6d3d1', 0.5); // prettier-ignore
        c.globalAlpha = 1;
      }
      const winner = s.phase === 'over' ? s.won : s.phase === 'point' ? s.last : null;
      const order = a.act === 'claw' || a.act === 'beam' ? [1, 0] : [0, 1];
      for (const i of order) {
        const r = s.p[i]!;
        oval(c, r.x, 2, 21, 3.4, 'rgba(15,23,42,.3)');
        c.save();
        c.translate(r.x, -r.y);
        if (r.safe && r.act !== 'down') c.globalAlpha = 0.65 + 0.3 * Math.sin(time / 40);
        monster(c, r, i, time, winner === i && r.act === 'idle');
        if (r.has || (r.act === 'lift' && r.at > 4)) {
          const t = r.act === 'lift' ? ease(r.at / 20) : 1;
          c.translate(r.f * mix(16, 1, t), mix(-2, -56, t));
          house(c, 2 + i, 3);
        }
        c.restore();
        if (r.act === 'beam' && r.at > 16 && r.at < 60) {
          const o2 = s.p[1 - i]!;
          const from = r.x + r.f * 20;
          const ends = (o2.x - r.x) * r.f > 0 && o2.act !== 'down' ? o2.x - r.f * 8 : r.f > 0 ? MON.w + 60 : -60; // prettier-ignore
          const y = -38;
          const fat = (r.at < 22 ? (r.at - 16) / 6 : 1) * (6 + Math.sin(time / 22) * 1.2);
          for (const [z, color] of [[2, 'rgba(34,211,238,.35)'], [1.2, '#22d3ee'], [0.55, '#fff']] as const) {
            c.strokeStyle = color;
            c.lineWidth = fat * z;
            c.lineCap = 'round';
            c.beginPath();
            c.moveTo(from, y);
            c.lineTo(ends, y + 5);
            c.stroke();
          } // prettier-ignore
          glow(c, ends, y + 5, 22, '165,243,252', 0.9);
        }
        if (r.guard) {
          c.strokeStyle = 'rgba(103,232,249,.85)';
          c.lineWidth = 2.6;
          c.beginPath();
          c.arc(r.x, -28, 31, r.f > 0 ? -0.9 : Math.PI - 0.9, r.f > 0 ? 0.9 : Math.PI + 0.9);
          c.stroke();
        }
      }
      for (const q of s.rocks) {
        c.save();
        c.translate(q.x, -q.y);
        c.rotate((time / 160) * Math.sign(q.vx));
        c.translate(0, 14);
        house(c, 2 + q.by, 3);
        c.restore();
      }
      g.draw(c, dt, 150);
      you(c, s.p[o.seat]!.x, -s.p[o.seat]!.y - (s.p[o.seat]!.has ? 100 : 66), 1.05, time, o.seat);
      c.restore();
      hud(c, w, s.p.map((r) => ({ bar: r.hp / MON.hp, small: r.rage / MON.rage, smallColor: ['#a5f3fc', '#0891b2'], note: r.rage >= MON.rage ? 'Beam ready!' : '' }))); // prettier-ignore
    },
  };
}
