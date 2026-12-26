'use client';
import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  iconEntry,
  isMenuIcon,
  menuIconFor,
  resolveIcon,
  type IconEntry,
  type IconPrefs,
  type IconSources,
  type IconStudioState,
  type ResolvedIcon,
} from '@sampledge/contracts';
import { fitParts, type DrawPart, type Theme } from '@sampledge/design-tokens';
import { useTheme } from '@sampledge/ui';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/**
 * Iconverse Studio in the web app (docs/iconverse.md). A person's icons are part of their synced
 * appearance (`appearance.icons`); this store adds what the server keeps beside it (workspace
 * rules and icons, collections, uploads), the shapes of the icons in use, and a draft that is
 * worn for a moment with "Preview in the app".
 */
interface Store {
  state: IconStudioState | null;
  /** Prefs worn instead of the saved ones until applied or cancelled. */
  draft: IconPrefs | null;
  glyphs: ReadonlyMap<string, DrawPart[]>;
}

const GLYPHS_KEY = 'sampconnect.iconverse.glyphs';
const META_KEY = 'iconverse';
const EMPTY: Store = { state: null, draft: null, glyphs: new Map() };
let store: Store = EMPTY;
let hydrated = false;
const listeners = new Set<() => void>();
function publish(next: Partial<Store>) {
  store = { ...store, ...next };
  listeners.forEach((l) => l());
}
function hydrate() {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  try {
    const kept = JSON.parse(localStorage.getItem(GLYPHS_KEY) ?? '{}') as Record<string, DrawPart[]>;
    store = { ...store, glyphs: new Map(Object.entries(kept)) };
  } catch {
    /* no copy on this device: the icons load again */
  }
}
const subscribe = (l: () => void) => {
  hydrate();
  listeners.add(l);
  return () => void listeners.delete(l);
};
const snapshot = () => {
  hydrate();
  return store;
};
export const useIconStore = () => React.useSyncExternalStore(subscribe, snapshot, () => EMPTY);

export const previewIcons = (draft: IconPrefs | null) => publish({ draft });
export const setIconState = (state: IconStudioState) => publish({ state });

/** Colours and prefs for icons drawn somewhere special (the studio's own previews). */
export const IconPreviewContext = React.createContext<{
  sources?: IconSources;
  theme?: Theme;
} | null>(null);

let last: { key: unknown[]; value: IconSources } | null = null;
/** What the icons on screen follow. The same object until something in it changes. */
export function useIconSources(): IconSources {
  const { appearance } = useTheme();
  const { state, draft } = useIconStore();
  const over = React.useContext(IconPreviewContext)?.sources;
  if (over) return over;
  const mine = draft ?? appearance.icons ?? null;
  const key = [mine, state, appearance.palette];
  if (!last || key.some((k, i) => k !== last!.key[i]))
    last = {
      key,
      value: {
        mine,
        defaults: state?.defaults ?? null,
        policy: state?.policy ?? null,
        canCustomize: state?.can.customize ?? true,
        palette: appearance.palette,
      },
    };
  return last.value;
}
export function useIconTheme(): Theme {
  const { theme } = useTheme();
  return React.useContext(IconPreviewContext)?.theme ?? theme;
}

// ── Which icon a drawing on screen is ──

/** Lucide's file name for a component: MessageCircle is message-circle, Share2 is share-2. */
export const glyphName = (icon: { displayName?: string }) =>
  (icon.displayName ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-zA-Z])(\d)/, '$1-$2')
    .toLowerCase();

const entries = new Map<string, IconEntry | null>();
export function entryForTile(section: string, icon: LucideIcon): IconEntry | null {
  const glyph = glyphName(icon as { displayName?: string });
  const key = `${section}|${glyph}`;
  let e = entries.get(key);
  if (e === undefined) entries.set(key, (e = menuIconFor(section, glyph) ?? null));
  return e;
}

/** The drawing an icon uses: the chosen one, or its own shape in another style. */
export const refOf = (entry: IconEntry, look: ResolvedIcon) => look.icon ?? `lib:${entry.glyph}`;

export interface DrawnLook {
  entry: IconEntry;
  look: ResolvedIcon;
  parts: readonly DrawPart[];
}
/** A customized icon ready to draw, or null while the app's own drawing should show. */
export function useDrawnIcon(entry: IconEntry | null): DrawnLook | null {
  const sources = useIconSources();
  const { glyphs } = useIconStore();
  const look = React.useMemo(
    () => (entry ? resolveIcon(entry.id, sources) : null),
    [entry, sources],
  );
  if (!entry || !look) return null;
  // An uploaded icon that was deleted falls back to the section's own shape.
  const parts = glyphs.get(refOf(entry, look)) ?? glyphs.get(`lib:${entry.glyph}`);
  return parts ? { entry, look, parts } : null;
}

// ── Shapes ──

export const loadIconLibrary = () => import('@sampledge/design-tokens/icon-library');

/** Loads the shapes these icons need (the library is only fetched when something uses it). */
export async function ensureGlyphs(refs: Iterable<string>): Promise<void> {
  hydrate();
  const missing = [...new Set(refs)].filter((r) => !store.glyphs.has(r));
  if (!missing.length) return;
  const next = new Map(store.glyphs);
  const uploads = store.state?.uploads ?? [];
  for (const u of uploads) next.set(`my:${u.id}`, fitParts(u.parts as DrawPart[], u.viewBox));
  if (missing.some((r) => !r.startsWith('my:'))) {
    const lib = await loadIconLibrary();
    for (const ref of missing) {
      const name = ref.slice(4);
      const parts = ref.startsWith('art:')
        ? lib.ICON_ART.find((a) => a.id === name)?.parts
        : ref.startsWith('lib:')
          ? lib.libraryIcon(name)?.parts
          : undefined;
      if (parts) next.set(ref, parts as DrawPart[]);
    }
  }
  publish({ glyphs: new Map([...store.glyphs, ...next]) });
}

/** Every drawing used by a choice of icons. */
export function refsInUse(sources: IconSources, ids: Iterable<string>): string[] {
  const out = new Set<string>();
  for (const id of ids) {
    const e = iconEntry(id);
    const look = e && resolveIcon(id, sources);
    if (!look) continue;
    out.add(refOf(e, look));
    // The fallback for an upload that is gone.
    if (look.icon?.startsWith('my:')) out.add(`lib:${e.glyph}`);
  }
  return [...out];
}
/** Keeps the shapes in use on this device, so the menu paints with its icons at once. */
export function keepGlyphs(refs: string[]) {
  try {
    const kept = refs.flatMap((r) => {
      const p = r.startsWith('my:') ? undefined : store.glyphs.get(r);
      return p ? [[r, p]] : [];
    });
    if (kept.length) localStorage.setItem(GLYPHS_KEY, JSON.stringify(Object.fromEntries(kept)));
    else localStorage.removeItem(GLYPHS_KEY);
  } catch {
    /* storage unavailable: they load again next time */
  }
}

// ── The server's part ──

/** Loads and follows the workspace's icon rules, collections and uploads. Mounted once. */
export function useIconSync() {
  const { db, state: sync } = useEngine();
  const { getAccessToken } = useAuth();
  const online = sync.online;
  const refresh = React.useCallback(async () => {
    try {
      const s = await apiRequest<IconStudioState>('GET', '/v1/me/icons', {
        token: await getAccessToken(),
      });
      setIconState(s);
      void db.meta.put({ key: META_KEY, value: s });
    } catch {
      /* offline: the copy on this device stays */
    }
  }, [db, getAccessToken]);
  React.useEffect(() => {
    let live = true;
    // Another account opened on this device: nothing of the last one stays.
    publish({ state: null, draft: null });
    void db.meta.get(META_KEY).then((row) => {
      if (live && row && !store.state) setIconState(row.value as IconStudioState);
    });
    return () => void (live = false);
  }, [db]);
  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['icons', 'tenant', 'reconnected'], (e) => {
    if (e.type === 'tenant' && e.area !== 'icons') return;
    void refresh();
  });
}

/** Changes on the server that need it at once (collections, uploads, workspace rules). */
export function useIconApi() {
  const { getAccessToken } = useAuth();
  return React.useCallback(
    async (method: 'PUT' | 'POST' | 'DELETE', path: string, body?: unknown) => {
      const r = await apiRequest<unknown>(method, path, {
        token: await getAccessToken(),
        ...(body === undefined ? {} : { body }),
      });
      if (r && typeof r === 'object' && 'policy' in r) setIconState(r as IconStudioState);
      return r;
    },
    [getAccessToken],
  );
}

export const isSmall = (e: IconEntry) => !isMenuIcon(e);
