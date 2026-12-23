/**
 * Which part of a chat is drawn (docs/messaging.md → Long chats). Only the newest messages are
 * on the page at first; scrolling up adds older ones a page at a time. Drawing a whole long chat
 * took seconds and made every later change (a reaction, a receipt) slow.
 */
export const WINDOW_FIRST = 60;
export const WINDOW_STEP = 60;
/** Load the next page this many pixels before the top is reached. */
export const WINDOW_EDGE_PX = 600;

/**
 * How many of the oldest messages stay off the page.
 * `pinned` is null while the person is at the newest messages (the window follows them), or the
 * number that was hidden when they scrolled away. `needed` are places that must be on the page
 * (the unread line, a message being jumped to); -1 means not in this chat.
 */
export function hiddenCount(total: number, pinned: number | null, needed: number[] = []): number {
  let hidden = Math.min(pinned ?? Math.max(0, total - WINDOW_FIRST), Math.max(0, total - 1));
  // A few messages above it too, so it never sits alone at the very top.
  for (const i of needed) if (i >= 0) hidden = Math.min(hidden, Math.max(0, i - 8));
  return Math.max(0, hidden);
}

export const showOlder = (hidden: number): number => Math.max(0, hidden - WINDOW_STEP);
