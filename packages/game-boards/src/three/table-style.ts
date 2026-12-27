/**
 * How each table game is dressed in 3D (docs/games-hub.md → 3D and 2D): the room it stands in and
 * what a cell of its scene becomes. Only looks live here; the rules never know about them.
 */
import type { SceneCell, SceneGrid } from '@sampledge/contracts';

export interface Room {
  /** The sky, from top to bottom. */
  sky: readonly string[];
  /** The table top, and the tray the cells lie in. */
  table: string;
  tray: string;
  light: string;
  /** Strength of the sun: dark rooms let glowing things glow. */
  sun: number;
  fill: number;
  /** Small things on the table round the board. */
  props: 'garden' | 'sea' | 'stars' | 'candy' | 'lamps' | 'plants' | 'desert';
  /** Answer tiles. */
  slabs: readonly string[];
}
const BRIGHT = ['#4f46e5', '#0284c7', '#c2410c', '#be185d', '#0f766e', '#7e22ce'] as const;
export const ROOMS = {
  wood: { sky: ['#fde9cf', '#d9a878'], table: '#a9764a', tray: '#6b4226', light: '#fff1dc', sun: 2.3, fill: 1.1, props: 'plants', slabs: BRIGHT },
  felt: { sky: ['#1d4d38', '#0b2a1e'], table: '#14613f', tray: '#0f4d31', light: '#fff3d6', sun: 2.4, fill: 1.1, props: 'lamps', slabs: BRIGHT },
  night: { sky: ['#1e1b4b', '#070b1f'], table: '#232a63', tray: '#121a42', light: '#e4e8ff', sun: 2.3, fill: 1.15, props: 'stars', slabs: BRIGHT },
  garden: { sky: ['#9bdcff', '#e3f8d8'], table: '#6fbf5f', tray: '#5b8f49', light: '#fff7df', sun: 2.5, fill: 1.2, props: 'garden', slabs: BRIGHT },
  sea: { sky: ['#8fdcff', '#d7f6ff'], table: '#1d9bd1', tray: '#0b5f93', light: '#fffbe8', sun: 2.4, fill: 1.2, props: 'sea', slabs: BRIGHT },
  candy: { sky: ['#ffd3ec', '#cfe4ff'], table: '#f6a9d4', tray: '#7c5cd6', light: '#ffffff', sun: 2.2, fill: 1.3, props: 'candy', slabs: BRIGHT },
  studio: { sky: ['#312e81', '#0f1238'], table: '#2f3490', tray: '#1d2166', light: '#f0f0ff', sun: 2.2, fill: 1.1, props: 'lamps', slabs: BRIGHT },
  sand: { sky: ['#ffd9a0', '#fff0d2'], table: '#e0b272', tray: '#a86a34', light: '#fff1d0', sun: 2.5, fill: 1.1, props: 'desert', slabs: BRIGHT },
  lab: { sky: ['#dbeafe', '#f5f9ff'], table: '#b9cdea', tray: '#5470a3', light: '#ffffff', sun: 2.1, fill: 1.3, props: 'plants', slabs: BRIGHT },
} as const satisfies Record<string, Room>; // prettier-ignore

/** What stands where a cell of the scene is. */
export interface Piece {
  /** The tile itself; null = nothing there. */
  base: 'tile' | 'cube' | 'disc' | 'ball' | 'card' | 'bowl' | null;
  color: string;
  /** Height of the tile, and how much of its square it fills. */
  h: number;
  size: number;
  glow: boolean;
  /** A solid on the tile. */
  model: string | null;
  tint: string;
  scale: number;
  /** Words or a picture lying on top. */
  text: string;
  fg: string;
  font: number;
  /** An emoji standing up. */
  stand: string;
  corner: string;
  /** Stones in a pit. */
  stones: number;
  /** The scene's outline is left out (the piece already says it). */
  bare: boolean;
}

export type Enter = 'pop' | 'drop' | 'fall' | 'flip' | 'rise' | 'none';
export interface GameStyle {
  room: keyof typeof ROOMS;
  /** Camera height over the table (radians). */
  pitch: number;
  /** How a changed cell comes in. */
  enter: Enter;
  /** Pieces with the same face glide from their old square to the new one. */
  glide?: boolean;
  /** They hop while they go. */
  hop?: number;
  /** Sparks where something disappears. */
  burst?: boolean;
  /** Height of the walls between cells. */
  wall?: number;
  wallColor?: string;
  piece?: (c: SceneCell, p: Piece, g: SceneGrid, i: number) => void;
}

const EMPTY = new Set(['#334155', '#1E293B', '#0F172A', '#0E1629', '#0B1220']);
const cards = (c: SceneCell, p: Piece) => {
  if (!c.text && !c.bg) return;
  p.base = 'card';
  p.h = 0.07;
  if (c.bg === '#1D4ED8') [p.tint, p.bare] = ['back', true];
  else if (c.bg === '#14532D') p.h = 0.02;
  if (c.text && /[♠♥♦♣]$/.test(c.text)) p.text = `card:${c.text}`;
};
const blocks = (h: number) => (c: SceneCell, p: Piece) => {
  if (!c.bg || p.base === null) return;
  if (EMPTY.has(c.bg) || c.bg === '#F1F5F9') {
    p.h = 0.05;
    if (c.bg === '#0F172A') p.color = '#1b2657';
    return;
  }
  if (c.bg === '#E0E7FF') return void (p.h = 0.1);
  p.base = 'cube';
  p.h = h;
  p.size = 0.96;
};
const letters = (c: SceneCell, p: Piece) => {
  if (!c.bg || c.bg === '#0F172A') return void (p.base = null);
  if (c.bg === '#FFFFFF') p.color = '#fbe7c1';
  p.h = c.text ? 0.34 : 0.2;
};
const GEMS: Record<string, string> = { '◆': 'octa', '●': 'pearl', '★': 'star', '■': 'cut', '✚': 'plus', '▲': 'pyramid' }; // prettier-ignore

const base = { pitch: 0.98, enter: 'pop' } as const;
const quiz: GameStyle = { room: 'studio', ...base, pitch: 1.06, enter: 'flip' };
const STYLES: Record<string, GameStyle> = {
  // ---------------------------------------------- puzzles
  nonogram: { room: 'lab', ...base, enter: 'rise', wall: 0, piece: (c, p) => {
    if (c.bg === '#F8FAFC') p.h = 0.08;
    else if (c.bg?.startsWith('#E')) p.h = 0.16;
    else blocks(0.5)(c, p);
  } },
  blockfit: { room: 'candy', ...base, enter: 'drop', burst: true, piece: blocks(0.55) },
  maze: { room: 'garden', ...base, pitch: 1.0, enter: 'none', glide: true, hop: 0.2, wall: 0.62, wallColor: '#3f7d3a', piece: (c, p) => {
    p.color = c.bg === '#ECFEFF' ? '#efe2bf' : p.color;
    p.h = 0.05;
    p.size = 1;
  } },
  wordconnect: { room: 'wood', ...base, enter: 'flip', piece: letters },
  sudoku: { room: 'wood', ...base, pitch: 1.12, enter: 'drop', wall: 0.24, wallColor: '#5a3416', piece: (c, p) => {
    p.size = 0.95;
    p.h = c.text ? 0.26 : 0.18;
  } },
  mines: { room: 'garden', ...base, enter: 'flip', burst: true, piece: (c, p) => {
    if (c.bg === '#64748B') [p.color, p.h] = ['#79c267', 0.42];
    else if (c.bg === '#E2E8F0') [p.color, p.h] = ['#d9b98a', 0.12];
  } },
  merge: { room: 'candy', ...base, enter: 'pop', glide: true, piece: (c, p) => {
    if (!c.text) return void (p.h = 0.06);
    p.base = 'cube';
    p.h = 0.3 + Math.min(11, Math.log2(Number(c.text) || 2)) * 0.075;
    p.size = 0.94;
  } },
  memory: { room: 'felt', ...base, enter: 'flip', piece: (c, p) => {
    p.h = 0.14;
    if (!c.text) [p.tint, p.base] = ['back', 'tile'];
  } },
  wordsearch: { room: 'wood', ...base, pitch: 1.14, piece: letters },
  lights: { room: 'night', ...base, enter: 'none', piece: (c, p) => {
    p.model = 'bulb';
    p.tint = c.text ? '#ffd84d' : '#5b678c';
    p.glow = !!c.text;
    p.stand = p.text = '';
    p.color = '#33407c';
    p.h = 0.16;
  } },
  crossword: { room: 'wood', ...base, pitch: 1.12, enter: 'drop', piece: letters },
  slide: { room: 'wood', ...base, enter: 'none', glide: true, piece: (c, p) => {
    if (!c.text) p.base = null;
    else p.h = 0.45;
  } },
  sequence: { room: 'night', ...base, enter: 'none', piece: (c, p) => {
    p.base = 'cube';
    p.h = c.dim ? 0.34 : 0.55;
    p.glow = !!c.ring || !!c.bold;
  } },
  oddone: { room: 'candy', ...base, enter: 'flip' },
  glowworm: { room: 'night', ...base, pitch: 1.08, enter: 'none', burst: true, piece: (c, p) => {
    if (!c.round) return void ([p.h, p.color] = [0.05, c.bg === '#0B1220' ? '#18224f' : '#1d295c']);
    if (c.text === '✦') [p.base, p.h, p.model, p.tint, p.glow, p.text, p.bare] = ['tile', 0.05, 'octa', '#fde047', true, '', true];
    else if (c.text === '•') [p.base, p.h, p.model, p.text, p.tint] = ['tile', 0.05, 'wormhead', '', '#ffffff'];
    else [p.base, p.model, p.tint, p.h, p.scale, p.glow] = ['tile', 'pearl', p.color, 0.05, 0.84, true];
    p.color = '#1d295c';
  } },
  poprush: { room: 'garden', ...base, enter: 'pop', burst: true, piece: (c, p) => {
    p.color = '#7a5230';
    p.h = 0.12;
    p.base = 'disc';
    if (c.text === '🎈') [p.model, p.tint, p.stand] = ['balloon', '#ef4444', ''];
  } },
  gemswap: { room: 'night', ...base, enter: 'fall', glide: true, burst: true, piece: (c, p) => {
    const m = GEMS[c.text ?? ''];
    if (!m) return;
    [p.model, p.tint, p.text, p.base, p.color, p.h] = [m, p.color, '', 'tile', '#26316b', 0.08];
  } },
  flood: { room: 'candy', ...base, enter: 'flip', piece: (c, p) => {
    p.base = 'cube';
    p.size = 1;
    p.h = c.ring ? 0.5 : 0.3;
  } },
  blockdrop: { room: 'night', ...base, pitch: 1.3, enter: 'none', burst: true, piece: (c, p) => {
    if (c.ring) [p.h, p.color] = [0.08, '#2b3872'];
    else blocks(0.8)(c, p);
  } },
  solitaire: { room: 'felt', ...base, pitch: 1.1, enter: 'none', glide: true, hop: 0.6, piece: cards },
  // ---------------------------------------------- at the table
  tictactoe: { room: 'wood', ...base, enter: 'drop' },
  connect4: { room: 'lab', ...base, pitch: 1.26, enter: 'fall', piece: (c, p) => {
    [p.base, p.size, p.h, p.color, p.model] = ['tile', 1, 0.2, '#1d4ed8', c.text ? 'counter' : 'hole'];
    p.tint = c.bg ?? p.tint;
  } },
  checkers: { room: 'wood', ...base, enter: 'none', glide: true, hop: 0.55, burst: true },
  dots: { room: 'lab', ...base, enter: 'rise', piece: (c, p) => {
    p.size = 1;
    p.h = c.round ? 0.5 : c.bg === '#F1F5F9' || c.bg === '#CBD5E1' ? 0.06 : 0.3;
    if (c.round) p.base = 'ball';
  } },
  fleet: { room: 'sea', ...base, enter: 'pop', burst: true, piece: (c, p) => {
    p.size = 1;
    p.h = 0.08;
    if (c.bg === '#64748B') [p.color, p.model, p.tint] = ['#0c5b8a', 'hull', '#8b97a8'];
    else if (c.bg === '#0C4A6E') p.color = '#0c5b8a';
  } },
  dominoes: { room: 'felt', ...base, enter: 'drop', glide: true },
  flip: { room: 'felt', ...base, enter: 'flip', piece: (c, p) => {
    p.size = 0.97;
    p.h = 0.1;
    if (c.text === '⚪') [p.model, p.tint, p.stand] = ['counter', '#f8fafc', ''];
    if (c.text === '⚫') [p.model, p.tint, p.stand] = ['counter', '#1f2430', ''];
  } },
  seedsow: { room: 'sand', ...base, enter: 'none', piece: (c, p) => {
    if (!c.bg) return;
    p.base = 'bowl';
    p.color = c.bg === '#451A03' ? '#7a3a12' : '#a4571f';
    p.stones = Math.min(20, Number(c.text) || 0);
    p.corner = c.text ?? '';
    p.text = '';
  } },
  ludo: { room: 'wood', ...base, enter: 'none', glide: true, hop: 0.5, piece: (_c, p) => void (p.model === 'pearl' && (p.model = 'pawn')) },
  teamsudoku: { room: 'wood', ...base, pitch: 1.12, enter: 'drop', wall: 0.24, wallColor: '#5a3416', piece: (c, p) => void (p.h = c.text ? 0.26 : 0.18) },
  // ---------------------------------------------- words, questions and party games
  quickmath: { ...quiz, room: 'lab' },
  numberguess: { ...quiz, room: 'candy' },
  scramble: { ...quiz, room: 'wood' },
  scramblebattle: { ...quiz, room: 'wood' },
  wordguess: { ...quiz, room: 'wood', enter: 'drop', piece: letters },
  wordchain: { ...quiz, room: 'wood' },
  vocab: { ...quiz, room: 'wood' },
  reaction: { ...quiz, room: 'night' },
  thisorthat: { ...quiz, room: 'candy' },
  truths: { ...quiz, room: 'candy' },
  guesswho: { ...quiz, room: 'candy' },
  sketch: { ...quiz, room: 'candy' },
  rps: { ...quiz, room: 'candy' },
}; // prettier-ignore

/** Brain Arena rooms, by the kind of game. */
const BRAIN: [RegExp, GameStyle['room']][] = [
  [/quickcalc|chain|tables|sequence|missing$|percent|fraction|target|advanced|counting|digits/, 'lab'],
  [/geo|flag/, 'sea'],
  [/space|gonogo|switch|rapid|reverse|focus|spatial|patternmem|sound/, 'night'],
  [/word|spell|synonym|letters|sentence|grammar|assoc|riddle/, 'wood'],
  [/history|people|detective|truthlie/, 'sand'],
  [/hidden|differences|picmem|position|visual|arrange|oddword/, 'garden'],
]; // prettier-ignore
export function styleOf(game: string): GameStyle {
  const own = STYLES[game];
  if (own) return own;
  if (!game.startsWith('brain-')) return quiz;
  return { ...quiz, room: BRAIN.find(([re]) => re.test(game))?.[1] ?? 'studio' };
}

const PICTURE = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
export const isPicture = (s: string) => PICTURE.test(s) && !/[A-Za-z0-9]/.test(s);
/** Signs that have a solid of their own. */
const SOLIDS: Record<string, [string, string]> = {
  '⛀': ['counter', '#dc2626'],
  '⛂': ['counter', '#1f2937'],
  '⛁': ['king', '#dc2626'],
  '⛃': ['king', '#1f2937'],
  '💣': ['bomb', '#1f2937'],
  '💥': ['blast', '#f97316'],
  '🚩': ['flag', '#ef4444'],
  '✕': ['cross', '#3b82f6'],
  '✖': ['cross', '#ef4444'],
  '◯': ['hoop', '#ef4444'],
  '🔴': ['pearl', '#ef4444'],
  '🟠': ['pearl', '#f97316'],
  '🟡': ['pearl', '#facc15'],
  '🟢': ['pearl', '#22c55e'],
  '🔵': ['pearl', '#3b82f6'],
  '🟣': ['pearl', '#a855f7'],
  '🟤': ['pearl', '#92400e'],
  '⚪': ['pearl', '#f8fafc'],
  '⚫': ['pearl', '#1f2430'],
  '❤️': ['heart', '#ef4444'],
  '🧡': ['heart', '#f97316'],
  '💛': ['heart', '#facc15'],
  '💚': ['heart', '#22c55e'],
  '💙': ['heart', '#3b82f6'],
  '💜': ['heart', '#a855f7'],
  '⭐': ['star', '#facc15'],
  '🌟': ['star', '#fde047'],
  '💎': ['octa', '#22d3ee'],
  '🧭': ['pawn', '#f59e0b'],
  '🚪': ['door', '#b45309'],
};

/** A colour Three can read, and how much of it there is. */
export function paint(c: string | undefined): { color: string; a: number } {
  if (!c || c === 'transparent') return { color: '#ffffff', a: 0 };
  const m = /^rgba?\(([^)]+)\)$/.exec(c);
  if (m) {
    const [r = 0, g = 0, b = 0, a = 1] = m[1]!.split(',').map(Number);
    return { color: '#' + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join(''), a }; // prettier-ignore
  }
  if (/^#[0-9a-f]{8}$/i.test(c)) return { color: c.slice(0, 7), a: parseInt(c.slice(7), 16) / 255 };
  return { color: c, a: 1 };
}

export function pieceOf(style: GameStyle, c: SceneCell, g: SceneGrid, i: number): Piece {
  const { color, a } = paint(c.bg);
  const text = c.text ?? '';
  const solid = SOLIDS[text];
  const pic = !solid && !!text && isPicture(text);
  const many = g.cells.length > 60;
  const p: Piece = {
    base: a < 0.06 ? null : c.round ? 'disc' : 'tile',
    color: a < 1 && a >= 0.06 ? mix(color, '#ffffff', a) : color,
    h: many ? 0.16 : 0.24,
    size: (g.gap ?? 4) === 0 ? 0.98 : 0.92,
    glow: false,
    model: solid?.[0] ?? null,
    tint: solid?.[1] ?? color,
    scale: 1,
    text: solid || pic ? '' : text,
    fg: c.fg ?? '#0f172a',
    font: g.fontScale ?? 0.5,
    stand: pic ? text : '',
    corner: c.corner ?? '',
    stones: 0,
    bare: false,
  };
  style.piece?.(c, p, g, i);
  return p;
}
const mix = (a: string, b: string, t: number) => {
  const n = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
  if (a.length !== 7) return a;
  return '#' + [0, 1, 2].map((i) => Math.round(n(a, i) * t + n(b, i) * (1 - t)).toString(16).padStart(2, '0')).join(''); // prettier-ignore
};
