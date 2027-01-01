import * as React from 'react';

/**
 * Copy protection (docs/copy-protection.md): only messages can be selected, copied or dragged out.
 * Text fields always work as usual, and so do values that exist to be copied (keys, codes,
 * addresses). On unless a Console Admin switched it off; <html data-copy-open> says it is off.
 * A deterrent: nobody can stop screenshots, or someone who knows a browser's developer tools.
 */

const OPEN = 'data-copy-open';
const KEY = 'sampledge.copy-open';

/** Where messages are. Mark a new list of messages with data-messages (or role="log"). */
export const MESSAGES = '[role="log"], [data-messages]';
/** Shown to be copied: keys, codes and addresses. Not code inside notes, files or snippets. */
const VALUES = '.select-all, code:not(pre code, .ProseMirror code)';

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const copyProtected = () => !document.documentElement.hasAttribute(OPEN);

/** From the server; remembered, so a reload starts the right way. */
export function setCopyProtection(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, '1');
  } catch {
    /* storage blocked: asked again next time */
  }
  if (on === copyProtected()) return;
  document.documentElement.toggleAttribute(OPEN, !on);
  listeners.forEach((l) => l());
}

/** What this browser last heard. */
export function restoreCopyProtection() {
  try {
    if (localStorage.getItem(KEY)) setCopyProtection(false);
  } catch {
    /* storage blocked: protected until the server answers */
  }
}

/** For buttons that copy page content, such as a transcript: hidden while protected. */
export const useCopyProtected = () =>
  React.useSyncExternalStore(subscribe, copyProtected, () => true);

export const inMessages = (el: Element | null) => !!el?.closest(MESSAGES);

/** Whether text in this element may be copied right now (text fields are the browser's own). */
export const mayCopy = (el: Element | null) =>
  !copyProtected() || inMessages(el) || !!el?.closest(VALUES);

/** Our own Print buttons. Printing the page any other way gives an empty sheet (globals.css). */
export function printPage() {
  const root = document.documentElement;
  root.setAttribute('data-printing', '');
  window.addEventListener('afterprint', () => root.removeAttribute('data-printing'), {
    once: true,
  });
  window.print();
}
