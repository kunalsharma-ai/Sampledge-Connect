'use client';
import * as React from 'react';
import { KEY_ROWS, keyColor, keyFor, keyboardShow } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { LookSwitch } from '../../games/look-picker';
import { ExhibitBox } from '../exhibit-box';

/** A keyboard that lights the next key and flashes keys as they are pressed. */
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
  const show = React.useMemo(() => keyboardShow(next, flash), [next, flash]);
  const keyEl = (x: { k: string; s?: string }, col: number) => (
    <div
      key={x.k}
      className="sc-kbd-key relative flex h-10 min-w-0 flex-1 items-center justify-center rounded-md border border-white/10 bg-white/5 text-label font-semibold uppercase text-slate-200"
      data-next={want.key === x.k || undefined}
      data-down={down?.key === x.k ? (down.ok ? 'good' : 'bad') : undefined}
      style={{ borderBottom: `3px solid ${keyColor(col)}55` }}
    >
      {x.k}
    </div>
  );
  const flat = (
    <div
      className="mx-auto w-full max-w-3xl select-none rounded-2xl border border-white/10 bg-slate-900/80 p-3 shadow-inner"
      aria-hidden
      data-testid="typing-keyboard"
    >
      {KEY_ROWS.map((row, r) => (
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
  return (
    <div className="flex flex-col gap-2">
      <LookSwitch className="self-end" />
      <ExhibitBox show={show} flat={flat} ratio={0.42} label="Keyboard" />
    </div>
  );
}
