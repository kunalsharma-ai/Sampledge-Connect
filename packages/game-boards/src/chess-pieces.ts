/**
 * The shapes of the chess pieces (docs/games-hub.md → Chess). One set of outlines makes both
 * pictures: turned on a lathe for the 3D pieces, mirrored for the flat ones. All drawn for
 * SampConnect; no model or picture files.
 */
export type PieceKind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PieceSet = 'classic' | 'modern' | 'royal';
export const PIECE_SETS: { id: PieceSet; title: string }[] = [
  { id: 'classic', title: 'Classic' },
  { id: 'modern', title: 'Modern' },
  { id: 'royal', title: 'Royal' },
];
type Pt = readonly [radius: number, height: number];

/** Half a circle of radius `r` around height `y`, from angle a to b (degrees, 0 = bottom). */
const ball = (r: number, y: number, a = 20, b = 180, n = 9): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const t = ((a + ((b - a) * i) / (n - 1)) * Math.PI) / 180;
    return [Math.max(0, Math.sin(t) * r), y - Math.cos(t) * r] as const;
  });
const foot = (r: number): Pt[] => [
  [0, 0], [r, 0], [r * 1.03, 0.03], [r * 1.02, 0.07], [r * 0.9, 0.1], [r * 0.9, 0.12], [r * 0.93, 0.15], [r * 0.86, 0.19], [r * 0.68, 0.23],
]; // prettier-ignore

const CLASSIC: Record<PieceKind, Pt[]> = {
  p: [...foot(0.29), [0.14, 0.32], [0.105, 0.42], [0.095, 0.5], [0.17, 0.53], [0.17, 0.555], [0.09, 0.58], ...ball(0.145, 0.7, 30)],
  r: [...foot(0.33), [0.2, 0.32], [0.175, 0.45], [0.17, 0.6], [0.19, 0.67], [0.25, 0.7], [0.25, 0.73], [0.225, 0.75], [0.225, 0.8], [0.27, 0.84], [0.27, 0.87], [0, 0.87]],
  n: [...foot(0.33), [0.23, 0.27], [0.21, 0.31], [0, 0.31]],
  b: [...foot(0.32), [0.18, 0.32], [0.13, 0.46], [0.105, 0.62], [0.1, 0.68], [0.19, 0.71], [0.19, 0.74], [0.12, 0.77], [0.1, 0.79], [0.15, 0.84], [0.165, 0.91], [0.145, 0.99], [0.08, 1.07], [0.035, 1.1], ...ball(0.05, 1.14, 40)],
  q: [...foot(0.35), [0.2, 0.33], [0.145, 0.5], [0.12, 0.7], [0.115, 0.8], [0.21, 0.83], [0.21, 0.86], [0.14, 0.89], [0.125, 0.93], [0.16, 1.04], [0.225, 1.17], [0.2, 1.17], [0.15, 1.15], [0.1, 1.19], [0.05, 1.21], ...ball(0.055, 1.25, 40)],
  k: [...foot(0.36), [0.21, 0.34], [0.16, 0.52], [0.135, 0.74], [0.13, 0.86], [0.22, 0.89], [0.22, 0.92], [0.15, 0.95], [0.14, 0.99], [0.17, 1.1], [0.215, 1.22], [0.2, 1.25], [0.12, 1.29], [0.05, 1.31], [0, 1.31]],
}; // prettier-ignore
const flatFoot = (r: number): Pt[] => [[0, 0], [r, 0], [r, 0.09], [r * 0.94, 0.115]]; // prettier-ignore
const MODERN: Record<PieceKind, Pt[]> = {
  p: [...flatFoot(0.27), [0.12, 0.44], [0.11, 0.48], ...ball(0.16, 0.62, 45)],
  r: [...flatFoot(0.3), [0.23, 0.16], [0.2, 0.62], [0.26, 0.66], [0.26, 0.84], [0, 0.84]],
  n: [...flatFoot(0.3), [0.22, 0.16], [0.2, 0.28], [0, 0.28]],
  b: [...flatFoot(0.29), [0.1, 0.62], [0.17, 0.7], [0.17, 0.76], [0.02, 1.1], [0, 1.1]],
  q: [...flatFoot(0.32), [0.11, 0.78], [0.11, 0.84], [0.25, 1.08], [0.22, 1.1], [0.1, 1.06], ...ball(0.09, 1.15, 50)],
  k: [...flatFoot(0.33), [0.13, 0.86], [0.13, 0.92], [0.22, 0.96], [0.22, 1.18], [0.18, 1.22], [0, 1.22]],
}; // prettier-ignore
const royalFoot = (r: number): Pt[] => [
  [0, 0], [r, 0], [r * 1.05, 0.025], [r, 0.055], [r * 0.86, 0.07], [r * 0.95, 0.1], [r * 0.93, 0.13], [r * 0.72, 0.15], [r * 0.76, 0.18], [r * 0.7, 0.21], [r * 0.5, 0.25],
]; // prettier-ignore
const ring = (r: number, y: number): Pt[] => [[r * 0.6, y - 0.02], [r, y - 0.012], [r, y + 0.012], [r * 0.6, y + 0.02]]; // prettier-ignore
const ROYAL: Record<PieceKind, Pt[]> = {
  p: [...royalFoot(0.29), [0.16, 0.3], [0.17, 0.35], [0.09, 0.42], ...ring(0.13, 0.47), [0.07, 0.52], ...ring(0.16, 0.56), ...ball(0.13, 0.69, 35), ],
  r: [...royalFoot(0.33), [0.2, 0.3], [0.21, 0.36], [0.14, 0.46], [0.135, 0.56], ...ring(0.2, 0.6), [0.16, 0.66], [0.25, 0.74], [0.27, 0.76], [0.27, 0.86], [0, 0.86]],
  n: [...royalFoot(0.33), [0.2, 0.28], [0.22, 0.31], [0, 0.31]],
  b: [...royalFoot(0.32), [0.19, 0.31], [0.19, 0.37], [0.1, 0.5], [0.09, 0.6], ...ring(0.16, 0.64), [0.08, 0.69], ...ring(0.18, 0.74), [0.15, 0.82], [0.16, 0.89], [0.12, 1], [0.05, 1.09], ...ball(0.055, 1.14, 40)],
  q: [...royalFoot(0.35), [0.21, 0.32], [0.21, 0.39], [0.12, 0.55], [0.105, 0.68], ...ring(0.18, 0.73), [0.095, 0.79], ...ring(0.2, 0.84), [0.13, 0.92], [0.15, 1.02], [0.24, 1.16], [0.21, 1.17], [0.13, 1.13], [0.08, 1.2], ...ball(0.06, 1.26, 40)],
  k: [...royalFoot(0.36), [0.22, 0.33], [0.22, 0.41], [0.13, 0.58], [0.115, 0.73], ...ring(0.19, 0.78), [0.105, 0.84], ...ring(0.21, 0.89), [0.14, 0.97], [0.16, 1.07], [0.23, 1.2], [0.21, 1.23], [0.14, 1.26], [0.06, 1.32], [0, 1.32]],
}; // prettier-ignore
export const OUTLINES: Record<PieceSet, Record<PieceKind, Pt[]>> = {
  classic: CLASSIC,
  modern: MODERN,
  royal: ROYAL,
};

/** The horse's head and neck from the side, facing left; it stands on the knight's foot. */
export type Curve = ['M' | 'L', number, number] | ['Q', number, number, number, number];
export const HORSE: Record<PieceSet, Curve[]> = {
  classic: [
    ['M', 0.24, 0.28], ['Q', 0.31, 0.62, 0.16, 0.86], ['Q', 0.08, 0.96, -0.01, 0.98], ['L', -0.02, 1.05], ['L', -0.09, 0.96],
    ['Q', -0.19, 0.91, -0.22, 0.8], ['L', -0.33, 0.66], ['Q', -0.36, 0.58, -0.29, 0.54], ['Q', -0.23, 0.52, -0.19, 0.58],
    ['Q', -0.11, 0.6, -0.03, 0.62], ['Q', -0.06, 0.5, -0.16, 0.42], ['Q', -0.22, 0.36, -0.22, 0.28], ['L', 0.24, 0.28],
  ],
  modern: [
    ['M', 0.18, 0.26], ['L', 0.21, 0.72], ['L', 0.04, 1], ['L', -0.05, 0.94], ['L', -0.29, 0.7], ['L', -0.29, 0.55], ['L', -0.19, 0.53],
    ['L', -0.02, 0.62], ['L', -0.17, 0.26], ['L', 0.18, 0.26],
  ],
  royal: [
    ['M', 0.23, 0.28], ['Q', 0.27, 0.4, 0.25, 0.5], ['L', 0.29, 0.56], ['L', 0.23, 0.62], ['L', 0.25, 0.7], ['L', 0.18, 0.75], ['L', 0.18, 0.83], ['L', 0.1, 0.87],
    ['L', 0.06, 0.99], ['L', -0.04, 0.95], ['Q', -0.16, 0.92, -0.2, 0.81], ['L', -0.33, 0.65], ['Q', -0.36, 0.56, -0.28, 0.53], ['Q', -0.21, 0.52, -0.18, 0.58],
    ['Q', -0.08, 0.61, -0.02, 0.64], ['Q', -0.04, 0.52, -0.14, 0.43], ['Q', -0.21, 0.36, -0.21, 0.28], ['L', 0.23, 0.28],
  ],
}; // prettier-ignore

// ---------------------------------------------------------------- flat pieces

const n2 = (n: number) => String(Math.round(n * 1000) / 10);
/** Flat pieces are wider, and closer in height, than the turned ones: they must read when small. */
const FLAT: Record<PieceKind, number> = { p: 0.84, r: 0.78, n: 0.79, b: 0.7, q: 0.635, k: 0.585 };
const WIDE: Record<PieceKind, number> = { p: 1.12, r: 1.12, n: 1.08, b: 1.2, q: 1.28, k: 1.32 };

const cache = new Map<string, string>();
/** One flat piece as SVG markup (100 × 100). */
export function pieceSvg(
  set: PieceSet,
  letter: string,
  colors: { white: string; black: string },
): string {
  // prettier-ignore
  const id = `${set}.${letter}.${colors.white}.${colors.black}`;
  const done = cache.get(id);
  if (done) return done;
  const k = letter.toLowerCase() as PieceKind;
  const isWhite = letter !== k;
  const px = (x: number) => n2(0.5 + x * FLAT[k] * WIDE[k]);
  const py = (y: number) => n2(0.95 - y * FLAT[k]);
  const fill = isWhite ? colors.white : colors.black;
  const line = isWhite ? '#2b2622' : '#0b0b0f';
  const shine = isWhite ? '#ffffff' : '#8d93a6';
  const shade = isWhite ? '#00000030' : '#00000066';
  const pts = OUTLINES[set][k].filter(([r], i) => i > 0 || r > 0);
  const right = pts.map(([r, y]) => `${px(r)} ${py(y)}`);
  const left = [...pts].reverse().map(([r, y]) => `${px(-r)} ${py(y)}`);
  const parts: string[] = [`<path d="M${right.join('L')}L${left.join('L')}Z"/>`];
  if (k === 'n')
    parts.push(`<path d="${HORSE[set].map((c) => (c[0] === 'Q' ? `Q${px(c[1])} ${py(c[2])} ${px(c[3])} ${py(c[4])}` : `${c[0]}${px(c[1])} ${py(c[2])}`)).join('')}Z"/>`); // prettier-ignore
  const box = (x: number, y: number, w: number, h: number, r = 0.012) =>
    `<rect x="${px(x - w / 2)}" y="${py(y + h)}" width="${n2(w * FLAT[k] * WIDE[k])}" height="${n2(h * FLAT[k])}" rx="${n2(r)}"/>`; // prettier-ignore
  const top = OUTLINES[set][k].at(-1)![1];
  if (k === 'k') parts.push(box(0, top - 0.01, 0.075, 0.22), box(0, top + 0.08, 0.19, 0.07));
  if (k === 'r') for (const x of [-0.2, 0, 0.2]) parts.push(box(x, top - 0.01, 0.12, 0.12));
  if (k === 'q') {
    // Five points with a pearl on each.
    const tips = [[-0.33, 1.22], [-0.18, 1.33], [0, 1.37], [0.18, 1.33], [0.33, 1.22]] as const;
    const dips = [[-0.2, 1.08], [-0.08, 1.11], [0.08, 1.11], [0.2, 1.08]] as const;
    const line = tips.flatMap((t, i) => (dips[i] ? [t, dips[i]] : [t]));
    parts.push(`<path d="M${px(-0.17)} ${py(0.95)}L${line.map(([x, y]) => `${px(x)} ${py(y)}`).join('L')}L${px(0.17)} ${py(0.95)}Z"/>`);
    for (const [x, y] of tips) parts.push(`<circle cx="${px(x)}" cy="${py(y)}" r="3.9"/>`);
  } // prettier-ignore
  // Lines that shape it: the collar, the foot, the bishop's cut and the horse's eye.
  const lines: string[] = [];
  const across = (y: number, r: number) => lines.push(`M${px(-r)} ${py(y)}L${px(r)} ${py(y)}`);
  across(0.16, 0.24);
  if (k !== 'n' && k !== 'p' && k !== 'r') across(top * 0.7, 0.12);
  if (k === 'b') lines.push(`M${px(-0.01)} ${py(1)}L${px(0.075)} ${py(0.88)}`);
  if (k === 'n')
    lines.push(`M${px(0.06)} ${py(0.86)}Q${px(0.17)} ${py(0.7)} ${px(0.14)} ${py(0.5)}`);
  const eye = k === 'n' ? `<circle cx="${px(-0.13)}" cy="${py(0.78)}" r="2" fill="${isWhite ? line : shine}"/>` : ''; // prettier-ignore
  const g = `pc${fill.slice(1)}${isWhite ? 'w' : 'b'}`;
  const svg =
    `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="${g}" x1="0" x2="1"><stop offset="0" stop-color="${shine}"/><stop offset=".32" stop-color="${fill}"/><stop offset="1" stop-color="${fill}"/></linearGradient></defs>` +
    `<ellipse cx="50" cy="95.5" rx="27" ry="3.6" fill="#0004"/>` +
    `<g stroke="${line}" stroke-width="5" stroke-linejoin="round" fill="${line}">${parts.join('')}</g>` +
    `<g fill="url(#${g})">${parts.join('')}</g>` +
    `<path d="${lines.join('')}" stroke="${isWhite ? shade : '#ffffff59'}" stroke-width="2.2" stroke-linecap="round" fill="none"/>${eye}</svg>`;
  cache.set(id, svg);
  return svg;
}

// ---------------------------------------------------------------- boards

export interface ChessTheme {
  id: string;
  title: string;
  light: string;
  dark: string;
  frame: string;
  /** Letters and numbers on the frame. */
  ink: string;
  /** Piece colours, flat and 3D. */
  white: string;
  black: string;
  /** What the squares and pieces are made of (3D). */
  stuff: 'wood' | 'marble' | 'plain' | 'glow';
  /** The room behind the table: top and bottom, and the table itself. */
  room: [string, string];
  table: string;
  metal?: number;
}
export const CHESS_THEMES: ChessTheme[] = [
  { id: 'walnut', title: 'Walnut', light: '#e9cfa3', dark: '#9a6238', frame: '#4a2a17', ink: '#f0d9b0', white: '#f1ddb4', black: '#3a2318', stuff: 'wood', room: ['#3b2a20', '#120c09'], table: '#2a1a11' },
  { id: 'marble', title: 'Marble', light: '#f1f1ee', dark: '#7c8794', frame: '#2b2f36', ink: '#dfe3e8', white: '#fbfaf6', black: '#23262c', stuff: 'marble', room: ['#4b5563', '#111827'], table: '#1f242c' },
  { id: 'club', title: 'Club green', light: '#eeeed2', dark: '#6b9150', frame: '#28351f', ink: '#e7ecd9', white: '#f7f3e4', black: '#2c2c2c', stuff: 'plain', room: ['#2f4a3a', '#0d1611'], table: '#1b2a20' },
  { id: 'ocean', title: 'Ocean', light: '#d8e9f5', dark: '#4d86ac', frame: '#16334a', ink: '#cfe6f7', white: '#f4fafe', black: '#17303f', stuff: 'plain', room: ['#1d4e6f', '#071722'], table: '#10293a' },
  { id: 'neon', title: 'Neon night', light: '#3a3f78', dark: '#1b1d44', frame: '#0b0c22', ink: '#8be9fd', white: '#7ef0ff', black: '#ff5fc4', stuff: 'glow', room: ['#241552', '#05040f'], table: '#0a0920' },
  { id: 'rose', title: 'Rose gold', light: '#fbe6dd', dark: '#c98f86', frame: '#5b2f35', ink: '#fbe6dd', white: '#fff3ec', black: '#6e2f3b', stuff: 'marble', room: ['#7a4650', '#1f0f13'], table: '#3a1c22', metal: 0.35 },
]; // prettier-ignore
export const chessTheme = (id: string) => CHESS_THEMES.find((t) => t.id === id) ?? CHESS_THEMES[0]!;
