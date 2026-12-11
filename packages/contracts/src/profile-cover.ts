import { z } from 'zod';

/**
 * Cover photos keep the whole picture you chose (not a fixed 1500×500 crop) plus how to frame it:
 * which point stays in view, how far to zoom in, and whether to fill the width (cropping top and
 * bottom) or show the whole picture on a soft blurred backdrop. Every app shows covers at the
 * same 3:1 shape, so what you frame is exactly what everyone sees, on web and on phones.
 */

/** Every cover is shown at this width ÷ height, on web and phones. */
export const COVER_ASPECT = 3;

/** Biggest cover upload (raw bytes). Apps shrink the picture to COVER_MAX_EDGE first. */
export const COVER_UPLOAD_MAX_BYTES = 2_500 * 1024;
/** Longest side apps resize a cover picture to before uploading. */
export const COVER_MAX_EDGE = 2400;

export const COVER_FITS = ['cover', 'contain'] as const;
export type CoverFit = (typeof COVER_FITS)[number];

export const COVER_FIT_LABELS: Record<CoverFit, { label: string; hint: string }> = {
  cover: { label: 'Fill the width', hint: 'Edge to edge; drag to choose what stays in view' },
  contain: { label: 'Show the whole picture', hint: 'Nothing is cut off; the sides are blurred' },
};

export const MIN_COVER_ZOOM = 1;
export const MAX_COVER_ZOOM = 4;

/** How a cover is framed. x and y are the point that stays in view, in % of the picture. */
export const CoverFramingSchema = z.object({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  zoom: z.number().min(MIN_COVER_ZOOM).max(MAX_COVER_ZOOM),
  fit: z.enum(COVER_FITS),
});
export type CoverFraming = z.infer<typeof CoverFramingSchema>;

export const DEFAULT_COVER_FRAMING: CoverFraming = { x: 50, y: 50, zoom: 1, fit: 'cover' };

/** What a profile says about its cover: the framing plus the picture's size in pixels. */
export interface CoverInfo extends CoverFraming {
  width: number;
  height: number;
}

/** Older covers were saved as exact 1500×500 crops. */
export const LEGACY_COVER_SIZE = { width: 1500, height: 500 } as const;

/** Query string for PUT /v1/me/banner/image (framing travels with the picture). */
export function coverFramingQuery(f: CoverFraming): string {
  const r = (n: number) => String(Math.round(n * 100) / 100);
  return `x=${r(f.x)}&y=${r(f.y)}&zoom=${r(f.zoom)}&fit=${f.fit}`;
}

/** Reads framing from query values, falling back to the default for anything missing or bad. */
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function parseCoverFraming(q: Record<string, unknown>): CoverFraming {
  const num = (v: unknown, d: number) => {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    return Number.isFinite(n) ? n : d;
  };
  // Out-of-range values are pulled back in range rather than throwing the framing away.
  const r = CoverFramingSchema.safeParse({
    x: clamp(num(q.x, DEFAULT_COVER_FRAMING.x), 0, 100),
    y: clamp(num(q.y, DEFAULT_COVER_FRAMING.y), 0, 100),
    zoom: clamp(num(q.zoom, DEFAULT_COVER_FRAMING.zoom), MIN_COVER_ZOOM, MAX_COVER_ZOOM),
    fit: q.fit === 'contain' ? 'contain' : 'cover',
  });
  return r.success ? r.data : DEFAULT_COVER_FRAMING;
}

/**
 * Where the picture sits inside a box of the given aspect (width ÷ height), as percentages of
 * the box: left/top/width/height. Shared by web and phones so a cover looks the same everywhere.
 * The framing point stays as close to the middle as it can without showing empty space (cover),
 * or the whole picture is centred (contain, before zooming in).
 */
export function coverRect(
  framing: CoverFraming,
  img: { width: number; height: number },
  boxAspect = COVER_ASPECT,
): { left: number; top: number; width: number; height: number } {
  // Box is 1 wide and 1/boxAspect tall.
  const W = 1;
  const H = 1 / boxAspect;
  const iw = Math.max(1, img.width);
  const ih = Math.max(1, img.height);
  const base = framing.fit === 'cover' ? Math.max(W / iw, H / ih) : Math.min(W / iw, H / ih);
  const zoom = clamp(framing.zoom, MIN_COVER_ZOOM, MAX_COVER_ZOOM);
  const rw = iw * base * zoom;
  const rh = ih * base * zoom;
  const fx = clamp(framing.x, 0, 100) / 100;
  const fy = clamp(framing.y, 0, 100) / 100;
  const place = (box: number, size: number, f: number) =>
    size <= box ? (box - size) / 2 : clamp(box / 2 - f * size, box - size, 0);
  const left = place(W, rw, fx);
  const top = place(H, rh, fy);
  return {
    left: (left / W) * 100,
    top: (top / H) * 100,
    width: (rw / W) * 100,
    height: (rh / H) * 100,
  };
}

/**
 * Moves the framing point after a drag of (dx, dy) box-fractions (dragging right shows more of
 * the left of the picture, like every photo app).
 */
export function panCover(
  framing: CoverFraming,
  img: { width: number; height: number },
  dx: number,
  dy: number,
  boxAspect = COVER_ASPECT,
): CoverFraming {
  const r = coverRect(framing, img, boxAspect);
  // Width/height are % of the box; a drag of dx box-widths moves the point by dx/(width/100).
  const x = framing.x - (r.width > 100 ? (dx * 100 * 100) / r.width : 0);
  const y = framing.y - (r.height > 100 ? (dy * 100 * 100) / r.height : 0);
  return { ...framing, x: clamp(x, 0, 100), y: clamp(y, 0, 100) };
}

/**
 * The size of a PNG, JPEG or WebP from its bytes (null when unknown). Used by the server to
 * record a cover's size, so every app can frame it before it has loaded.
 */
export function imageDimensions(b: Uint8Array): { width: number; height: number } | null {
  const u16be = (i: number) => (b[i]! << 8) | b[i + 1]!;
  const u32be = (i: number) =>
    ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
  const u16le = (i: number) => b[i]! | (b[i + 1]! << 8);
  const u24le = (i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
    return { width: u32be(16), height: u32be(20) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1]!;
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        i += 2;
        continue;
      }
      const len = u16be(i + 2);
      // SOF0..SOF15 except DHT (C4), JPG (C8) and DAC (CC).
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { height: u16be(i + 5), width: u16be(i + 7) };
      i += 2 + len;
    }
    return null;
  }
  const tag = (i: number) => String.fromCharCode(b[i]!, b[i + 1]!, b[i + 2]!, b[i + 3]!);
  if (b.length >= 30 && tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    const chunk = tag(12);
    if (chunk === 'VP8X') return { width: u24le(24) + 1, height: u24le(27) + 1 };
    if (chunk === 'VP8 ') return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}
