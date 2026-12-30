'use client';
import * as React from 'react';
import './coin.css';
import { coinSvg, type CoinFinish } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import type { CoinView } from '@sampledge/game-boards/three';
import { prefersReducedMotion } from '@/lib/motion-pref';

/** The SampCoin, as tall as the words beside it; `className` with a text size makes it bigger. */
export const SampCoin = React.memo(function SampCoin({
  finish = 'gold',
  turn = false,
  className,
}: {
  finish?: CoinFinish;
  /** Turns twice as it appears. */
  turn?: boolean;
  className?: string;
}) {
  const id = `coin${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <span
      aria-hidden
      className={cn('sc-sampcoin', turn && 'sc-sampcoin-in', className)}
      // Our own constant drawing, never somebody's input.
      dangerouslySetInnerHTML={{ __html: coinSvg(id, finish) }}
    />
  );
});

/**
 * The coin in 3D: it turns, and follows the finger. Three.js is loaded only here; until it is
 * there, and on devices that can't draw it, the flat coin stands in the same place.
 */
export function SampCoin3D({ spinOn, className }: { spinOn?: unknown; className?: string }) {
  const host = React.useRef<HTMLDivElement>(null);
  const view = React.useRef<CoinView | null>(null);
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    let gone = false;
    void import('@sampledge/game-boards/three')
      .then((m) => {
        if (gone || !host.current || m.webglSupport() !== 'ok') return;
        view.current = m.mountCoin(host.current, { calm: prefersReducedMotion() });
        setReady(true);
      })
      // The flat coin stays.
      .catch(() => undefined);
    return () => {
      gone = true;
      view.current?.dispose();
      view.current = null;
    };
  }, []);
  React.useEffect(() => {
    if (ready) view.current?.spin();
  }, [spinOn, ready]);
  return (
    <div
      className={cn('relative aspect-square', className)}
      data-testid="sampcoin-3d"
      data-ready={ready}
      aria-hidden
    >
      <div ref={host} className="absolute inset-0" />
      {ready ? null : (
        <span className="absolute inset-[12%] [&>span]:size-full">
          <SampCoin />
        </span>
      )}
    </div>
  );
}

/** Coins that fly out and into the amount that was won. Goes over its nearest `relative` box. */
export function CoinsIn({ n }: { n: number }) {
  const coins = Math.min(12, 4 + Math.floor(Math.log2(Math.max(1, n))));
  return (
    <span className="sc-coins" aria-hidden>
      {Array.from({ length: coins }, (_, i) => {
        const a = (i / coins) * Math.PI * 2 - Math.PI / 2;
        const far = 70 + (i % 3) * 26;
        return (
          <span
            key={i}
            style={
              {
                '--x': `${Math.round(Math.cos(a) * far * 1.3)}px`,
                '--y': `${Math.round(Math.sin(a) * far)}px`,
                animationDelay: `${i * 45}ms`,
              } as React.CSSProperties
            }
          >
            <SampCoin />
          </span>
        );
      })}
    </span>
  );
}
