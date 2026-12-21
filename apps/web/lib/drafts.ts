/**
 * Unsent text per chat on this device (docs/messaging.md → Drafts). Switching chats, reloading
 * or closing the tab keeps what you were writing in each chat, like Teams and the phone app
 * (which keeps drafts in its database). Device-only on purpose: half-written words never leave
 * the device. Signing out removes them all.
 */
const PREFIX = 'sampledge.draft.';
/** Drafts older than this are dropped the next time drafts are read. */
const MAX_AGE_MS = 30 * 24 * 3600_000;
const MAX_DRAFTS = 200;

interface Stored {
  text: string;
  at: number;
}

const storage = (): Storage | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

export function loadDraft(conversationId: string): string {
  const s = storage();
  if (!s) return '';
  try {
    const raw = s.getItem(PREFIX + conversationId);
    if (!raw) return '';
    const d = JSON.parse(raw) as Stored;
    if (typeof d.text !== 'string' || Date.now() - d.at > MAX_AGE_MS) {
      s.removeItem(PREFIX + conversationId);
      return '';
    }
    return d.text;
  } catch {
    return '';
  }
}

export function saveDraft(conversationId: string, text: string): void {
  const s = storage();
  if (!s) return;
  try {
    if (!text.trim()) {
      s.removeItem(PREFIX + conversationId);
      return;
    }
    s.setItem(PREFIX + conversationId, JSON.stringify({ text, at: Date.now() } satisfies Stored));
    prune(s);
  } catch {
    /* storage full or blocked: the draft just isn't kept */
  }
}

/** Chats with a saved draft (the chat list shows "Draft:" for them). */
export function draftIds(): Set<string> {
  const s = storage();
  const out = new Set<string>();
  if (!s) return out;
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k?.startsWith(PREFIX)) out.add(k.slice(PREFIX.length));
  }
  return out;
}

/** Signing out: no draft stays behind on a shared computer. */
export function clearAllDrafts(): void {
  const s = storage();
  if (!s) return;
  for (const id of draftIds()) s.removeItem(PREFIX + id);
}

function prune(s: Storage) {
  const all: { key: string; at: number }[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (!k?.startsWith(PREFIX)) continue;
    try {
      all.push({ key: k, at: (JSON.parse(s.getItem(k) ?? '{}') as Stored).at ?? 0 });
    } catch {
      all.push({ key: k, at: 0 });
    }
  }
  if (all.length <= MAX_DRAFTS) return;
  all.sort((a, b) => a.at - b.at);
  for (const d of all.slice(0, all.length - MAX_DRAFTS)) s.removeItem(d.key);
}
