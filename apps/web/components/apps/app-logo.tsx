'use client';
import * as React from 'react';
import { cn } from '@sampledge/ui';

/** An application's logo, or a monogram tile when it has none (or it fails to load). */
export function AppLogo({
  name,
  logo,
  size = 52,
  className,
}: {
  name: string;
  logo: string | null;
  size?: number;
  className?: string;
}) {
  const [broken, setBroken] = React.useState(false);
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
