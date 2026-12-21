import { stripCodeFences } from './chat-display.js';
import { findLinks } from './links.js';

/**
 * Rich text in messages, shared by web and mobile so both show the same thing
 * (docs/messaging.md → Formatting). Messages stay plain text with light markers, so they
 * search, forward, export, archive and preview everywhere without a second format:
 *
 * | Inline                | Marker                 |
 * | --------------------- | ---------------------- |
 * | bold                  | `**bold**`             |
 * | italic                | `_italic_` / `*italic*`|
 * | underline             | `++underline++`        |
 * | strikethrough         | `~~strike~~`           |
 * | highlight             | `==highlight==`        |
 * | inline code           | `` `code` ``           |
 * | link with words       | `[words](https://…)`   |
 *
 * Lines: `- ` / `* ` / `• ` bullets, `1. ` numbered, `> ` quote. Code snippets are ``` fences
 * (chat-display.ts). Markers only count when they hug text: `2 * 3 * 4`, `snake_case_names`,
 * `a == b` and `C++ and C++` stay as typed.
 */
export interface FormatSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  highlight?: boolean;
  code?: boolean;
  /** A `[words](https://…)` link. Only http(s) links are ever made clickable. */
  href?: string;
}

type Style = Omit<FormatSpan, 'text'>;
const STYLE_KEYS = ['bold', 'italic', 'underline', 'strike', 'highlight', 'code', 'href'] as const;

/** A pair marker that must hug text and not touch letters/digits outside (a==b==c stays). */
const pair = (m: string) => {
  const e = m.replace(/[*+]/g, '\\$&');
  const c = m[0]!.replace(/[*+]/g, '\\$&');
  return `(?<![\\p{L}\\p{N}${c}])${e}(?=[^\\s${c}])([^\\n]+?)(?<=[^\\s${c}])${e}(?![\\p{L}\\p{N}${c}])`;
};

// Order matters: code first (nothing inside it is formatted), then links, then the pairs.
const MARKERS = new RegExp(
  [
    '`([^`\\n]+)`', // 1 code
    '\\[([^\\]\\n]+)\\]\\((https?:\\/\\/[^\\s()]+)\\)', // 2 words, 3 url
    '\\*\\*(?=\\S)([^\\n]+?)(?<=\\S)\\*\\*', // 4 bold
    pair('~~'), // 5 strike
    pair('++'), // 6 underline
    pair('=='), // 7 highlight
    '(?<![\\p{L}\\p{N}_])_(?=\\S)([^\\n_]+?)(?<=\\S)_(?![\\p{L}\\p{N}_])', // 8 italic
    '(?<![\\p{L}\\p{N}*])\\*(?=[^\\s*])([^\\n*]+?)(?<=[^\\s*])\\*(?![\\p{L}\\p{N}*])', // 9 italic
  ].join('|'),
  'gu',
);

const sameStyle = (a: Style, b: Style) => STYLE_KEYS.every((k) => a[k] === b[k]);

export function parseFormatting(text: string, style: Style = {}): FormatSpan[] {
  const out: FormatSpan[] = [];
  const push = (t: string, s: Style) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last && sameStyle(last, s)) last.text += t;
    else {
      const span: FormatSpan = { text: t };
      for (const k of STYLE_KEYS) if (s[k]) (span as unknown as Record<string, unknown>)[k] = s[k];
      out.push(span);
    }
  };
  let at = 0;
  for (const m of text.matchAll(new RegExp(MARKERS.source, MARKERS.flags))) {
    const i = m.index ?? 0;
    push(text.slice(at, i), style);
    at = i + m[0].length;
    if (m[1] !== undefined) {
      push(m[1], { ...style, code: true });
      continue;
    }
    let inner: string;
    let next: Style;
    if (m[2] !== undefined) [inner, next] = [m[2], { ...style, href: m[3]! }];
    else if (m[4] !== undefined) [inner, next] = [m[4], { ...style, bold: true }];
    else if (m[5] !== undefined) [inner, next] = [m[5], { ...style, strike: true }];
    else if (m[6] !== undefined) [inner, next] = [m[6], { ...style, underline: true }];
    else if (m[7] !== undefined) [inner, next] = [m[7], { ...style, highlight: true }];
    else [inner, next] = [m[8] ?? m[9] ?? '', { ...style, italic: true }];
    for (const s of parseFormatting(inner, next)) {
      const { text: t, ...rest } = s;
      push(t, rest);
    }
  }
  push(text.slice(at), style);
  return out;
}

/** True when a span carries any formatting (so plain text can skip the rich renderer). */
export function isStyled(s: FormatSpan): boolean {
  return STYLE_KEYS.some((k) => !!s[k]);
}

// ---------------------------------------------------------------------------------------------
// Lines: bullets, numbers and quotes

export type FormatBlock =
  | { kind: 'text'; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'bullets'; items: string[] }
  | { kind: 'numbers'; start: number; items: string[] };

const BULLET = /^[ \t]{0,3}[-*•][ \t]+(.*)$/;
const NUMBER = /^[ \t]{0,3}(\d{1,4})[.)][ \t]+(.*)$/;
const QUOTE = /^[ \t]{0,3}>[ \t]?(.*)$/;

/**
 * Splits text (without code fences) into paragraphs, quotes and lists. Consecutive lines of
 * the same kind group together; everything else stays text with its line breaks.
 */
export function parseBlocks(text: string): FormatBlock[] {
  const out: FormatBlock[] = [];
  for (const line of text.split('\n')) {
    const last = out[out.length - 1];
    let m: RegExpExecArray | null;
    if ((m = BULLET.exec(line)) && !/^\s*\*\S/.test(line)) {
      if (last?.kind === 'bullets') last.items.push(m[1]!);
      else out.push({ kind: 'bullets', items: [m[1]!] });
    } else if ((m = NUMBER.exec(line))) {
      if (last?.kind === 'numbers') last.items.push(m[2]!);
      else out.push({ kind: 'numbers', start: Number(m[1]), items: [m[2]!] });
    } else if ((m = QUOTE.exec(line))) {
      if (last?.kind === 'quote') last.text += '\n' + m[1]!;
      else out.push({ kind: 'quote', text: m[1]! });
    } else if (last?.kind === 'text') last.text += '\n' + line;
    else out.push({ kind: 'text', text: line });
  }
  return out;
}

/** True when the text uses line formatting (lists or quotes). */
export function hasBlockFormatting(text: string): boolean {
  return text.split('\n').some((l) => BULLET.test(l) || NUMBER.test(l) || QUOTE.test(l));
}

/** The text without formatting markers, for previews, notifications and search snippets. */
export function stripFormatting(text: string): string {
  return parseBlocks(stripCodeFences(text))
    .map((b) =>
      b.kind === 'bullets'
        ? b.items.map((i) => `• ${inline(i)}`).join('\n')
        : b.kind === 'numbers'
          ? b.items.map((i, n) => `${b.start + n}. ${inline(i)}`).join('\n')
          : inline(b.text),
    )
    .join('\n');
}
/**
 * The links in a formatted message, in order, without repeats: `[words](https://…)` targets
 * and bare addresses, never the markers around them (so `**[a](url)**` gives `url`).
 */
export function messageLinks(text: string | null | undefined): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (const line of stripCodeFences(text).split('\n'))
    for (const s of parseFormatting(line)) {
      if (s.href) out.push(s.href);
      else out.push(...findLinks(s.text));
    }
  return [...new Set(out)];
}

const inline = (t: string) =>
  parseFormatting(t)
    .map((s) => s.text)
    .join('');

// ---------------------------------------------------------------------------------------------
// Editing helpers for composers (web + phone)

export type FormatMarker = '**' | '_' | '++' | '~~' | '==' | '`';

/**
 * Wraps the selection [start, end) in a marker, or removes the marker when the selection is
 * already wrapped. With nothing selected it inserts a pair and puts the caret between them.
 * Returns the new text and selection.
 */
export function toggleFormatting(
  text: string,
  start: number,
  end: number,
  marker: FormatMarker,
): { text: string; start: number; end: number } {
  const n = marker.length;
  // Keep surrounding spaces outside the markers ("hello " -> "**hello** ").
  while (start < end && /\s/.test(text[start]!)) start++;
  while (end > start && /\s/.test(text[end - 1]!)) end--;
  const before = text.slice(start - n, start);
  const after = text.slice(end, end + n);
  if (start !== end && before === marker && after === marker)
    return {
      text: text.slice(0, start - n) + text.slice(start, end) + text.slice(end + n),
      start: start - n,
      end: end - n,
    };
  return {
    text: text.slice(0, start) + marker + text.slice(start, end) + marker + text.slice(end),
    start: start + n,
    end: end + n,
  };
}

export type LineFormat = 'bullets' | 'numbers' | 'quote';

/**
 * Turns the lines touched by the selection into a bulleted list, numbered list or quote, or
 * back to plain lines when they all already are one.
 */
export function toggleLines(
  text: string,
  start: number,
  end: number,
  kind: LineFormat,
): { text: string; start: number; end: number } {
  const from = text.lastIndexOf('\n', start - 1) + 1;
  const nl = text.indexOf('\n', end > start && text[end - 1] === '\n' ? end - 1 : end);
  const to = nl === -1 ? text.length : nl;
  const lines = text.slice(from, to).split('\n');
  const test = kind === 'bullets' ? BULLET : kind === 'numbers' ? NUMBER : QUOTE;
  const all = lines.every((l) => test.test(l));
  const bare = (l: string) => {
    const b = BULLET.exec(l) ?? QUOTE.exec(l);
    if (b) return b[1]!;
    const n = NUMBER.exec(l);
    return n ? n[2]! : l;
  };
  const next = lines
    .map((l, i) =>
      all
        ? bare(l)
        : kind === 'bullets'
          ? `- ${bare(l)}`
          : kind === 'numbers'
            ? `${i + 1}. ${bare(l)}`
            : `> ${bare(l)}`,
    )
    .join('\n');
  const out = text.slice(0, from) + next + text.slice(to);
  return { text: out, start: from, end: from + next.length };
}

/** Puts a `[words](url)` link at the selection (the selected words become the link's words). */
export function insertLink(
  text: string,
  start: number,
  end: number,
  url: string,
  words?: string,
): { text: string; start: number; end: number } {
  const label = (words ?? text.slice(start, end)).trim() || url;
  const link = `[${label.replace(/[[\]\n]/g, '')}](${url})`;
  const out = text.slice(0, start) + link + text.slice(end);
  return { text: out, start: start + link.length, end: start + link.length };
}

/** A link the composer accepts: http(s), or a bare domain that gets https:// in front. */
export function normalizeLinkUrl(input: string): string | null {
  const v = input.trim();
  if (!v || /\s/.test(v)) return null;
  const url = /^https?:\/\//i.test(v)
    ? v
    : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v)
      ? `https://${v}`
      : null;
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:'
      ? u.href.replace(/[()]/g, encodeURIComponent)
      : null;
  } catch {
    return null;
  }
}

/**
 * Removes every formatting marker in the selection (or the whole text when nothing is
 * selected): words stay, styling and list/quote prefixes go. Code fences are left alone.
 */
export function clearFormatting(
  text: string,
  start: number,
  end: number,
): { text: string; start: number; end: number } {
  if (start === end) [start, end] = [0, text.length];
  const from = text.lastIndexOf('\n', start - 1) + 1;
  const plain = text
    .slice(from, end)
    .split('\n')
    .map((l) => {
      const b = BULLET.exec(l) ?? QUOTE.exec(l);
      const n = NUMBER.exec(l);
      const body = b ? b[1]! : n ? n[2]! : l;
      return parseFormatting(body)
        .map((s) => (s.href && s.text !== s.href ? `${s.text} (${s.href})` : s.text))
        .join('');
    })
    .join('\n');
  return {
    text: text.slice(0, from) + plain + text.slice(end),
    start: from,
    end: from + plain.length,
  };
}
