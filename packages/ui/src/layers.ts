/**
 * Windows on top of windows (docs/profiles.md → Profiles over other windows).
 *
 * Dialogs sit at z-index 60, profile cards and their backdrops lower. Opened from inside a dialog
 * (a member in Group info), a profile was therefore drawn behind it. Given as the `ref` of a
 * window's backdrop and content, this lifts them to the dialogs' own layer when another window is
 * already open. What opened last comes last in the page, so it is the one on top.
 */
export function liftOverDialogs(el: HTMLElement | null): void {
  if (!el) return;
  for (const other of document.querySelectorAll('[role="dialog"][data-state="open"]')) {
    if (el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_PRECEDING) {
      el.style.zIndex = '60';
      return;
    }
  }
}

const CLOSE_DIALOGS = 'sc:close-dialogs';

/** Leaving for another place (a chat, a call): every open dialog closes, so none covers it. */
export function closeDialogs(): void {
  window.dispatchEvent(new Event(CLOSE_DIALOGS));
}

export function onCloseDialogs(close: () => void): () => void {
  window.addEventListener(CLOSE_DIALOGS, close);
  return () => window.removeEventListener(CLOSE_DIALOGS, close);
}
