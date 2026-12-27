'use client';
import * as React from 'react';
import {
  Check,
  Copy,
  Eye,
  Heart,
  Laptop,
  Lock,
  MapPin,
  RotateCcw,
  Save,
  Search,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  TRINITY_RULES_MAX,
  ZONE_COLLECTIONS,
  ZONE_IDS,
  ZONE_LABELS,
  applyZones,
  removeZoneRule,
  zoneScopeName,
  zoneSetAt,
  type FullZoneSet,
  type Trinity,
  type ZoneId,
  type ZoneMode,
  type ZonePlace,
  type ZoneScope,
  type ZoneSet,
  type ZoneStyle,
} from '@sampledge/contracts';
import { ZONE_LIBRARY, zoneThemeDef, zonesOfTheme } from '@sampledge/design-tokens';
import { Button, Switch, cn, useTheme, useToast } from '@sampledge/ui';
import { useAppearance } from '@/lib/appearance';
import { useEffectiveTrinity, useZoneLooks, useZoneThemes } from '@/lib/zone-themes';
import { Block, Segmented } from '../controls';
import { ZoneDesigner } from './designer';
import { TrinityPreview, ZoneThumb, type PreviewDevice, type PreviewView } from './preview';
import { ZoneThemesAdmin } from './admin';

export type TrinityTab = 'gallery' | 'design' | 'places' | 'org';
export type Draft = Record<ZoneId, ZoneStyle | null>;
/** Where the studio was opened from, and the sections a look can be limited to. */
export interface StudioPlaces {
  here: ZonePlace & { label: string };
  modules: { id: string; label: string }[];
}

const NOTHING: Draft = { nav: null, list: null, main: null };

/** A name for a scope in plain words. */
export function scopeName(scope: ZoneScope, modules: StudioPlaces['modules']): string {
  return zoneScopeName(scope, (id) => modules.find((m) => m.id === id)?.label ?? id);
}

/** Ready-made, organization and saved themes by reference (`id`, `org:id`, `my:id`). */
function useThemeByRef() {
  const { mine, org } = useZoneThemes();
  return React.useCallback(
    (ref: string): { name: string; zones: FullZoneSet } | null => {
      const [kind, id] = ref.includes(':') ? (ref.split(':') as [string, string]) : ['', ref];
      if (!kind) {
        const def = zoneThemeDef(id);
        return def ? { name: def.name, zones: zonesOfTheme(def) as FullZoneSet } : null;
      }
      const t = (kind === 'my' ? mine : org).find((x) => x.id === id);
      if (!t) return null;
      const from = (z: ZoneId) => ({ ...t.zones[z], source: ref });
      return { name: t.name, zones: { nav: from('nav'), list: from('list'), main: from('main') } };
    },
    [mine, org],
  );
}

/** The one theme all three panels come from, if they do. */
const refOf = (d: Draft) => {
  const s = d.nav?.source;
  return s && ZONE_IDS.every((z) => d[z]?.source === s) ? s : null;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Trinity Theme Studio (docs/trinity-themes.md): pick a ready-made theme or design the left,
 * middle and right panel yourself, see it working, and choose where it applies. Nothing changes
 * in the app until Apply.
 */
export function TrinityStudio({
  tab,
  setTab,
  places,
  kept,
}: {
  tab: TrinityTab;
  setTab: (t: TrinityTab) => void;
  places: StudioPlaces;
  /** Holds the design while the studio is open, so looking at another section keeps it. */
  kept: React.RefObject<Draft | null>;
}) {
  const lib = useZoneThemes();
  const byRef = useThemeByRef();
  const { appearance, choose, locked } = useAppearance();
  const { baseTheme } = useTheme();
  const { toast } = useToast();
  const mine = (appearance as { trinity?: Trinity | null }).trinity ?? null;
  const shown = useEffectiveTrinity();
  const here = places.here;
  const applied = React.useMemo(
    () => zoneSetAt(shown, here),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, here.module, here.side, here.layout],
  );
  const [draft, setDraftState] = React.useState<Draft>(() => kept.current ?? applied);
  const setDraft = React.useCallback(
    (d: Draft) => {
      kept.current = d;
      setDraftState(d);
    },
    [kept],
  );
  // Follow what's applied (another device, first load) until something is being designed.
  React.useEffect(() => {
    if (!kept.current) setDraftState(applied);
  }, [applied, kept]);

  const [zone, setZone] = React.useState<ZoneId>('nav');
  const [view, setView] = React.useState<PreviewView>('app');
  const [device, setDevice] = React.useState<PreviewDevice>('desktop');
  const [scope, setScope] = React.useState<ZoneScope>('all');
  const [chosen, setChosen] = React.useState<Record<ZoneId, boolean>>({
    nav: true,
    list: true,
    main: true,
  });
  // Narrow screens keep the bar small: the rest opens with More.
  const [more, setMore] = React.useState(false);
  const [naming, setNaming] = React.useState<'new' | null>(null);
  const [name, setName] = React.useState('');

  const looks = useZoneLooks(draft);
  const ref = refOf(draft);
  const current = ref ? byRef(ref) : null;
  const dirty = !same(draft, applied);
  const canDesign = lib.policy.personal === 'full' && !locked;
  const off = !lib.policy.enabled || lib.policy.personal === 'locked' || locked;

  const setTrinity = (next: Trinity | null) =>
    choose({ trinity: next && (next.rules.length || next.chatTheme) ? next : null } as never);

  /** Zones without a look of their own are saved as the app theme's colours. */
  const full = (): FullZoneSet => {
    const c = baseTheme.colors;
    const own = (z: ZoneId): ZoneStyle =>
      draft[z] ?? {
        tone: 'arctic-white',
        source: null,
        mode: 'theme',
        background: { style: 'solid', angle: 160, opacity: 1 },
        colors: {
          background: (z === 'main' ? c.bg : c.surface).slice(0, 7).toUpperCase(),
          accent: c.accent.slice(0, 7).toUpperCase(),
        },
      };
    return { nav: own('nav'), list: own('list'), main: own('main') };
  };
  const strip = (zones: FullZoneSet): FullZoneSet => {
    const one = (z: ZoneId) => ({ ...zones[z], source: null });
    return { nav: one('nav'), list: one('list'), main: one('main') };
  };

  const apply = () => {
    const zones: ZoneSet = {};
    for (const z of ZONE_IDS) if (chosen[z]) zones[z] = draft[z];
    if (!Object.keys(zones).length) return;
    const before = mine;
    setTrinity(applyZones(mine, scope, zones));
    if (ref) lib.used(ref);
    kept.current = null;
    toast({
      title: current ? `${current.name} applied` : 'Your design is applied',
      description: `${scopeName(scope, places.modules)}. It follows you to your other devices.`,
      tone: 'success',
      action: { label: 'Undo', onClick: () => setTrinity(before) },
    });
  };
  const saveNew = () => {
    const n = name.trim();
    if (!n) return;
    const id = lib.save(n.slice(0, 40), strip(full()));
    setDraft(
      Object.fromEntries(ZONE_IDS.map((z) => [z, { ...full()[z], source: `my:${id}` }])) as Draft,
    );
    setNaming(null);
    setName('');
    toast({ title: `“${n}” is in My Themes`, tone: 'success' });
  };
  const save = () => {
    if (!ref?.startsWith('my:') || !current) {
      setName(current && ref && !same(draft, current.zones) ? `My ${current.name}` : '');
      setNaming('new');
      return;
    }
    lib.save(current.name, strip(full()), ref.slice(3));
    // Where it is already in use, it changes too.
    if (mine?.rules.some((r) => ZONE_IDS.some((z) => r.zones[z]?.source === ref)))
      setTrinity({
        ...mine,
        rules: mine.rules.map((r) => ({
          ...r,
          zones: Object.fromEntries(
            Object.entries(r.zones).map(([z, s]) => [
              z,
              s?.source === ref ? draft[z as ZoneId] : s,
            ]),
          ),
        })),
      });
    toast({ title: `“${current.name}” saved`, tone: 'success' });
  };
  const duplicate = () => {
    const n = `${current?.name ?? 'My design'} copy`.slice(0, 40);
    const id = lib.save(n, strip(full()));
    setDraft(
      Object.fromEntries(ZONE_IDS.map((z) => [z, { ...full()[z], source: `my:${id}` }])) as Draft,
    );
    toast({ title: `“${n}” is in My Themes`, tone: 'success' });
  };
  /** Back to the theme the panel came from, or to the app's own look. */
  const original = (z: ZoneId): ZoneStyle | null => {
    const s = draft[z]?.source;
    return (s && byRef(s)?.zones[z]) || null;
  };
  const cancel = () => {
    kept.current = null;
    setDraftState(applied);
    setNaming(null);
  };
  const restore = () => {
    const before = mine;
    setTrinity(null);
    kept.current = null;
    setDraftState(NOTHING);
    toast({
      title: 'SampConnect’s own look is back',
      description: 'Your saved themes are still in My Themes.',
      tone: 'success',
      action: { label: 'Undo', onClick: () => setTrinity(before) },
    });
  };
  const modes = new Set(ZONE_IDS.map((z) => draft[z]?.mode ?? 'theme'));

  if (tab === 'org' && lib.canManage)
    return (
      <div className="mx-auto max-w-3xl p-5 md:p-6">
        <ZoneThemesAdmin draft={full()} />
      </div>
    );
  if (off)
    return (
      <div className="mx-auto max-w-md p-10 text-center" data-testid="trinity-off">
        <Lock className="mx-auto size-8 text-text-subtle" aria-hidden />
        <h3 className="mt-3 text-h3 text-text">
          {lib.policy.enabled ? 'Your organization chose the look' : 'Panel themes are turned off'}
        </h3>
        <p className="mt-1 text-body text-text-muted">
          {lib.policy.enabled
            ? 'Everyone here uses the same panel colours. An administrator can change that.'
            : 'They aren’t part of your workspace right now. An administrator can turn them on.'}
        </p>
        {lib.canManage ? (
          <Button className="mt-4" onClick={() => setTab('org')}>
            Open organization rules
          </Button>
        ) : null}
      </div>
    );

  return (
    <div className="flex min-h-full flex-col xl:h-full xl:min-h-0" data-testid="trinity-studio">
      <div className="flex flex-col gap-5 p-4 md:p-5 xl:min-h-0 xl:flex-1 xl:flex-row-reverse">
        <section aria-label="Preview" className="shrink-0 xl:w-[52%]">
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            <Segmented
              label="What to preview"
              value={view}
              onChange={setView}
              options={[
                { id: 'app', label: 'Full app' },
                { id: 'nav', label: 'Left' },
                { id: 'list', label: 'Middle' },
                { id: 'main', label: 'Right' },
              ]}
              testId="trinity-view"
            />
            <div className="flex gap-1" role="radiogroup" aria-label="Screen size">
              {(
                [
                  ['desktop', 'Desktop', Laptop],
                  ['tablet', 'Tablet', Tablet],
                  ['phone', 'Phone', Smartphone],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={device === id}
                  aria-label={label}
                  title={label}
                  onClick={() => setDevice(id)}
                  data-testid={`trinity-device-${id}`}
                  className={cn(
                    'flex size-9 items-center justify-center rounded-lg border',
                    device === id
                      ? 'border-accent bg-accent-soft text-text'
                      : 'border-border text-text-muted hover:text-text',
                  )}
                >
                  <Icon className="size-4" />
                </button>
              ))}
            </div>
          </div>
          <div className={cn(device === 'phone' && 'mx-auto max-w-[320px]')}>
            <TrinityPreview
              looks={looks}
              view={view}
              device={device}
              editing={tab === 'design' ? zone : null}
              onPickZone={setZone}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="min-w-0 flex-1 truncate text-label text-text" data-testid="draft-name">
              {current
                ? same(draft, current.zones)
                  ? current.name
                  : `${current.name}, changed`
                : same(draft, NOTHING)
                  ? 'SampConnect’s own look'
                  : 'Your own design'}
            </span>
            <label className="flex items-center gap-2 text-meta text-text-muted">
              All panels
              <select
                value={modes.size === 1 ? [...modes][0] : 'mixed'}
                onChange={(e) => {
                  const mode = e.target.value as ZoneMode;
                  setDraft(
                    Object.fromEntries(
                      ZONE_IDS.map((z) => [z, draft[z] ? { ...draft[z], mode } : null]),
                    ) as Draft,
                  );
                }}
                className="h-8 rounded-md border border-input-border bg-input px-2 text-meta text-text"
                data-testid="trinity-mode"
              >
                <option value="theme">As designed</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="system">Match my device</option>
                {modes.size > 1 ? (
                  <option value="mixed" disabled>
                    Mixed
                  </option>
                ) : null}
              </select>
            </label>
          </div>
          <p className="mt-1.5 flex items-center gap-1.5 text-meta text-text-subtle">
            <Eye className="size-3.5 shrink-0" aria-hidden /> Try it: choose a chat, open the menu,
            write a message. Text and icons are kept easy to read in every colour.
          </p>
        </section>

        <div className="min-w-0 flex-1 xl:overflow-y-auto xl:pr-2">
          {tab === 'design' ? (
            canDesign ? (
              <ZoneDesigner
                zone={zone}
                onZone={setZone}
                style={draft[zone]}
                onChange={(s) => setDraft({ ...draft, [zone]: s })}
                onReset={() => setDraft({ ...draft, [zone]: original(zone) })}
                saved={lib.colors}
                onSaved={(c) => void lib.saveColors(c)}
              />
            ) : (
              <p className="rounded-xl border border-border p-4 text-body text-text-muted">
                Your organization lets you choose from its ready-made themes. Designing your own
                colours is turned off.
              </p>
            )
          ) : tab === 'places' ? (
            <Places
              trinity={mine}
              places={places}
              onChange={setTrinity}
              onEdit={(zones) => {
                setDraft({ ...NOTHING, ...zones } as Draft);
                setTab('design');
              }}
            />
          ) : (
            <Gallery
              selected={ref}
              unchanged={!!current && same(draft, current.zones)}
              plain={same(draft, NOTHING)}
              appliedRef={refOf(applied)}
              onPick={(r) => {
                const t = r ? byRef(r) : null;
                setDraft(t ? { ...t.zones } : NOTHING);
              }}
            />
          )}
        </div>
      </div>

      {tab === 'places' ? null : (
        <footer
          className="sticky bottom-0 z-10 border-t border-border bg-surface px-4 py-3 md:px-5"
          data-testid="trinity-actions"
        >
          {naming ? (
            <form
              className="mb-3 flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                saveNew();
              }}
            >
              <input
                autoFocus
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                aria-label="Theme name"
                placeholder="Give it a name, like “Focus Mode”"
                className="h-9 min-w-52 flex-1 rounded-md border border-input-border bg-input px-3 text-label font-normal text-text"
                data-testid="trinity-name"
              />
              <Button
                type="submit"
                size="sm"
                disabled={!name.trim()}
                data-testid="trinity-save-name"
              >
                Save to My Themes
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setNaming(null)}>
                Not now
              </Button>
            </form>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
            <label className="flex items-center gap-2 text-meta text-text-muted">
              Use it in
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="h-9 max-w-[230px] rounded-md border border-input-border bg-input px-2 text-label font-normal text-text"
                data-testid="trinity-scope"
              >
                <option value="all">The whole app</option>
                <option value={`module:${here.module}`}>Only here: {here.label}</option>
                <optgroup label="One side">
                  {(['work', 'social', 'business'] as const).map((s) => (
                    <option key={s} value={`side:${s}`}>
                      {scopeName(`side:${s}`, places.modules)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Similar layouts">
                  <option value="layout:three">All sections with three panels</option>
                  <option value="layout:two">All sections with two panels</option>
                </optgroup>
                <optgroup label="One section">
                  {places.modules
                    .filter((m) => m.id !== here.module)
                    .map((m) => (
                      <option key={m.id} value={`module:${m.id}`}>
                        Only {m.label}
                      </option>
                    ))}
                </optgroup>
              </select>
            </label>
            <fieldset className={cn('items-center gap-3 md:flex', more ? 'flex' : 'hidden')}>
              <legend className="sr-only">Panels to change</legend>
              {ZONE_IDS.map((z) => (
                <label key={z} className="flex items-center gap-1.5 text-meta text-text">
                  <input
                    type="checkbox"
                    checked={chosen[z]}
                    onChange={(e) => setChosen({ ...chosen, [z]: e.target.checked })}
                    className="size-4 accent-[var(--sc-color-accent)]"
                    data-testid={`trinity-zone-${z}`}
                  />
                  {ZONE_LABELS[z].name}
                </label>
              ))}
            </fieldset>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="ghost"
                className="md:hidden"
                aria-expanded={more}
                onClick={() => setMore(!more)}
              >
                {more ? 'Less' : 'More'}
              </Button>
              {canDesign ? (
                <Button size="sm" variant="secondary" onClick={save} data-testid="trinity-save">
                  <Save /> Save combination
                </Button>
              ) : null}
              <Button
                size="sm"
                onClick={apply}
                disabled={!ZONE_IDS.some((z) => chosen[z])}
                data-testid="trinity-apply"
              >
                <Check /> Apply theme
              </Button>
            </div>
          </div>
          <div
            className={cn(
              'mt-2 flex-wrap gap-x-1 gap-y-1 text-meta md:flex',
              more ? 'flex' : 'hidden',
            )}
          >
            {canDesign ? (
              <>
                <Quiet
                  icon={Save}
                  onClick={() => {
                    setName('');
                    setNaming('new');
                  }}
                  testId="trinity-save-as"
                >
                  Save as new theme
                </Quiet>
                <Quiet icon={Copy} onClick={duplicate} testId="trinity-duplicate">
                  Duplicate theme
                </Quiet>
              </>
            ) : null}
            <Quiet
              icon={RotateCcw}
              onClick={() =>
                setDraft({
                  nav: original('nav'),
                  list: original('list'),
                  main: original('main'),
                })
              }
              testId="trinity-reset-all"
            >
              Reset all panels
            </Quiet>
            <Quiet icon={Undo2} onClick={cancel} disabled={!dirty} testId="trinity-cancel">
              Cancel changes
            </Quiet>
            <Quiet icon={RotateCcw} onClick={restore} testId="trinity-default">
              Restore SampConnect default
            </Quiet>
          </div>
        </footer>
      )}
    </div>
  );
}

function Quiet({
  icon: Icon,
  children,
  onClick,
  disabled,
  testId,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  testId: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-text-muted hover:bg-surface-raised hover:text-text disabled:opacity-50"
    >
      <Icon className="size-3.5" />
      {children}
    </button>
  );
}

/* ---------- Gallery ---------- */

const FILTERS = [
  { id: 'all', name: 'All' },
  { id: 'featured', name: 'Featured' },
  { id: 'combos', name: 'Three-zone combinations' },
  { id: 'mine', name: 'My Themes' },
  { id: 'favourites', name: 'Favourites' },
  { id: 'recent', name: 'Recently used' },
  { id: 'org', name: 'Organization' },
  ...ZONE_COLLECTIONS.filter((c) => c.id !== 'combos').map((c) => ({ id: c.id, name: c.name })),
] as const;

function Gallery({
  selected,
  unchanged,
  plain,
  appliedRef,
  onPick,
}: {
  selected: string | null;
  unchanged: boolean;
  plain: boolean;
  appliedRef: string | null;
  onPick: (ref: string | null) => void;
}) {
  const lib = useZoneThemes();
  const byRef = useThemeByRef();
  const { toast } = useToast();
  const [filter, setFilter] = React.useState<string>('all');
  const [q, setQ] = React.useState('');
  const [removing, setRemoving] = React.useState<string | null>(null);
  const allowed = lib.policy.collections;
  const library = ZONE_LIBRARY.filter((t) => !allowed || allowed.includes(t.collection));
  const libraryIds = new Set(library.map((t) => t.id));
  const usable = (r: string) => (r.includes(':') ? !!byRef(r) : libraryIds.has(r));
  const refs = (): string[] => {
    const mineRefs = lib.mine.map((t) => `my:${t.id}`).reverse();
    const orgRefs = lib.org.map((t) => `org:${t.id}`);
    if (q.trim()) return [...mineRefs, ...orgRefs, ...library.map((t) => t.id)];
    if (filter === 'mine') return mineRefs;
    if (filter === 'org') return orgRefs;
    if (filter === 'favourites') return lib.favourites.filter(usable);
    if (filter === 'recent') return lib.recent.filter(usable);
    if (filter === 'featured') return library.filter((t) => t.featured).map((t) => t.id);
    if (filter === 'all')
      return [
        ...orgRefs,
        ...library.filter((t) => t.featured).map((t) => t.id),
        ...library.filter((t) => !t.featured).map((t) => t.id),
      ];
    return library.filter((t) => t.collection === filter).map((t) => t.id);
  };
  const describe = (r: string) =>
    r.startsWith('my:')
      ? 'Made by you'
      : r.startsWith('org:')
        ? 'From your organization'
        : (zoneThemeDef(r)?.description ?? '');
  const needle = q.trim().toLowerCase();
  const list = refs()
    .map((r) => ({ ref: r, theme: byRef(r)! }))
    .filter((x) => x.theme)
    .filter((x) => !needle || `${x.theme.name} ${describe(x.ref)}`.toLowerCase().includes(needle));
  const EMPTY: Record<string, string> = {
    mine: 'Themes you save appear here. Design your panels, then choose Save combination.',
    favourites: 'Tap the heart on a theme to keep it here.',
    recent: 'Themes you apply appear here.',
    org: 'Your organization hasn’t added themes yet.',
  };
  return (
    <div data-testid="trinity-gallery">
      <label className="mb-3 flex h-9 items-center gap-2 rounded-md border border-border bg-surface-sunken px-2.5 focus-within:border-accent">
        <Search className="size-4 text-text-subtle" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a theme by name or colour"
          aria-label="Find a theme"
          className="min-w-0 flex-1 bg-transparent text-label font-normal text-text outline-none placeholder:text-text-subtle"
          data-testid="trinity-search"
        />
      </label>
      {needle ? null : (
        <div
          className="mb-4 flex flex-wrap gap-1.5"
          role="radiogroup"
          aria-label="Theme collection"
        >
          {FILTERS.filter(
            (f) =>
              !allowed ||
              !ZONE_COLLECTIONS.some((c) => c.id === f.id) ||
              allowed.includes(f.id as never),
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={filter === f.id}
              onClick={() => setFilter(f.id)}
              data-testid={`trinity-filter-${f.id}`}
              className={cn(
                'rounded-full border px-3 py-1 text-meta',
                filter === f.id
                  ? 'border-accent bg-accent-soft font-medium text-text'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {f.name}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 md:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3">
        {filter === 'all' && !needle ? (
          <Card
            name="SampConnect Default"
            hint="The app’s own look and your colour palette"
            zones={null}
            selected={plain}
            inUse={appliedRef === null && plain}
            onPick={() => onPick(null)}
            testId="theme-default"
          />
        ) : null}
        {list.map(({ ref, theme }) => (
          <Card
            key={ref}
            name={theme.name}
            hint={describe(ref)}
            zones={theme.zones}
            selected={selected === ref && unchanged}
            inUse={appliedRef === ref}
            onPick={() => onPick(ref)}
            favourite={lib.favourites.includes(ref)}
            onFavourite={() => void lib.toggleFavourite(ref)}
            onDelete={
              ref.startsWith('my:')
                ? () => {
                    if (removing !== ref) return setRemoving(ref);
                    setRemoving(null);
                    void lib.remove(ref.slice(3));
                    toast({ title: `“${theme.name}” deleted`, tone: 'info' });
                  }
                : undefined
            }
            confirming={removing === ref}
            testId={`theme-${ref}`}
          />
        ))}
      </div>
      {!list.length ? (
        <p className="py-10 text-center text-body text-text-muted">
          {needle ? 'No theme matches that. Try a colour, like “emerald”.' : EMPTY[filter]}
        </p>
      ) : null}
    </div>
  );
}

const NO_LOOKS = { nav: null, list: null, main: null } as const;

function Card({
  name,
  hint,
  zones,
  selected,
  inUse,
  onPick,
  favourite,
  onFavourite,
  onDelete,
  confirming,
  testId,
}: {
  name: string;
  hint: string;
  zones: FullZoneSet | null;
  selected: boolean;
  inUse: boolean;
  onPick: () => void;
  favourite?: boolean;
  onFavourite?: () => void;
  onDelete?: () => void;
  confirming?: boolean;
  testId: string;
}) {
  const looks = useZoneLooks(zones ?? NO_LOOKS);
  const small =
    'flex h-7 items-center justify-center rounded-full border border-border bg-surface text-text-muted shadow-sm transition-opacity hover:text-text focus-visible:opacity-100 group-hover:opacity-100';
  return (
    <div className="group relative min-w-0">
      <button
        type="button"
        onClick={onPick}
        aria-pressed={selected}
        data-testid={testId}
        className="block w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          className={cn(
            'block rounded-xl border-2 p-0.5 transition-[transform,border-color]',
            selected ? 'border-accent' : 'border-transparent group-hover:-translate-y-0.5',
          )}
        >
          <ZoneThumb looks={looks} className="h-[104px] border border-border" />
        </span>
        <span className="mt-1.5 flex items-center gap-1.5 px-1 text-label text-text">
          <span className="truncate">{name}</span>
          {inUse ? (
            <span className="shrink-0 rounded-full bg-accent-soft px-1.5 text-[10px] font-semibold text-accent">
              In use
            </span>
          ) : null}
        </span>
        <span className="block truncate px-1 text-meta text-text-subtle">{hint}</span>
      </button>
      <span className="absolute right-2.5 top-2.5 flex gap-1.5">
        {onDelete ? (
          <button
            type="button"
            onClick={onDelete}
            aria-label={confirming ? `Delete ${name} for good` : `Delete ${name}`}
            className={cn(
              small,
              confirming ? 'px-2.5 text-meta font-medium text-danger opacity-100' : 'w-7 opacity-0',
            )}
          >
            {confirming ? 'Delete?' : <Trash2 className="size-3.5" />}
          </button>
        ) : null}
        {onFavourite ? (
          <button
            type="button"
            onClick={onFavourite}
            aria-pressed={favourite}
            aria-label={favourite ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
            className={cn(small, 'w-7', favourite ? 'opacity-100' : 'opacity-0')}
          >
            <Heart className={cn('size-3.5', favourite && 'fill-[#E11D48] text-[#E11D48]')} />
          </button>
        ) : null}
      </span>
    </div>
  );
}

/* ---------- Where looks apply ---------- */

function Places({
  trinity,
  places,
  onChange,
  onEdit,
}: {
  trinity: Trinity | null;
  places: StudioPlaces;
  onChange: (t: Trinity | null) => void;
  onEdit: (z: ZoneSet) => void;
}) {
  const rules = [...(trinity?.rules ?? [])].reverse();
  return (
    <div data-testid="trinity-places">
      <Block
        title="Where your looks are used"
        hint="When two cover the same section, the one you applied last shows."
      >
        {rules.length ? (
          <ul className="flex flex-col gap-2">
            {rules.map((r) => (
              <PlaceRow
                key={r.scope}
                label={scopeName(r.scope, places.modules)}
                zones={r.zones}
                onEdit={() => onEdit(r.zones)}
                onRemove={() => trinity && onChange(removeZoneRule(trinity, r.scope))}
              />
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-border p-5 text-center text-body text-text-muted">
            The whole app uses SampConnect’s own look. Pick a theme and choose Apply to change it.
          </p>
        )}
        {rules.length >= TRINITY_RULES_MAX ? (
          <p className="mt-2 text-meta text-text-subtle">
            This is the most that can be kept. Applying another replaces the oldest.
          </p>
        ) : null}
      </Block>
      <Block title="Conversations">
        <label className="flex items-start justify-between gap-4 rounded-xl border border-border p-3">
          <span>
            <span className="block text-label text-text">
              Keep my chat theme in the right panel
            </span>
            <span className="block text-meta text-text-subtle">
              Off: messages take the right panel’s colours. A theme you set for one chat always
              shows in that chat.
            </span>
          </span>
          <Switch
            checked={trinity?.chatTheme === true}
            onChange={(on: boolean) =>
              onChange({ rules: trinity?.rules ?? [], ...(on ? { chatTheme: true } : {}) })
            }
            label="Keep my chat theme in the right panel"
          />
        </label>
      </Block>
    </div>
  );
}

function PlaceRow({
  label,
  zones,
  onEdit,
  onRemove,
}: {
  label: string;
  zones: ZoneSet;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const byRef = useThemeByRef();
  const looks = useZoneLooks({ ...NO_LOOKS, ...zones });
  const parts = ZONE_IDS.filter((z) => zones[z] !== undefined).map((z) => {
    const s = zones[z];
    const from = s ? (s.source ? byRef(s.source)?.name : null) : 'app look';
    return `${ZONE_LABELS[z].name}: ${from ?? 'your design'}`;
  });
  return (
    <li className="flex items-center gap-3 rounded-xl border border-border p-2.5">
      <ZoneThumb looks={looks} className="h-16 w-28 shrink-0 border border-border" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-label text-text">
          <MapPin className="size-3.5 text-accent" aria-hidden /> {label}
        </span>
        <span className="block text-meta text-text-subtle">{parts.join(' · ')}</span>
      </span>
      <Button size="sm" variant="ghost" onClick={onEdit}>
        Edit
      </Button>
      <Button size="sm" variant="ghost" onClick={onRemove} aria-label={`Remove from ${label}`}>
        Remove
      </Button>
    </li>
  );
}
