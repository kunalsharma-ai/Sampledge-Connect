import { z } from 'zod';
import { GreetingOccasionIdSchema } from './greetings.js';
import {
  brandMedia,
  CardBrandSchema,
  CREATIVE_LOGO_PATTERN,
  CREATIVE_MEDIA_PATTERN,
  type CardBrand,
} from './creative-base.js';
import { STUDIO_FONTS, studioFontFile } from './text-studio.js';

/**
 * HTML cards (docs/creative-studio.md → HTML cards). The HTML is always the cleaned kind that
 * `cleanHtml()` in `html-studio.ts` writes: the server cleans it again before storing it, and
 * every device shows it only in a sandboxed frame that runs no scripts and may load nothing
 * but the studio's own pictures and fonts.
 */
export const HTML_CARD_MAX = 60_000;
export const HTML_SHAPES = [
  { id: 'card', name: 'Card', ratio: 4 / 3 },
  { id: 'square', name: 'Square', ratio: 1 },
  { id: 'tall', name: 'Tall', ratio: 16 / 9 },
  { id: 'long', name: 'Long', ratio: 2.4 },
  { id: 'wide', name: 'Wide', ratio: 0.62 },
] as const;
export type HtmlShape = (typeof HTML_SHAPES)[number]['id'];
/** Every HTML card is laid out this wide and then scaled, so it looks the same everywhere. */
export const HTML_CARD_WIDTH = 400;
export const htmlCardHeight = (shape: HtmlShape): number =>
  Math.round(HTML_CARD_WIDTH * (HTML_SHAPES.find((s) => s.id === shape)?.ratio ?? 4 / 3));

export const HtmlCardSchema = z
  .object({
    title: z.string().trim().min(1).max(80),
    occasion: GreetingOccasionIdSchema.optional(),
    html: z.string().trim().min(1, 'The card is empty').max(HTML_CARD_MAX, 'This HTML is too long'),
    shape: z.enum(HTML_SHAPES.map((s) => s.id) as [HtmlShape, ...HtmlShape[]]).default('card'),
    /** Fill `{name}` and `{from}` in the words. */
    to: z.string().trim().max(60).default(''),
    from: z.string().trim().max(80).default(''),
    brand: CardBrandSchema.optional(),
  })
  .strict();
export type HtmlCard = z.infer<typeof HtmlCardSchema>;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const split = (html: string): [css: string, body: string] => {
  const i = html.startsWith('<style>') ? html.indexOf('</style>') + 8 : 0;
  return [html.slice(0, i), html.slice(i)];
};

/** Puts the names in, escaped. A line that would greet nobody ("Dear ,") is left out. */
export function fillHtml(html: string, names: { to?: string; from?: string }): string {
  const [css, body] = split(html);
  let out = body;
  for (const [mark, value] of [
    ['{name}', names.to?.trim()],
    ['{from}', names.from?.trim()],
  ] as const) {
    if (value) out = out.replaceAll(mark, () => esc(value));
    else
      out = out
        .replace(
          new RegExp(
            `<(p|div|td|span|h[1-6])(?: [^<>]*)?>[^<]*\\${mark.slice(0, -1)}\\}[^<]*</\\1>`,
            'g',
          ),
          (m, tag: string) => (tag === 'td' ? '<td></td>' : ''),
        )
        .replaceAll(mark, '');
  }
  return css + out;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
/** The words of a card: what search, notifications, the archive and older apps show. */
export function htmlCardText(c: Pick<HtmlCard, 'html' | 'to' | 'from' | 'title'>): string {
  const words = split(fillHtml(c.html, c))[1]
    .replace(/<(?:br|\/p|\/div|\/td|\/tr|\/li|\/h[1-6]|\/label)\b[^>]*>/g, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (m, d?: string, x?: string, n?: string) => {
      const code = d ? Number(d) : x ? Number.parseInt(x, 16) : 0;
      return n ? (NAMED[n] ?? m) : code && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
  return (words || c.title).slice(0, 2000);
}

/** The uploaded pictures it shows. */
export const htmlCardMedia = (c: Pick<HtmlCard, 'html' | 'brand'>): string[] => [
  ...new Set([
    ...brandMedia(c.brand),
    ...(c.html.match(new RegExp(CREATIVE_MEDIA_PATTERN, 'g')) ?? []),
  ]),
];

/** The company strip, with inline styles only: the same in the frame and in mail apps. */
export function brandStrip(b: CardBrand | undefined, media: (path: string) => string): string {
  if (!b || !(b.name || b.logo || b.sign)) return '';
  const logo = b.logo
    ? `<td style="padding:8px 0 8px 14px;width:1%"><img src="${esc(media(b.logo))}" alt="${esc(b.name)}" height="28" style="display:block;height:28px;width:auto;max-width:120px"></td>`
    : '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border-top:3px solid ${b.color};border-collapse:collapse"><tr>${logo}<td style="padding:8px 14px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:17px;color:#1f2937;text-align:left"><b>${esc(b.name)}</b>${b.sign ? `<br>${esc(b.sign)}` : ''}</td></tr></table>`;
}

export interface HtmlDraw {
  /** Full address of this SampConnect, for its art and fonts, such as `https://chat.example.com`. */
  site: string;
  /** Full address for uploaded pictures. */
  media: (path: string) => string;
  /** Stops all movement, for small pictures in lists. */
  still?: boolean;
}

/** `site` and `media` addresses in place of the short ones the cleaned HTML holds. */
export function htmlAddresses(html: string, d: Pick<HtmlDraw, 'site' | 'media'>): string {
  return html
    .replace(new RegExp(CREATIVE_MEDIA_PATTERN, 'g'), (p) => d.media(p))
    .replace(
      /(["'(])(\/creative\/emoji\/(?:3d|anim)\/[\da-f-]+\.webp)/g,
      (_, q: string, p: string) => q + d.site + p,
    );
}

/** @font-face rules for the studio fonts a card names. */
function faces(html: string, site: string): string {
  return STUDIO_FONTS.filter((f) => html.includes(f.family))
    .flatMap((f) =>
      [...new Set([studioFontFile(f.id, 400, false), studioFontFile(f.id, 700, false)])].map(
        (file) =>
          `@font-face{font-family:"${f.family}";src:url("${site}/fonts/studio/${file}.woff2") format("woff2");font-weight:${Number.parseInt(file.slice(f.id.length + 1), 10)};font-display:swap}`,
      ),
    )
    .join('');
}

/**
 * The page inside the frame. The policy is the second lock: even if something slipped through
 * the cleaning, nothing may run, be sent, or load from anywhere but the studio's own folders.
 */
export function htmlCardDocument(
  c: Pick<HtmlCard, 'html' | 'to' | 'from' | 'brand'>,
  d: HtmlDraw,
): string {
  const where = new URL(d.media('/v1/creative/media/'), d.site).href;
  const logos = new URL(d.media('/v1/branding/logo/'), d.site).href;
  const policy = `default-src 'none';img-src ${d.site}/creative/ ${where}${c.brand?.logo && new RegExp(`^${CREATIVE_LOGO_PATTERN}$`).test(c.brand.logo) ? ` ${logos}` : ''};style-src 'unsafe-inline';font-src ${d.site}/fonts/studio/;form-action 'none';base-uri 'none'`;
  const still = d.still
    ? '*,*::before,*::after{animation-delay:-3s!important;animation-play-state:paused!important;transition:none!important}'
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${esc(policy)}"><meta name="viewport" content="width=${HTML_CARD_WIDTH}"><style>${faces(c.html, d.site)}html,body{margin:0;min-height:100%}body{font-family:Arial,Helvetica,sans-serif;overflow-x:hidden;overflow-wrap:anywhere}*{box-sizing:border-box}img{max-width:100%}@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:1ms!important;animation-iteration-count:1!important}}${still}</style></head><body>${htmlAddresses(fillHtml(c.html, c), d)}${brandStrip(c.brand, d.media)}</body></html>`;
}

/**
 * The same card as a page for email: full picture addresses, no policy tag, and the width mail
 * apps expect. Mail apps leave out movement and studio fonts, so the design must hold without.
 */
export function htmlCardEmail(
  c: HtmlCard,
  d: Pick<HtmlDraw, 'site' | 'media'>,
  /** Put under the card, already safe: a link to open it, who sent it. */
  after = '',
): string {
  const [css, body] = split(htmlAddresses(fillHtml(c.html, c), d));
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>${esc(c.title)}</title>
<style>${faces(c.html, d.site)}body{margin:0;padding:0}img{max-width:100%;border:0}</style>
${css}
</head>
<body>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center">
<div style="max-width:600px;margin:0 auto;text-align:left">${body}${brandStrip(c.brand, d.media)}${after}</div>
</td></tr></table>
</body>
</html>
`;
}
