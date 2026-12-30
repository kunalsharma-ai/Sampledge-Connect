import type { LookFrameId } from '@sampledge/contracts';

/**
 * Frames around a profile photo, drawn on a 100 × 100 box with the photo inside. `edge` is how
 * far a frame reaches past that box, so nothing of it is cut off by the round photo.
 */
const ring = (stroke: string, width: number, x = '') =>
  `<circle cx="50" cy="50" r="46" fill="none" stroke="${stroke}" stroke-width="${width}" ${x}/>`;
const around = (n: number, f: (i: number) => string) =>
  Array.from(
    { length: n },
    (_, i) => `<g transform="rotate(${(i * 360) / n} 50 50)">${f(i)}</g>`,
  ).join('');
const DEFS =
  '<defs><linearGradient id="fg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff0a8"/><stop offset=".5" stop-color="#e0a21a"/><stop offset="1" stop-color="#8f5a06"/></linearGradient><linearGradient id="fn" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#38e6ff"/><stop offset="1" stop-color="#ff3fa4"/></linearGradient></defs>';

const FRAMES: Record<Exclude<LookFrameId, 'none'>, { edge: number; draw: () => string }> = {
  royal: {
    edge: 11,
    draw: () =>
      ring('url(#fg)', 6) +
      around(
        12,
        () =>
          '<circle cx="50" cy="3.6" r="2.3" fill="#fff3b8" stroke="#8f5a06" stroke-width=".7"/>',
      ) + // prettier-ignore
      '<path d="M38 8L35-6L43-1L50-10L57-1L65-6L62 8Z" fill="url(#fg)" stroke="#8f5a06" stroke-width="1"/>',
  },
  neon: { edge: 1, draw: () => ring('url(#fn)', 8, 'opacity=".35"') + ring('url(#fn)', 3.4) },
  rainbow: {
    edge: 0,
    draw: () =>
      ['#ff4d5e', '#ff9d2e', '#ffd93b', '#36c972', '#2f8bff', '#8a4bff']
        .map((c, i) =>
          ring(c, 6, `stroke-dasharray="48.2 241" transform="rotate(${i * 60} 50 50)"`),
        )
        .join(''),
  },
  minimal: { edge: -1, draw: () => ring('#ffffff', 3.4) },
  gaming: {
    edge: 1,
    draw: () =>
      ring('#2ee6a8', 5, 'stroke-dasharray="58 14.25"') +
      around(4, () => '<path d="M45 0H55L50 7Z" fill="#10162f"/>'),
  },
  party: {
    edge: 3,
    draw: () =>
      ring('#ff5fa2', 4) +
      around(12, (i) =>
        i % 3
          ? `<circle cx="50" cy="3" r="2.8" fill="${i % 3 === 1 ? '#ffd23f' : '#38c6ff'}"/>`
          : '<path d="M46-1L54 1L50 7Z" fill="#7a4bff"/>',
      ),
  },
  lotus: {
    edge: 4,
    draw: () =>
      ring('#e0a21a', 3) +
      around(16, () => '<path d="M50-3Q55 2 50 8Q45 2 50-3Z" fill="#ff8fb8" stroke="#c93f78" stroke-width=".7"/>'), // prettier-ignore
  },
  pro: { edge: 0, draw: () => ring('#24305e', 6) + ring('#c9d6f5', 1.6) },
  orbit: {
    edge: 2,
    draw: () =>
      ring('#e6eaff', 1.8) +
      '<circle cx="82.5" cy="17.5" r="5" fill="url(#fn)"/><circle cx="17.5" cy="82.5" r="3.4" fill="#ffd23f"/>',
  },
};

export interface Frame {
  svg: string;
  /** Where the photo goes, as parts of the whole picture: centre is the middle, this is its radius. */
  radius: number;
}
export function frameOf(id: LookFrameId): Frame | null {
  if (id === 'none') return null;
  const f = FRAMES[id];
  const size = 100 + f.edge * 2;
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="${-f.edge} ${-f.edge} ${size} ${size}">${DEFS}${f.draw()}</svg>`,
    radius: 46 / size,
  };
}
