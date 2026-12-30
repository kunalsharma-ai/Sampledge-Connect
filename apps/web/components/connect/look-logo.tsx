'use client';
import * as React from 'react';
import { Check } from 'lucide-react';
import { appIconById } from '@sampledge/contracts';
import { appIconLogo } from '@sampledge/design-tokens';
import { LogoMark, cn } from '@sampledge/ui';
import { useAppearance } from '@/lib/appearance';

const box = 'rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5';
const card = (on: boolean) =>
  cn(
    'min-w-0 rounded-xl border-2 p-2.5 text-start transition-colors',
    on ? 'border-accent bg-accent-soft' : 'border-border hover:border-border-strong',
  );
const Name = ({ on, children }: { on: boolean; children: React.ReactNode }) => (
  <span className="flex max-w-full items-center gap-1 text-meta text-text">
    <span className="line-clamp-2 min-w-0 break-words text-center">{children}</span>
    {on ? <Check className="size-3.5 shrink-0 text-accent" aria-hidden /> : null}
  </span>
);

/** The same logo, two people linking arms, in colours that differ inside the app. */
const LOGOS = [
  'original',
  'brand',
  'dark',
  'light',
  'black',
  'mono',
  'green',
  'mint',
  'forest',
  'blue',
  'sky',
  'purple',
  'lavender',
  'teal',
  'red',
  'pink',
  'orange',
  'lemon',
  'sunset',
  'ocean',
  'aurora',
  'pastel',
  'gold',
  'corporate',
];

export function LogoColours() {
  const { appearance: a, choose } = useAppearance();
  const now = a.appIcon ?? 'original';
  return (
    <section className={box} aria-label="SampConnect logo">
      <h3 className="text-label font-semibold text-text">SampConnect logo</h3>
      <p className="mb-3 text-meta text-text-muted">
        The same logo in your colours, everywhere in SampConnect.
      </p>
      <div
        role="radiogroup"
        aria-label="SampConnect logo"
        className="grid grid-cols-3 gap-2 min-[480px]:grid-cols-4 sm:grid-cols-6 xl:grid-cols-12"
      >
        {LOGOS.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={now === id}
            data-testid={`logo-${id}`}
            onClick={() => choose({ appIcon: id === 'original' ? null : id })}
            className={cn(card(now === id), 'flex flex-col items-center gap-1.5')}
          >
            <LogoMark look={appIconLogo(id)} className="size-11" />
            <Name on={now === id}>{appIconById(id).name}</Name>
          </button>
        ))}
      </div>
    </section>
  );
}
