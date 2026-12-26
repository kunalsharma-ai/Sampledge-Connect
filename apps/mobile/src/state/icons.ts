import {
  iconEntry,
  navIconId,
  resolveIcon,
  ICON_REGISTRY,
  isMenuIcon,
  type IconEntry,
  type IconSources,
  type IconStudioState,
  type ResolvedIcon,
} from '@sampledge/contracts';
import { fitParts, type DrawPart, type IconArt } from '@sampledge/design-tokens';
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useTheme } from '../theme/ThemeProvider';
import { useApp } from './AppProvider';

/**
 * Customized icons on the phone (docs/iconverse.md). Your icons are in your synced appearance;
 * this keeps the workspace's rules and icons beside it, and the shapes of the icons in use. The
 * library is read only once an icon from it is needed.
 */
export interface Glyph {
  parts: readonly DrawPart[];
  /** How one of SampConnect's own drawings moves on the phone. */
  motion?: IconArt['phone'];
}
interface Store {
  state: IconStudioState | null;
  glyphs: ReadonlyMap<string, Glyph>;
}
let store: Store = { state: null, glyphs: new Map() };
const listeners = new Set<() => void>();
const publish = (next: Partial<Store>) => {
  store = { ...store, ...next };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const snapshot = () => store;
export const useIconStore = () => useSyncExternalStore(subscribe, snapshot, snapshot);

/** The icons being designed on the studio screen, for its own previews. */
export const IconSourcesContext = createContext<IconSources | null>(null);
/** Whether icons here may move: on for the tab bar and the screen in front. */
export const IconsLiveContext = createContext(false);

let last: { key: unknown[]; value: IconSources } | null = null;
export function useIconSources(): IconSources {
  const { appearance } = useTheme();
  const { state } = useIconStore();
  const over = useContext(IconSourcesContext);
  if (over) return over;
  const key = [appearance.icons, state, appearance.palette];
  if (!last || key.some((k, i) => k !== last!.key[i]))
    last = {
      key,
      value: {
        mine: appearance.icons ?? null,
        defaults: state?.defaults ?? null,
        policy: state?.policy ?? null,
        canCustomize: state?.can.customize ?? true,
        palette: appearance.palette,
      },
    };
  return last.value;
}

export const loadIconLibrary = () => import('@sampledge/design-tokens/icon-library');

export async function ensureGlyphs(refs: Iterable<string>): Promise<void> {
  const next = new Map(store.glyphs);
  for (const u of store.state?.uploads ?? [])
    next.set(`my:${u.id}`, { parts: fitParts(u.parts as DrawPart[], u.viewBox) });
  const missing = [...new Set(refs)].filter((r) => !next.has(r) && !r.startsWith('my:'));
  if (missing.length) {
    const lib = await loadIconLibrary();
    for (const ref of missing) {
      const name = ref.slice(4);
      const art = ref.startsWith('art:') ? lib.ICON_ART.find((a) => a.id === name) : undefined;
      const parts = art?.parts ?? (ref.startsWith('lib:') ? lib.libraryIcon(name)?.parts : null);
      if (parts)
        next.set(ref, { parts: parts as DrawPart[], ...(art ? { motion: art.phone } : {}) });
    }
  }
  if ([...next].some(([k, v]) => !store.glyphs.has(k) || (missing.length && !v)))
    publish({ glyphs: new Map([...store.glyphs, ...next]) });
}

/** Follows the server's part and loads the shapes in use. Mounted once. */
export function useIconSync() {
  const { workspace } = useApp();
  const engine = workspace?.engine;
  const sources = useIconSources();
  const { state } = useIconStore();
  useEffect(() => {
    let live = true;
    publish({ state: null });
    if (!engine) return;
    void engine.getIcons().then((s) => live && s && !store.state && publish({ state: s }));
    const off = engine.events.on('icons', (s) => publish({ state: s }));
    return () => {
      live = false;
      off();
    };
  }, [engine]);
  useEffect(() => {
    const changed = [
      ...Object.keys(sources.mine?.items ?? {}),
      ...Object.keys(sources.defaults?.items ?? {}),
    ];
    const refs = [...ICON_REGISTRY.filter(isMenuIcon).map((e) => e.id), ...changed].flatMap(
      (id) => {
        const e = iconEntry(id);
        const look = e && resolveIcon(id, sources);
        return e && look ? [look.icon ?? `lib:${e.glyph}`, `lib:${e.glyph}`] : [];
      },
    );
    if (refs.length) void ensureGlyphs(refs).catch(() => undefined);
  }, [sources, state]);
}

export interface DrawnIcon extends Glyph {
  entry: IconEntry;
  look: ResolvedIcon;
}
/** A customized icon ready to draw, or null while the app's own icon should show. */
export function useDrawnIcon(entry: IconEntry | null | undefined): DrawnIcon | null {
  const sources = useIconSources();
  const { glyphs } = useIconStore();
  const look = useMemo(() => (entry ? resolveIcon(entry.id, sources) : null), [entry, sources]);
  if (!entry || !look) return null;
  const g = glyphs.get(look.icon ?? `lib:${entry.glyph}`) ?? glyphs.get(`lib:${entry.glyph}`);
  return g ? { ...g, entry, look } : null;
}

const byIon = new Map<string, IconEntry | null>();
/**
 * The menu entry a tile stands for: its section's, when it shows that section's own symbol, or
 * the settings page with that symbol. Any other tile (a shortcut, a file type) is left alone.
 */
export function entryForTile(section: string | undefined, ionicon: string): IconEntry | null {
  if (!section) return null;
  const ion = ionicon.replace(/-(outline|sharp)$/, '');
  const key = `${section}|${ion}`;
  let e = byIon.get(key);
  if (e === undefined) {
    const own = iconEntry(navIconId(section));
    const pages = ICON_REGISTRY.filter((x) => x.kind === 'submodule' && x.ion === ion);
    e = own?.ion === ion ? own : pages.length === 1 ? pages[0]! : null;
    byIon.set(key, e);
  }
  return e;
}
