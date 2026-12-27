/** Where everything of a scene goes on the 3D table: boards, answers, the big picture, the host. */
import type { Scene, SceneButton, SceneGrid } from '@sampledge/contracts';
import { paint, pieceOf, type GameStyle, type Piece } from './table-style.js';

export interface Spot {
  id: string;
  x: number;
  z: number;
  /** Size of one square here. */
  u: number;
  /** Width and depth in table units (a square is u × u). */
  w: number;
  d: number;
  piece: Piece;
  row: number;
  col: number;
  action?: unknown;
  alt?: unknown;
  ring: string | null;
  dim: boolean;
  /** An answer: a wide slab with words on it. */
  slab: { text: string; hint: string; font: number } | null;
  edges?: { t?: boolean; r?: boolean; b?: boolean; l?: boolean } | undefined;
}
export interface Tray {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  color: string | null;
  label: string;
  round?: boolean;
}
export interface Screen {
  x: number;
  z: number;
  w: number;
  h: number;
  text: string;
  bg: string;
  fg: string;
  font: number;
  picture: boolean;
}
export interface Plan {
  spots: Spot[];
  trays: Tray[];
  screen: Screen | null;
  /** The host stands here. */
  host: { x: number; z: number; s: number; y?: number } | null;
  w: number;
  d: number;
  tall: number;
  /** Which parts are in the picture, so the page need not show them again. */
  has: SceneParts;
}
export interface SceneParts {
  prompt: boolean;
  hero: boolean;
  grids: boolean;
  buttons: boolean;
}

export type Measure = (
  text: string,
  font: number,
  width: number,
) => { lines: number; wide: number };

const blank = (g: Partial<Piece>): Piece => ({
  base: 'tile', color: '#ffffff', h: 0.3, size: 1, glow: false, model: null, tint: '#ffffff', scale: 1,
  text: '', fg: '#ffffff', font: 0.5, stand: '', corner: '', stones: 0, bare: false, ...g,
}); // prettier-ignore

const TONE = { good: '#16a34a', bad: '#dc2626', primary: '#4f46e5', plain: '#475569' } as const;
/** Short signs, numbers and words stand on the table as letter blocks. */
const asBlocks = (t: string) => {
  const s = t.replace(/\s+/g, ' ').trim();
  return s.length > 0 && s.length <= 14 && /^[\p{L}\p{N} _?=+\-−–×÷*/.,%²³√()←→↑↓■●▲◆★]+$/u.test(s);
};

export function planOf(
  scene: Scene,
  style: GameStyle,
  slabs: readonly string[],
  tray: string,
  wide: boolean,
  measure: Measure,
): Plan {
  const spots: Spot[] = [];
  const trays: Tray[] = [];
  const grids = scene.grids ?? [];
  const main = grids.filter((g) => !g.choice);
  const picks = grids.filter((g) => g.choice);
  const has: SceneParts = { prompt: false, hero: false, grids: grids.length > 0, buttons: false };
  let z = 0;
  let W = 0;

  // ------------------------------------------------ boards
  const addGrid = (g: SceneGrid, n: number, x0: number, z0: number, u: number, open: boolean) => {
    // Thin rows and columns: posts and lines a third as wide as the boxes.
    const thin = (n: number) => (g.thin && n % 2 === 0 ? 0.42 : g.thin ? 1.55 : 1);
    const edge = (n: number) => {
      let a = 0;
      for (let i = 0; i < n; i++) a += thin(i);
      return a * u;
    };
    const w = edge(g.cols);
    const d = edge(g.rows);
    if (g.thin) x0 += (g.cols * u - w) / 2;
    const tone = g.choice?.tone;
    trays.push({
      id: `g${n}`,
      x: x0 + w / 2,
      z: z0 + d / 2,
      w: w + 0.36 * u,
      d: d + 0.36 * u,
      color: tone ? TONE[tone] : tray,
      label: g.label ?? '',
    });
    g.cells.forEach((c, i) => {
      const col = i % g.cols;
      const row = Math.floor(i / g.cols);
      spots.push({
        id: `g${n}:${i}`,
        x: x0 + edge(col) + (thin(col) * u) / 2,
        z: z0 + edge(row) + (thin(row) * u) / 2,
        u,
        w: thin(col) * u,
        d: thin(row) * u,
        row,
        col,
        piece: pieceOf(style, c, g, i),
        action: open ? c.action : undefined,
        alt: open ? c.alt : undefined,
        ring: c.ring ? paint(c.ring).color : null,
        dim: !!c.dim,
        slab: null,
        edges: c.edges,
      });
    });
  };
  if (main.length) {
    const big = main.reduce((a, g) => (g.cols * g.rows > a.cols * a.rows ? g : a));
    const at = (g: SceneGrid) => grids.indexOf(g);
    const same = main.filter((g) => g.cols * g.rows >= big.cols * big.rows * 0.6);
    const small = main.filter((g) => !same.includes(g));
    const beside = same.length > 1 && (wide || !!scene.gridsSideBySide);
    let x = 0;
    let deep = 0;
    for (const g of same) {
      const u = big.cols / g.cols;
      addGrid(g, at(g), beside ? x : 0, beside ? 0 : z, u, true);
      if (beside) x += big.cols + 1.1;
      else z += g.rows * u + 1.1;
      deep = Math.max(deep, g.rows * u);
    }
    W = beside ? x - 1.1 : big.cols;
    z = beside ? deep : z - 1.1;
    if (small.length) {
      const side = wide && W / z < 1.6;
      if (side) {
        let zs = 0;
        const width = Math.max(3.2, Math.min(4.4, W * 0.42));
        for (const g of small) {
          const u = Math.min(1, width / g.cols, (z / small.length - 0.8) / g.rows);
          addGrid(g, at(g), W + 1, zs, u, true);
          zs += g.rows * u + 1;
        }
        W += 1 + width;
      } else {
        const width = (W - (small.length - 1) * 0.7) / small.length;
        let most = 0;
        small.forEach((g, i) => {
          const u = Math.min(1, width / g.cols);
          addGrid(g, at(g), i * (width + 0.7) + (width - g.cols * u) / 2, z + 0.9, u, true);
          most = Math.max(most, g.rows * u);
        });
        z += 0.9 + most;
        // Boards that come first (the word above its letters) stand above.
        if (small.every((g) => at(g) < at(big)))
          for (const s of [...spots, ...trays]) {
            const mine = small.some((g) => s.id.split(':')[0] === `g${at(g)}`);
            s.z += mine ? -(z - most) : most + 0.9;
          }
      }
    }
  }
  const alone = !main.length;
  if (alone) W = picks.length ? 12 : 10;
  if (picks.length && main.length) {
    // The boards to pick from need room: the board they belong to stands in the middle above them.
    const was = W;
    W *= wide ? 1.9 : 1.25;
    for (const s of [...spots, ...trays]) s.x += (W - was) / 2;
  }
  const U = W / Math.min(10, 5 + W * 0.7);
  // Everything above the boards moves them down by this much.
  let up = 0;

  if (picks.length) {
    z += main.length ? 1.7 * U : 0;
    const across = wide || picks.length < 4 ? picks.length : 2;
    const width = (W - (across - 1) * 0.7 * U) / across;
    let most = 0;
    picks.forEach((g, i) => {
      const n = grids.indexOf(g);
      const u = width / g.cols;
      const x = (i % across) * (width + 0.7 * U);
      if (i && i % across === 0) z += most + 1.1 * U;
      const d = g.rows * u;
      addGrid(g, n, x, z, u, false);
      most = Math.max(i % across ? most : 0, d);
      spots.push({
        id: `p${n}`,
        x: x + width / 2,
        z: z + d / 2,
        u: width,
        w: width,
        d,
        row: 0,
        col: i,
        piece: blank({ base: null, h: 0.4 }),
        action: g.choice!.action,
        ring: g.choice!.tone ? TONE[g.choice!.tone] : null,
        dim: false,
        slab: null,
      });
    });
    z += most;
  }

  // ------------------------------------------------ answers
  const btns = scene.buttons ?? [];
  // A long list next to a board (crossword clues) reads better on the page.
  if (btns.length && !(main.length && btns.length > 4 && scene.buttonLayout === 'list')) {
    has.buttons = true;
    if (z) z += (grids.some((g) => g.label) ? 1.25 : 0.8) * U;
    z = answers(btns, scene.buttonLayout ?? 'grid', { spots, trays, W, U, z, wide, slabs, tray, measure }); // prettier-ignore
  }

  // ------------------------------------------------ the big picture above
  let screen: Screen | null = null;
  let host: Plan['host'] = null;
  const hero = scene.hero;
  /** A line of dominoes, lying end to end. */
  const chain = (tiles: string[]) => {
    const across = Math.min(tiles.length, wide ? 7 : 5);
    const u = Math.min(1.2 * U, W / across / 2);
    const rows = Math.ceil(tiles.length / across);
    up = (rows * 1.12 + 0.5) * u;
    tiles.forEach((t, i) => {
      const row = Math.floor(i / across);
      const n = Math.min(across, tiles.length - row * across);
      spots.push({
        id: `h:${i}`,
        x: W / 2 + ((i % across) - (n - 1) / 2) * 2.04 * u,
        z: -up + (row * 1.12 + 0.5) * u,
        u,
        w: 2 * u,
        d: u,
        row: 0,
        col: i,
        piece: blank({ color: '#fffbea', h: 0.26, size: 0.98, text: `dom:${t}` }),
        ring: null,
        dim: false,
        slab: null,
      });
    });
  };
  const block = (text: string, bg: string | undefined, fg: string | undefined, id: string) => {
    let t = text.replace(/\s+/g, ' ').trim();
    // "L E T T E R S" is one word; a space between numbers and signs is a narrow gap.
    if (/^(\S )+\S$/.test(t) && !/\d/.test(t)) t = t.replaceAll(' ', '');
    const signs = [...t];
    const gap = 0.35;
    const long = signs.reduce((n, s) => n + (s === ' ' ? gap : 1), 0);
    const u = Math.min(1.7 * U, (W * 0.98) / long);
    up = u * 1.5;
    let left = W / 2 - (long * u) / 2;
    signs.forEach((s, i) => {
      const wide = (s === ' ' ? gap : 1) * u;
      left += wide;
      if (s === ' ') return;
      spots.push({
        id: `${id}:${i}`,
        x: left - wide / 2,
        z: -up + u * 0.5,
        u,
        w: u,
        d: u,
        row: 0,
        col: i,
        piece: blank({
          base: 'cube',
          color: s === '_' ? '#cbd5e1' : (bg ?? '#fbe7c1'),
          h: s === '_' ? 0.12 : 0.5,
          size: 0.9,
          text: s === '_' ? '' : s,
          fg: fg ?? '#1e1b4b',
          font: 0.72,
        }),
        ring: null,
        dim: false,
        slab: null,
      });
    });
  };
  if (hero) {
    has.hero = true;
    const pic = !/[\p{L}\p{N}]/u.test(hero.text) && [...hero.text].length <= 12 && !hero.text.includes('●') && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(hero.text); // prettier-ignore
    if (hero.action !== undefined) {
      const s = 4.6 * U;
      up = s + 0.5 * U;
      spots.push({
        id: 'hero',
        x: W / 2,
        z: -up + s / 2,
        u: s,
        w: s,
        d: s,
        row: 0,
        col: 0,
        piece: blank({
          base: 'disc',
          color: hero.bg ? paint(hero.bg).color : '#4f46e5',
          h: 0.24,
          size: 0.98,
          model: 'dome',
          tint: hero.bg ? paint(hero.bg).color : '#4f46e5',
          stand: pic ? hero.text : '',
          text: pic ? '' : hero.text,
          fg: hero.fg ?? '#ffffff',
          font: hero.text.length > 3 ? 0.9 / hero.text.length : 0.34,
          corner: '',
        }),
        action: hero.action,
        ring: null,
        dim: false,
        slab: null,
      });
      host = wide ? { x: W * 0.12, z: -up + s * 0.55, s: 1.5 * U } : null;
    } else if (asBlocks(hero.text)) block(hero.text, hero.bg, hero.fg, 'h');
    else {
      const font = pic ? 1.9 * U : 0.62 * U;
      const w = pic ? Math.min(W, 3.6 * U * Math.max(1, [...hero.text].length / 4)) : W * 0.94;
      const h = pic ? 2.7 * U : measure(hero.text, font, w - U).lines * font * 1.3 + 0.7 * U;
      screen = { x: W / 2, z: -0.35 * U, w, h, text: hero.text, bg: hero.bg ? paint(hero.bg).color : '#141a3c', fg: hero.fg ?? '#ffffff', font, picture: pic }; // prettier-ignore
      host = pic && wide ? { x: W * 0.14, z: -1.1 * U, s: 1.5 * U } : null;
    }
  } else if (alone && !picks.length && scene.prompt) {
    has.prompt = true;
    if (/^\d\|\d(\s+\d\|\d)*$/.test(scene.prompt.trim())) chain(scene.prompt.trim().split(/\s+/));
    else if (asBlocks(scene.prompt)) block(scene.prompt, undefined, undefined, 'h');
    else {
      const font = (wide ? 0.42 : 0.56) * U;
      const h = measure(scene.prompt, font, W - U).lines * font * 1.3 + 0.8 * U;
      screen = { x: W / 2, z: -0.35 * U, w: W, h, text: scene.prompt, bg: '#141a3c', fg: '#ffffff', font, picture: false }; // prettier-ignore
    }
  }
  if (alone && !picks.length && !host && !scene.mark) {
    if (!screen && !hero && !scene.prompt) up = 2.6 * U;
    // Sitting on the top edge of the screen, or behind the blocks.
    host = screen
      ? { x: W * 0.84, z: -0.45 * U - screen.h * 0.72, s: 1.25 * U, y: screen.h * 0.66 - 0.1 * U }
      : { x: W / 2, z: -up - 0.9 * U, s: 1.5 * U };
  }
  if (screen) up = screen.h * 0.72 + 0.5 * U;
  if (host) up = Math.max(up, -host.z + (host.y ? 0.2 : 0.6) * host.s);

  // ------------------------------------------------ everything round the middle
  const D = z + up;
  const cx = W / 2;
  const cz = z - D / 2;
  for (const s of [...spots, ...trays]) {
    s.x -= cx;
    s.z -= cz;
  }
  if (screen) [screen.x, screen.z] = [screen.x - cx, screen.z - cz];
  if (host) [host.x, host.z] = [host.x - cx, host.z - cz];
  return { spots, trays, screen, host, w: W, d: D, tall: host ? (host.y ?? 0) + host.s * 1.75 : screen ? screen.h * 0.6 : 0.9, has }; // prettier-ignore
}

function answers(
  btns: SceneButton[],
  layout: NonNullable<Scene['buttonLayout']>,
  o: { spots: Spot[]; trays: Tray[]; W: number; U: number; z: number; wide: boolean; slabs: readonly string[]; tray: string; measure: Measure },
): number {
  const { spots, W, U, wide, measure } = o;
  let { z } = o;
  const color = (b: SceneButton, i: number) =>
    b.color ? paint(b.color).color : b.tone && b.tone !== 'plain' && b.tone !== 'primary' ? TONE[b.tone] : o.slabs[i % o.slabs.length]!; // prettier-ignore
  const put = (b: SceneButton, i: number, x: number, zc: number, w: number, d: number, font: number, h = 0.34, round = false) =>
    spots.push({
      id: `b${i}`,
      x,
      z: zc,
      u: U,
      w,
      d,
      row: 0,
      col: i,
      piece: blank({ base: round ? 'disc' : 'tile', color: color(b, i), h, size: 1, glow: !!b.selected && layout === 'pads' }),
      action: b.disabled ? undefined : b.action,
      ring: b.selected ? '#fde047' : b.tone === 'good' ? '#86efac' : null,
      dim: !!b.disabled && !b.selected && b.tone !== 'good' && b.tone !== 'bad',
      slab: { text: layout === 'pads' ? '' : b.label, hint: b.hint ?? '', font },
    });
  if (layout === 'wheel') {
    const R = 2.5 * U;
    o.trays.push({ id: 'wheel', x: W / 2, z: z + 3.5 * U, w: 7 * U, d: 7 * U, color: o.tray, label: '', round: true }); // prettier-ignore
    btns.forEach((b, i) => {
      const a = (i / btns.length) * Math.PI * 2 - Math.PI / 2;
      put(b, i, W / 2 + Math.cos(a) * R, z + 3.5 * U + Math.sin(a) * R, 1.55 * U, 1.55 * U, 0.85 * U, 0.3, true);
    });
    return z + 7 * U;
  }
  if (layout === 'pads') {
    const s = 3.1 * U;
    btns.forEach((b, i) => put(b, i, W / 2 + (i % 2 ? 0.55 : -0.55) * s, z + s * (0.5 + 1.08 * Math.floor(i / 2)), s, s, 0.6 * U, 0.6)); // prettier-ignore
    return z + s * (1.08 * Math.ceil(btns.length / 2) - 0.08);
  }
  const long = Math.max(...btns.map((b) => b.label.length));
  if (layout === 'row' || (long <= 3 && btns.length <= 6)) {
    const font = (wide ? 0.55 : 0.68) * U;
    const d = 1.35 * U;
    const wides = btns.map((b) => (/^\d\|\d$/.test(b.label) ? 0.68 * U : Math.min(W, Math.max(b.color ? 1.4 * U : 0.95 * U, Math.max(measure(b.label, font, W).wide, b.hint ? measure(b.hint, font * 0.62, W).wide : 0) + 0.6 * U)))); // prettier-ignore
    // A row that is nearly short enough is squeezed onto one line (the nine numbers of Sudoku).
    const full = wides.reduce((a, w) => a + w + 0.14 * U, -0.14 * U);
    const squeeze = full > W && full < W * 1.75 ? W / full : 1;
    if (squeeze < 1) wides.forEach((w, i) => (wides[i] = w * squeeze));
    let line: number[] = [];
    const lay = () => {
      const all = line.reduce((a, i) => a + wides[i]!, 0) + (line.length - 1) * 0.14 * U;
      let x = (W - all) / 2;
      for (const i of line) {
        put(btns[i]!, i, x + wides[i]! / 2, z + d / 2, wides[i]!, d, font * squeeze);
        x += wides[i]! + 0.14 * U;
      }
      z += d + 0.2 * U;
      line = [];
    };
    let used = 0;
    btns.forEach((_, i) => {
      if (line.length && used + wides[i]! > W * 1.02) {
        lay();
        used = 0;
      }
      line.push(i);
      used += wides[i]! + 0.14 * U;
    });
    lay();
    return z - 0.2 * U;
  }
  const font = (wide ? 0.4 : 0.52) * U;
  const cols = btns.length > 1 && long <= (wide ? 44 : 17) ? 2 : 1;
  const gap = 0.28 * U;
  const w = (W - gap * (cols - 1)) / cols;
  for (let r = 0; r * cols < btns.length; r++) {
    const some = btns.slice(r * cols, r * cols + cols);
    const d = Math.max(...some.map((b) => measure(b.label, font, w - 0.8 * U).lines * font * 1.25 + (b.hint ? font * 0.9 : 0))) + 0.62 * U; // prettier-ignore
    some.forEach((b, k) => put(b, r * cols + k, some.length < cols ? W / 2 : w / 2 + k * (w + gap), z + d / 2, w, d, font)); // prettier-ignore
    z += d + gap;
  }
  return z - gap;
} // prettier-ignore
