'use client';
import * as React from 'react';
import { cn } from '@sampledge/ui';

/** A QWERTY keyboard that lights the next key and flashes keys as they are pressed. */
const ROWS: { k: string; s?: string; w?: number }[][] = [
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
  for (const row of ROWS)
    for (const x of row) {
      if (x.k === lower) return { key: x.k, shift: base !== lower };
      if (x.s === base) return { key: x.k, shift: true };
    }
  return { key: null, shift: false };
}

export function Keyboard({
  next,
  flash,
}: {
  /** The next character to type. */
  next: string | undefined;
  /** The last key pressed and whether it was right (flashes briefly). */
  flash: { key: string; ok: boolean; at: number } | null;
}) {
  const want = keyFor(next);
  const [down, setDown] = React.useState<{ key: string; ok: boolean } | null>(null);
  React.useEffect(() => {
    if (!flash) return;
    const k = keyFor(flash.key).key;
    if (!k) return;
    setDown({ key: k, ok: flash.ok });
    const id = window.setTimeout(() => setDown(null), 140);
    return () => window.clearTimeout(id);
  }, [flash]);
  const keyEl = (x: { k: string; s?: string }, col: number) => (
    <div
      key={x.k}
      className="sc-kbd-key relative flex h-10 min-w-0 flex-1 items-center justify-center rounded-md border border-white/10 bg-white/5 text-label font-semibold uppercase text-slate-200"
      data-next={want.key === x.k || undefined}
      data-down={down?.key === x.k ? (down.ok ? 'good' : 'bad') : undefined}
      style={{ borderBottom: `3px solid ${FINGER[Math.min(col, FINGER.length - 1)]}55` }}
    >
      {x.k}
    </div>
  );
  return (
    <div
      className="mx-auto w-full max-w-3xl select-none rounded-2xl border border-white/10 bg-slate-900/80 p-3 shadow-inner"
      aria-hidden
      data-testid="typing-keyboard"
    >
      {ROWS.map((row, r) => (
        <div key={r} className="mb-1.5 flex gap-1.5" style={{ paddingLeft: `${r * 2.2}%` }}>
          {r === 3 ? (
            <div
              className={cn(
                'sc-kbd-key flex h-10 w-20 items-center justify-center rounded-md border border-white/10 bg-white/5 text-meta text-slate-300',
              )}
              data-next={want.shift || undefined}
            >
              Shift
            </div>
          ) : null}
          {row.map(keyEl)}
          {r === 3 ? (
            <div
              className="sc-kbd-key flex h-10 w-20 items-center justify-center rounded-md border border-white/10 bg-white/5 text-meta text-slate-300"
              data-next={want.shift || undefined}
            >
              Shift
            </div>
          ) : null}
        </div>
      ))}
      <div className="flex justify-center">
        <div
          className="sc-kbd-key flex h-10 w-1/2 items-center justify-center rounded-md border border-white/10 bg-white/5 text-meta text-slate-400"
          data-next={want.key === ' ' || undefined}
          data-down={down?.key === ' ' ? (down.ok ? 'good' : 'bad') : undefined}
        >
          space
        </div>
      </div>
    </div>
  );
}
