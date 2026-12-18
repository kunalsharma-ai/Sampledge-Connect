'use client';
import * as React from 'react';
import { GEO_LANDMARK_ART, type GeoTwist } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { flagUrl, useGeoOutlines } from './geo-assets';

/**
 * A national flag (country-flag-icons, MIT, 3:2). Impossible's twist shows one quarter of it, maybe in
 * grey. The alt text never names the country (it would give the answer away).
 */
export function Flag({
  code,
  twist,
  className,
  alt = 'Flag',
}: {
  code: string;
  twist?: GeoTwist;
  className?: string;
  alt?: string;
}) {
  const crop = twist?.crop;
  return (
    <div
      className={cn(
        'relative aspect-[3/2] overflow-hidden rounded-lg bg-black/10 shadow-md ring-1 ring-black/10',
        className,
      )}
      data-testid="geo-flag"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={flagUrl(code)}
        alt={alt}
        draggable={false}
        className="absolute inset-0 h-full w-full select-none object-cover"
        style={{
          filter: twist?.gray ? 'grayscale(1) contrast(1.15)' : undefined,
          ...(crop !== undefined
            ? {
                transform: 'scale(2)',
                transformOrigin: `${crop % 2 ? '100%' : '0%'} ${crop >= 2 ? '100%' : '0%'}`,
              }
            : {}),
        }}
      />
    </div>
  );
}

/** A country's outline, fitted to a square (overseas parts left out). Impossible turns it. */
export function Outline({
  code,
  twist,
  className,
}: {
  code: string;
  twist?: GeoTwist;
  className?: string;
}) {
  const { data, error } = useGeoOutlines();
  return (
    <div
      className={cn('flex aspect-square items-center justify-center', className)}
      data-testid="geo-outline"
    >
      {data?.[code] ? (
        <svg
          viewBox="0 0 100 100"
          className="h-full w-full drop-shadow-lg"
          role="img"
          aria-label="Country outline"
        >
          <defs>
            <linearGradient id="geo-outline-fill" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#34D399" />
              <stop offset="1" stopColor="#0284C7" />
            </linearGradient>
          </defs>
          <g transform={twist?.rotate ? `rotate(${twist.rotate} 50 50)` : undefined}>
            <path
              d={data[code]}
              fill="url(#geo-outline-fill)"
              stroke="#0F172A"
              strokeWidth={0.8}
              strokeLinejoin="round"
            />
          </g>
        </svg>
      ) : (
        <span className="text-label text-text-muted">{error ?? 'Loading the shape…'}</span>
      )}
    </div>
  );
}

/** A landmark's original illustration. */
export function LandmarkArt({ id, className }: { id: string; className?: string }) {
  const svg = GEO_LANDMARK_ART[id];
  if (!svg) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`}
      alt="Landmark"
      draggable={false}
      className={cn(
        'aspect-[3/2] w-full select-none rounded-2xl shadow-lg ring-1 ring-black/10',
        className,
      )}
      data-testid="geo-landmark"
    />
  );
}
