import type { StickerSpec } from './creative.js';

/**
 * How a studio sticker is drawn (docs/creative-studio.md → Stickers), shared by web and phone:
 * two small SVG layers on a 200 × 200 square, one behind the art and one with the words, and
 * where the art goes. The apps put the 3D picture between them and move it.
 */
type Color = StickerSpec['color'];
export const STICKER_PALETTE: Record<
  Color,
  { name: string; from: string; to: string; on: string; deep: string }
> = {
  sun: { name: 'Sun', from: '#ffe27a', to: '#ffb020', on: '#4a2b00', deep: '#c2410c' },
  coral: { name: 'Coral', from: '#ffb199', to: '#ff5a3c', on: '#ffffff', deep: '#c81e1e' },
  rose: { name: 'Rose', from: '#ffd1dc', to: '#fb7199', on: '#5f0f2c', deep: '#be123c' },
  berry: { name: 'Berry', from: '#f78ccf', to: '#c0268f', on: '#ffffff', deep: '#9d174d' },
  grape: { name: 'Grape', from: '#c9b3ff', to: '#7c3aed', on: '#ffffff', deep: '#5b21b6' },
  sky: { name: 'Sky', from: '#a5dcff', to: '#2f80ed', on: '#ffffff', deep: '#1d4ed8' },
  mint: { name: 'Mint', from: '#a7f3d0', to: '#10b981', on: '#04372a', deep: '#0f766e' },
  leaf: { name: 'Leaf', from: '#d4f59a', to: '#5aa91b', on: '#17330a', deep: '#3f7a10' },
  ink: { name: 'Ink', from: '#5b6b95', to: '#17203a', on: '#ffffff', deep: '#1e293b' },
};

// Look-alikes for everything that could open markup; phones don't read SVG entities, so only
// `&` uses one, and `stickerCaptionSvg`'s caller there turns it back into the plain letter.
const SAFE: Record<string, string> = { '&': '&#38;', '<': '‹', '>': '›', '"': '”', "'": '’' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => SAFE[c]!);
const r1 = (n: number) => Math.round(n * 10) / 10;
const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="100%" height="100%">${body}</svg>`;
const gradient = (c: Color) => {
  const p = STICKER_PALETTE[c];
  return `<defs><linearGradient id="stk-${c}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.from}"/><stop offset="1" stop-color="${p.to}"/></linearGradient></defs>`;
};

/** Up to two balanced lines. */
export function stickerCaptionLines(caption: string): string[] {
  const words = caption.trim().split(/\s+/).filter(Boolean);
  const all = words.join(' ');
  if (words.length < 2 || all.length <= 11) return all ? [all] : [];
  let best = [all];
  let longest = Infinity;
  for (let i = 1; i < words.length; i++) {
    const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const n = Math.max(two[0]!.length, two[1]!.length);
    if (n < longest) {
      longest = n;
      best = two;
    }
  }
  return best;
}

export interface StickerLayout {
  /** The art's square, in 200ths of the sticker. */
  art: { x: number; y: number; size: number };
  /** Centres of the small emoji around it, and their size. */
  around: { x: number; y: number }[];
  aroundSize: number;
  caption: { top: number; height: number; size: number; lines: string[]; width: number };
}
export function stickerLayout(spec: StickerSpec): StickerLayout {
  const lines = stickerCaptionLines(spec.caption);
  const longest = Math.max(0, ...lines.map((l) => [...l].length));
  // About 0.62 of the size per letter in a heavy font.
  const size = lines.length
    ? Math.max(9, Math.min(lines.length > 1 ? 25 : 30, 172 / (longest * 0.62)))
    : 0;
  const pad = lines.length ? (spec.style === 'pop' ? 3 : 8) : 0;
  const height = lines.length * size * 1.08 + pad * 2;
  const top = 197 - height;
  const box = lines.length ? Math.min(146, top + (spec.style === 'pop' ? 12 : 4)) : 172;
  const art = {
    x: r1(100 - box / 2),
    y: lines.length ? r1(Math.max(2, (top - box) / 2 + 3)) : 14,
    size: r1(box),
  };
  const mid = art.y + box / 2;
  return {
    art,
    around: [
      { x: 172, y: r1(mid - box * 0.36) },
      { x: 26, y: r1(mid - box * 0.16) },
      { x: 176, y: r1(mid + box * 0.26) },
    ],
    aroundSize: 42,
    caption: {
      top: r1(top),
      height: r1(height),
      size: r1(size),
      lines,
      width: Math.min(196, longest * size * 0.62 + 26),
    },
  };
}

const points = (cx: number, cy: number, n: number, a: number, b: number) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 ? b : a;
    const t = (i * Math.PI) / n - Math.PI / 2;
    return `${r1(cx + r * Math.cos(t))},${r1(cy + r * Math.sin(t))}`;
  }).join(' ');

/** The shape behind the art, or null for none. */
export function stickerBackSvg(spec: StickerSpec): string | null {
  if (spec.back === 'none') return null;
  const c = STICKER_PALETTE[spec.color];
  const { art } = stickerLayout(spec);
  const cy = r1(Math.max(82, art.y + art.size / 2));
  const fill = `fill="url(#stk-${spec.color})"`;
  const edge = 'stroke="#ffffff" stroke-width="5" stroke-linejoin="round"';
  const body = {
    circle: () => `<circle cx="100" cy="${cy}" r="76" ${fill} ${edge}/>`,
    burst: () => `<polygon points="${points(100, cy, 14, 92, 70)}" ${fill} ${edge}/>`,
    rays: () =>
      `<circle cx="100" cy="${cy}" r="77" ${fill} ${edge}/>` +
      Array.from({ length: 10 }, (_, i) => {
        const a = (i * Math.PI) / 5;
        const at = (t: number) => `${r1(100 + 74 * Math.cos(t))},${r1(cy + 74 * Math.sin(t))}`;
        return `<polygon points="100,${cy} ${at(a)} ${at(a + Math.PI / 10)}" fill="#ffffff" fill-opacity="0.28"/>`;
      }).join(''),
    blob: () =>
      `<path transform="translate(0 ${r1(cy - 90)})" d="M100 14c34-8 66 10 76 42s2 62-24 84-72 28-102 8S8 96 20 62 66 22 100 14z" ${fill} ${edge}/>`,
    heart: () =>
      `<path transform="translate(0 ${r1(cy - 92)})" d="M100 174C40 134 12 104 12 66 12 36 34 16 60 16c17 0 32 9 40 23 8-14 23-23 40-23 26 0 48 20 48 50 0 38-28 68-88 108z" ${fill} ${edge}/>`,
    cloud: () =>
      `<path transform="translate(0 ${r1(cy - 90)})" d="M50 156a38 38 0 0 1-8-75 46 46 0 0 1 82-32 38 38 0 0 1 44 40 34 34 0 0 1-12 67z" ${fill} ${edge}/>`,
    confetti: () =>
      Array.from({ length: 26 }, (_, i) => {
        // The same scatter every time, spread by the golden angle.
        const a = i * 2.4;
        const d = 58 + ((i * 37) % 38);
        const x = r1(100 + d * Math.cos(a));
        const y = r1(cy + d * 0.86 * Math.sin(a));
        const col = [c.to, c.from, '#ffd166', '#4cc9f0', '#ff5d8f'][i % 5];
        return i % 3
          ? `<rect x="${x}" y="${y}" width="9" height="5" rx="1.5" fill="${col}" transform="rotate(${(i * 47) % 180} ${x} ${y})"/>`
          : `<circle cx="${x}" cy="${y}" r="3.6" fill="${col}"/>`;
      }).join(''),
  }[spec.back]();
  return svg(gradient(spec.color) + body);
}

/** The words, or null when the sticker has none. `font` is the app's own heavy font. */
export function stickerCaptionSvg(spec: StickerSpec, font = 'inherit'): string | null {
  const { caption: cap } = stickerLayout(spec);
  if (!cap.lines.length) return null;
  const c = STICKER_PALETTE[spec.color];
  const line = cap.size * 1.08;
  const first = cap.top + (cap.height - line * cap.lines.length) / 2 + cap.size * 0.86;
  const text = (attrs: string) =>
    cap.lines
      .map(
        (l, i) =>
          `<text x="100" y="${r1(first + i * line)}" text-anchor="middle" font-family="${esc(font)}" font-weight="800" font-size="${cap.size}" ${attrs}>${esc(l)}</text>`,
      )
      .join('');
  const stroke = (color: string, width: number, opacity = 1) =>
    text(
      `fill="${color}" fill-opacity="${opacity}" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${r1(width)}" stroke-linejoin="round"`,
    );
  const x = r1(100 - cap.width / 2);
  const box = (attrs: string, rx: number) =>
    `<rect x="${x}" y="${cap.top}" width="${r1(cap.width)}" height="${cap.height}" rx="${rx}" ${attrs}/>`;
  const fill = `fill="url(#stk-${spec.color})"`;
  const body = {
    pop: () =>
      `<g transform="rotate(-3 100 ${r1(cap.top + cap.height / 2)})">${stroke(c.deep, cap.size * 0.42, 0.22)}${stroke('#ffffff', cap.size * 0.3)}${text(`fill="${c.deep}"`)}</g>`,
    plate: () => box(`${fill} stroke="#ffffff" stroke-width="3.5"`, 13) + text(`fill="${c.on}"`),
    bubble: () =>
      `<path d="M86 ${r1(cap.top + 3)} L100 ${r1(cap.top - 11)} L114 ${r1(cap.top + 3)} Z" fill="#ffffff" stroke="${c.to}" stroke-width="3" stroke-linejoin="round"/>` +
      box(`fill="#ffffff" stroke="${c.to}" stroke-width="3"`, r1(Math.min(20, cap.height / 2))) +
      `<path d="M88 ${r1(cap.top + 4)} L100 ${r1(cap.top - 7)} L112 ${r1(cap.top + 4)} Z" fill="#ffffff"/>` +
      text(`fill="${c.deep}"`),
    neon: () =>
      box(`fill="#130f2a" stroke="${c.to}" stroke-width="2.5"`, 12) +
      stroke(c.to, cap.size * 0.34, 0.28) +
      stroke(c.to, cap.size * 0.18, 0.6) +
      text('fill="#ffffff"'),
    ribbon: () => {
      const y = cap.top;
      const h = cap.height;
      const l = Math.max(14, x);
      const r = 200 - l;
      const tail = (a: number, b: number, notch: number) =>
        `<path d="M${a} ${r1(y + 6)} L${b} ${r1(y + 6)} L${notch} ${r1(y + 3 + h / 2)} L${b} ${r1(y + h)} L${a} ${r1(y + h)} Z" fill="${c.deep}"/>`;
      return (
        tail(l + 10, 2, 11) +
        tail(r - 10, 198, 189) +
        `<rect x="${l}" y="${y}" width="${r1(r - l)}" height="${r1(h - 5)}" rx="3" ${fill} stroke="#ffffff" stroke-width="2"/>` +
        `<g transform="translate(0 -2.5)">${text(`fill="${c.on}"`)}</g>`
      );
    },
  }[spec.style]();
  return svg(gradient(spec.color) + body);
}
