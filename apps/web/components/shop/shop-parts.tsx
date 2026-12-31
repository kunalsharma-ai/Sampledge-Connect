'use client';
import * as React from 'react';
import Link from 'next/link';
import { Package } from 'lucide-react';
import { cn } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { toApiUrl } from '@/lib/config';
import { wordsOn } from '@/lib/words-on';

/** What the shop page and the order page share (docs/shop.md). */

export const pageError = (e: unknown) =>
  e instanceof ApiFailure ? e.message : 'Something went wrong. Try again.';

/** The business's own look: its name, logo and colour; SampConnect only in the footer. */
export function ShopShell({
  name,
  logo,
  color,
  href,
  right,
  kind = 'Shop',
  children,
}: {
  name: string;
  logo: string | null;
  color: string;
  href?: string;
  right?: React.ReactNode;
  /** What the footer calls this page. */
  kind?: string;
  children: React.ReactNode;
}) {
  const look = { '--shop': color, '--shop-on': wordsOn(color) };
  // Dialogs are drawn outside this page's own box, so they take the colour from the document.
  React.useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--shop', color);
    root.setProperty('--shop-on', wordsOn(color));
    return () => {
      root.removeProperty('--shop');
      root.removeProperty('--shop-on');
    };
  }, [color]);
  const brand = (
    <>
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={toApiUrl(logo)} alt="" className="size-9 rounded-lg bg-white object-contain" />
      ) : null}
      <span className="truncate font-display text-h3">{name}</span>
    </>
  );
  return (
    <div
      className="flex min-h-dvh flex-col bg-bg print:bg-white print:[&_*]:!border-neutral-300 print:[&_*]:!bg-transparent print:[&_*]:!text-black"
      style={look as React.CSSProperties}
    >
      <header className="sticky top-0 z-20 bg-[var(--shop)] text-[var(--shop-on)] shadow-md print:static print:bg-white print:text-black print:shadow-none">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          {href ? (
            <Link href={href} className="flex min-w-0 flex-1 items-center gap-3">
              {brand}
            </Link>
          ) : (
            <span className="flex min-w-0 flex-1 items-center gap-3">{brand}</span>
          )}
          {right}
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-8">{children}</main>
      <footer className="px-4 pb-6 pt-2 text-center text-meta text-text-subtle print:hidden">
        <Link href="/" className="hover:underline">
          {kind} page by SampConnect
        </Link>
      </footer>
    </div>
  );
}

/** The main button, in the shop's colour. */
export function ShopButton({ className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        'inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--shop)] px-5 text-label font-semibold text-[var(--shop-on)] shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--shop)] disabled:opacity-45 [&_svg]:size-4',
        className,
      )}
    />
  );
}

export function Picture({ url, className }: { url?: string; className?: string }) {
  return (
    <span
      className={cn(
        'grid place-items-center overflow-hidden bg-surface-sunken text-text-subtle',
        className,
      )}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={toApiUrl(url)} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <Package className="size-1/4 min-w-4 opacity-60" />
      )}
    </span>
  );
}
