import { z } from 'zod';
import { encode } from 'uqr';
import type { SocialAccount } from './profile.js';

/**
 * Scan Profile: a personal QR code that opens a public digital profile card at a stable link
 * (`/p/<code>`), a design studio with templates, sharing, an in-app scanner and simple visit
 * insights. Works for work accounts and for personal (SampConnect Network) accounts.
 * docs/scan-profile.md.
 *
 * The QR renderer lives here so the web app and the phone app draw exactly the same card.
 */

// ─── Link ──────────────────────────────────────────────────────────────────────

/** Lowercase letters and digits without look-alikes (no 0/o, 1/l/i). 31^10 ≈ 8·10^14 codes. */
export const SCAN_CODE_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
export const SCAN_CODE_LENGTH = 10;
export const ScanCodeSchema = z.string().regex(/^[a-z2-9]{10}$/, 'Not a profile code');

/** The link people open. `?s=q` marks a visit that came from the QR code itself. */
export const scanProfileUrl = (base: string, code: string, fromQr = false) =>
  `${base.replace(/\/+$/, '')}/p/${code}${fromQr ? '?s=q' : ''}`;

/**
 * What a scanned or pasted text points at: a SampConnect profile card, a SampConnect Network
 * profile, another web link, or nothing we can open.
 */
export type ScannedTarget =
  | { kind: 'card'; code: string; origin: string | null }
  | { kind: 'network'; handle: string; origin: string | null }
  | { kind: 'link'; url: string }
  | { kind: 'text'; text: string };

export function parseScannedText(raw: string): ScannedTarget {
  const text = raw.trim();
  const bare = /^([a-z2-9]{10})$/i.exec(text);
  if (bare) return { kind: 'card', code: bare[1]!.toLowerCase(), origin: null };
  let u: URL;
  try {
    u = new URL(text);
  } catch {
    return { kind: 'text', text };
  }
  if (u.protocol === 'sampconnect:') {
    // sampconnect://p/<code>: host is "p"
    const m = /^\/?([a-z2-9]{10})\/?$/i.exec(u.pathname);
    if (u.hostname === 'p' && m) return { kind: 'card', code: m[1]!.toLowerCase(), origin: null };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { kind: 'text', text };
  const card = /^\/p\/([a-z2-9]{10})\/?$/i.exec(u.pathname);
  if (card) return { kind: 'card', code: card[1]!.toLowerCase(), origin: u.origin };
  const net = /^\/n\/@?([a-z0-9._-]{3,30})\/?$/i.exec(u.pathname);
  if (net) return { kind: 'network', handle: net[1]!.toLowerCase(), origin: u.origin };
  return { kind: 'link', url: u.toString() };
}

// ─── Design ────────────────────────────────────────────────────────────────────

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a #RRGGBB colour');

export const QR_MODULE_STYLES = ['square', 'rounded', 'dots', 'classy', 'diamond', 'bars'] as const;
export const QR_EYE_FRAMES = ['square', 'rounded', 'circle', 'leaf'] as const;
export const QR_EYE_BALLS = ['square', 'rounded', 'circle', 'leaf'] as const;
export const QR_FRAMES = ['none', 'card', 'badge', 'bubble', 'ticket', 'polaroid'] as const;
export const QR_PATTERNS = ['none', 'dots', 'grid', 'diagonal', 'waves', 'confetti'] as const;
export const QR_CENTERS = ['none', 'photo', 'logo', 'initials'] as const;
export const QR_FONTS = ['sans', 'serif', 'mono', 'rounded'] as const;
export const QR_TEMPLATE_CATEGORIES = [
  'professional',
  'minimal',
  'creative',
  'modern',
  'premium',
] as const;

export type QrModuleStyle = (typeof QR_MODULE_STYLES)[number];
export type QrEyeFrame = (typeof QR_EYE_FRAMES)[number];
export type QrEyeBall = (typeof QR_EYE_BALLS)[number];
export type QrFrame = (typeof QR_FRAMES)[number];
export type QrPattern = (typeof QR_PATTERNS)[number];
export type QrCenter = (typeof QR_CENTERS)[number];
export type QrFont = (typeof QR_FONTS)[number];
export type QrTemplateCategory = (typeof QR_TEMPLATE_CATEGORIES)[number];

/** A fill: one colour, or a two-colour linear or radial gradient. */
export const QrFillSchema = z.object({
  type: z.enum(['solid', 'linear', 'radial']),
  colors: z.tuple([hex, hex]),
  /** Degrees, for linear gradients (0 = left to right, 90 = top to bottom). */
  angle: z.number().int().min(0).max(359),
});
export type QrFill = z.infer<typeof QrFillSchema>;

export const QrDesignSchema = z
  .object({
    /** The template it started from (kept for "Reset to template"). */
    templateId: z.string().max(40),
    /** The code's dark modules. */
    code: QrFillSchema,
    /** Finder "eyes": null uses the code colour. */
    eyeColor: hex.nullable(),
    /** The square behind the code, including its quiet zone. Always one solid colour. */
    tile: hex,
    moduleStyle: z.enum(QR_MODULE_STYLES),
    eyeFrame: z.enum(QR_EYE_FRAMES),
    eyeBall: z.enum(QR_EYE_BALLS),
    /** The card around the tile. */
    canvas: QrFillSchema,
    pattern: z.enum(QR_PATTERNS),
    patternColor: hex,
    frame: z.enum(QR_FRAMES),
    center: z.enum(QR_CENTERS),
    caption: z.string().trim().max(28),
    showName: z.boolean(),
    textColor: hex,
    /** The caption pill (badge, bubble, ticket). */
    accent: hex,
    font: z.enum(QR_FONTS),
  })
  .strict();
export type QrDesign = z.infer<typeof QrDesignSchema>;

export const CAPTION_SUGGESTIONS = [
  'Scan to connect',
  'Connect with me',
  'View my profile',
  "Let's connect",
  'Say hello 👋',
  'Scan me',
];

export interface QrTemplate {
  id: string;
  name: string;
  category: QrTemplateCategory;
  design: QrDesign;
}

const solid = (c: string): QrFill => ({ type: 'solid', colors: [c, c], angle: 0 });
const lin = (a: string, b: string, angle = 135): QrFill => ({
  type: 'linear',
  colors: [a, b],
  angle,
});
const rad = (a: string, b: string): QrFill => ({ type: 'radial', colors: [a, b], angle: 0 });

function t(
  id: string,
  name: string,
  category: QrTemplateCategory,
  d: Partial<QrDesign> & Pick<QrDesign, 'code' | 'canvas'>,
): QrTemplate {
  return {
    id,
    name,
    category,
    design: {
      templateId: id,
      eyeColor: null,
      tile: '#FFFFFF',
      moduleStyle: 'rounded',
      eyeFrame: 'rounded',
      eyeBall: 'rounded',
      pattern: 'none',
      patternColor: '#FFFFFF',
      frame: 'card',
      center: 'photo',
      caption: 'Scan to connect',
      showName: true,
      textColor: '#FFFFFF',
      accent: '#FFFFFF',
      font: 'sans',
      ...d,
    },
  };
}

/** Ready-made designs. Every one is checked by the scannability tests (decoded from pixels). */
export const QR_TEMPLATES: QrTemplate[] = [
  // Professional
  t('executive', 'Midnight Executive', 'professional', {
    code: lin('#0B1B3F', '#1E3A8A'),
    eyeColor: '#0B1B3F',
    canvas: lin('#0B1B3F', '#1E3A8A', 160),
    pattern: 'grid',
    patternColor: '#3B5BDB',
    accent: '#5B8CFF',
    caption: 'Scan to connect',
  }),
  t('corporate', 'Corporate Blue', 'professional', {
    code: solid('#1D4ED8'),
    eyeColor: '#0F172A',
    canvas: solid('#1D4ED8'),
    moduleStyle: 'square',
    eyeFrame: 'square',
    eyeBall: 'square',
    frame: 'badge',
    accent: '#0F172A',
    caption: 'View my profile',
  }),
  t('graphite', 'Graphite', 'professional', {
    code: solid('#111827'),
    canvas: lin('#1F2937', '#4B5563', 135),
    moduleStyle: 'classy',
    eyeFrame: 'leaf',
    eyeBall: 'leaf',
    accent: '#F59E0B',
    caption: 'Connect with me',
  }),
  t('boardroom', 'Emerald Board', 'professional', {
    code: lin('#064E3B', '#047857', 90),
    eyeColor: '#064E3B',
    canvas: lin('#064E3B', '#0F766E', 150),
    pattern: 'diagonal',
    patternColor: '#34D399',
    accent: '#34D399',
    frame: 'ticket',
    caption: "Let's connect",
  }),
  // Minimal
  t('classic', 'Classic', 'minimal', {
    code: solid('#000000'),
    canvas: solid('#FFFFFF'),
    moduleStyle: 'square',
    eyeFrame: 'square',
    eyeBall: 'square',
    frame: 'none',
    center: 'none',
    textColor: '#111827',
    accent: '#111827',
    showName: false,
    caption: '',
  }),
  t('paper', 'Paper', 'minimal', {
    code: solid('#1F2937'),
    tile: '#FFFDF7',
    canvas: solid('#F5F1E8'),
    frame: 'polaroid',
    textColor: '#1F2937',
    accent: '#1F2937',
    font: 'serif',
    caption: 'View my profile',
  }),
  t('mono-dots', 'Mono Dots', 'minimal', {
    code: solid('#111111'),
    canvas: solid('#F4F4F5'),
    moduleStyle: 'dots',
    eyeFrame: 'circle',
    eyeBall: 'circle',
    textColor: '#18181B',
    accent: '#18181B',
    caption: 'Scan me',
  }),
  t('soft-grey', 'Soft Grey', 'minimal', {
    code: solid('#334155'),
    canvas: solid('#E2E8F0'),
    pattern: 'dots',
    patternColor: '#94A3B8',
    textColor: '#1E293B',
    accent: '#334155',
    frame: 'bubble',
    caption: 'Say hello 👋',
  }),
  // Creative
  t('sunset', 'Sunset Pop', 'creative', {
    code: lin('#9D174D', '#C2410C', 45),
    eyeColor: '#831843',
    canvas: lin('#F97316', '#DB2777', 135),
    pattern: 'confetti',
    patternColor: '#FFFFFF',
    moduleStyle: 'dots',
    eyeFrame: 'circle',
    eyeBall: 'circle',
    accent: '#FDE047',
    frame: 'bubble',
    font: 'rounded',
    caption: 'Say hello 👋',
  }),
  t('candy', 'Candy', 'creative', {
    code: lin('#6D28D9', '#BE185D', 135),
    canvas: lin('#F9A8D4', '#C4B5FD', 120),
    pattern: 'waves',
    patternColor: '#FFFFFF',
    moduleStyle: 'rounded',
    eyeFrame: 'leaf',
    eyeBall: 'circle',
    textColor: '#4C1D95',
    accent: '#7C3AED',
    font: 'rounded',
    caption: 'Scan me',
  }),
  t('neon', 'Neon Night', 'creative', {
    code: lin('#5B21B6', '#0E7490', 90),
    canvas: lin('#0F0A1F', '#1E1B4B', 135),
    pattern: 'grid',
    patternColor: '#A855F7',
    moduleStyle: 'bars',
    eyeFrame: 'rounded',
    eyeBall: 'rounded',
    accent: '#22D3EE',
    frame: 'ticket',
    font: 'mono',
    caption: 'Scan to connect',
  }),
  t('comic', 'Pop Art', 'creative', {
    code: solid('#111827'),
    eyeColor: '#DC2626',
    tile: '#FFFBEB',
    canvas: solid('#FACC15'),
    pattern: 'dots',
    patternColor: '#F59E0B',
    moduleStyle: 'diamond',
    eyeFrame: 'square',
    eyeBall: 'square',
    textColor: '#111827',
    accent: '#DC2626',
    frame: 'badge',
    font: 'rounded',
    caption: 'Scan me!',
  }),
  // Modern
  t('aurora', 'Aurora', 'modern', {
    code: lin('#4338CA', '#0F766E', 135),
    canvas: lin('#6366F1', '#14B8A6', 135),
    pattern: 'waves',
    patternColor: '#FFFFFF',
    accent: '#FFFFFF',
    caption: 'Connect with me',
  }),
  t('ocean', 'Ocean', 'modern', {
    code: rad('#0C4A6E', '#0369A1'),
    canvas: lin('#0EA5E9', '#1E3A8A', 160),
    moduleStyle: 'dots',
    eyeFrame: 'rounded',
    eyeBall: 'circle',
    accent: '#7DD3FC',
    frame: 'badge',
    caption: 'View my profile',
  }),
  t('lime', 'Fresh Lime', 'modern', {
    code: lin('#14532D', '#166534', 90),
    tile: '#FFFFFF',
    canvas: lin('#A3E635', '#22C55E', 135),
    pattern: 'diagonal',
    patternColor: '#FFFFFF',
    moduleStyle: 'classy',
    eyeFrame: 'leaf',
    eyeBall: 'leaf',
    textColor: '#14532D',
    accent: '#14532D',
    caption: "Let's connect",
  }),
  // Premium
  t('gold', 'Gold Luxe', 'premium', {
    code: lin('#3F2A06', '#6B4A0E', 135),
    eyeColor: '#3F2A06',
    tile: '#FFFBF0',
    canvas: lin('#1C1917', '#44403C', 145),
    pattern: 'diagonal',
    patternColor: '#D4AF37',
    textColor: '#F5D98B',
    accent: '#D4AF37',
    eyeFrame: 'leaf',
    eyeBall: 'leaf',
    font: 'serif',
    caption: 'Scan to connect',
  }),
  t('royal', 'Royal Purple', 'premium', {
    code: lin('#3B0764', '#6B21A8', 135),
    canvas: rad('#7E22CE', '#2E1065'),
    pattern: 'confetti',
    patternColor: '#E9D5FF',
    accent: '#F0ABFC',
    eyeFrame: 'circle',
    eyeBall: 'circle',
    moduleStyle: 'dots',
    font: 'serif',
    frame: 'badge',
    caption: 'Connect with me',
  }),
  t('rose-gold', 'Rose Gold', 'premium', {
    code: lin('#881337', '#9F1239', 90),
    tile: '#FFF7F5',
    canvas: lin('#FBCFE8', '#FDBA74', 135),
    pattern: 'dots',
    patternColor: '#FFFFFF',
    textColor: '#881337',
    accent: '#BE123C',
    frame: 'polaroid',
    font: 'serif',
    caption: 'View my profile',
  }),
  t('black-card', 'Black Card', 'premium', {
    code: solid('#0A0A0A'),
    tile: '#FAFAFA',
    canvas: lin('#0A0A0A', '#262626', 135),
    pattern: 'grid',
    patternColor: '#525252',
    moduleStyle: 'classy',
    eyeFrame: 'square',
    eyeBall: 'square',
    textColor: '#FAFAFA',
    accent: '#A3A3A3',
    frame: 'ticket',
    font: 'mono',
    caption: 'Scan to connect',
  }),
];

export const DEFAULT_QR_DESIGN: QrDesign = QR_TEMPLATES.find((x) => x.id === 'boardroom')!.design;

export function qrTemplate(id: string): QrTemplate | undefined {
  return QR_TEMPLATES.find((x) => x.id === id);
}

// ─── Scannability ─────────────────────────────────────────────────────────────

function lum(h: string): number {
  const ch = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const [r, g, b] = ch.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two #RRGGBB colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** Below this the design can't be used; between this and GOOD, it's allowed with a warning. */
export const QR_MIN_CONTRAST = 3.2;
export const QR_GOOD_CONTRAST = 4.5;

export interface ScanCheckIssue {
  level: 'error' | 'warning';
  /** Which control to fix. */
  field: 'code' | 'eyeColor' | 'tile' | 'caption';
  message: string;
}
export interface ScanCheck {
  /** false = downloading and sharing stay off until it's fixed. */
  ok: boolean;
  /** 0-100, shown as a meter. */
  score: number;
  issues: ScanCheckIssue[];
}

/**
 * The design rules every scanner needs: dark code on a light tile with enough contrast,
 * eyes as dark as the code. (The quiet zone and error correction level H are fixed by the
 * renderer, and the centre picture is sized well inside what level H can lose.) Apps also
 * decode the rendered picture before allowing a download or share.
 */
export function checkScannability(d: QrDesign): ScanCheck {
  const issues: ScanCheckIssue[] = [];
  const tileL = lum(d.tile);
  let worst = 21;
  const darks: [string, ScanCheckIssue['field']][] = [
    [d.code.colors[0], 'code'],
    [d.code.colors[1], 'code'],
  ];
  if (d.eyeColor) darks.push([d.eyeColor, 'eyeColor']);
  for (const [c, field] of darks) {
    const ratio = contrastRatio(c, d.tile);
    worst = Math.min(worst, lum(c) < tileL ? ratio : 1);
    if (lum(c) >= tileL)
      issues.push({
        level: 'error',
        field,
        message:
          'The code must be darker than its background. Light codes on dark backgrounds fail on many phones.',
      });
    else if (ratio < QR_MIN_CONTRAST)
      issues.push({
        level: 'error',
        field,
        message: `Not enough contrast between the code and its background (${ratio.toFixed(1)}:1, needs ${QR_MIN_CONTRAST}:1). Use a darker code colour or a lighter background.`,
      });
    else if (ratio < QR_GOOD_CONTRAST)
      issues.push({
        level: 'warning',
        field,
        message: `Contrast is ${ratio.toFixed(1)}:1. It scans, but older phones and dim rooms do better with ${QR_GOOD_CONTRAST}:1 or more.`,
      });
  }
  if (d.caption.length > 24 && d.frame !== 'none')
    issues.push({
      level: 'warning',
      field: 'caption',
      message: 'Long captions get small. Keep it under 24 characters.',
    });
  // Dedupe (both gradient stops can repeat a message).
  const seen = new Set<string>();
  const unique = issues.filter((i) => {
    const k = `${i.field}:${i.message}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const ok = !unique.some((i) => i.level === 'error');
  const score = Math.max(
    0,
    Math.min(100, Math.round(((worst - 1) / (QR_GOOD_CONTRAST + 3 - 1)) * 100)),
  );
  return { ok, score: ok ? Math.max(score, 40) : Math.min(score, 35), issues: unique };
}

// ─── Rendering ────────────────────────────────────────────────────────────────

export interface QrMatrix {
  size: number;
  /** true = dark module. Without the quiet zone. */
  data: boolean[][];
  version: number;
}

/** Always error correction level H (30% may be lost), so a centre picture is safe. */
export function qrMatrix(text: string): QrMatrix {
  const r = encode(text, { ecc: 'H', border: 0 });
  return { size: r.size, data: r.data, version: r.version };
}

export interface QrCardInput {
  url: string;
  design: QrDesign;
  name: string;
  /** Centre picture (data URL or https URL) when `center` is 'photo'. */
  photo?: string | null;
  initials?: string;
}

export interface QrCardSvg {
  svg: string;
  width: number;
  height: number;
  /** The code area (including quiet zone) in SVG units, for cropping or a scan check. */
  qr: { x: number; y: number; size: number };
}

const FONT_STACKS: Record<QrFont, string> = {
  sans: "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  serif: "Georgia, 'Times New Roman', 'Noto Serif', serif",
  mono: "'SF Mono', Menlo, Consolas, 'Roboto Mono', monospace",
  rounded: "'Arial Rounded MT Bold', 'Varela Round', 'Segoe UI', Roboto, sans-serif",
};

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const n = (v: number) => (Math.round(v * 100) / 100).toString();

function gradientDef(id: string, f: QrFill, x: number, y: number, w: number, h: number): string {
  if (f.type === 'solid') return '';
  if (f.type === 'radial')
    return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(x + w / 2)}" cy="${n(y + h / 2)}" r="${n(Math.max(w, h) * 0.7)}"><stop offset="0" stop-color="${f.colors[0]}"/><stop offset="1" stop-color="${f.colors[1]}"/></radialGradient>`;
  const a = (f.angle * Math.PI) / 180;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const dx = (Math.cos(a) * w) / 2;
  const dy = (Math.sin(a) * h) / 2;
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(cx - dx)}" y1="${n(cy - dy)}" x2="${n(cx + dx)}" y2="${n(cy + dy)}"><stop offset="0" stop-color="${f.colors[0]}"/><stop offset="1" stop-color="${f.colors[1]}"/></linearGradient>`;
}
const paint = (id: string, f: QrFill) => (f.type === 'solid' ? f.colors[0] : `url(#${id})`);

/** Rounded rectangle path with per-corner radii (tl, tr, br, bl). */
function rrect(x: number, y: number, w: number, h: number, r: [number, number, number, number]) {
  const [tl, tr, br, bl] = r;
  return (
    `M${n(x + tl)} ${n(y)}H${n(x + w - tr)}` +
    (tr ? `A${n(tr)} ${n(tr)} 0 0 1 ${n(x + w)} ${n(y + tr)}` : '') +
    `V${n(y + h - br)}` +
    (br ? `A${n(br)} ${n(br)} 0 0 1 ${n(x + w - br)} ${n(y + h)}` : '') +
    `H${n(x + bl)}` +
    (bl ? `A${n(bl)} ${n(bl)} 0 0 1 ${n(x)} ${n(y + h - bl)}` : '') +
    `V${n(y + tl)}` +
    (tl ? `A${n(tl)} ${n(tl)} 0 0 1 ${n(x + tl)} ${n(y)}` : '') +
    'Z'
  );
}

function isEye(r: number, c: number, size: number) {
  return (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);
}

function modulesPath(
  m: QrMatrix,
  style: QrModuleStyle,
  ox: number,
  oy: number,
  u: number,
  skip: (r: number, c: number) => boolean,
): string {
  const on = (r: number, c: number) =>
    r >= 0 && c >= 0 && r < m.size && c < m.size && m.data[r]![c]! && !skip(r, c);
  let d = '';
  for (let r = 0; r < m.size; r++)
    for (let c = 0; c < m.size; c++) {
      if (!on(r, c)) continue;
      const x = ox + c * u;
      const y = oy + r * u;
      const up = on(r - 1, c);
      const down = on(r + 1, c);
      const left = on(r, c - 1);
      const right = on(r, c + 1);
      switch (style) {
        case 'square':
          d += `M${n(x)} ${n(y)}h${n(u)}v${n(u)}h${n(-u)}Z`;
          break;
        case 'dots': {
          const rr = u * 0.46;
          d += `M${n(x + u / 2 - rr)} ${n(y + u / 2)}a${n(rr)} ${n(rr)} 0 1 0 ${n(rr * 2)} 0a${n(rr)} ${n(rr)} 0 1 0 ${n(-rr * 2)} 0Z`;
          break;
        }
        case 'diamond': {
          const h = u * 0.62;
          const cx = x + u / 2;
          const cy = y + u / 2;
          d += `M${n(cx)} ${n(cy - h)}L${n(cx + h)} ${n(cy)}L${n(cx)} ${n(cy + h)}L${n(cx - h)} ${n(cy)}Z`;
          break;
        }
        case 'rounded': {
          const k = u / 2;
          d += rrect(x, y, u, u, [
            !up && !left ? k : 0,
            !up && !right ? k : 0,
            !down && !right ? k : 0,
            !down && !left ? k : 0,
          ]);
          break;
        }
        case 'classy': {
          const k = u * 0.55;
          d += rrect(x, y, u, u, [!up && !left ? k : 0, 0, !down && !right ? k : 0, 0]);
          break;
        }
        case 'bars': {
          const k = u * 0.42;
          const inset = u * 0.08;
          d += rrect(x + inset, y, u - inset * 2, u, [
            !up ? k : 0,
            !up ? k : 0,
            !down ? k : 0,
            !down ? k : 0,
          ]);
          break;
        }
      }
    }
  return d;
}

function eyePaths(
  frame: QrEyeFrame,
  ball: QrEyeBall,
  x: number,
  y: number,
  u: number,
  corner: 'tl' | 'tr' | 'bl',
): string {
  const s = 7 * u;
  // Leaf points away from the code's centre.
  const leaf = (k: number): [number, number, number, number] =>
    corner === 'tl' ? [k, 0, k, 0] : corner === 'tr' ? [0, k, 0, k] : [0, k, 0, k];
  const outerR = (k: number): [number, number, number, number] =>
    frame === 'square'
      ? [0, 0, 0, 0]
      : frame === 'rounded'
        ? [k * 0.35, k * 0.35, k * 0.35, k * 0.35]
        : frame === 'circle'
          ? [k, k, k, k]
          : leaf(k * 0.8);
  const o = outerR(s / 2);
  const i = outerR((s - 2 * u) / 2);
  // Even-odd ring: outer minus inner.
  let d =
    rrect(x, y, s, s, o) +
    rrect(x + u, y + u, s - 2 * u, s - 2 * u, i.map((v) => Math.max(0, v)) as typeof i);
  const b = 3 * u;
  const bx = x + 2 * u;
  const by = y + 2 * u;
  const k = b / 2;
  const r: [number, number, number, number] =
    ball === 'square'
      ? [0, 0, 0, 0]
      : ball === 'rounded'
        ? [k * 0.4, k * 0.4, k * 0.4, k * 0.4]
        : ball === 'circle'
          ? [k, k, k, k]
          : leaf(k * 0.9);
  d += rrect(bx, by, b, b, r);
  return d;
}

function patternDef(id: string, p: QrPattern, color: string): string {
  const o = 'opacity="0.18"';
  switch (p) {
    case 'none':
      return '';
    case 'dots':
      return `<pattern id="${id}" width="36" height="36" patternUnits="userSpaceOnUse"><circle cx="18" cy="18" r="4" fill="${color}" ${o}/></pattern>`;
    case 'grid':
      return `<pattern id="${id}" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="${color}" stroke-width="2" ${o}/></pattern>`;
    case 'diagonal':
      return `<pattern id="${id}" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M-7 7L7 -7M0 28L28 0M21 35L35 21" stroke="${color}" stroke-width="5" ${o}/></pattern>`;
    case 'waves':
      return `<pattern id="${id}" width="120" height="40" patternUnits="userSpaceOnUse"><path d="M0 20C20 0 40 0 60 20S100 40 120 20" fill="none" stroke="${color}" stroke-width="4" ${o}/></pattern>`;
    case 'confetti':
      return `<pattern id="${id}" width="140" height="140" patternUnits="userSpaceOnUse"><g fill="${color}" opacity="0.28"><circle cx="20" cy="24" r="6"/><rect x="88" y="16" width="16" height="7" rx="3.5" transform="rotate(30 96 20)"/><circle cx="112" cy="96" r="4"/><rect x="36" y="92" width="18" height="7" rx="3.5" transform="rotate(-25 45 96)"/><path d="M70 60l6 10h-12z"/><circle cx="130" cy="50" r="3"/><circle cx="58" cy="132" r="3.5"/></g></pattern>`;
  }
}

/**
 * The whole card as an SVG string: frame, background, the code with its quiet zone, centre
 * picture, name and caption. 1000 units wide. Text uses system fonts so a picture made from it
 * looks the same on every device.
 */
export function renderQrCard(input: QrCardInput, matrix?: QrMatrix): QrCardSvg {
  const d = input.design;
  const m = matrix ?? qrMatrix(input.url);
  const W = 1000;
  const quiet = 4;
  const font = FONT_STACKS[d.font];
  const name = input.name.trim();
  const caption = d.caption.trim();
  const showName = d.showName && !!name;

  // Layout per frame: where the tile goes and how tall the card is.
  let H: number;
  let tileSize: number;
  let tileX: number;
  let tileY: number;
  let radius = 56;
  const pad = 70;
  switch (d.frame) {
    case 'none':
      tileSize = 880;
      tileX = 60;
      tileY = 60;
      H = 1000;
      radius = 48;
      break;
    case 'badge':
      tileSize = 760;
      tileX = (W - tileSize) / 2;
      tileY = 250;
      H = tileY + tileSize + (caption ? 170 : 80);
      break;
    case 'polaroid':
      tileSize = 820;
      tileX = (W - tileSize) / 2;
      tileY = 90;
      H = tileY + tileSize + (showName || caption ? 260 : 90);
      radius = 18;
      break;
    case 'ticket':
      tileSize = 740;
      tileX = (W - tileSize) / 2;
      tileY = showName ? 170 : 110;
      H = tileY + tileSize + 230;
      break;
    case 'bubble':
    case 'card':
    default:
      tileSize = 780;
      tileX = (W - tileSize) / 2;
      tileY = showName ? 170 : pad + 20;
      H = tileY + tileSize + (caption ? 200 : 90);
      break;
  }

  const u = tileSize / (m.size + quiet * 2);
  const qx = tileX + quiet * u;
  const qy = tileY + quiet * u;

  // Centre picture: about 22% of the code, rounded to whole modules, odd so it stays centred.
  let cMods = 0;
  if (d.center !== 'none') {
    cMods = Math.floor(m.size * 0.22);
    if (cMods % 2 === 0) cMods -= 1;
    cMods = Math.max(5, cMods);
  }
  const c0 = (m.size - cMods) / 2;
  const inCenter = (r: number, c: number) =>
    cMods > 0 && r >= c0 - 0.5 && r < c0 + cMods - 0.5 && c >= c0 - 0.5 && c < c0 + cMods - 0.5;
  const skip = (r: number, c: number) => isEye(r, c, m.size) || inCenter(r, c);

  // Ids unique to this design, so several cards on one page don't share gradients.
  let hsh = 5381;
  for (const ch of JSON.stringify(d) + input.url + name + (input.photo?.length ?? 0))
    hsh = ((hsh * 33) ^ ch.charCodeAt(0)) >>> 0;
  const P = `sc${hsh.toString(36)}`;
  const defs: string[] = [];
  const codeArea = m.size * u;
  defs.push(gradientDef(`${P}-code`, d.code, qx, qy, codeArea, codeArea));
  defs.push(gradientDef(`${P}-canvas`, d.canvas, 0, 0, W, H));
  defs.push(patternDef(`${P}-pat`, d.pattern, d.patternColor));

  const body: string[] = [];
  // Card background
  const cardR = d.frame === 'none' ? 64 : 72;
  body.push(
    `<rect width="${W}" height="${n(H)}" rx="${cardR}" fill="${paint(`${P}-canvas`, d.canvas)}"/>`,
  );
  if (d.pattern !== 'none')
    body.push(`<rect width="${W}" height="${n(H)}" rx="${cardR}" fill="url(#${P}-pat)"/>`);
  // Ticket notches and perforation
  if (d.frame === 'ticket') {
    const ny = tileY + tileSize + 70;
    body.push(
      `<path d="M0 ${n(ny)}m-40 0a40 40 0 1 0 80 0a40 40 0 1 0 -80 0M${W} ${n(ny)}m-40 0a40 40 0 1 0 80 0a40 40 0 1 0 -80 0" fill="#000" opacity="0.28"/>`,
      `<line x1="70" y1="${n(ny)}" x2="${W - 70}" y2="${n(ny)}" stroke="${d.textColor}" stroke-width="5" stroke-dasharray="18 16" opacity="0.5"/>`,
    );
  }
  // Badge header band
  if (d.frame === 'badge') {
    body.push(
      `<path d="${rrect(0, 0, W, 210, [cardR, cardR, 0, 0])}" fill="${d.accent}" opacity="0.9"/>`,
      `<rect x="${W / 2 - 70}" y="34" width="140" height="22" rx="11" fill="#000" opacity="0.25"/>`,
    );
  }
  // Tile (with a soft shadow)
  body.push(
    `<rect x="${n(tileX)}" y="${n(tileY + 10)}" width="${n(tileSize)}" height="${n(tileSize)}" rx="${radius}" fill="#000" opacity="0.18"/>`,
    `<rect x="${n(tileX)}" y="${n(tileY)}" width="${n(tileSize)}" height="${n(tileSize)}" rx="${radius}" fill="${d.tile}"/>`,
  );
  // Modules
  const codePaint = paint(`${P}-code`, d.code);
  body.push(`<path d="${modulesPath(m, d.moduleStyle, qx, qy, u, skip)}" fill="${codePaint}"/>`);
  // Eyes
  const eyePaint = d.eyeColor ?? codePaint;
  const eyes =
    eyePaths(d.eyeFrame, d.eyeBall, qx, qy, u, 'tl') +
    eyePaths(d.eyeFrame, d.eyeBall, qx + (m.size - 7) * u, qy, u, 'tr') +
    eyePaths(d.eyeFrame, d.eyeBall, qx, qy + (m.size - 7) * u, u, 'bl');
  body.push(`<path d="${eyes}" fill="${eyePaint}" fill-rule="evenodd"/>`);
  // Centre
  if (cMods > 0) {
    const cs = cMods * u;
    const cx = qx + c0 * u;
    const cy = qy + c0 * u;
    const plate = u * 0.6;
    body.push(
      `<rect x="${n(cx - plate)}" y="${n(cy - plate)}" width="${n(cs + plate * 2)}" height="${n(cs + plate * 2)}" rx="${n((cs + plate * 2) * 0.28)}" fill="${d.tile}"/>`,
    );
    const inner = cs - u * 0.2;
    const ix = cx + u * 0.1;
    const iy = cy + u * 0.1;
    if (d.center === 'photo' && input.photo) {
      defs.push(
        `<clipPath id="${P}-clip"><rect x="${n(ix)}" y="${n(iy)}" width="${n(inner)}" height="${n(inner)}" rx="${n(inner / 2)}"/></clipPath>`,
      );
      body.push(
        `<image href="${esc(input.photo)}" x="${n(ix)}" y="${n(iy)}" width="${n(inner)}" height="${n(inner)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${P}-clip)"/>`,
      );
    } else if (d.center === 'logo') {
      // SampConnect mark: gradient tile with a white "S" ribbon.
      defs.push(
        `<linearGradient id="${P}-logo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5B8CFF"/><stop offset="1" stop-color="#8B5CF6"/></linearGradient>`,
      );
      body.push(
        `<rect x="${n(ix)}" y="${n(iy)}" width="${n(inner)}" height="${n(inner)}" rx="${n(inner * 0.26)}" fill="url(#${P}-logo)"/>`,
        `<text x="${n(ix + inner / 2)}" y="${n(iy + inner * 0.73)}" text-anchor="middle" font-family="${esc(FONT_STACKS.sans)}" font-weight="800" font-size="${n(inner * 0.66)}" fill="#FFFFFF">S</text>`,
      );
    } else {
      const initials = (input.initials ?? initialsOf(name)).slice(0, 2) || 'SC';
      body.push(
        `<circle cx="${n(ix + inner / 2)}" cy="${n(iy + inner / 2)}" r="${n(inner / 2)}" fill="${d.code.colors[0]}"/>`,
        `<text x="${n(ix + inner / 2)}" y="${n(iy + inner / 2 + inner * 0.15)}" text-anchor="middle" font-family="${esc(font)}" font-weight="700" font-size="${n(inner * 0.42)}" fill="${d.tile}">${esc(initials)}</text>`,
      );
    }
  }
  // Name
  const fitSize = (text: string, max: number, width: number, k = 0.56) =>
    Math.max(28, Math.min(max, width / Math.max(1, text.length * k)));
  if (showName && d.frame !== 'none') {
    const nameY =
      d.frame === 'badge' ? 140 : d.frame === 'polaroid' ? tileY + tileSize + 120 : tileY - 50;
    const size = fitSize(name, 64, 820);
    body.push(
      `<text x="${W / 2}" y="${n(nameY)}" text-anchor="middle" font-family="${esc(font)}" font-weight="700" font-size="${n(size)}" fill="${d.frame === 'badge' ? '#FFFFFF' : d.textColor}">${esc(name)}</text>`,
    );
  }
  // Caption
  if (caption && d.frame !== 'none') {
    const size = fitSize(caption, 52, 700, 0.6);
    let cy: number;
    if (d.frame === 'polaroid') cy = tileY + tileSize + (showName ? 200 : 140);
    else if (d.frame === 'ticket') cy = tileY + tileSize + 160;
    else cy = tileY + tileSize + 110;
    if (d.frame === 'polaroid') {
      body.push(
        `<text x="${W / 2}" y="${n(cy)}" text-anchor="middle" font-family="${esc(font)}" font-style="italic" font-size="${n(size)}" fill="${d.textColor}" opacity="0.85">${esc(caption)}</text>`,
      );
    } else {
      const pw = Math.min(840, caption.length * size * 0.62 + 120);
      const ph = size + 46;
      const px = (W - pw) / 2;
      const py = cy - ph / 2 - size * 0.18;
      const pillText = lum(d.accent) > 0.45 ? '#0B1220' : '#FFFFFF';
      if (d.frame === 'bubble')
        body.push(
          `<path d="M${n(W / 2 - 26)} ${n(py + 2)}L${W / 2} ${n(py - 30)}L${n(W / 2 + 26)} ${n(py + 2)}Z" fill="${d.accent}"/>`,
        );
      body.push(
        `<rect x="${n(px)}" y="${n(py)}" width="${n(pw)}" height="${n(ph)}" rx="${n(ph / 2)}" fill="${d.accent}"/>`,
        `<text x="${W / 2}" y="${n(cy + size * 0.18)}" text-anchor="middle" font-family="${esc(font)}" font-weight="700" font-size="${n(size)}" fill="${pillText}">${esc(caption)}</text>`,
      );
    }
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${n(H)}" width="${W}" height="${n(H)}">` +
    `<defs>${defs.join('')}</defs>${body.join('')}</svg>`;
  return { svg, width: W, height: H, qr: { x: tileX, y: tileY, size: tileSize } };
}

/**
 * The same SVG cut down to the code tile (quiet zone included): what the apps decode to check a
 * design, the way a phone camera frames the code.
 */
export function cropToCode(card: QrCardSvg): string {
  const { x, y, size } = card.qr;
  return card.svg.replace(
    /viewBox="[^"]+" width="[^"]+" height="[^"]+"/,
    `viewBox="${n(x)} ${n(y)} ${n(size)} ${n(size)}" width="${n(size)}" height="${n(size)}"`,
  );
}

/** Sizes (pixels across the tile) a design must decode at before it can be shared. */
export const QR_CHECK_SIZES = [320, 420] as const;

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    (parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')
  ).toUpperCase();
}

// ─── PDF ──────────────────────────────────────────────────────────────────────

/**
 * A one-page PDF holding a JPEG, centred on an A6-ish page sized to the picture (no library
 * needed on web or phone). `jpeg` is the JPEG file's bytes; `w`/`h` its pixel size.
 */
export function jpegToPdf(
  jpeg: Uint8Array,
  w: number,
  h: number,
  title = 'SampConnect QR',
): Uint8Array {
  const pageW = 420; // points (~148 mm)
  const margin = 28;
  const drawW = pageW - margin * 2;
  const drawH = (drawW * h) / w;
  const pageH = Math.round(drawH + margin * 2);
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (b: Uint8Array | string) => {
    const bytes = typeof b === 'string' ? enc.encode(b) : b;
    chunks.push(bytes);
    len += bytes.length;
  };
  const obj = (id: number, body: string | (() => void)) => {
    offsets[id] = len;
    push(`${id} 0 obj\n`);
    if (typeof body === 'string') push(body);
    else body();
    push('\nendobj\n');
  };
  const pdfText = title.replace(/[()\\]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '');
  const content = `q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${margin} ${margin} cm /Im0 Do Q`;
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
  );
  obj(4, () => {
    push(
      `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    );
    push(jpeg);
    push('\nendstream');
  });
  obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  obj(6, `<< /Title (${pdfText}) /Producer (SampConnect) >>`);
  const xref = len;
  let x = `xref\n0 7\n0000000000 65535 f \n`;
  for (let i = 1; i <= 6; i++) x += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  push(x);
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(len);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

// ─── Card, settings and API shapes ────────────────────────────────────────────

/** Parts of your card you choose to show to people who scan it. */
export const CARD_FIELDS = [
  'photo',
  'cover',
  'headline',
  'organization',
  'bio',
  'location',
  'email',
  'phone',
  'socials',
  'connectId',
] as const;
export type CardField = (typeof CARD_FIELDS)[number];
export const CARD_FIELD_LABELS: Record<CardField, string> = {
  photo: 'Profile photo',
  cover: 'Cover photo',
  headline: 'Headline / designation',
  organization: 'Company or organization',
  bio: 'Short bio',
  location: 'Location',
  email: 'Email',
  phone: 'Phone',
  socials: 'Website and social links',
  connectId: 'Connect ID',
};
export type CardShow = Record<CardField, boolean>;
export const DEFAULT_CARD_SHOW: CardShow = {
  photo: true,
  cover: true,
  headline: true,
  organization: true,
  bio: true,
  location: true,
  email: false,
  phone: false,
  socials: true,
  connectId: true,
};

/** everyone = anyone with the link; signed_in = only people signed in to SampConnect. */
export const CARD_ACCESS = ['everyone', 'signed_in'] as const;
export type CardAccess = (typeof CARD_ACCESS)[number];

export const SHARE_CHANNELS = [
  'native',
  'whatsapp',
  'sms',
  'email',
  'instagram',
  'facebook',
  'linkedin',
  'x',
  'telegram',
  'copy_link',
  'copy_image',
  'download',
] as const;
export type ShareChannel = (typeof SHARE_CHANNELS)[number];
export const SHARE_CHANNEL_LABELS: Record<ShareChannel, string> = {
  native: 'More apps',
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  email: 'Email',
  instagram: 'Instagram',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  x: 'X',
  telegram: 'Telegram',
  copy_link: 'Copy link',
  copy_image: 'Copy QR image',
  download: 'Download',
};

export interface CardSettings {
  /** Off = the QR code and link show "This code is turned off". */
  active: boolean;
  access: CardAccess;
  show: CardShow;
  /** Count visits (no names, no IP addresses). */
  insights: boolean;
  /** Also keep device type and country/region (from the browser's language when not known). */
  insightDetails: boolean;
  /** The message that goes with a share. */
  message: string;
  design: QrDesign;
}

export const DEFAULT_SHARE_MESSAGE =
  "Hi! Here's my SampConnect profile. Scan the code or open the link to connect:";

export const UpdateCardSettingsSchema = z
  .object({
    active: z.boolean().optional(),
    access: z.enum(CARD_ACCESS).optional(),
    show: z
      .object(
        Object.fromEntries(CARD_FIELDS.map((f) => [f, z.boolean()])) as Record<
          CardField,
          z.ZodBoolean
        >,
      )
      .partial()
      .optional(),
    insights: z.boolean().optional(),
    insightDetails: z.boolean().optional(),
    message: z.string().trim().max(300).optional(),
    design: QrDesignSchema.optional(),
  })
  .strict();
export type UpdateCardSettings = z.input<typeof UpdateCardSettingsSchema>;

/** What anyone who opens the link or scans the code sees. Only what the owner shows. */
export interface PublicCard {
  code: string;
  /** Link for sharing (no `?s=q`). */
  url: string;
  kind: 'work' | 'personal';
  displayName: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  /** How to frame the cover (see profile-cover.ts); null with no cover. */
  bannerFraming?: import('./profile-cover.js').CoverInfo | null;
  headline: string | null;
  title: string | null;
  organizationName: string | null;
  bio: string | null;
  location: string | null;
  email: string | null;
  phone: string | null;
  socials: SocialAccount[];
  mood: { emoji: string; text: string | null } | null;
  /** Connect ID (SampConnect Network handle), when shown. */
  handle: string | null;
  /** Their SampConnect Network identity: Connect/Follow go here. null = not on the Network. */
  networkUserId: string | null;
  design: QrDesign;
  /** Signed-in viewers only. */
  viewer?: {
    isSelf: boolean;
    /** Same organization (work cards): Message opens a chat. */
    sameWorkspaceUserId: string | null;
    /** Already connected on SampConnect Network. */
    connected: boolean;
    saved: boolean;
  };
}

/** The reason a card can't be shown. */
export type CardUnavailable = 'not_found' | 'inactive' | 'sign_in' | 'hidden';

export interface MyCard {
  code: string;
  url: string;
  /** Encoded in the QR (marks visits that came from a scan). */
  qrUrl: string;
  settings: CardSettings;
  /** How your card looks to everyone (what `show` and your profile privacy allow). */
  preview: PublicCard;
  /** Your photo as a data URL for the centre of the code (null without a photo). */
  photoDataUrl: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

/** Someone's card you scanned or opened in the app. Synced across your devices. */
export interface ScannedCard {
  code: string;
  displayName: string;
  headline: string | null;
  organizationName: string | null;
  avatarUrl: string | null;
  saved: boolean;
  scannedAt: string;
  count: number;
}

export const SaveScannedSchema = z.object({ saved: z.boolean() }).strict();

export const ShareEventSchema = z.object({ channel: z.enum(SHARE_CHANNELS) }).strict();

export const INSIGHT_RANGES = ['7d', '30d', '90d', '12m'] as const;
export type InsightRange = (typeof INSIGHT_RANGES)[number];

export type VisitSource = 'qr' | 'link' | 'app';
export type DeviceKind = 'mobile' | 'tablet' | 'desktop';

export interface CardInsightTotals {
  /** Visits that came from scanning the code (camera or in-app scanner). */
  scans: number;
  /** Visits from the shared link. */
  linkVisits: number;
  visits: number;
  uniqueVisitors: number;
  shares: number;
  contactsSaved: number;
}

export interface CardInsights {
  range: InsightRange;
  tracking: { insights: boolean; details: boolean };
  totals: CardInsightTotals;
  previous: CardInsightTotals;
  /** Per day (range 7d/30d/90d) or per month (12m). `date` is YYYY-MM-DD or YYYY-MM. */
  series: { date: string; scans: number; link: number }[];
  months: { month: string; visits: number }[];
  shares: { channel: ShareChannel; count: number }[];
  devices: { device: DeviceKind; count: number }[];
  os: { os: string; count: number }[];
  regions: { region: string; count: number }[];
  recent: {
    at: string;
    kind: 'visit' | 'share' | 'contact';
    source: VisitSource | null;
    channel: ShareChannel | null;
    device: DeviceKind | null;
    os: string | null;
    region: string | null;
  }[];
}

// ─── Sharing ──────────────────────────────────────────────────────────────────

/**
 * Where each share button goes. Channels that can carry a picture (native share sheet,
 * Instagram, copy image, download) are handled by the app; these are the link fallbacks.
 */
export function shareLinks(url: string, message: string, name: string) {
  const text = `${message.trim()} ${url}`.trim();
  const e = encodeURIComponent;
  return {
    whatsapp: `https://wa.me/?text=${e(text)}`,
    whatsappApp: `whatsapp://send?text=${e(text)}`,
    sms: `sms:?&body=${e(text)}`,
    email: `mailto:?subject=${e(`${name} on SampConnect`)}&body=${e(`${message.trim()}\n\n${url}`)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}`,
    x: `https://x.com/intent/post?text=${e(message.trim())}&url=${e(url)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${e(url)}`,
    telegram: `https://t.me/share/url?url=${e(url)}&text=${e(message.trim())}`,
    instagram: 'https://www.instagram.com/',
    instagramApp: 'instagram://camera',
    instagramStories: 'instagram-stories://share',
  };
}

/** File name for downloads: "Ava-Patel-SampConnect-QR.png". */
export function qrFileName(name: string, ext: 'png' | 'jpg' | 'pdf' | 'svg' | 'vcf') {
  const base =
    name
      .trim()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'My';
  return ext === 'vcf' ? `${base}.vcf` : `${base}-SampConnect-QR.${ext}`;
}

// ─── vCard ────────────────────────────────────────────────────────────────────

const vEsc = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/([,;])/g, '\\$1');
/** Fold lines at 75 octets as RFC 6350 asks (approximated by characters). */
const fold = (line: string) => {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  for (let i = 0; i < line.length; i += i === 0 ? 75 : 74)
    parts.push(line.slice(i, i + (i === 0 ? 75 : 74)));
  return parts.join('\r\n ');
};

/** A vCard 3.0 (the version iPhone, Android and Outlook all import) for a public card. */
export function buildVCard(
  c: Pick<
    PublicCard,
    | 'displayName'
    | 'headline'
    | 'title'
    | 'organizationName'
    | 'email'
    | 'phone'
    | 'location'
    | 'bio'
    | 'socials'
    | 'url'
  >,
  photo?: { base64: string; type: 'JPEG' | 'PNG' } | null,
  socialUrl: (s: SocialAccount) => string | null = () => null,
): string {
  const parts = c.displayName.trim().split(/\s+/);
  const last = parts.length > 1 ? parts.pop()! : '';
  const first = parts.join(' ');
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${vEsc(last)};${vEsc(first)};;;`,
    `FN:${vEsc(c.displayName)}`,
  ];
  if (c.organizationName) lines.push(`ORG:${vEsc(c.organizationName)}`);
  if (c.title || c.headline) lines.push(`TITLE:${vEsc((c.title || c.headline)!)}`);
  if (c.email) lines.push(`EMAIL;TYPE=INTERNET:${vEsc(c.email)}`);
  if (c.phone) lines.push(`TEL;TYPE=CELL:${vEsc(c.phone)}`);
  if (c.location) lines.push(`ADR;TYPE=WORK:;;;${vEsc(c.location)};;;`);
  lines.push(`URL;TYPE=SampConnect:${c.url}`);
  for (const s of c.socials) {
    const link = socialUrl(s);
    if (link) lines.push(`URL;TYPE=${s.network}:${link}`);
  }
  if (c.bio) lines.push(`NOTE:${vEsc(c.bio.slice(0, 500))}`);
  if (photo) lines.push(`PHOTO;ENCODING=b;TYPE=${photo.type}:${photo.base64}`);
  lines.push('END:VCARD');
  return lines.map(fold).join('\r\n') + '\r\n';
}
