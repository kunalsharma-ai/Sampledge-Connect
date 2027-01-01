/**
 * Premium Select all (Ctrl+A / ⌘A) and clean copying (docs/select-all.md).
 *
 * - Ctrl+A outside a text field selects only the pane you are working in (an open dialog, the
 *   chat messages, a code block or the current section), never the menus, tabs and top bar.
 * - Buttons, tabs, chips, avatars, icons and other app chrome are not selectable (globals.css →
 *   "Selection"), so they never get a highlight box and never end up on the clipboard.
 * - Copying outside a text field puts tidy plain text on the clipboard: hidden helper text,
 *   decorative parts and non-selectable chrome are left out and empty lines are squeezed.
 */

import { MESSAGES, copyProtected, inMessages, mayCopy } from './copy-protection';

/** Where Ctrl+A stops, nearest first. `data-select-scope` marks app panes such as a section. */
export const SCOPE_SELECTOR =
  '[role="dialog"], [role="alertdialog"], [role="log"], [data-messages], pre, [data-select-scope]';

/** Text fields keep the browser's own Select all and copy. */
export function isEditable(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return ![
      'button',
      'submit',
      'reset',
      'checkbox',
      'radio',
      'range',
      'color',
      'file',
      'image',
    ].includes(type);
  }
  return !!el.closest(
    '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
  );
}

/** Ctrl+A on Windows/Linux, ⌘A on Mac; works on non-Latin keyboard layouts too (code KeyA). */
export function isSelectAllKey(
  e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return false;
  return e.key.toLowerCase() === 'a' || e.code === 'KeyA';
}

function visible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return false;
  if (el.closest('[inert], [aria-hidden="true"], .sc-account-hidden')) return false;
  const view = el.ownerDocument.defaultView;
  return !view || view.getComputedStyle(el).visibility !== 'hidden';
}

/**
 * The pane Ctrl+A should select. `anchor` is the last thing the person clicked or focused.
 * An open dialog always wins over the page behind it. With copy protection on, only messages.
 */
export function findSelectScope(anchor: Element | null, doc: Document = document): Element | null {
  const dialogs = Array.from(doc.querySelectorAll('[role="dialog"], [role="alertdialog"]')).filter(
    visible,
  );
  const top = dialogs[dialogs.length - 1] ?? null;
  const near = anchor && anchor.isConnected ? anchor.closest(SCOPE_SELECTOR) : null;
  const reachable = !!near && visible(near) && (!top || top.contains(near));
  if (copyProtected()) return reachable && inMessages(near) ? near : null;
  if (reachable) return near;
  if (top) return top;
  const panes = Array.from(doc.querySelectorAll('[data-select-scope]')).filter(visible);
  if (panes.length) return panes[0]!;
  return Array.from(doc.querySelectorAll('main')).find(visible) ?? null;
}

/** A short name for the pane, for the "selected" pill: "Messages", "Calls"... */
export function scopeLabel(scope: Element): string {
  const own = scope.getAttribute('data-select-label') ?? scope.getAttribute('aria-label');
  if (own) return own;
  const title = scope.querySelector('h1, h2, [role="heading"]');
  return title?.textContent?.trim().slice(0, 40) ?? '';
}

/** Squeeze copied text: trim lines, single spaces, at most one empty line between blocks. */
export function cleanCopiedText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, (m) => (m.includes('\t') ? '\t' : ' ')).trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

const INLINE = new Set([
  'inline',
  'inline-block',
  'inline-flex',
  'inline-grid',
  'contents',
  'ruby',
  'inline-table',
]);

/**
 * The text a person can actually see selected in `range`, as tidy plain text. Leaves out what
 * copy protection keeps on the page, and
 * anything not selectable (user-select: none), hidden (display/visibility, sr-only,
 * aria-hidden) or marked data-no-copy. Blocks become lines; table cells are tab-separated.
 */
export function extractSelectedText(range: Range): string {
  const root = range.commonAncestorContainer;
  const doc = root.ownerDocument ?? document;
  const win = doc.defaultView ?? window;
  const skip = new Map<Element, boolean>();
  const blockOf = new Map<Element, Element>();

  const excluded = (el: Element | null): boolean => {
    if (!el) return false;
    const hit = skip.get(el);
    if (hit !== undefined) return hit;
    let out = false;
    // Decorative parts are left out, except a lone separator dot ("Missed · Video").
    const separator = /^[·•|–—]$/.test(el.textContent?.trim() ?? '');
    if (
      (el.getAttribute('aria-hidden') === 'true' && !separator) ||
      el.hasAttribute('data-no-copy') ||
      el.classList.contains('sr-only')
    )
      out = true;
    else if (el instanceof win.HTMLElement || el instanceof win.SVGElement) {
      const cs = win.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') out = true;
      else if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'svg'].includes(el.tagName)) out = true;
    }
    if (!out) out = excluded(el.parentElement);
    skip.set(el, out);
    return out;
  };
  // The nearest answer wins: messages are selectable inside a page that isn't.
  const selectable = (el: Element | null): boolean => {
    for (let cur = el; cur; cur = cur.parentElement) {
      const cs = win.getComputedStyle(cur);
      const us = cs.userSelect || (cs as unknown as { webkitUserSelect?: string }).webkitUserSelect;
      if (us && us !== 'auto') return us !== 'none';
    }
    return true;
  };
  const block = (el: Element): Element => {
    const known = blockOf.get(el);
    if (known) return known;
    let cur: Element = el;
    while (cur.parentElement && INLINE.has(win.getComputedStyle(cur).display))
      cur = cur.parentElement;
    blockOf.set(el, cur);
    return cur;
  };

  const walker = doc.createTreeWalker(
    root.nodeType === 3 ? root.parentNode! : root,
    NodeFilter.SHOW_TEXT,
  );
  let out = '';
  let lastBlock: Element | null = null;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!range.intersectsNode(n)) continue;
    const parent = n.parentElement;
    if (!parent || excluded(parent) || !selectable(parent) || !mayCopy(parent)) continue;
    let text = n.nodeValue ?? '';
    if (n === range.endContainer) text = text.slice(0, range.endOffset);
    if (n === range.startContainer) text = text.slice(range.startOffset);
    if (!text.trim()) {
      if (text && out && !/\s$/.test(out)) out += ' ';
      continue;
    }
    const b = block(parent);
    if (lastBlock && b !== lastBlock) {
      const sameParent = b.parentElement !== null && b.parentElement === lastBlock.parentElement;
      const cell = sameParent && /^(TD|TH)$/.test(b.tagName);
      // Items side by side in one row (e.g. "Missed · Video") stay on one line.
      const pcs = sameParent && !cell ? win.getComputedStyle(b.parentElement!) : null;
      const row = !!pcs && /flex/.test(pcs.display) && !pcs.flexDirection.startsWith('column');
      out += cell ? '\t' : row ? ' ' : '\n';
    }
    lastBlock = b;
    out += text;
  }
  return cleanCopiedText(out);
}

/** All selected text in the current selection (every range), cleaned. */
export function selectionText(sel: Selection | null): string {
  if (!sel || sel.isCollapsed) return '';
  const parts: string[] = [];
  for (let i = 0; i < sel.rangeCount; i++) parts.push(extractSelectedText(sel.getRangeAt(i)));
  return parts.filter(Boolean).join('\n');
}
