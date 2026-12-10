/**
 * Links in messages: one rule for finding them (web and mobile make the same words clickable)
 * and the link preview card the server builds for the first one. docs/messaging.md.
 */
import { z } from 'zod';

/** http(s) links and bare www. addresses, stopping before trailing punctuation. */
const LINK_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+[^\s<>"'`.,;:!?)\]}]/gi;

export interface TextLinkSpan {
  text: string;
  /** Set when this span is a link: the address to open (www. gets https://). */
  href?: string;
}

/** Normalises a link as typed into an address to open, or null when it isn't http(s). */
export function linkHref(raw: string): string | null {
  const v = /^www\./i.test(raw) ? `https://${raw}` : raw;
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Splits text into plain spans and link spans. */
export function splitLinks(text: string): TextLinkSpan[] {
  const out: TextLinkSpan[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK_RE)) {
    const i = m.index ?? 0;
    const href = linkHref(m[0]);
    if (!href) continue;
    if (i > last) out.push({ text: text.slice(last, i) });
    out.push({ text: m[0], href });
    last = i + m[0].length;
  }
  if (last < text.length || !out.length) out.push({ text: text.slice(last) });
  return out;
}

/** The links in a text, in order, without repeats. */
export function findLinks(text: string | null | undefined): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  for (const s of splitLinks(text)) if (s.href) seen.add(s.href);
  return [...seen];
}

/** GET /v1/link-preview?url=… */
export const LinkPreviewQuerySchema = z.object({
  url: z
    .string()
    .trim()
    .max(2048)
    .refine((v) => linkHref(v) !== null, 'Must be an http(s) link'),
});

/** The card shown under a message with a link (WhatsApp/LinkedIn style). */
export interface LinkPreview {
  /** The address the preview is for (after redirects). */
  url: string;
  /** Host name shown on the card, without www. */
  domain: string;
  title: string | null;
  description: string | null;
  /**
   * The page's picture as an API path (`/v1/link-preview/images/<key>`, like avatars): the
   * server fetched it, so the viewer's device never contacts the site. Null when there is none.
   */
  imageUrl: string | null;
  siteName: string | null;
}

/** The host shown on a link card: "example.com". */
export function linkDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
