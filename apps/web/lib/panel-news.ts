'use client';
import * as React from 'react';
import { hearDashboard, tellDashboard } from './connect';

/**
 * "New survey" and "new profile" of the dashboard around this frame (docs/panel-network.md → News of
 * the dashboard). The dashboard passes which kind, how many and since when; never a name or a topic.
 * It stays in this browser: SampConnect's server is not told, so nothing here may send it anywhere.
 */
export type PanelNewsKind = 'survey' | 'profile';
export interface PanelNewsItem {
  kind: PanelNewsKind;
  count: number;
  at: string;
  isNew: boolean;
}
export interface PanelNews {
  /** The dashboard has this switched on (MADP decides per panel). */
  on: boolean;
  /** Its name, or null where the name itself would tell something: then "your panel". */
  panel: string | null;
  items: PanelNewsItem[];
}
const NOTHING: PanelNews = { on: false, panel: null, items: [] };

/** Only what is expected from the message; anything else is as if nothing came. */
export function readPanelNews(m: Record<string, unknown>): PanelNews {
  if (m.on !== true) return NOTHING;
  const seen = new Set<string>();
  const items = (Array.isArray(m.items) ? (m.items as unknown[]) : []).flatMap((raw) => {
    const i = (raw ?? {}) as Record<string, unknown>;
    if ((i.kind !== 'survey' && i.kind !== 'profile') || seen.has(i.kind)) return [];
    const count = Math.floor(Number(i.count));
    const at = typeof i.at === 'string' ? Date.parse(i.at) : NaN;
    if (!(count > 0) || Number.isNaN(at)) return [];
    seen.add(i.kind);
    return [
      {
        kind: i.kind,
        count: Math.min(99, count),
        at: new Date(at).toISOString(),
        isNew: i.isNew === true,
      } as PanelNewsItem,
    ];
  });
  const panel = typeof m.panel === 'string' && /^[\w .&-]{2,40}$/.test(m.panel) ? m.panel : null;
  return { on: true, panel, items: items.sort((a, b) => b.at.localeCompare(a.at)) };
}

const LINES = {
  survey: (n: number) => (n === 1 ? 'New survey available' : `${n} new surveys available`),
  profile: (n: number) => (n === 1 ? 'New profile to complete' : `${n} new profiles to complete`),
};
export const panelNewsLine = (i: PanelNewsItem) => LINES[i.kind](i.count);
export const panelNewsHint = (i: PanelNewsItem, panel: string | null) =>
  `Opens ${i.kind === 'survey' ? 'Surveys' : 'Profiles'} on ${panel ?? 'your panel'}.`;

/* ---- when it may pop up ---- */
export const POPUP_GAP = 30 * 60_000;
export const POPUPS_A_DAY = 3;
/** What this browser remembers per person: the switch, the newest already shown, and when. */
export interface PopupMemory {
  muted?: boolean;
  popped?: Partial<Record<PanelNewsKind, string>>;
  shown?: number[];
}
/**
 * What one pop-up shows now, together; empty while it must wait. What waits is not lost: it is in the
 * bell, and is asked for again later.
 */
export function dueForPopup(
  items: PanelNewsItem[],
  mem: PopupMemory,
  now: number,
  busy: boolean,
  /** MADP's limit for surveys and profiles. */
  perDay: number = POPUPS_A_DAY,
): PanelNewsItem[] {
  if (mem.muted || busy) return [];
  const today = (mem.shown ?? []).filter((t) => t <= now && now - t < 86_400_000);
  if (today.length >= perDay || today.some((t) => now - t < POPUP_GAP)) return [];
  return items.filter((i) => i.isNew && !((mem.popped?.[i.kind] ?? '') >= i.at));
}
export const afterPopup = (mem: PopupMemory, shown: PanelNewsItem[], now: number): PopupMemory => ({
  ...mem,
  popped: { ...mem.popped, ...Object.fromEntries(shown.map((i) => [i.kind, i.at])) },
  shown: [...(mem.shown ?? []).filter((t) => t <= now && now - t < 86_400_000), now],
});

const keyOf = (userId: string) => `sampconnect.panel-news.${userId}`;
export function popupMemory(userId: string): PopupMemory {
  try {
    const v = JSON.parse(localStorage.getItem(keyOf(userId)) ?? '{}') as PopupMemory | null;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
export function keepPopupMemory(userId: string, mem: PopupMemory) {
  try {
    localStorage.setItem(keyOf(userId), JSON.stringify(mem));
  } catch {
    /* storage blocked: it holds until the page closes */
  }
  kept = { userId, mem };
  changed();
}
/** For a browser without storage, and so every screen draws the same switch. */
let kept: { userId: string; mem: PopupMemory } | null = null;
const memoryOf = (userId: string) => (kept?.userId === userId ? kept.mem : popupMemory(userId));

/* ---- one copy for the bell, the list, the pop-up and Settings ---- */
let news: PanelNews = NOTHING;
let version = 0;
const listeners = new Set<() => void>();
const changed = () => {
  version++;
  listeners.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

/** Asks the dashboard and keeps listening. Once, in the frame's own app (connect-app.tsx). */
export function usePanelNewsFeed() {
  React.useEffect(() => {
    const stop = hearDashboard((m) => {
      if (m.type !== 'connect:panel') return;
      news = readPanelNews(m);
      changed();
    });
    tellDashboard({ type: 'connect:panel', ask: 'state' });
    return () => {
      stop();
      news = NOTHING;
      changed();
    };
  }, []);
}

/** The switch in Settings hides nothing from the bell; it only stops the pop-ups. */
export function usePanelNews(userId: string) {
  React.useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
  const mem = typeof window === 'undefined' ? {} : memoryOf(userId);
  return {
    ...news,
    unread: news.items.filter((i) => i.isNew).length,
    muted: !!mem.muted,
    setMuted: (muted: boolean) => keepPopupMemory(userId, { ...memoryOf(userId), muted }),
    /** The dashboard leaves SampConnect and opens its own page. */
    open: (kind: PanelNewsKind) => tellDashboard({ type: 'connect:panel', ask: 'open', kind }),
    readAll: () => tellDashboard({ type: 'connect:panel', ask: 'read' }),
  };
}

/** A match with other people, or a window that wants an answer, is on the screen: nothing may cover it. */
export const mayNotCover = () =>
  document.body.dataset.liveMatch === 'on' ||
  !!document.querySelector('[aria-modal="true"], [role="dialog"][data-state="open"]');
