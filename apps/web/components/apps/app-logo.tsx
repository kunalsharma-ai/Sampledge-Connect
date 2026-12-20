'use client';
import * as React from 'react';
import { sampAppKey, usesOfficialLogo } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { SampAppLogo } from '../samp-app-logo';

/**
 * An application's logo: the official animated logo for Sampledge apps (unless an admin uploaded
 * their own), the uploaded picture, or a monogram tile when there is none (or it fails to load).
 */
export function AppLogo({
  name,
  logo,
  size = 52,
  delay,
  className,
}: {
  name: string;
  logo: string | null;
  size?: number;
  /** Stagger for the official logos' pop-in, in ms. */
  delay?: number;
  className?: string;
}) {
  const [broken, setBroken] = React.useState(false);
  const brand = sampAppKey(name) ?? (logo?.startsWith('/apps/') ? sampAppKey(logo) : null);
  if (brand && usesOfficialLogo(logo))
    return (
      <SampAppLogo app={brand} size={size} tile decorative delay={delay} className={className} />
    );
  const mono = name
    .split(/\s+|(?=[A-Z0-9])/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  let hue = 0;
  for (const ch of name) hue = (hue * 31 + ch.charCodeAt(0)) % 360;
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden font-display font-bold text-white shadow-md ring-1 ring-black/5',
        className,
      )}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.26,
        fontSize: size * 0.36,
        background:
          logo && !broken
            ? 'transparent'
            : `linear-gradient(135deg, hsl(${hue} 70% 42%), hsl(${(hue + 40) % 360} 75% 55%))`,
      }}
      aria-hidden
    >
      {logo && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logo}
          alt=""
          className="size-full object-cover"
          onError={() => setBroken(true)}
          draggable={false}
        />
      ) : (
        mono
      )}
    </span>
  );
}
