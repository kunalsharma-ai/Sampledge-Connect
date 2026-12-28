import {
  CARD_DECORS,
  CARD_H,
  CARD_W,
  cardPagesFor,
  fillCardText,
  type CardDesign,
  type CardLayer,
  type CardPage,
  type CardTextLayer,
} from './card.js';
import { emojiArtPath, type EmojiArtStyle } from './creative-base.js';
import { studioFont, studioFontFile } from './text-studio.js';

/**
 * Draws studio cards (docs/creative-studio.md → Cards). `cardMarkup` gives one HTML string
 * with no scripts: movement is CSS, and opening the card is a checkbox. Web puts it in a shadow
 * root, the phone in a web view with scripts off. Lengths are in card units (`--u`), so a card
 * looks the same at any size. `cardBackSvg` and `cardDecorSvg` are also drawn by the phone's
 * small still cards.
 */

// ─── colour ─────────────────────────────────────────────────────────────────────────────────

const rgb = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
export function mixColor(a: string, b: string, t: number): string {
  const y = rgb(b);
  return `#${rgb(a)
    .map((v, i) =>
      Math.round(v + (y[i]! - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}
export const isDarkColor = (h: string): boolean => {
  const [r, g, b] = rgb(h) as [number, number, number];
  return r * 0.299 + g * 0.587 + b * 0.114 < 150;
};

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 11);
function rng(seed: string) {
  let s = hash(seed) % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
const n1 = (n: number) => Math.round(n * 10) / 10;
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

// ─── paper: colours, pattern and frame ──────────────────────────────────────────────────────

const HEART = 'M50 88C20 64 6 48 6 30A22 22 0 0 1 50 24A22 22 0 0 1 94 30C94 48 80 64 50 88Z';
const starPath = (cx: number, cy: number, R: number, r: number, points: number) =>
  `M${Array.from({ length: points * 2 }, (_, i) => {
    const a = (i * Math.PI) / points - Math.PI / 2;
    const d = i % 2 ? r : R;
    return `${n1(cx + Math.cos(a) * d)} ${n1(cy + Math.sin(a) * d)}`;
  }).join('L')}Z`;
const petal = (R: number, w: number) =>
  `M0 0C${w} ${-R * 0.35} ${w} ${-R * 0.75} 0 ${-R}C${-w} ${-R * 0.75} ${-w} ${-R * 0.35} 0 0Z`;
const around = (count: number, draw: (i: number) => string, turn = 0) =>
  Array.from(
    { length: count },
    (_, i) => `<g transform="rotate(${n1((i * 360) / count + turn)})">${draw(i)}</g>`,
  ).join('');

/** Rings of petals, for rangoli and mandala. */
const rings = (c: string, c2: string, solid: boolean) => {
  const p = (R: number, w: number, fill: string, o: number) =>
    solid
      ? `<path d="${petal(R, w)}" fill="${fill}" fill-opacity="${o}"/>`
      : `<path d="${petal(R, w)}" fill="none" stroke="${fill}" stroke-width="1"/>`;
  return (
    around(16, () => p(96, 15, c, 0.9)) +
    around(16, () => p(74, 11, c2, 0.95), 11.25) +
    around(12, () => p(52, 11, c, 1)) +
    around(12, () => p(34, 8, c2, 1), 15) +
    around(16, () => `<circle cy="-84" r="2.6" fill="${c2}"/>`, 11.25) +
    `<circle r="12" fill="${c}"/><circle r="6" fill="${c2}"/>`
  );
};

function pattern(p: CardPage, id: string): string {
  const c = p.ink;
  const tile = (size: number, body: string, o: number) =>
    `<defs><pattern id="${id}p" width="${size}" height="${size}" patternUnits="userSpaceOnUse">${body}</pattern></defs><rect width="${CARD_W}" height="${CARD_H}" fill="url(#${id}p)" fill-opacity="1" opacity="${o}"/>`;
  switch (p.pattern) {
    case 'dots':
      return tile(
        24,
        `<circle cx="6" cy="6" r="2.2" fill="${c}"/><circle cx="18" cy="18" r="2.2" fill="${c}"/>`,
        0.3,
      );
    case 'stripes':
      return tile(
        28,
        `<path d="M-7 7L7 -7M0 28L28 0M21 35L35 21" stroke="${c}" stroke-width="7"/>`,
        0.13,
      );
    case 'jaali':
      return tile(
        40,
        `<path d="M20 0L40 20L20 40L0 20ZM20 9L31 20L20 31L9 20Z" fill="none" stroke="${c}" stroke-width="1.3"/><circle cx="20" cy="20" r="3" fill="${c}"/><circle r="3" fill="${c}"/><circle cx="40" r="3" fill="${c}"/><circle cy="40" r="3" fill="${c}"/><circle cx="40" cy="40" r="3" fill="${c}"/>`,
        0.28,
      );
    case 'hearts':
      return tile(
        48,
        `<path d="${HEART}" transform="translate(4 4) scale(.17)" fill="${c}"/><path d="${HEART}" transform="translate(29 28) scale(.12)" fill="${c}"/>`,
        0.26,
      );
    case 'stars':
      return tile(
        60,
        `<path d="${starPath(14, 14, 6, 2.4, 5)}" fill="${c}"/><path d="${starPath(44, 40, 4, 1.4, 4)}" fill="${c}"/><circle cx="42" cy="10" r="1.4" fill="${c}"/><circle cx="12" cy="46" r="1.4" fill="${c}"/>`,
        0.45,
      );
    case 'waves':
      return `<g fill="${c}">${[0, 1, 2]
        .map(
          (i) =>
            `<path opacity="${0.1 + i * 0.07}" d="M0 ${360 + i * 34}C60 ${330 + i * 34} 120 ${330 + i * 34} 180 ${358 + i * 34}S300 ${390 + i * 34} 360 ${352 + i * 34}V480H0Z"/>`,
        )
        .join('')}</g>`;
    case 'hills':
      return `<g fill="${c}"><path opacity=".25" d="M0 380Q90 310 190 370T360 340V480H0Z"/><path opacity=".45" d="M0 420Q110 360 220 415T360 395V480H0Z"/><path opacity=".8" d="M0 452Q120 420 230 450T360 440V480H0Z"/></g>`;
    case 'burst':
      return `<g opacity=".16" transform="translate(180 200)" fill="${c}">${around(18, () => '<path d="M0 0L-26 -460H26Z"/>')}</g>`;
    case 'mandala':
      return `<g opacity=".24" transform="translate(180 176) scale(1.9)">${rings(c, c, false)}</g><g opacity=".3" transform="translate(180 176)" fill="none" stroke="${c}"><circle r="190" stroke-dasharray="2 9" stroke-width="4" stroke-linecap="round"/><circle r="204"/></g>`;
    case 'split':
      return `<path d="M0 0H360V188Q180 250 0 188Z" fill="${c}"/>`;
    default:
      return '';
  }
}

function frame(p: CardPage): string {
  const c = p.frameColor;
  const pale = mixColor(c, '#ffffff', 0.5);
  const corners = (draw: string) =>
    [
      [0, 0, 1, 1],
      [360, 0, -1, 1],
      [0, 480, 1, -1],
      [360, 480, -1, -1],
    ]
      .map(([x, y, a, b]) => `<g transform="translate(${x} ${y}) scale(${a} ${b})">${draw}</g>`)
      .join('');
  const box = (i: number, w: number, r = 0) =>
    `<rect x="${i}" y="${i}" width="${360 - i * 2}" height="${480 - i * 2}" rx="${r}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
  switch (p.frame) {
    case 'line':
      return box(14, 1.4, 6);
    case 'double':
      return box(12, 2.6) + box(18, 0.9);
    case 'deco':
      return (
        `<path d="M44 12H316L348 44V436L316 468H44L12 436V44Z" fill="none" stroke="${c}" stroke-width="2.2"/><path d="M50 20H310L340 50V430L310 460H50L20 430V50Z" fill="none" stroke="${c}" stroke-width=".8"/>` +
        corners(
          `<path d="M12 12H34M12 12V34M12 22H24V12M20 44L44 20M20 56L56 20" fill="none" stroke="${c}" stroke-width="1.4"/>`,
        ) +
        `<path d="M180 6L190 16L180 26L170 16ZM180 454L190 464L180 474L170 464Z" fill="${c}"/>`
      );
    case 'corners':
      return (
        box(13, 1) +
        corners(
          `<g fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"><path d="M20 92C20 48 48 20 92 20"/><path d="M28 74C44 70 50 56 40 48C32 42 24 52 32 58"/><path d="M74 28C70 44 56 50 48 40C42 32 52 24 58 32"/><path d="M20 92C16 104 28 110 32 100M92 20C104 16 110 28 100 32"/></g><circle cx="26" cy="26" r="5" fill="${c}"/><circle cx="62" cy="62" r="2.6" fill="${c}"/>`,
        )
      );
    case 'scallop': {
      const dot = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="11"/>`;
      return `<g fill="${c}">${Array.from({ length: 18 }, (_, i) => dot(i * 21.2, 0) + dot(i * 21.2, 480)).join('')}${Array.from({ length: 24 }, (_, i) => dot(0, i * 20.9) + dot(360, i * 20.9)).join('')}</g>`;
    }
    case 'dots':
      return `<rect x="13" y="13" width="334" height="454" rx="10" fill="none" stroke="${c}" stroke-width="4.6" stroke-linecap="round" stroke-dasharray="0.1 10.96"/>`;
    case 'toran':
      return (
        `<path d="M0 8H360" stroke="${c}" stroke-width="5"/>` +
        Array.from({ length: 9 }, (_, i) => {
          const x = 20 + i * 40;
          const len = i % 2 ? 3 : 5;
          return (
            Array.from(
              { length: len },
              (_v, j) =>
                `<circle cx="${x}" cy="${16 + j * 11}" r="6.6" fill="${j % 2 ? '#ffb300' : '#ff7a00'}"/><circle cx="${x}" cy="${16 + j * 11}" r="3" fill="#ffd54f"/>`,
            ).join('') + `<path d="M${x} ${10 + len * 11}q9 9 0 22q-9 -13 0 -22" fill="#2e9e4f"/>`
          );
        }).join('')
      );
    case 'bunting': {
      const cs = [c, pale, '#ffffff', mixColor(c, '#000000', 0.25)];
      return `<path d="M-6 8Q180 74 366 8" fill="none" stroke="${pale}" stroke-width="1.6"/>${Array.from(
        { length: 10 },
        (_, i) => {
          const x = 18 + i * 36;
          const t = (x + 6) / 372;
          const y = 8 + 132 * t * (1 - t);
          return `<path d="M${x - 14} ${n1(y)}H${x + 14}L${x} ${n1(y + 27)}Z" fill="${cs[i % 4]}"/>`;
        },
      ).join('')}`;
    }
    case 'lights': {
      const cs = ['#ffd54f', '#ff8a80', '#80d8ff', '#b9f6ca', '#ea80fc'];
      return `<path d="M-6 10Q90 62 180 24T366 14" fill="none" stroke="${c}" stroke-width="1.8"/>${Array.from(
        { length: 11 },
        (_, i) => {
          const x = 12 + i * 33.6;
          const y = 24 + Math.sin(i * 0.62) * 13;
          const k = cs[i % 5];
          return `<circle cx="${n1(x)}" cy="${n1(y + 12)}" r="11" fill="${k}" opacity=".28"/><rect x="${n1(x - 2.5)}" y="${n1(y)}" width="5" height="5" fill="${c}"/><ellipse cx="${n1(x)}" cy="${n1(y + 11)}" rx="5" ry="7" fill="${k}"/>`;
        },
      ).join('')}`;
    }
    case 'leaves': {
      const leaf = (x: number, y: number, r: number, s: number, f: string) =>
        `<path transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 0C14 -12 14 -34 0 -48C-14 -34 -14 -12 0 0Z" fill="${f}"/>`;
      const dark = mixColor(c, '#000000', 0.25);
      return corners(
        leaf(0, 0, 135, 1.5, c) +
          leaf(26, 0, 160, 1.1, dark) +
          leaf(0, 26, 110, 1.1, dark) +
          leaf(54, -4, 168, 0.95, pale) +
          leaf(-4, 54, 102, 0.95, pale) +
          leaf(82, -8, 176, 0.8, c) +
          leaf(-8, 82, 94, 0.8, c) +
          `<circle cx="40" cy="42" r="3" fill="${dark}"/><circle cx="50" cy="34" r="2.2" fill="${c}"/><circle cx="32" cy="54" r="2.2" fill="${c}"/>`,
      );
    }
    default:
      return '';
  }
}

/** The paper of a page. `over` leaves the colours out, for pages with a photo behind. */
export function cardBackSvg(p: CardPage, over = false): string {
  // Named after what it draws, so many cards can share one document.
  const id = `k${hash(`${p.colors.join()}${p.angle}${p.pattern}${p.ink}`)}`;
  const cs = p.colors.length > 1 ? p.colors : [p.colors[0]!, p.colors[0]!];
  const stops = cs
    .map((c, i) => `<stop offset="${n1(i / (cs.length - 1))}" stop-color="${c}"/>`)
    .join('');
  const a = ((p.angle - 90) * Math.PI) / 180;
  const [dx, dy] = [Math.cos(a) / 2, Math.sin(a) / 2];
  const n3 = (n: number) => Math.round(n * 1000) / 1000;
  const fill =
    p.angle < 0
      ? `<radialGradient id="${id}g" cx="0.5" cy="0.4" r="0.75">${stops}</radialGradient>`
      : `<linearGradient id="${id}g" x1="${n3(0.5 - dx)}" y1="${n3(0.5 - dy)}" x2="${n3(0.5 + dx)}" y2="${n3(0.5 + dy)}">${stops}</linearGradient>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD_W} ${CARD_H}" width="100%" height="100%">${
    over
      ? ''
      : `<defs>${fill}</defs><rect width="${CARD_W}" height="${CARD_H}" fill="url(#${id}g)"/>`
  }${pattern(p, id)}${frame(p)}</svg>`;
}

type Decor = Extract<CardLayer, { k: 'decor' }>;
const DECOR_RATIO: Record<(typeof CARD_DECORS)[number]['id'], number> = {
  divider: 0.08,
  flourish: 0.22,
  panel: 1,
  circle: 1,
  ribbon: 0.24,
  rangoli: 1,
  laurel: 0.9,
  heart: 1,
  star: 1,
  sprig: 0.5,
  balloon: 1.5,
};
/** Height of a layer, or null for texts, which are as tall as their words. */
export function cardLayerHeight(l: CardLayer): number | null {
  if (l.k === 'text') return null;
  if (l.k === 'pic') return l.w * l.ratio * (l.shape === 'polaroid' ? 1.16 : 1);
  if (l.k === 'decor') return l.d === 'panel' ? (l.h ?? l.w) : l.w * DECOR_RATIO[l.d];
  return l.w;
}
export function cardDecorSvg(l: Decor): string {
  const c = l.color;
  const dark = mixColor(c, '#000000', 0.22);
  const pale = mixColor(c, '#ffffff', 0.45);
  const h = cardLayerHeight(l)!;
  const wrap = (box: string, body: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="100%" height="100%"><g opacity="${l.alpha}">${body}</g></svg>`;
  switch (l.d) {
    case 'panel':
      return wrap(
        `0 0 ${n1(l.w)} ${n1(h)}`,
        `<rect width="${n1(l.w)}" height="${n1(h)}" rx="${n1(Math.min(14, h / 2))}" fill="${c}"/>`,
      );
    case 'circle':
      return wrap('0 0 100 100', `<circle cx="50" cy="50" r="50" fill="${c}"/>`);
    case 'divider':
      return wrap(
        '0 0 200 16',
        `<path d="M0 8H84M116 8H200" stroke="${c}" stroke-width="1.6"/><path d="M100 0L108 8L100 16L92 8Z" fill="${c}"/><circle cx="84" cy="8" r="2.4" fill="${c}"/><circle cx="116" cy="8" r="2.4" fill="${c}"/>`,
      );
    case 'flourish':
      return wrap(
        '0 0 200 44',
        `<g fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round"><path d="M100 30C80 8 52 8 40 22C32 32 44 40 50 32C54 26 46 22 42 26M40 22C26 34 12 30 4 20"/><path d="M100 30C120 8 148 8 160 22C168 32 156 40 150 32C146 26 154 22 158 26M160 22C174 34 188 30 196 20"/></g><path d="M100 18L106 28L100 38L94 28Z" fill="${c}"/>`,
      );
    case 'ribbon':
      return wrap(
        '0 0 200 48',
        `<path d="M0 12H34V46H0L12 29ZM200 12H166V46H200L188 29Z" fill="${dark}"/><path d="M20 2H180V38H20Z" fill="${c}"/><path d="M20 38L34 46V38ZM180 38L166 46V38Z" fill="${mixColor(c, '#000000', 0.45)}"/><path d="M26 7H174M26 33H174" stroke="${pale}" stroke-width="1" stroke-dasharray="4 3"/>`,
      );
    case 'rangoli':
      return wrap('-100 -100 200 200', rings(c, pale, true));
    case 'laurel': {
      const side = Array.from({ length: 8 }, (_, i) => {
        const a = ((112 + i * 19) * Math.PI) / 180;
        const x = 50 + Math.cos(a) * 40;
        const y = 48 + Math.sin(a) * 40;
        return `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="3.6" ry="8.4" fill="${i % 2 ? pale : c}" transform="rotate(${n1(112 + i * 19 + 24)} ${n1(x)} ${n1(y)})"/>`;
      }).join('');
      return wrap('0 0 100 90', `${side}<g transform="translate(100 0) scale(-1 1)">${side}</g>`);
    }
    case 'heart':
      return wrap(
        '0 0 100 100',
        `<path d="${HEART}" fill="${c}"/><path d="M24 26Q30 16 42 20" stroke="${pale}" stroke-width="5" stroke-linecap="round" fill="none"/>`,
      );
    case 'star':
      return wrap(
        '0 0 100 100',
        `<path d="${starPath(50, 53, 48, 22, 5)}" fill="${c}" stroke="${c}" stroke-width="5" stroke-linejoin="round"/>`,
      );
    case 'sprig':
      return wrap(
        '0 0 120 60',
        `<path d="M4 52Q60 50 114 12" stroke="${dark}" stroke-width="2" fill="none"/>${Array.from(
          { length: 7 },
          (_, i) => {
            const x = 14 + i * 15;
            const y = 51 - i * i * 0.92;
            return `<ellipse cx="${x}" cy="${n1(y - 8)}" rx="4.4" ry="9.5" fill="${c}" transform="rotate(${20 - i * 4} ${x} ${n1(y)})"/><ellipse cx="${x + 6}" cy="${n1(y + 6)}" rx="4" ry="8.5" fill="${pale}" transform="rotate(${70 - i * 4} ${x + 6} ${n1(y)})"/>`;
          },
        ).join('')}`,
      );
    case 'balloon':
      return wrap(
        '0 0 80 120',
        `<path d="M40 82Q30 98 42 108T38 120" stroke="${dark}" stroke-width="1.4" fill="none"/><ellipse cx="40" cy="40" rx="34" ry="40" fill="${c}"/><path d="M34 86L40 78L46 86Z" fill="${dark}"/><ellipse cx="27" cy="24" rx="7" ry="11" fill="${pale}" transform="rotate(24 27 24)"/>`,
      );
  }
}

// ─── real 3D objects ────────────────────────────────────────────────────────────────────────

const u = (n: number) => `calc(var(--u)*${n1(n)})`;
type Obj = Extract<CardLayer, { k: 'obj' }>;
interface Ctx {
  art: (emoji: string, style: EmojiArtStyle) => string;
  media: (path: string) => string;
}
const img = (src: string, style = '') =>
  `<img src="${esc(src)}" alt="" draggable="false"${style ? ` style="${style}"` : ''}>`;

/** A box, `w` wide and `h` tall, standing on y = 0. */
function box(w: number, h: number, face: (i: number) => string, y = 0, cls = ''): string {
  const side = (i: number) =>
    `<i class="f" style="width:${u(w)};height:${u(h)};margin:${u(-h)} 0 0 ${u(-w / 2)};transform:rotateY(${i * 90}deg) translateZ(${u(w / 2)});${face(i)}</i>`;
  const lid = (at: number, i: number) =>
    `<i class="f" style="width:${u(w)};height:${u(w)};margin:${u(-w / 2)} 0 0 ${u(-w / 2)};transform:translateY(${u(at)}) rotateX(90deg);${face(i)}</i>`;
  return `<b class="g3 ${cls}" style="top:${u(-y)}">${[0, 1, 2, 3].map(side).join('')}${lid(-h, 4)}${lid(0, 5)}</b>`;
}
/** A round tier: strips around, a disc on top. */
function tier(r: number, h: number, y: number, side: string, icing: string): string {
  const N = 14;
  const w = (2 * Math.PI * r) / N + 0.6;
  const strips = Array.from({ length: N }, (_, i) => {
    const shade = mixColor(side, '#000000', i % 2 ? 0.06 : 0);
    return `<i class="f" style="width:${u(w)};height:${u(h)};margin:${u(-h)} 0 0 ${u(-w / 2)};transform:rotateY(${n1((i * 360) / N)}deg) translateZ(${u(r)});background:radial-gradient(circle at 50% 0,${icing} 58%,transparent 60%) 0 0/100% ${n1((w / h) * 100)}% no-repeat,linear-gradient(${shade},${mixColor(shade, '#000000', 0.14)})"></i>`;
  }).join('');
  return `<b class="g3" style="top:${u(-y)}">${strips}<i class="f" style="width:${u(r * 2)};height:${u(r * 2)};margin:${u(-r)} 0 0 ${u(-r)};border-radius:50%;transform:translateY(${u(-h)}) rotateX(90deg);background:radial-gradient(circle,${mixColor(icing, '#ffffff', 0.35)},${icing})"></i></b>`;
}
/** A flat shape given thickness by stacking it. */
const thick = (size: number, body: (edge: boolean) => string, layers = 9) =>
  Array.from({ length: layers }, (_, i) => {
    const z = (i - (layers - 1) / 2) * (size / 60);
    const face = i === 0 || i === layers - 1;
    return `<i class="f" style="width:${u(size)};height:${u(size)};margin:${u(-size / 2)} 0 0 ${u(-size / 2)};transform:translateZ(${u(z)})${i ? '' : ' rotateY(180deg)'}">${body(!face)}</i>`;
  }).join('');

function objectHtml(l: Obj, ctx: Ctx): string {
  // Built on a 100-unit square, then scaled to the layer.
  const s = l.w / 100;
  const { a, b } = l;
  const pics = l.e.length ? l.e : ['🎉', '🎁', '💖', '⭐'];
  const at = (i: number) => img(ctx.art(pics[i % pics.length]!, '3d'));
  let body = '';
  let tilt = -16;
  let floor = 0;
  switch (l.o) {
    case 'cake': {
      floor = 42;
      tilt = -20;
      const candle = (x: number, z: number, i: number) =>
        `<b class="g3" style="top:${u(-58 * s)};transform:translate3d(${u(x * s)},0,${u(z * s)})">${[0, 90].map((r) => `<i class="f" style="width:${u(3 * s)};height:${u(15 * s)};margin:${u(-15 * s)} 0 0 ${u(-1.5 * s)};transform:rotateY(${r}deg);background:repeating-linear-gradient(35deg,#fff 0 ${u(2 * s)},${i % 2 ? a : b} ${u(2 * s)} ${u(4 * s)})"></i><i class="f flame" style="width:${u(6 * s)};height:${u(10 * s)};margin:${u(-26 * s)} 0 0 ${u(-3 * s)};--r:${r}deg;animation-delay:${i * -0.17}s"></i>`).join('')}</b>`;
      body =
        tier(44 * s, 4 * s, -3 * s, '#ffffff', '#f1f5f9') +
        tier(38 * s, 24 * s, 0, a, '#fff7ed') +
        tier(26 * s, 20 * s, 24 * s, b, '#fffbeb') +
        tier(15 * s, 14 * s, 44 * s, a, '#fff7ed') +
        [
          [0, 0],
          [9, 0],
          [-9, 0],
          [0, 9],
          [0, -9],
        ]
          .map(([x, z], i) => candle(x!, z!, i))
          .join('');
      break;
    }
    case 'gift': {
      floor = 36;
      tilt = -22;
      const wrap = (i: number) =>
        `background:linear-gradient(90deg,transparent 41%,${b} 41% 59%,transparent 59%),linear-gradient(transparent 41%,${i > 3 ? b : 'transparent'} 41% 59%,transparent 59%),linear-gradient(${mixColor(a, i % 2 ? '#000000' : '#ffffff', 0.14)},${mixColor(a, '#000000', i % 2 ? 0.26 : 0.06)})">`;
      body =
        box(56 * s, 46 * s, wrap) +
        box(63 * s, 13 * s, wrap, 45 * s, 'lid') +
        `<b class="g3 lid" style="top:${u(-57 * s)}">${[0, 90].map((r) => `<i class="f" style="width:${u(40 * s)};height:${u(40 * s)};margin:${u(-35 * s)} 0 0 ${u(-20 * s)};transform:rotateY(${r}deg)">${img(ctx.art('🎀', '3d'))}</i>`).join('')}</b>`;
      break;
    }
    case 'heart':
    case 'star': {
      const d = l.o === 'heart' ? HEART : starPath(50, 53, 48, 23, 5);
      body = thick(
        88 * s,
        (edge) =>
          `<svg viewBox="0 0 100 100"><path d="${d}" fill="${edge ? mixColor(a, '#000000', 0.28) : a}"/>${edge ? '' : `<path d="${d}" fill="none" stroke="${b}" stroke-width="3" transform="translate(9 9) scale(.82)"/>`}</svg>`,
        11,
      );
      break;
    }
    case 'coin':
      body = thick(
        84 * s,
        (edge) =>
          `<u style="background:${edge ? mixColor(a, '#000000', 0.35) : `radial-gradient(circle at 35% 28%,${mixColor(a, '#ffffff', 0.65)},${a} 62%,${mixColor(a, '#000000', 0.25)})`};${edge ? '' : `box-shadow:inset 0 0 0 ${u(3.4 * s)} ${b}`}">${edge ? '' : at(0)}</u>`,
      );
      break;
    case 'cube':
      floor = 32;
      tilt = -24;
      body = box(
        62 * s,
        62 * s,
        (i) =>
          `background:linear-gradient(135deg,${mixColor(i % 2 ? b : a, '#ffffff', 0.25)},${i % 2 ? b : a});border:${u(1.4 * s)} solid rgba(255,255,255,.65);border-radius:${u(6 * s)};padding:${u(9 * s)}">${at(i)}`,
      );
      break;
    case 'orbit': {
      const N = 8;
      tilt = -14;
      body =
        `<i class="f" style="width:${u(92 * s)};height:${u(92 * s)};margin:${u(-46 * s)} 0 0 ${u(-46 * s)};border-radius:50%;transform:translateY(${u(15 * s)}) rotateX(90deg);background:radial-gradient(circle,transparent 55%,${a}66 56% 60%,${b}44 61% 69%,transparent 70%)"></i>` +
        Array.from(
          { length: N },
          (_, i) =>
            `<i class="f" style="width:${u(27 * s)};height:${u(27 * s)};margin:${u(-13 * s)} 0 0 ${u(-13.5 * s)};transform:rotateY(${(i * 360) / N}deg) translateZ(${u(45 * s)});backface-visibility:visible">${at(i)}</i>`,
        ).join('');
      break;
    }
    case 'lantern': {
      const N = 6;
      const w = 27;
      floor = 26;
      const z = w / 2 / Math.tan(Math.PI / N);
      const pane = (h: number, y: number, bg: string) =>
        Array.from(
          { length: N },
          (_, i) =>
            `<i class="f" style="width:${u(w * s)};height:${u(h * s)};margin:${u(-(y + h) * s)} 0 0 ${u((-w / 2) * s)};transform:rotateY(${i * 60}deg) translateZ(${u(z * s)});${bg}"></i>`,
        ).join('');
      const slope = (y: number, up: boolean) =>
        Array.from(
          { length: N },
          (_, i) =>
            `<i class="f" style="width:${u(w * s)};height:${u(24 * s)};margin:${u((up ? -(y + 24) : -y) * s)} 0 0 ${u((-w / 2) * s)};transform-origin:50% ${up ? 100 : 0}%;transform:rotateY(${i * 60}deg) translateZ(${u(z * s)}) rotateX(${up ? 56 : -56}deg);clip-path:polygon(${up ? '0 100%,100% 100%,50% 0' : '0 0,100% 0,50% 100%'});background:linear-gradient(${b},${a})"></i>`,
        ).join('');
      body =
        pane(
          42,
          6,
          `background:radial-gradient(circle,#fff6c8,${b} 45%,${a});border:${u(1.2 * s)} solid ${mixColor(b, '#ffffff', 0.4)}`,
        ) +
        slope(48, true) +
        slope(6, false) +
        `<i class="f lit" style="width:${u(90 * s)};height:${u(90 * s)};margin:${u(-72 * s)} 0 0 ${u(-45 * s)}"></i>`;
      break;
    }
    case 'tree': {
      floor = 44;
      tilt = -8;
      const leaf = Array.from({ length: 6 }, (_, i) => {
        const dots = [
          [50, 22],
          [38, 46],
          [62, 56],
          [30, 74],
          [54, 82],
          [74, 78],
        ]
          .map(
            ([x, y], j) =>
              `<circle class="bulb" style="animation-delay:${-(i + j) * 0.35}s" cx="${x}" cy="${y}" r="3.4" fill="${['#ffd54f', '#ff5252', '#80d8ff', '#ffffff'][(i + j) % 4]}"/>`,
          )
          .join('');
        return `<i class="f" style="width:${u(72 * s)};height:${u(80 * s)};margin:${u(-88 * s)} 0 0 ${u(-36 * s)};transform:rotateY(${i * 30}deg)"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M50 2L70 34H60L82 64H70L98 96H2L30 64H18L40 34H30Z" fill="${mixColor(a, '#000000', (i % 3) * 0.1)}"/>${dots}</svg></i>`;
      }).join('');
      body = `${tier(5 * s, 10 * s, 0, '#7b4a21', '#7b4a21')}${leaf}<b class="g3" style="top:${u(-90 * s)}">${[0, 60, 120].map((r) => `<i class="f" style="width:${u(17 * s)};height:${u(17 * s)};margin:${u(-9 * s)} 0 0 ${u(-8.5 * s)};transform:rotateY(${r}deg)"><svg viewBox="0 0 100 100"><path d="${starPath(50, 53, 48, 22, 5)}" fill="${b}"/></svg></i>`).join('')}</b>`;
    }
  }
  return `<div class="obj o-${l.o}"><b class="g3" style="top:calc(50% + ${u(floor * s)});transform:rotateX(${tilt}deg)"><b class="g3 spin">${body}</b></b></div>`;
}

// ─── layers ─────────────────────────────────────────────────────────────────────────────────

/** Font stacks: the studio's own families, loaded from this SampConnect. */
export const cardFontFamily = (id: string): string => {
  const f = studioFont(id);
  return `"${f.family}",${f.fallback}`;
};
function textHtml(l: CardTextLayer, c: CardDesign, fill: boolean): string {
  const words = fill ? fillCardText(l.text, c) : l.text;
  if (!words.trim() && fill) return '';
  const font = studioFontFile(l.font, l.weight, l.italic);
  const weight = Number.parseInt(font.slice(l.font.length + 1), 10);
  const dark = mixColor(l.color, '#000000', 0.45);
  const block = Array.from(
    { length: 6 },
    (_, i) => `${u((i + 1) * l.size * 0.012)} ${u((i + 1) * l.size * 0.014)} 0 ${dark}`,
  ).join(',');
  const css = [
    `font:${l.italic ? 'italic ' : ''}${weight} ${u(l.size)}/${l.line} ${cardFontFamily(l.font).replaceAll('"', "'")}`,
    `color:${l.color}`,
    `text-align:${l.align}`,
    l.gap ? `letter-spacing:${u(l.gap)}` : '',
    l.fx === 'block' ? `text-shadow:${block}` : '',
    l.fx === 'outline'
      ? `-webkit-text-stroke:${u(Math.max(0.8, l.size / 34))} ${l.color};color:transparent`
      : '',
    ['glow', 'neon', 'shimmer', 'gold'].includes(l.fx) ? `--c:${l.color}` : '',
  ].filter(Boolean);
  return `<div class="t fx-${l.fx}" style="${css.join(';')}">${esc(words).replaceAll('\n', '<br>')}</div>`;
}

function layerHtml(l: CardLayer, i: number, c: CardDesign, ctx: Ctx, edit: boolean): string {
  let body = '';
  if (l.k === 'text') body = textHtml(l, c, !edit);
  else if (l.k === 'art') body = img(ctx.art(l.e, l.s));
  else if (l.k === 'decor') body = cardDecorSvg(l);
  else if (l.k === 'obj') body = objectHtml(l, ctx);
  else
    body = `<div class="pic s-${l.shape}" style="height:${u(l.w * l.ratio)}">${img(ctx.media(l.img))}</div>`;
  if (!body) return '';
  const h = cardLayerHeight(l);
  return (
    `<div class="l" data-l="${l.id}" style="left:${u(l.x)};top:${u(l.y)};width:${u(l.w)};${h === null || l.k === 'pic' ? '' : `height:${u(h)};`}transform:translate(-50%,-50%) rotate(${n1(l.rot)}deg)">` +
    `<div class="in e-${l.enter}" style="--d:${n1(0.15 + i * 0.13)}s"><div class="mv m-${l.move}" style="--n:${n1(-(i * 0.7) % 3)}s">${body}</div></div></div>`
  );
}

// ─── what floats over the card ──────────────────────────────────────────────────────────────

function ambientHtml(c: CardDesign, ctx: Ctx, count: number): string {
  const r = rng(c.title + c.ambient);
  const many = (n: number, one: (i: number) => string) =>
    Array.from({ length: Math.round(n * count) }, (_, i) => one(i)).join('');
  const time = (min: number, spread: number) => {
    const t = min + r() * spread;
    return `animation-duration:${n1(t)}s;animation-delay:${n1(-r() * t)}s`;
  };
  const cs = [c.accent, c.accent2, '#ffffff', mixColor(c.accent, c.accent2, 0.5), '#4dd0e1'];
  switch (c.ambient) {
    case 'confetti':
      return many(
        26,
        (i) =>
          `<i class="a-conf" style="left:${n1(r() * 100)}%;width:${u(4 + r() * 4)};height:${u(7 + r() * 5)};background:${cs[i % 5]};${i % 3 ? '' : 'border-radius:50%;'}${time(4, 4)}"></i>`,
      );
    case 'snow':
      return many(30, () => {
        const s = 2 + r() * 5;
        return `<i class="a-snow" style="left:${n1(r() * 100)}%;width:${u(s)};height:${u(s)};opacity:${n1(0.5 + r() * 0.5)};${time(6, 7)}"></i>`;
      });
    case 'rain':
      return many(
        34,
        () =>
          `<i class="a-rain" style="left:${n1(r() * 108)}%;height:${u(12 + r() * 14)};${time(0.7, 0.6)}"></i>`,
      );
    case 'sparkle':
      return many(20, () => {
        const s = 6 + r() * 12;
        return `<i class="a-spark" style="left:${n1(r() * 100)}%;top:${n1(r() * 100)}%;width:${u(s)};height:${u(s)};${time(1.8, 2.4)}"></i>`;
      });
    case 'glow':
      return many(11, (i) => {
        const s = 40 + r() * 80;
        return `<i class="a-glow" style="left:${n1(r() * 100)}%;top:${n1(r() * 100)}%;width:${u(s)};height:${u(s)};background:radial-gradient(circle,${cs[i % 3]}88,transparent 68%);${time(6, 6)}"></i>`;
      });
    case 'fireworks':
      return many(6, (i) => {
        const col = cs[i % 5]!;
        const sparks = Array.from({ length: 22 }, (_, k) => {
          const a = (k / 22) * Math.PI * 2;
          const d = (k % 2 ? 52 : 34) + r() * 8;
          return `${u(Math.cos(a) * d)} ${u(Math.sin(a) * d)} 0 ${n1(r() * 0.6)}px ${k % 3 ? col : '#fff'}`;
        }).join(',');
        return `<i class="a-fire" style="left:${n1(12 + r() * 76)}%;top:${n1(6 + r() * 46)}%;box-shadow:${sparks};${time(2.2, 1.2)}"></i>`;
      });
    case 'fall':
    case 'rise': {
      const list = c.ambientArt.length ? c.ambientArt : ['✨'];
      return many(12, (i) => {
        const s = 18 + r() * 20;
        return `<i class="a-${c.ambient}" style="left:${n1(r() * 94)}%;width:${u(s)};height:${u(s)};${time(7, 7)}">${img(ctx.art(list[i % list.length]!, '3d'))}</i>`;
      });
    }
    default:
      return '';
  }
}
/** Kept behind the words, so they stay easy to read; a few pieces also pass in front. */
const IN_FRONT = new Set(['confetti', 'snow', 'fall', 'rise']);

// ─── the whole card ─────────────────────────────────────────────────────────────────────────

export interface CardDraw {
  /** Address of this SampConnect for emoji art (`''` on the web). */
  base?: string;
  /** Address for uploaded pictures. */
  media?: (path: string) => string;
  /** `live` moves and opens, `still` is a quiet picture of a page, `edit` keeps every layer. */
  mode?: 'live' | 'still' | 'edit';
  /** The page shown by `still` and `edit`. */
  page?: number;
  /** Words on the button of a closed card. */
  openLabel?: string;
}

function pageHtml(c: CardDesign, n: number, ctx: Ctx, mode: string, hold: boolean): string {
  const p = c.pages[n]!;
  const under = `<div class="amb">${c.ambient === 'rays' ? `<i class="a-rays" style="--c:${c.accent2}"></i>` : ambientHtml(c, ctx, mode === 'live' ? 1 : 0.6)}</div>`;
  const photo = p.img ? `<div class="photo">${img(ctx.media(p.img))}</div>` : '';
  const layers = p.layers.map((l, i) => layerHtml(l, i, c, ctx, mode === 'edit')).join('');
  // The company strip sits on the last page; everything else on it moves up to make room.
  const b = n === cardPagesFor(c.opening) - 1 || c.pages.length === 1 ? c.brand : undefined;
  const strip =
    b && (b.name || b.logo || b.sign)
      ? `<div class="brand" style="border-color:${b.color}">${b.logo ? img(ctx.media(b.logo)) : ''}<div><b>${esc(b.name)}</b>${b.sign ? `<span>${esc(b.sign)}</span>` : ''}</div></div>`
      : '';
  return `<div class="page p${n}${hold ? ' hold' : ''}${strip ? ' br' : ''}">${photo}<div class="back">${cardBackSvg(p, !!p.img)}</div>${under}${strip ? `<div class="up">${layers}</div>${strip}` : layers}</div>`;
}

const burst = (c: CardDesign) => {
  const r = rng(c.title);
  const cs = [c.accent, c.accent2, '#ffffff', '#4dd0e1', '#ff8a65'];
  return `<div class="burst">${Array.from({ length: 32 }, (_, i) => {
    const a = r() * Math.PI * 2;
    const d = 90 + r() * 190;
    return `<i style="--x:${u(Math.cos(a) * d)};--y:${u(Math.sin(a) * d)};--s:${Math.round(r() * 720)}deg;background:${cs[i % 5]};${i % 3 ? '' : 'border-radius:50%'}"></i>`;
  }).join('')}</div>`;
};

/** The card as one piece of HTML (style it with `CARD_CSS`). Everything in it is escaped. */
export function cardMarkup(c: CardDesign, draw: CardDraw = {}): string {
  const { base = '', media = (p) => p, mode = 'live', page = 0 } = draw;
  const ctx: Ctx = { art: (e, s) => `${base}${emojiArtPath(e, s)}`, media };
  if (mode !== 'live') {
    const n = Math.min(page, c.pages.length - 1);
    return `<div class="card ${mode}"><div class="stage">${pageHtml(c, n, ctx, mode, false)}</div></div>`;
  }
  const opens = c.pages.length >= cardPagesFor(c.opening) ? c.opening : 'none';
  const name = c.to ? `<em>${esc(c.to)}</em>` : '';
  const from = mixColor(c.accent, '#ffffff', 0.72);
  const room = `<div class="room" style="background:radial-gradient(circle at 50% 38%,${from},${mixColor(c.accent, '#ffffff', 0.3)})"></div>`;
  const one = (hold: boolean) => pageHtml(c, 0, ctx, mode, hold);
  let scene = '';
  if (opens === 'none') scene = one(false);
  else if (opens === 'envelope')
    scene = `${room}<div class="env" style="--e:${c.accent};--ed:${mixColor(c.accent, '#000000', 0.2)};--el:${mixColor(c.accent, '#ffffff', 0.16)}"><i class="eb"></i><i class="ef"></i><i class="es"></i><i class="el"></i><i class="seal" style="background:${c.accent2}">${img(ctx.art(firstArt(c), '3d'))}</i>${name ? `<div class="addr">${name}</div>` : ''}</div>${one(true)}`;
  else if (opens === 'gift')
    scene = `${room}<div class="gbox">${objectHtml({ k: 'obj', id: 'g', o: 'gift', x: 0, y: 0, w: 230, rot: 0, move: 'none', enter: 'none', a: c.accent, b: c.accent2, e: [] }, ctx)}${name}</div>${one(true)}${burst(c)}`;
  else if (opens === 'doors')
    scene = `${pageHtml(c, 1, ctx, mode, true)}<div class="door dl">${one(false)}</div><div class="door dr">${one(false)}</div>`;
  else
    scene = `${pageHtml(c, 1, ctx, mode, true)}${opens === 'book' ? `<div class="cover">${one(false)}</div>` : `${one(false)}${burst(c)}`}`;
  const label =
    draw.openLabel ?? (opens === 'candles' ? 'Tap to blow out the candles' : 'Tap to open');
  const party = opens !== 'none' && ['confetti', 'fireworks'].includes(c.ambient);
  return `<div class="card live op-${opens}"><div class="stage">${
    opens === 'none' ? '' : `<input type="checkbox" id="open" class="o" aria-label="${esc(label)}">`
  }<div class="scene">${scene}</div><div class="amb${party ? ' party' : ''}">${IN_FRONT.has(c.ambient) ? ambientHtml(c, ctx, 0.25) : ''}</div>${
    opens === 'none' ? '' : `<label class="tap" for="open"><span>${esc(label)}</span></label>`
  }</div></div>`;
}
const firstArt = (c: CardDesign): string =>
  c.pages.flatMap((p) => p.layers).find((l) => l.k === 'art')?.e ?? '💌';

/** Font files a card needs: `[family, file, weight, italic]`. */
export function cardFonts(
  c: CardDesign,
): { id: string; family: string; file: string; weight: number; italic: boolean }[] {
  const seen = new Map<
    string,
    { id: string; family: string; file: string; weight: number; italic: boolean }
  >();
  const add = (id: string, asked: number, slanted: boolean) => {
    const file = studioFontFile(id, asked, slanted);
    seen.set(file, {
      id,
      family: studioFont(id).family,
      file,
      weight: Number.parseInt(file.slice(id.length + 1), 10),
      italic: file.endsWith('i'),
    });
  };
  for (const l of c.pages.flatMap((p) => p.layers))
    if (l.k === 'text') add(l.font, l.weight, l.italic);
  if (c.to && (c.opening === 'envelope' || c.opening === 'gift')) add('dancing-script', 700, false);
  return [...seen.values()];
}

/** A page of its own for a card, with no scripts: the phone's web view, and later shared links. */
export function cardDocument(c: CardDesign, draw: CardDraw & { background?: string } = {}): string {
  const base = draw.base ?? '';
  const faces = cardFonts(c)
    .map(
      (f) =>
        `@font-face{font-family:"${f.family}";src:url("${base}/fonts/studio/${f.file}.woff2") format("woff2");font-weight:${f.weight};font-style:${f.italic ? 'italic' : 'normal'};font-display:swap}`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><style>${faces}html,body{margin:0;height:100%;background:${draw.background ?? 'transparent'};overflow:hidden}body{display:flex;align-items:center;justify-content:center}.fit{width:min(100vw,75vh)}${CARD_CSS}</style></head><body><div class="fit">${cardMarkup(c, draw)}</div></body></html>`;
}

/** One style sheet for every card. */
export const CARD_CSS = `
.card{container-type:inline-size;width:100%;aspect-ratio:3/4;position:relative;overflow:hidden;border-radius:inherit;-webkit-user-select:none;user-select:none;contain:content}
.stage{--u:calc(100cqw/360);position:absolute;inset:0;overflow:hidden}
.card i,.card b,.card u{display:block;font-style:normal;text-decoration:none}
.card img,.card svg{display:block;width:100%;height:100%;pointer-events:none}
.card img{object-fit:contain}
.scene{position:absolute;inset:0;perspective:calc(var(--u)*1100)}
.page,.back,.photo,.room{position:absolute;inset:0;overflow:hidden}
.photo img,.pic img{object-fit:cover}
.br>.back{transform:scaleY(.917);transform-origin:0 0}.up{position:absolute;inset:0;transform:scale(.917);transform-origin:50% 0}
.brand{position:absolute;left:0;right:0;bottom:0;height:calc(var(--u)*40);box-sizing:border-box;display:flex;align-items:center;gap:calc(var(--u)*9);padding:0 calc(var(--u)*14);background:#fff;border-top:calc(var(--u)*3) solid;color:#1f2937;font:calc(var(--u)*10.5)/1.3 system-ui,sans-serif}
.card .brand img{width:auto;max-width:calc(var(--u)*110);height:calc(var(--u)*25);flex:none}.brand div{min-width:0}.card .brand b,.card .brand span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.l{position:absolute}.in,.mv{height:100%}
.t{overflow-wrap:break-word;white-space:normal}
.pic{overflow:hidden}.s-free{overflow:visible}.s-free img{object-fit:contain}.s-rounded{border-radius:calc(var(--u)*14)}.s-circle{border-radius:50%}.s-arch{border-radius:50% 50% calc(var(--u)*10) calc(var(--u)*10)/38% 38% calc(var(--u)*10) calc(var(--u)*10)}
.s-heart{clip-path:polygon(50% 100%,20% 74%,5% 52%,1% 34%,6% 16%,18% 5%,32% 4%,44% 11%,50% 21%,56% 11%,68% 4%,82% 5%,94% 16%,99% 34%,95% 52%,80% 74%)}
.s-polaroid{box-sizing:content-box;background:#fff;border:calc(var(--u)*9) solid #fff;border-bottom-width:calc(var(--u)*34);margin:calc(var(--u)*-9);box-shadow:0 calc(var(--u)*5) calc(var(--u)*16) #0004}
.fx-shadow{text-shadow:0 calc(var(--u)*2) calc(var(--u)*7) #0006}
.fx-glow{animation:sc-glow 2.6s ease-in-out infinite}
.fx-neon{color:#fff!important;text-shadow:0 0 calc(var(--u)*2) #fff,0 0 calc(var(--u)*8) var(--c),0 0 calc(var(--u)*18) var(--c),0 0 calc(var(--u)*34) var(--c);animation:sc-neon 4s linear infinite}
.fx-gold,.fx-shimmer{-webkit-background-clip:text!important;background-clip:text!important;color:transparent!important;background-size:220% 100%!important;padding:.12em 0;margin:-.12em 0;animation:sc-foil 5s linear infinite}
.fx-gold{background:linear-gradient(105deg,#a8741a,#f8e08e 18%,#c9912c 34%,#fff4bf 50%,#c9912c 66%,#f8e08e 82%,#a8741a)}
.fx-shimmer{background:linear-gradient(105deg,var(--c) 42%,#fff 50%,var(--c) 58%)}
.live .in{animation:.8s cubic-bezier(.2,.8,.3,1.1) var(--d) both}.live .e-none{animation:none}
.live .e-fade{animation-name:sc-in-fade}.live .e-up{animation-name:sc-in-up}.live .e-zoom{animation-name:sc-in-zoom}.live .e-flip{animation-name:sc-in-flip}.live .e-wipe{animation:sc-in-wipe 1.3s ease-out var(--d) both}
.live .hold .in{animation-play-state:paused}
.live .hold .e-none{opacity:1}
.live .o:checked~.scene .hold .in{animation-play-state:running;animation-delay:calc(var(--d) + 1s)}
.mv{animation:2.6s ease-in-out var(--n) infinite}
.m-none{animation:none}.m-bounce{animation-name:sc-bounce}.m-float{animation-name:sc-float;animation-duration:4s}.m-spin{animation:sc-spin 9s linear infinite}.m-pulse{animation-name:sc-pulse}.m-wiggle{animation-name:sc-wiggle}.m-jump{animation-name:sc-jump}.m-dance{animation-name:sc-dance;animation-duration:1.6s}.m-swing{animation-name:sc-swing;transform-origin:50% 0}.m-sway{animation-name:sc-sway;animation-duration:4.4s}.m-shake{animation-name:sc-shake}.m-tada{animation-name:sc-tada}.m-zoom{animation-name:sc-zoom;animation-duration:3.4s}
.obj{position:absolute;inset:0;perspective:calc(var(--u)*900)}
.g3{position:absolute;left:0;top:0;width:0;height:0;transform-style:preserve-3d}.obj>.g3{left:50%}
.f{position:absolute;box-sizing:border-box}.f>u{width:100%;height:100%;border-radius:50%;display:flex!important;align-items:center;justify-content:center;box-sizing:border-box}.f>u img{width:56%;height:56%}
.spin{animation:sc-turn 14s linear infinite}
.o-heart .spin,.o-star .spin,.o-coin .spin{animation-duration:7s}
.flame{border-radius:50% 50% 50% 50%/64% 64% 36% 36%;background:radial-gradient(circle at 50% 72%,#fff 12%,#ffe16b 38%,#ff9a1f 68%,#ff5a1f00 100%);transform:rotateY(var(--r));transform-origin:50% 100%;animation:sc-flame .5s ease-in-out infinite alternate;box-shadow:0 0 calc(var(--u)*14) #ffc84799;transition:opacity .35s}
.lit{border-radius:50%;background:radial-gradient(circle,#ffe9a066,transparent 65%)}
.bulb{animation:sc-twinkle 1.6s ease-in-out infinite}
.amb{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.amb>i{position:absolute;animation:linear infinite}
.a-conf{top:-6%;animation-name:sc-conf!important}.a-snow{top:-3%;border-radius:50%;background:#fff;animation-name:sc-snow!important}
.a-rain{top:-8%;width:calc(var(--u)*1.2);background:linear-gradient(#fff0,#e3f2fdcc);animation-name:sc-rain!important}
.a-spark{margin:-3%;background:#fff;clip-path:polygon(50% 0,58% 42%,100% 50%,58% 58%,50% 100%,42% 58%,0 50%,42% 42%);animation:sc-twinkle ease-in-out infinite!important}
.a-glow{margin:-12%;border-radius:50%;animation:sc-drift ease-in-out infinite alternate!important}
.a-fire{width:calc(var(--u)*3);height:calc(var(--u)*3);border-radius:50%;animation:sc-fire ease-out infinite!important}
.a-fall{top:-12%;animation-name:sc-fall!important}.a-rise{top:104%;animation-name:sc-rise!important}
.a-rays{left:-60%;top:-45%;width:220%;aspect-ratio:1;background:repeating-conic-gradient(var(--c) 0 9deg,transparent 9deg 20deg);opacity:.2;-webkit-mask:radial-gradient(circle,#000 8%,transparent 62%);mask:radial-gradient(circle,#000 8%,transparent 62%);animation:sc-spin 50s linear infinite!important}
.party{opacity:0;transition:opacity .6s 1s}.o:checked~.party{opacity:1}
.o{position:absolute;opacity:0;width:1px;height:1px}
.tap{position:absolute;inset:0;display:flex;align-items:flex-end;justify-content:center;padding-bottom:calc(var(--u)*20);cursor:pointer;-webkit-tap-highlight-color:transparent}
.tap span{font:600 calc(var(--u)*13)/1 system-ui,sans-serif;color:#1f2937;background:#fffffff0;padding:calc(var(--u)*10) calc(var(--u)*18);border-radius:99px;box-shadow:0 calc(var(--u)*3) calc(var(--u)*14) #0003;animation:sc-pulse 2s ease-in-out infinite}
.o:checked~.tap{display:none}.o:focus-visible~.tap span{outline:calc(var(--u)*2.5) solid #2563eb;outline-offset:calc(var(--u)*2)}
.env,.gbox{position:absolute;left:50%;top:46%;width:calc(var(--u)*290);height:calc(var(--u)*196);transform:translate(-50%,-50%);perspective:calc(var(--u)*800);transition:opacity .5s .95s,transform .7s .8s}
.env i{position:absolute;inset:0}.eb{background:var(--ed);border-radius:calc(var(--u)*8);box-shadow:0 calc(var(--u)*14) calc(var(--u)*34) #0004}
.es{background:var(--el);clip-path:polygon(0 4%,50% 58%,100% 4%,100% 100%,0 100%);border-radius:calc(var(--u)*8)}.ef{background:var(--e);clip-path:polygon(0 100%,50% 44%,100% 100%);z-index:1}
.el{background:linear-gradient(var(--ed),var(--e));clip-path:polygon(0 0,100% 0,50% 62%);transform-origin:50% 0;transition:transform .55s;border-radius:calc(var(--u)*8);z-index:2}
.env .seal{inset:auto;left:50%;top:56%;width:calc(var(--u)*50);height:calc(var(--u)*50);margin:calc(var(--u)*-25);border-radius:50%;padding:calc(var(--u)*9);box-sizing:border-box;box-shadow:0 calc(var(--u)*3) calc(var(--u)*9) #0005,inset 0 0 0 calc(var(--u)*2.5) #fff8;transition:opacity .25s;z-index:3}
.addr{position:absolute;left:0;right:0;top:112%;text-align:center}.addr em,.gbox em{font:600 calc(var(--u)*24)/1.2 "sc-dancing-script",cursive;color:#3b1d2a}
.gbox{height:calc(var(--u)*230);width:calc(var(--u)*230)}.gbox em{position:absolute;left:-30%;right:-30%;top:104%;text-align:center}
.op-envelope .page.hold,.op-gift .page.hold{opacity:0;transform:scale(.4);border-radius:calc(var(--u)*12)}
.op-envelope .o:checked~.scene .page.hold{animation:sc-letter 1.7s ease-in-out .35s both}
.op-envelope .o:checked~.scene .el{transform:rotateX(180deg);z-index:0}.op-envelope .o:checked~.scene .seal{opacity:0}
.o:checked~.scene .env,.o:checked~.scene .gbox{opacity:0;transform:translate(-50%,10%)}
.op-gift .o:checked~.scene .page.hold{animation:sc-present 1.1s cubic-bezier(.2,.9,.3,1.15) .75s both}
.op-gift .o:checked~.scene .gbox .lid{animation:sc-lid .9s ease-in both}
.cover{position:absolute;inset:0;transform-origin:0 50%;transition:transform 1.5s cubic-bezier(.5,0,.3,1),opacity .4s 1.2s;box-shadow:0 0 calc(var(--u)*24) #0005}
.o:checked~.scene .cover{transform:rotateY(-128deg);opacity:0;pointer-events:none}
.door{position:absolute;top:0;bottom:0;width:50%;overflow:hidden;transition:transform 1.6s cubic-bezier(.5,0,.3,1),opacity .4s 1.3s}.door .page{width:200%;right:auto}.dl{left:0;transform-origin:0 50%}.dr{right:0;transform-origin:100% 50%}.dr .page{left:-100%}
.o:checked~.scene .dl{transform:rotateY(-112deg);opacity:0}.o:checked~.scene .dr{transform:rotateY(112deg);opacity:0}
.op-candles .p0{transition:opacity .8s 1.3s,transform .8s 1.3s}.op-candles .o:checked~.scene .p0{opacity:0;transform:scale(1.12)}
.op-candles .o:checked~.scene .p0 .flame{opacity:0;animation:none}
.op-candles .o:checked~.scene .hold .in{animation-delay:calc(var(--d) + 1.7s)}
.burst{position:absolute;left:50%;top:46%}.burst i{position:absolute;width:calc(var(--u)*7);height:calc(var(--u)*11);opacity:0}
.o:checked~.scene .burst i{animation:sc-burst 1.7s cubic-bezier(.1,.7,.3,1) .7s both}
.still *,.edit *{animation-play-state:paused!important}.still .in,.edit .in{animation:none!important}
.edit .fx-gold,.edit .fx-shimmer{animation:none!important}
@keyframes sc-in-fade{from{opacity:0}}@keyframes sc-in-up{from{opacity:0;transform:translateY(calc(var(--u)*46))}}@keyframes sc-in-zoom{from{opacity:0;transform:scale(.2)}70%{transform:scale(1.08)}}@keyframes sc-in-flip{from{opacity:0;transform:perspective(calc(var(--u)*500)) rotateX(-95deg)}}@keyframes sc-in-wipe{from{clip-path:inset(-20% 100% -20% 0)}to{clip-path:inset(-20% -10% -20% -5%)}}
@keyframes sc-bounce{50%{transform:translateY(-9%)}}@keyframes sc-float{50%{transform:translateY(-6%) rotate(2deg)}}@keyframes sc-spin{to{transform:rotate(360deg)}}@keyframes sc-pulse{50%{transform:scale(1.07)}}@keyframes sc-wiggle{25%{transform:rotate(-6deg)}75%{transform:rotate(6deg)}}@keyframes sc-jump{0%,60%,100%{transform:none}20%{transform:translateY(-16%) scale(.96,1.05)}40%{transform:scale(1.07,.92)}}@keyframes sc-dance{25%{transform:translate(-4%,-5%) rotate(-7deg)}75%{transform:translate(4%,-5%) rotate(7deg)}}@keyframes sc-swing{25%{transform:rotate(9deg)}75%{transform:rotate(-9deg)}}@keyframes sc-sway{0%,100%{transform:perspective(calc(var(--u)*500)) rotateY(-28deg)}50%{transform:perspective(calc(var(--u)*500)) rotateY(28deg)}}@keyframes sc-shake{0%,50%,100%{transform:none}10%,30%{transform:translateX(-4%)}20%,40%{transform:translateX(4%)}}@keyframes sc-tada{0%,50%,100%{transform:none}10%{transform:scale(.94) rotate(-4deg)}20%,40%{transform:scale(1.1) rotate(4deg)}30%{transform:scale(1.1) rotate(-4deg)}}@keyframes sc-zoom{50%{transform:scale(1.16)}}
@keyframes sc-turn{to{transform:rotateY(360deg)}}@keyframes sc-flame{to{transform:rotateY(var(--r)) scale(.86,1.14) skewX(5deg)}}@keyframes sc-twinkle{0%,100%{opacity:.1;transform:scale(.4)}50%{opacity:1;transform:none}}
@keyframes sc-glow{0%,100%{text-shadow:0 0 calc(var(--u)*5) var(--c)}50%{text-shadow:0 0 calc(var(--u)*20) var(--c),0 0 calc(var(--u)*5) var(--c)}}@keyframes sc-neon{0%,91%,95%,100%{opacity:1}93%{opacity:.6}}@keyframes sc-foil{from{background-position:220% 0}}
@keyframes sc-conf{to{transform:translate3d(calc(var(--u)*24),calc(var(--u)*540),0) rotate3d(1,.6,.3,980deg)}}@keyframes sc-snow{50%{transform:translate(calc(var(--u)*18),calc(var(--u)*250))}to{transform:translate(calc(var(--u)*-6),calc(var(--u)*505))}}@keyframes sc-rain{to{transform:translate(calc(var(--u)*-26),calc(var(--u)*540))}}@keyframes sc-drift{from{transform:translate(calc(var(--u)*-16),calc(var(--u)*14)) scale(.85)}to{transform:translate(calc(var(--u)*18),calc(var(--u)*-18)) scale(1.15)}}
@keyframes sc-fire{0%{transform:scale(.02);opacity:1}55%{transform:scale(1);opacity:1}100%{transform:scale(1.12) translateY(calc(var(--u)*14));opacity:0}}
@keyframes sc-fall{50%{transform:translate(calc(var(--u)*26),calc(var(--u)*280)) rotate(120deg)}to{transform:translate(calc(var(--u)*-8),calc(var(--u)*570)) rotate(300deg)}}@keyframes sc-rise{0%{opacity:0}12%{opacity:1}50%{transform:translate(calc(var(--u)*16),calc(var(--u)*-290)) rotate(8deg)}to{transform:translate(calc(var(--u)*-10),calc(var(--u)*-580)) rotate(-8deg)}}
@keyframes sc-letter{0%{opacity:0;transform:translateY(-4%) scale(.4)}12%{opacity:1}50%{opacity:1;transform:translateY(-34%) scale(.42)}100%{opacity:1;transform:none}}
@keyframes sc-present{0%{opacity:0;transform:scale(.1) rotate(-10deg)}30%{opacity:1}100%{opacity:1;transform:none}}
@keyframes sc-lid{40%{transform:translateY(calc(var(--u)*-40)) rotateZ(-6deg)}100%{transform:translate3d(calc(var(--u)*120),calc(var(--u)*-300),0) rotateZ(70deg)}}
@keyframes sc-burst{0%{opacity:1;transform:scale(.3)}70%{opacity:1}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--s))}}
@media (prefers-reduced-motion:reduce){.live *{animation-play-state:paused!important;transition-duration:.01s!important;transition-delay:0s!important}.live .in{animation:none!important}.op-envelope .o:checked~.scene .page.hold,.op-gift .o:checked~.scene .page.hold{animation:none!important;opacity:1;transform:none}.burst,.party{display:none}}
`;
