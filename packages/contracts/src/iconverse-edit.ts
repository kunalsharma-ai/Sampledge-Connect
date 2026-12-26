import { hasIconColors, iconPack, packLook, type IconLook, type IconPrefs } from './iconverse.js';
import { iconEntry, isMenuIcon, type IconEntry, type IconSide } from './iconverse-registry.js';

/** Changes to a person's icons, as plain functions (docs/iconverse.md). */
const clean = <T extends object>(o: T): T =>
  Object.fromEntries(
    Object.entries(o).filter(
      ([, v]) =>
        v !== null &&
        v !== undefined &&
        !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length),
    ),
  ) as T;

/** Section icons coloured by hand (small symbols never follow the theme by themselves). */
export const ownIconColorCount = (p: IconPrefs) =>
  Object.entries(p.items ?? {}).filter(([id, l]) => {
    const e = iconEntry(id);
    return !!e && isMenuIcon(e) && hasIconColors(l);
  }).length;

/** Changes some settings of some icons; null clears one. Every other icon stays as it is. */
export function changeIconLook(p: IconPrefs, ids: string[], patch: IconLook): IconPrefs {
  const items = { ...p.items };
  for (const id of ids) {
    const old = items[id] ?? {};
    const next: IconLook = { ...old, original: null, ...patch };
    if (patch.colors) next.colors = clean({ ...old.colors, ...patch.colors });
    if (patch.states) {
      const states: Record<string, object | null | undefined> = { ...old.states };
      for (const [k, v] of Object.entries(patch.states))
        states[k] = v ? clean({ ...(states[k] ?? {}), ...v }) : null;
      next.states = clean(states);
    }
    const done = clean(next);
    if (Object.keys(done).length) items[id] = done;
    else delete items[id];
  }
  // Someone who colours an icon by hand wants to see it: "every icon follows the theme" becomes
  // "icons I coloured keep their colours".
  const match = p.match === 'all' && (patch.colors || patch.states) ? 'theme' : p.match;
  return clean({ ...p, match, items });
}

/** Back to how the icon was: its pack's look, or SampConnect's own drawing. */
export function restoreIcons(p: IconPrefs, ids: string[], to: 'pack' | 'original'): IconPrefs {
  const items = { ...p.items };
  for (const id of ids)
    if (to === 'original' && usesIconPack(p)) items[id] = { original: true };
    else delete items[id];
  return clean({ ...p, items });
}
export const usesIconPack = (p: IconPrefs) =>
  !!p.match && p.match !== 'off' ? true : !!p.pack || Object.values(p.sides ?? {}).some(Boolean);

export type IconPackScope = 'app' | Exclude<IconSide, 'both'> | { ids: string[] };

/** The icons a pack would reach there that the person has already changed one by one. */
export function changedIconsInScope(
  p: IconPrefs,
  scope: IconPackScope,
  entries: readonly IconEntry[],
) {
  const has = new Set(Object.keys(p.items ?? {}));
  return entries.filter(
    (e) =>
      isMenuIcon(e) &&
      has.has(e.id) &&
      (scope === 'app' ||
        (typeof scope === 'string' ? e.side === scope : scope.ids.includes(e.id))),
  );
}

export function applyIconPack(
  p: IconPrefs,
  packId: string,
  scope: IconPackScope,
  entries: readonly IconEntry[],
  /** What happens to icons changed one by one. */
  own: 'keep' | 'replace',
): IconPrefs {
  const items = { ...p.items };
  if (own === 'replace') for (const e of changedIconsInScope(p, scope, entries)) delete items[e.id];
  if (typeof scope === 'object') {
    const pack = iconPack(packId);
    for (const e of entries)
      if (scope.ids.includes(e.id) && !items[e.id])
        items[e.id] = pack ? packLook(pack, e) : { original: true };
    return clean({ ...p, items });
  }
  // A pack brings its own colours, so icons stop following the theme's.
  const next = { ...p, match: null, items };
  if (scope === 'app') return clean({ ...next, pack: packId, sides: null });
  return clean({ ...next, sides: { ...p.sides, [scope]: packId } });
}
