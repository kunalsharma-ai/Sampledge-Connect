/** The keyboard the typing games show (docs/brain-arena.md → Typing), flat or in 3D. */

/** A QWERTY keyboard, row by row: each key and what Shift makes of it. */
export const KEY_ROWS: { k: string; s?: string; w?: number }[][] = [
  '`1234567890-='.split('').map((k, i) => ({ k, s: '~!@#$%^&*()_+'[i] })),
  [...'qwertyuiop'.split('').map((k) => ({ k })), { k: '[', s: '{' }, { k: ']', s: '}' }],
  [...'asdfghjkl'.split('').map((k) => ({ k })), { k: ';', s: ':' }, { k: "'", s: '"' }],
  [
    ...'zxcvbnm'.split('').map((k) => ({ k })),
    { k: ',', s: '<' },
    { k: '.', s: '>' },
    { k: '/', s: '?' },
  ],
];
/** Fingers by column (home row colours, like a typing tutor). */
const FINGER = [
  '#f472b6',
  '#f472b6',
  '#fb923c',
  '#facc15',
  '#4ade80',
  '#4ade80',
  '#38bdf8',
  '#38bdf8',
  '#a78bfa',
  '#f472b6',
  '#f472b6',
  '#f472b6',
  '#f472b6',
];

/** The key (and whether Shift is needed) for a character; accents map to their base letter. */
export function keyFor(ch: string | undefined): { key: string | null; shift: boolean } {
  if (!ch) return { key: null, shift: false };
  if (ch === ' ') return { key: ' ', shift: false };
  const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const lower = base.toLowerCase();
  for (const row of KEY_ROWS)
    for (const x of row) {
      if (x.k === lower) return { key: x.k, shift: base !== lower };
      if (x.s === base) return { key: x.k, shift: true };
    }
  return { key: null, shift: false };
}

export const keyColor = (col: number) => FINGER[Math.min(col, FINGER.length - 1)]!;
const SHIFT = { id: 'shift', label: 'Shift', color: '#94a3b8', w: 2 };
const KEYS_3D = [
  ...KEY_ROWS.map((row, r) => {
    const keys = row.map((x, i) => ({ id: x.k, label: x.k.toUpperCase(), color: keyColor(i) }));
    return r === 3 ? [SHIFT, ...keys, SHIFT] : keys;
  }),
  [{ id: ' ', label: 'space', color: '#94a3b8', w: 6 }],
];

/** The 3D keyboard (packages/game-boards Exhibit `keys`): the next key glows, the last one goes down. */
export function keyboardShow(
  next: string | undefined,
  last: { key: string; ok: boolean; at: number } | null,
) {
  const want = keyFor(next);
  const down = last ? keyFor(last.key).key : null;
  return {
    kind: 'keys' as const,
    rows: KEYS_3D,
    next: want.key,
    shift: want.shift,
    down: last && down ? { id: down, ok: last.ok, at: last.at } : null,
  };
}
