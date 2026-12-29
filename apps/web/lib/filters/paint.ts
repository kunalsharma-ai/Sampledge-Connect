import * as THREE from 'three';
import face from './canonical-face.json';
import { ball, extrude, group, material, mesh, outline, seeded, taper } from './kit';

/**
 * Face paint: pictures drawn in code onto the face mesh's own coordinates, so they bend with the
 * face when it talks or smiles. A few filters add 3D parts (a clown's nose, feathers).
 */
const S = 1024;
type G = CanvasRenderingContext2D;
type P = [number, number];
/** Where a landmark of the face mesh is on the painting. */
const at = (i: number): P => [face.uvs[i * 2]! * S, (1 - face.uvs[i * 2 + 1]!) * S];

const LIPS_OUT = [
  61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146,
];
const LIPS_IN = [
  78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95,
];
const EYES = [
  [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7],
  [362, 398, 384, 385, 386, 387, 388, 466, 263, 249, 390, 373, 374, 380, 381, 382],
];
/** Eyes and the open mouth: the painted mesh has holes there, so teeth and eyes stay real. */
export const FACE_HOLES = [LIPS_IN, ...EYES];
const LIDS = [
  [33, 246, 161, 160, 159, 158, 157, 173, 133],
  [263, 466, 388, 387, 386, 385, 384, 398, 362],
];
const OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148,
  176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];

const path = (g: G, ids: number[], close = true) => {
  g.beginPath();
  ids.forEach((i, k) => (k ? g.lineTo(...at(i)) : g.moveTo(...at(i))));
  if (close) g.closePath();
};
const smooth = (g: G, pts: P[]) => {
  g.beginPath();
  const n = pts.length;
  const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  g.moveTo(...mid(pts[n - 1]!, pts[0]!));
  pts.forEach((p, i) => g.quadraticCurveTo(...p, ...mid(p, pts[(i + 1) % n]!)));
  g.closePath();
};
/** Both halves of the face: `draw` works on the picture's left half, the other is its mirror. */
const both = (g: G, draw: () => void) => {
  draw();
  g.save();
  g.translate(S, 0);
  g.scale(-1, 1);
  draw();
  g.restore();
};
const soft = (g: G, blur: number, draw: () => void) => {
  g.save();
  g.filter = `blur(${blur}px)`;
  draw();
  g.restore();
};
/** Eyes and mouth stay the wearer's own. */
const openings = (g: G, eyes = 6, mouth = true) => {
  g.save();
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-out';
  g.filter = 'blur(3px)';
  g.lineWidth = eyes;
  for (const e of EYES) {
    path(g, e);
    g.fill();
    if (eyes) g.stroke();
  }
  if (mouth) {
    path(g, LIPS_IN);
    g.fill();
  }
  g.restore();
};
/** Paint fades out before the edge of the mesh, so it has no hard border on the cheeks. */
const fade = (g: G, inset = 26, blur = 22) => {
  g.save();
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-in';
  g.filter = `blur(${blur}px)`;
  const pts = OVAL.map(at).map(([x, y]): P => {
    const dx = S / 2 - x;
    const dy = S / 2 - y;
    const d = Math.hypot(dx, dy);
    return [x + (dx / d) * inset, y + (dy / d) * inset];
  });
  smooth(g, pts);
  g.fill();
  g.restore();
};
const lips = (g: G, color: string, alpha: number, gloss = 0.35) => {
  soft(g, 3, () => {
    path(g, LIPS_OUT);
    g.fillStyle = color;
    g.globalAlpha = alpha;
    g.fill();
  });
  soft(g, 6, () => {
    const [x, y] = at(17);
    g.fillStyle = '#fff';
    g.globalAlpha = gloss;
    g.beginPath();
    g.ellipse(x, y - 16, 44, 6, 0, 0, 7);
    g.fill();
  });
};
const liner = (g: G, width: number, wing: number) => {
  g.save();
  g.strokeStyle = '#140d10';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.filter = 'blur(1px)';
  for (const [k, lid] of LIDS.entries()) {
    const [ox, oy] = at(lid[0]!);
    g.beginPath();
    g.moveTo(ox + (k ? wing : -wing), oy - wing * 0.75);
    for (const i of lid) g.lineTo(at(i)[0], at(i)[1] - 3);
    g.lineWidth = width;
    g.stroke();
  }
  g.restore();
};
const shadow = (g: G, color: string, alpha: number, up: number) =>
  soft(g, 13, () => {
    g.fillStyle = color;
    g.globalAlpha = alpha;
    for (const lid of LIDS) {
      const pts = lid.map(at);
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
      for (const [i, p] of [...pts.entries()].reverse())
        g.lineTo(p[0], p[1] - up * (0.55 + 0.45 * Math.sin((Math.PI * i) / (pts.length - 1))));
      g.fill();
    }
  });
const blush = (g: G, color: string, alpha: number, r = 78) => {
  for (const i of [50, 280]) {
    const [x, y] = at(i);
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, color);
    q.addColorStop(1, `${color}00`);
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = q;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.restore();
  }
};
const dot = (g: G, x: number, y: number, r: number, c: string) => {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
};
/** Short strokes along a direction: fur and hair. */
const hairs = (
  g: G,
  seed: number,
  n: number,
  place: (
    r: () => number,
  ) => { x: number; y: number; a: number; l: number; c: string; w: number } | null,
) => {
  const r = seeded(seed);
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const h = place(r);
    if (!h) continue;
    g.strokeStyle = h.c;
    g.lineWidth = h.w;
    g.beginPath();
    g.moveTo(h.x, h.y);
    g.quadraticCurveTo(
      h.x + Math.cos(h.a) * h.l * 0.5 + (r() - 0.5) * 5,
      h.y + Math.sin(h.a) * h.l * 0.5,
      h.x + Math.cos(h.a) * h.l,
      h.y + Math.sin(h.a) * h.l,
    );
    g.stroke();
  }
};
const fur = (g: G, light: string, dark: string, seed: number) =>
  hairs(g, seed, 5200, (r) => {
    const x = r() * S;
    const y = r() * S;
    const a = Math.atan2(y - S * 0.52, (x - S / 2) * 1.2);
    return { x, y, a, l: 14 + r() * 16, c: r() > 0.5 ? light : dark, w: 1.4 };
  });

const beardShape: P[] = [
  [20, 560],
  [66, 575],
  [150, 700],
  [262, 742],
  [350, 676],
  [440, 640],
  [512, 652],
  [584, 640],
  [674, 676],
  [762, 742],
  [874, 700],
  [958, 575],
  [1004, 560],
  [980, 800],
  [820, 950],
  [512, 1010],
  [204, 950],
  [44, 800],
];

interface Paint {
  draw?: (g: G) => void;
  /** Shininess: 0 paint, 1 mirror. */
  metal?: number;
  rough?: number;
  glow?: boolean;
  parts?: () => THREE.Group;
}

const maskPath = (g: G) => {
  smooth(g, [
    [512, 400],
    [400, 352],
    [250, 316],
    [120, 330],
    [52, 392],
    [96, 470],
    [190, 520],
    [330, 512],
    [440, 474],
    [512, 520],
    [584, 474],
    [694, 512],
    [834, 520],
    [928, 470],
    [972, 392],
    [904, 330],
    [774, 316],
    [624, 352],
  ]);
};

export const FACE_PAINT: Record<string, Paint> = {
  'natural-makeup': {
    draw(g) {
      shadow(g, '#a8624a', 0.32, 40);
      liner(g, 5, 10);
      blush(g, '#f08a7e', 0.42);
      lips(g, '#c65a5f', 0.5, 0.25);
      openings(g, 0);
    },
  },
  'red-lips': {
    draw(g) {
      liner(g, 6, 16);
      lips(g, '#c1061f', 0.84, 0.4);
      openings(g, 0);
    },
  },
  evening: {
    draw(g) {
      shadow(g, '#3a1c4e', 0.72, 58);
      shadow(g, '#c77fd6', 0.35, 30);
      liner(g, 9, 28);
      blush(g, '#e0567a', 0.42);
      lips(g, '#7a1238', 0.82, 0.35);
      openings(g, 0);
      const r = seeded(5);
      for (let i = 0; i < 90; i++) {
        const [x, y] = at(i % 2 ? 159 : 386);
        dot(g, x + (r() - 0.5) * 130, y - 18 - r() * 34, 1 + r() * 1.7, '#ffe9c9');
      }
    },
  },
  freckles: {
    draw(g) {
      const r = seeded(21);
      blush(g, '#f2836b', 0.32, 90);
      for (let i = 0; i < 170; i++) {
        const x = 512 + (r() + r() + r() - 1.5) * 430;
        const y = 505 + (r() + r() - 1) * 95 + Math.abs(x - 512) * 0.05;
        g.globalAlpha = 0.35 + r() * 0.35;
        dot(g, x, y, 2.2 + r() * 3.4, '#94532f');
      }
    },
  },
  moustache: {
    parts: () => {
      const hair = material('#23160f', { rough: 0.5, sheen: 1, coat: 0.25 });
      const g = group(mesh(ball(0.5), hair, [0, -3, 6.15], [0, 0, 0], [1.1, 0.9, 0.6]));
      for (const s of [1, -1])
        for (let i = 0; i < 6; i++)
          g.add(
            mesh(
              taper(
                [
                  [s * 0.05, -2.75 - i * 0.13, 6.35 - i * 0.05],
                  [s * 1.5, -2.7 - i * 0.24, 6.25 - i * 0.05],
                  [s * 3.1, -3.35 - i * 0.12, 5.3],
                  [s * 4.4, -3.1 + i * 0.06, 4.5],
                  [s * 4.8, -2.15 + i * 0.08, 4.35],
                ],
                0.42,
                0.05,
              ),
              hair,
            ),
          );
      return g;
    },
  },
  beard: {
    draw(g) {
      g.save();
      soft(g, 16, () => {
        smooth(g, beardShape);
        g.fillStyle = '#2b1b12';
        g.globalAlpha = 0.86;
        g.fill();
      });
      // The moustache over the lip.
      soft(g, 9, () => {
        smooth(g, [
          [512, 588],
          [430, 588],
          [345, 640],
          [300, 730],
          [352, 712],
          [430, 640],
          [512, 634],
          [594, 640],
          [672, 712],
          [724, 730],
          [679, 640],
          [594, 588],
        ]);
        g.fillStyle = '#25160e';
        g.globalAlpha = 0.88;
        g.fill();
      });
      g.globalCompositeOperation = 'source-atop';
      hairs(g, 9, 5200, (r) => {
        const x = r() * S;
        const y = 560 + r() * 460;
        const a = Math.PI / 2 + (x - 512) * -0.0009 + (r() - 0.5) * 0.7;
        const c = ['#4b3022', '#1a0f09', '#5d3d2a', '#120a06'][Math.floor(r() * 4)]!;
        return { x, y, a, l: 14 + r() * 22, c, w: 1.3 + r() };
      });
      g.globalCompositeOperation = 'destination-out';
      g.filter = 'blur(5px)';
      path(g, LIPS_OUT);
      g.fill();
      g.restore();
    },
  },
  'clown-nose': {
    draw(g) {
      blush(g, '#ff4a4a', 0.55, 70);
    },
    parts: () =>
      group(mesh(ball(1.75, 32), material('#e3101f', { rough: 0.12, coat: 1 }), [0, -0.6, 8])),
  },
  hero: {
    rough: 0.35,
    draw(g) {
      maskPath(g);
      const l = g.createLinearGradient(0, 300, 0, 540);
      l.addColorStop(0, '#2e6bff');
      l.addColorStop(1, '#0a1c6e');
      g.fillStyle = l;
      g.fill();
      g.lineWidth = 12;
      g.strokeStyle = '#ffce3a';
      g.stroke();
      both(g, () => {
        g.strokeStyle = 'rgba(255,255,255,.4)';
        g.lineWidth = 7;
        g.beginPath();
        g.moveTo(110, 362);
        g.quadraticCurveTo(240, 320, 430, 384);
        g.stroke();
      });
      openings(g, 26, false);
    },
  },
  carnival: {
    metal: 0.75,
    rough: 0.28,
    draw(g) {
      maskPath(g);
      const l = g.createLinearGradient(60, 300, 960, 540);
      for (const [q, c] of [
        [0, '#8a5a12'],
        [0.3, '#f7d778'],
        [0.5, '#c28a24'],
        [0.7, '#f7d778'],
        [1, '#8a5a12'],
      ] as const)
        l.addColorStop(q, c);
      g.fillStyle = l;
      g.fill();
      g.save();
      g.clip();
      both(g, () => {
        g.strokeStyle = '#7b1036';
        g.lineWidth = 9;
        for (let i = 0; i < 5; i++) {
          g.beginPath();
          g.arc(140 + i * 74, 342 + (i % 2) * 12, 21, 0, Math.PI * 1.6);
          g.stroke();
          dot(g, 150 + i * 72, 498, 9, '#e3124b');
          dot(g, 150 + i * 72, 498, 4, '#ffd9e4');
        }
      });
      g.restore();
      maskPath(g);
      g.lineWidth = 13;
      g.strokeStyle = '#6d0f30';
      g.stroke();
      openings(g, 26, false);
    },
    parts: () => {
      const g = group();
      const colors = ['#8d1040', '#d4245f', '#f2b63c', '#1f8f8a', '#5a2ca0'];
      for (let i = 0; i < 9; i++) {
        const a = (i - 4) * 0.2;
        const f = mesh(
          extrude(
            outline([
              [0, 0],
              [0.75, 2.4],
              [1.05, 5.4],
              [0.45, 8],
              [-0.45, 8],
              [-1.05, 5.4],
              [-0.75, 2.4],
            ]),
            0.06,
            0.05,
          ),
          material(colors[Math.abs(i - 4)]!, { rough: 0.7, sheen: 1, both: true }),
          [(i - 4) * 0.55, 6.2, 5.2 - Math.abs(i - 4) * 0.12],
          [-0.22, 0, -a],
          [1, 1 - Math.abs(i - 4) * 0.07, 1],
        );
        g.add(f);
      }
      g.add(
        mesh(
          ball(0.95),
          material('#ff1f5a', { rough: 0.05, coat: 1, glow: 0.35 }),
          [0, 6, 5.7],
          [0, 0, 0],
          [1, 1.25, 0.6],
        ),
      );
      return g;
    },
  },
  butterfly: {
    draw(g) {
      both(g, () => {
        const wing = (pts: P[], a: string, b: string) => {
          smooth(g, pts);
          const q = g.createRadialGradient(440, 440, 10, 300, 440, 420);
          q.addColorStop(0, a);
          q.addColorStop(1, b);
          g.fillStyle = q;
          g.fill();
          g.lineWidth = 13;
          g.strokeStyle = '#1a1030';
          g.stroke();
        };
        wing(
          [
            [486, 440],
            [420, 300],
            [270, 196],
            [110, 190],
            [60, 300],
            [120, 420],
            [300, 470],
          ],
          '#ffd84d',
          '#ff3d8f',
        );
        wing(
          [
            [486, 470],
            [330, 520],
            [190, 540],
            [150, 640],
            [230, 730],
            [350, 690],
            [440, 580],
          ],
          '#7df0ff',
          '#4d4dff',
        );
        g.strokeStyle = '#1a1030';
        g.lineWidth = 6;
        for (const [x, y] of [
          [130, 250],
          [230, 230],
          [100, 350],
          [220, 670],
        ]) {
          g.beginPath();
          g.moveTo(476, 455);
          g.quadraticCurveTo(330, 400, x!, y!);
          g.stroke();
        }
        for (const [x, y, r] of [
          [120, 270, 13],
          [186, 224, 10],
          [110, 336, 9],
          [214, 660, 11],
          [262, 694, 8],
        ])
          dot(g, x!, y!, r!, '#ffffff');
      });
      openings(g, 10, false);
    },
  },
  tricolour: {
    draw(g) {
      for (const [x, m] of [
        [212, 1],
        [812, -1],
      ] as const) {
        g.save();
        g.translate(x, 600);
        g.rotate(m * -0.16);
        const w = 230;
        for (const [i, c] of ['#ff9933', '#ffffff', '#138808'].entries()) {
          g.fillStyle = c;
          g.beginPath();
          g.moveTo(-w / 2, -66 + i * 44);
          g.quadraticCurveTo(0, -84 + i * 44, w / 2, -66 + i * 44);
          g.lineTo(w / 2, -22 + i * 44);
          g.quadraticCurveTo(0, -40 + i * 44, -w / 2, -22 + i * 44);
          g.fill();
        }
        g.strokeStyle = '#000080';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(0, -9, 17, 0, 7);
        g.stroke();
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          g.lineWidth = 1.3;
          g.beginPath();
          g.moveTo(0, -9);
          g.lineTo(Math.cos(a) * 17, -9 + Math.sin(a) * 17);
          g.stroke();
        }
        g.restore();
      }
    },
  },
  holi: {
    draw(g) {
      const r = seeded(14);
      const c = ['#ff2f92', '#ffd000', '#19c37d', '#7a3cff', '#ff7a00', '#17b8ff'];
      for (const [i, [x, y, q]] of (
        [
          [190, 560, 150],
          [830, 540, 160],
          [420, 200, 150],
          [660, 230, 120],
          [520, 850, 130],
          [300, 760, 100],
          [740, 780, 100],
          [512, 480, 50],
        ] as const
      ).entries())
        for (let k = 0; k < 420; k++) {
          const a = r() * Math.PI * 2;
          const d = q * Math.abs(r() + r() - 1) * 1.15;
          g.globalAlpha = 0.12 + r() * 0.4;
          dot(
            g,
            x + Math.cos(a) * d,
            y + Math.sin(a) * d * 0.8,
            1.5 + r() * 13 * (1 - d / q / 1.3),
            c[(i + (k % 9 ? 0 : 1)) % 6]!,
          );
        }
      openings(g, 14);
      fade(g, 14, 16);
    },
  },
  tiger: {
    draw(g) {
      const l = g.createRadialGradient(512, 520, 60, 512, 520, 620);
      l.addColorStop(0, '#ffb14a');
      l.addColorStop(1, '#e2640c');
      g.fillStyle = l;
      g.fillRect(0, 0, S, S);
      soft(g, 16, () => {
        g.fillStyle = '#fff6e6';
        smooth(g, [
          [512, 610],
          [380, 600],
          [270, 690],
          [300, 860],
          [512, 960],
          [724, 860],
          [754, 690],
          [644, 600],
        ]);
        g.fill();
        for (const i of [105, 334]) {
          g.beginPath();
          g.ellipse(at(i)[0], at(i)[1] + 12, 86, 30, 0, 0, 7);
          g.fill();
        }
      });
      fur(g, 'rgba(255,226,170,.35)', 'rgba(130,50,0,.28)', 3);
      g.fillStyle = '#17100c';
      const stripe = (a: P, b: P, c: P, w: number) => {
        g.beginPath();
        g.moveTo(...a);
        g.quadraticCurveTo(b[0], b[1] - w, ...c);
        g.quadraticCurveTo(b[0], b[1] + w, ...a);
        g.fill();
      };
      both(g, () => {
        stripe([490, 150], [420, 210], [330, 190], 20);
        stripe([494, 220], [410, 280], [300, 250], 20);
        stripe([20, 400], [120, 440], [190, 420], 22);
        stripe([10, 520], [130, 550], [230, 520], 24);
        stripe([20, 640], [130, 660], [240, 610], 24);
        stripe([60, 760], [170, 760], [260, 710], 22);
        stripe([150, 880], [240, 860], [300, 800], 18);
        stripe([200, 130], [230, 210], [190, 290], 24);
        for (const [x, y] of [
          [400, 660],
          [360, 690],
          [420, 700],
        ])
          dot(g, x!, y!, 7, '#17100c');
      });
      smooth(g, [
        [512, 580],
        [450, 540],
        [470, 510],
        [512, 505],
        [554, 510],
        [574, 540],
      ]);
      g.fillStyle = '#e88a8a';
      g.fill();
      lips(g, '#5a2018', 0.5, 0);
      liner(g, 12, 18);
      openings(g, 6);
      fade(g);
    },
  },
  panda: {
    draw(g) {
      g.fillStyle = '#f7f7f5';
      g.fillRect(0, 0, S, S);
      fur(g, 'rgba(255,255,255,.7)', 'rgba(150,150,160,.25)', 5);
      soft(g, 7, () => {
        g.fillStyle = '#15161b';
        both(g, () => {
          const x = at(159)[0];
          const y = at(145)[1];
          g.beginPath();
          g.ellipse(x - 8, y + 6, 112, 78, -0.42, 0, 7);
          g.fill();
        });
        smooth(g, [
          [512, 592],
          [440, 548],
          [462, 508],
          [512, 500],
          [562, 508],
          [584, 548],
        ]);
        g.fill();
      });
      lips(g, '#3a3036', 0.6, 0);
      openings(g, 6);
      fade(g);
    },
  },
  fox: {
    draw(g) {
      g.fillStyle = '#ee6a1c';
      g.fillRect(0, 0, S, S);
      soft(g, 12, () => {
        g.fillStyle = '#fffaf2';
        both(g, () => {
          smooth(g, [
            [512, 560],
            [430, 620],
            [260, 560],
            [60, 520],
            [60, 760],
            [240, 940],
            [512, 1010],
          ]);
          g.fill();
        });
      });
      fur(g, 'rgba(255,220,180,.35)', 'rgba(120,40,0,.25)', 7);
      smooth(g, [
        [512, 592],
        [446, 548],
        [464, 508],
        [512, 500],
        [560, 508],
        [578, 548],
      ]);
      g.fillStyle = '#17131a';
      g.fill();
      liner(g, 17, 40);
      lips(g, '#3a1a14', 0.5, 0);
      openings(g, 6);
      fade(g);
    },
  },
  skull: {
    draw(g) {
      const l = g.createRadialGradient(512, 420, 60, 512, 520, 600);
      l.addColorStop(0, '#f6f1e4');
      l.addColorStop(1, '#a89f8c');
      g.fillStyle = l;
      g.fillRect(0, 0, S, S);
      soft(g, 8, () => {
        g.fillStyle = '#0c0b0e';
        both(g, () => {
          const [x] = at(159);
          const [, y] = at(145);
          smooth(g, [
            [x - 112, y - 26],
            [x - 40, y - 92],
            [x + 74, y - 70],
            [x + 92, y + 22],
            [x + 20, y + 84],
            [x - 84, y + 60],
          ]);
          g.fill();
          smooth(g, [
            [60, 620],
            [190, 640],
            [300, 760],
            [260, 860],
            [150, 830],
            [70, 740],
          ]);
          g.fill();
        });
        g.beginPath();
        g.moveTo(512, 470);
        g.quadraticCurveTo(436, 556, 462, 588);
        g.quadraticCurveTo(500, 590, 512, 560);
        g.quadraticCurveTo(524, 590, 562, 588);
        g.quadraticCurveTo(588, 556, 512, 470);
        g.fill();
      });
      // Teeth across the lips.
      g.strokeStyle = '#15131a';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(290, 696);
      g.quadraticCurveTo(512, 720, 734, 696);
      g.stroke();
      for (let i = 0; i < 13; i++) {
        const x = 308 + i * 34;
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(x, 652 + Math.abs(i - 6) * 3);
        g.lineTo(x, 750 - Math.abs(i - 6) * 4);
        g.stroke();
      }
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(600, 110);
      for (const [x, y] of [
        [620, 170],
        [590, 210],
        [630, 262],
        [612, 300],
      ])
        g.lineTo(x!, y!);
      g.stroke();
      openings(g, 4);
      fade(g, 16, 14);
    },
  },
  cyborg: {
    metal: 0.9,
    rough: 0.26,
    draw(g) {
      // Half a face of steel plates.
      g.save();
      g.beginPath();
      g.moveTo(530, 60);
      for (const [x, y] of [
        [560, 260],
        [532, 380],
        [590, 470],
        [560, 600],
        [640, 690],
        [600, 800],
        [640, 1000],
        [1024, 1000],
        [1024, 40],
      ])
        g.lineTo(x!, y!);
      g.closePath();
      const l = g.createLinearGradient(520, 100, 1000, 900);
      l.addColorStop(0, '#dfe6f1');
      l.addColorStop(0.5, '#7d889c');
      l.addColorStop(1, '#c4cddc');
      g.fillStyle = l;
      g.fill();
      g.lineWidth = 9;
      g.strokeStyle = '#1b2130';
      g.stroke();
      g.clip();
      g.lineWidth = 5;
      for (const pts of [
        [
          [560, 260],
          [760, 230],
          [1000, 330],
        ],
        [
          [590, 470],
          [760, 560],
          [1000, 540],
        ],
        [
          [640, 690],
          [820, 660],
          [980, 740],
        ],
        [
          [760, 560],
          [820, 660],
          [780, 960],
        ],
      ]) {
        g.beginPath();
        pts.forEach(([x, y], i) => (i ? g.lineTo(x!, y!) : g.moveTo(x!, y!)));
        g.stroke();
      }
      for (const [x, y] of [
        [620, 180],
        [900, 260],
        [650, 520],
        [930, 600],
        [700, 740],
        [860, 800],
      ]) {
        dot(g, x!, y!, 12, '#2a3142');
        dot(g, x! - 2, y! - 2, 6, '#eef3fb');
      }
      g.restore();
      const [x] = at(386);
      const [, y] = at(374);
      g.lineWidth = 15;
      g.strokeStyle = '#1b2130';
      g.beginPath();
      g.arc(x, y - 6, 84, 0, 7);
      g.stroke();
      g.lineWidth = 9;
      g.strokeStyle = '#ff2b2b';
      g.shadowColor = '#ff2b2b';
      g.shadowBlur = 22;
      g.beginPath();
      g.arc(x, y - 6, 68, 0, 7);
      g.stroke();
      g.shadowBlur = 0;
      openings(g, 4);
    },
  },
  gold: {
    metal: 1,
    rough: 0.24,
    draw(g) {
      g.fillStyle = '#eebb4a';
      g.fillRect(0, 0, S, S);
      openings(g, 4);
      fade(g, 14, 10);
    },
  },
};

/** The soft shade a hat throws on the forehead. */
export const drawHatShade = (g: G) => {
  const l = g.createLinearGradient(0, 90, 0, 330);
  l.addColorStop(0, 'rgba(12,8,10,.62)');
  l.addColorStop(1, 'rgba(12,8,10,0)');
  g.fillStyle = l;
  g.fillRect(0, 0, S, 340);
  fade(g, 6, 14);
};

export function paintTexture(draw: (g: G) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
