import { stripCodeFences } from './chat-display.js';

/**
 * Light text formatting in messages, shared by web and mobile so both show the same thing.
 * `**bold**`, `_italic_` (or `*italic*`), and the two combined (`**_both_**`). Markers only
 * count when they hug text: `2 * 3 * 4` and `snake_case_names` stay as typed.
 */
export interface FormatSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

const MARKERS =
  /\*\*(?=\S)([^\n]+?)(?<=\S)\*\*|(?<![\p{L}\p{N}_])_(?=\S)([^\n_]+?)(?<=\S)_(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}*])\*(?=[^\s*])([^\n*]+?)(?<=[^\s*])\*(?![\p{L}\p{N}*])/gu;

export function parseFormatting(text: string, bold = false, italic = false): FormatSpan[] {
  const out: FormatSpan[] = [];
  const push = (t: string, b: boolean, i: boolean) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last && !!last.bold === b && !!last.italic === i) last.text += t;
    else out.push({ text: t, ...(b ? { bold: true } : {}), ...(i ? { italic: true } : {}) });
  };
  let at = 0;
  for (const m of text.matchAll(new RegExp(MARKERS.source, MARKERS.flags))) {
    const i = m.index ?? 0;
    push(text.slice(at, i), bold, italic);
    const inner = m[1] ?? m[2] ?? m[3] ?? '';
    const isBold = m[1] !== undefined;
    for (const s of parseFormatting(inner, bold || isBold, italic || !isBold))
      push(s.text, !!s.bold, !!s.italic);
    at = i + m[0].length;
  }
  push(text.slice(at), bold, italic);
  return out;
}

/** The text without formatting markers, for previews, notifications and search snippets. */
export function stripFormatting(text: string): string {
  return parseFormatting(stripCodeFences(text))
    .map((s) => s.text)
    .join('');
}

/**
 * Wraps the selection [start, end) in a marker, or removes the marker when the selection is
 * already wrapped. With nothing selected it inserts a pair and puts the caret between them.
 * Returns the new text and selection.
 */
export function toggleFormatting(
  text: string,
  start: number,
  end: number,
  marker: '**' | '_',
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
