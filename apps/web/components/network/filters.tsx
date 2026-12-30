'use client';
import * as React from 'react';
import {
  BriefcaseBusiness,
  GraduationCap,
  Bookmark,
  Heart,
  Laptop,
  LayoutGrid,
  List,
  MapPin,
  Megaphone,
  RectangleHorizontal,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  UsersRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  PEOPLE_GROUPS,
  PEOPLE_SEGMENTS,
  PEOPLE_SEGMENT_LABELS,
  STATUS_FILTER_LABELS,
  joinValues,
  splitValues,
  type MyNetworkProfile,
  type NetworkLook,
  type NetworkView,
  type PeopleFilter,
  type PeopleGroup,
  type PeopleSegment,
  type PeopleSetup,
  type SavedSearch,
  type StatusFilter,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, cn } from '@sampledge/ui';
import { useNet, useNetwork } from '@/lib/network';
import { useAct } from './connect';
import { FilterPick, labelOf } from './filter-pick';

/**
 * Everything above the list of people (docs/discovery.md → Discover): one search box, quick filters
 * as chips, and the rest in a panel that opens when somebody asks for it.
 */

/** What people type themselves; everything else is chosen from a list (filter-pick.tsx). */
const FIELDS = [
  ['title', 'Role', 'Designer'],
  ['school', 'School or course', 'Any'],
  ['company', 'Company', 'Any'],
] as const;
type FieldKey = (typeof FIELDS)[number][0] | 'interest';
export type PickKey = Exclude<PeopleFilter, 'school' | 'company' | 'verified'>;
const PICKS: PickKey[] = [
  'attributes',
  'status',
  'countries',
  'regions',
  'cities',
  'titles',
  'departments',
  'industries',
  'sectors',
  'professions',
  'specialities',
  'experience',
  'skills',
  'languages',
];

export interface PeopleQuery {
  text: string;
  /** null: everyone. */
  segment: PeopleSegment | null;
  groups: PeopleGroup[];
  fields: Partial<Record<FieldKey, string>>;
  picks: Partial<Record<PickKey, string[]>>;
  /** Only people with a title that was checked. */
  verified: boolean;
  /** `best` is by the words; without words it is who joined last. */
  sort: 'best' | 'newest' | 'name';
}
export const NO_QUERY: PeopleQuery = {
  text: '',
  segment: null,
  groups: [],
  fields: {},
  picks: {},
  verified: false,
  sort: 'best',
};
const used = (q: PeopleQuery) =>
  Object.entries(q.fields).filter(([, v]) => v?.trim()) as [FieldKey, string][];
const picked = (q: PeopleQuery) =>
  PICKS.flatMap((k) => (q.picks[k] ?? []).map((v): [PickKey, string] => [k, v]));
/** How many filters are in use, the chips above the list not counted. */
const countOf = (q: PeopleQuery) => used(q).length + picked(q).length + (q.verified ? 1 : 0);
/** Whether somebody asked for anything; the order alone does not count. */
export const isAsked = (q: PeopleQuery) =>
  !!q.text.trim() || !!q.segment || q.groups.length > 0 || countOf(q) > 0;
export function queryString(q: PeopleQuery): string {
  const p = new URLSearchParams({ sort: q.sort });
  if (q.text.trim()) p.set('q', q.text.trim());
  if (q.segment) p.set('segment', q.segment);
  if (q.groups.length) p.set('groups', q.groups.join(','));
  for (const [k, v] of used(q)) p.set(k, v.trim());
  for (const k of PICKS) if (q.picks[k]?.length) p.set(k, joinValues(q.picks[k]));
  if (q.verified) p.set('verified', 'true');
  return p.toString();
}
/** The other way round, for a search that was saved. What is unknown by now is left out. */
export function fromQueryString(v: string): PeopleQuery {
  const p = new URLSearchParams(v);
  const segment = p.get('segment');
  const sort = p.get('sort');
  return {
    text: p.get('q') ?? '',
    segment: PEOPLE_SEGMENTS.find((s) => s === segment) ?? null,
    groups: PEOPLE_GROUPS.filter((g) => (p.get('groups') ?? '').split(',').includes(g)),
    fields: Object.fromEntries(
      (['title', 'school', 'company', 'interest'] as const).flatMap((k) =>
        p.get(k) ? [[k, p.get(k)!]] : [],
      ),
    ),
    picks: Object.fromEntries(
      PICKS.flatMap((k) => (p.get(k) ? [[k, splitValues(p.get(k)!)]] : [])),
    ),
    verified: p.get('verified') === 'true',
    sort: sort === 'name' || sort === 'newest' ? sort : 'best',
  };
}

const STATUS_CHIPS: { id: StatusFilter; icon: LucideIcon }[] = [
  { id: 'hiring', icon: Megaphone },
  { id: 'open_to_work', icon: BriefcaseBusiness },
  { id: 'freelance', icon: Laptop },
];
const CHIPS: { id: PeopleGroup; label: string; icon: LucideIcon }[] = [
  { id: 'new', label: 'New members', icon: Sparkles },
  { id: 'nearby', label: 'Location', icon: MapPin },
  { id: 'mutual', label: 'Mutual connections', icon: Users },
  { id: 'interests', label: 'Interests', icon: Heart },
  { id: 'education', label: 'Education', icon: GraduationCap },
];

const VIEWS: { id: NetworkView; label: string; icon: LucideIcon }[] = [
  { id: 'grid', label: 'Grid', icon: LayoutGrid },
  { id: 'list', label: 'List', icon: List },
  { id: 'cards', label: 'Cards', icon: RectangleHorizontal },
];

const VIEW_KEY = 'sampconnect.network-look';

/** How somebody likes to look at people: kept with their account, and on the device to start with. */
export function useNetworkLook() {
  const { data } = useNet<MyNetworkProfile>('/v1/network/me', ['profile']);
  const net = useNetwork();
  const [view, setView] = React.useState<NetworkView>(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      return VIEWS.find((x) => x.id === v)?.id ?? 'grid';
    } catch {
      return 'grid';
    }
  });
  const show = React.useCallback((v: NetworkView) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* storage blocked: the account still remembers it */
    }
  }, []);
  const saved = data?.look?.view;
  React.useEffect(() => {
    if (saved) show(saved);
  }, [saved, show]);
  const save = (look: Partial<NetworkLook>) =>
    net.act({
      method: 'PATCH',
      path: '/v1/network/me',
      body: { look },
      label: 'Update how you see people',
      scopes: ['profile'],
    });
  return {
    view,
    me: data,
    save,
    setView: (v: NetworkView) => {
      if (v === view) return;
      show(v);
      void save({ view: v }).catch(() => undefined);
    },
  };
}

export function ViewSwitch({
  value,
  onChange,
}: {
  value: NetworkView;
  onChange: (v: NetworkView) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Show as"
      className="flex shrink-0 rounded-full border border-border bg-surface p-0.5"
    >
      {VIEWS.map((v) => (
        <button
          key={v.id}
          type="button"
          aria-pressed={value === v.id}
          aria-label={v.label}
          title={v.label}
          onClick={() => onChange(v.id)}
          data-testid={`view-${v.id}`}
          className={cn(
            'grid size-8 place-items-center rounded-full transition-colors',
            value === v.id ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
          )}
        >
          <v.icon className="size-4" aria-hidden />
        </button>
      ))}
    </div>
  );
}

const pill =
  'flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta transition-[color,background-color,border-color,transform] active:scale-95';
const on = 'border-accent bg-accent text-accent-fg';
const off = 'border-border bg-surface text-text-muted hover:border-border-strong hover:text-text';

/** What this installation offers: the tabs, the filters and the attributes (MADP decides). */
export const usePeopleSetup = () =>
  useNet<PeopleSetup>('/v1/connect/people/setup', ['config', 'profile']).data;

export function PeopleToolbar({
  value: q,
  onChange,
  onNearby,
  search,
  end,
  tabs,
  other,
  children,
}: {
  value: PeopleQuery;
  onChange: (q: PeopleQuery) => void;
  /** Location was chosen while Nearby is off (undefined: it is on). */
  onNearby?: () => void;
  /** Another search box in place of the plain one. */
  search?: React.ReactNode;
  /** Behind the filters button. */
  end?: React.ReactNode;
  /** While somebody searches: what kind of result to show, in place of the tabs of people. */
  tabs?: React.ReactNode;
  /** Another filters button and chips (jobs) in place of the ones about people. */
  other?: { filters: React.ReactNode; chips: React.ReactNode };
  /** More at the foot of the filters panel. */
  children?: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const setup = usePeopleSetup();
  const act = useAct();
  const n = countOf(q);
  const flip = (g: PeopleGroup) => {
    if (g === 'nearby' && onNearby) return onNearby();
    onChange({
      ...q,
      groups: q.groups.includes(g) ? q.groups.filter((x) => x !== g) : [...q.groups, g],
    });
  };
  const set = (k: PickKey, values: string[]) =>
    onChange({ ...q, picks: { ...q.picks, [k]: values } });
  const status = q.picks.status ?? [];
  const clear = () => onChange({ ...NO_QUERY, text: q.text, segment: q.segment, sort: q.sort });
  // The chips above already say it; the line below holds the rest.
  const inUse: { key: string; label: string; remove: () => void }[] = [
    ...picked(q)
      .filter(([k, v]) => k !== 'status' || !STATUS_CHIPS.some((c) => c.id === v))
      .map(([k, v]) => ({
        key: k + v,
        label: labelOf(k, v, setup),
        remove: () => {
          const left = (q.picks[k] ?? []).filter((x) => x !== v);
          // Without its country a state or a city means nothing.
          onChange({
            ...q,
            picks: {
              ...q.picks,
              [k]: left,
              ...(k === 'countries' && !left.length ? { regions: [], cities: [] } : {}),
            },
          });
        },
      })),
    ...used(q).map(([k, v]) => ({
      key: k,
      label: v,
      remove: () => onChange({ ...q, fields: { ...q.fields, [k]: '' } }),
    })),
    ...(q.verified
      ? [
          {
            key: 'verified',
            label: 'Checked titles',
            remove: () => onChange({ ...q, verified: false }),
          },
        ]
      : []),
  ];
  const save = () => {
    const name =
      [
        q.text.trim(),
        q.segment ? PEOPLE_SEGMENT_LABELS[q.segment] : '',
        ...status.map((v) => labelOf('status', v)),
        ...inUse.map((x) => x.label),
      ]
        .filter((x, i, all) => x && all.indexOf(x) === i)
        .join(', ')
        .slice(0, 60) || 'My search';
    void act(
      'POST',
      'saved-searches',
      'Save this search',
      ['savedSearches'],
      { name: name.length < 2 ? `Search ${name}` : name, query: queryString(q) },
      'Saved. You find it under Filters.',
    );
  };
  return (
    <div className="flex flex-col gap-2.5" data-testid="people-toolbar">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          {search ?? <SearchBox value={q.text} onChange={(text) => onChange({ ...q, text })} />}
        </div>
        {other ? (
          other.filters
        ) : (
          <Button
            variant="secondary"
            aria-haspopup="dialog"
            aria-label={n ? `Filters, ${n} in use` : 'Filters'}
            onClick={() => setOpen(true)}
            data-testid="more-filters"
            className="h-11 shrink-0 rounded-full px-3.5"
          >
            <SlidersHorizontal /> <span className="hidden sm:inline">Filters</span>
            {n ? (
              <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-fg">
                {n}
              </span>
            ) : null}
          </Button>
        )}
        {end}
      </div>
      {tabs ??
        (setup?.segments.length ? (
          <div
            role="tablist"
            aria-label="People"
            className="scroll-fade-x -mx-1 flex gap-1 overflow-x-auto border-b border-border px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {[null, ...setup.segments].map((g) => (
              <button
                key={g ?? 'everyone'}
                type="button"
                role="tab"
                aria-selected={q.segment === g}
                // An attribute belongs to one tab.
                onClick={() =>
                  onChange({ ...q, segment: g, picks: { ...q.picks, attributes: [] } })
                }
                data-testid={`segment-${g ?? 'everyone'}`}
                className={cn(
                  'relative h-10 shrink-0 px-2.5 text-label transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-t-full',
                  q.segment === g
                    ? 'font-semibold text-text after:bg-accent'
                    : 'font-normal text-text-muted hover:text-text',
                )}
              >
                {g ? PEOPLE_SEGMENT_LABELS[g] : 'Everyone'}
              </button>
            ))}
          </div>
        ) : null)}
      {other ? (
        other.chips
      ) : (
        <>
          <div
            role="group"
            aria-label="Quick filters"
            className="scroll-fade-x -mx-1 flex snap-x gap-1.5 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <button
              type="button"
              aria-pressed={!q.groups.length && !n}
              onClick={clear}
              className={cn(pill, 'snap-start', !q.groups.length && !n ? on : off)}
              data-testid="chip-all"
            >
              <UsersRound className="size-3.5" aria-hidden /> All
            </button>
            {/* The tabs above the results already say Hiring and Freelancers. */}
            {!tabs && setup?.filters.includes('status')
              ? STATUS_CHIPS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={status.includes(c.id)}
                    onClick={() =>
                      set(
                        'status',
                        status.includes(c.id)
                          ? status.filter((x) => x !== c.id)
                          : [...status, c.id],
                      )
                    }
                    className={cn(pill, 'snap-start', status.includes(c.id) ? on : off)}
                    data-testid={`chip-${c.id}`}
                  >
                    <c.icon className="size-3.5" aria-hidden /> {STATUS_FILTER_LABELS[c.id]}
                  </button>
                ))
              : null}
            {CHIPS.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={q.groups.includes(c.id)}
                onClick={() => flip(c.id)}
                className={cn(pill, 'snap-start', q.groups.includes(c.id) ? on : off)}
                data-testid={`chip-${c.id}`}
              >
                <c.icon className="size-3.5" aria-hidden /> {c.label}
              </button>
            ))}
          </div>
          {isAsked(q) && (inUse.length || q.text.trim() || q.groups.length || status.length) ? (
            <div
              role="group"
              className="flex flex-wrap items-center gap-1.5"
              aria-label="Filters in use"
            >
              {inUse.map((x) => (
                <button
                  key={x.key}
                  type="button"
                  onClick={x.remove}
                  aria-label={`Remove filter ${x.label}`}
                  className="flex h-7 max-w-full items-center gap-1 rounded-full bg-accent-soft pe-2 ps-3 text-meta text-text"
                >
                  <span className="truncate">{x.label}</span>
                  <X className="size-3.5 shrink-0" aria-hidden />
                </button>
              ))}
              <Button
                size="sm"
                variant="ghost"
                className="rounded-full"
                onClick={save}
                data-testid="save-search"
              >
                <Bookmark /> Save search
              </Button>
              {inUse.length || q.groups.length || status.length ? (
                <Button size="sm" variant="ghost" className="rounded-full" onClick={clear}>
                  Clear all
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
      {open ? (
        <FiltersPanel value={q} setup={setup} onChange={onChange} onClose={() => setOpen(false)}>
          {children?.(() => setOpen(false))}
        </FiltersPanel>
      ) : null}
    </div>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute start-4 top-1/2 size-[18px] -translate-y-1/2 text-text-subtle"
        aria-hidden
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Name, skill, role, place, “hiring”"
        aria-label="Search people"
        data-testid="connect-search"
        data-shortcut="app.findHere"
        maxLength={80}
        className="h-11 w-full rounded-full border border-border bg-surface pe-3 ps-11 text-label font-normal text-text shadow-sm transition-shadow placeholder:text-text-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15"
      />
    </div>
  );
}

/** A panel from the side on a computer, from below on a phone. */
export const SHEET =
  'left-0 top-auto bottom-0 flex max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col rounded-b-none rounded-t-3xl p-5 data-[state=open]:animate-[sc-fade-in_180ms_ease-out] sm:left-auto sm:right-0 sm:top-0 sm:h-dvh sm:max-h-none sm:w-[380px] sm:rounded-none sm:rounded-s-3xl sm:p-6';

function FiltersPanel({
  value,
  setup,
  onChange,
  onClose,
  children,
}: {
  value: PeopleQuery;
  setup: PeopleSetup | undefined;
  onChange: (q: PeopleQuery) => void;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  const [draft, setDraft] = React.useState(value);
  const act = useAct();
  const saved = useNet<SavedSearch[]>('/v1/network/saved-searches', ['savedSearches']);
  const mine = (saved.data ?? []).filter((x) => x.kind === 'people');
  const has = (f: PeopleFilter) => !!setup?.filters.includes(f);
  const pick = (k: PickKey, values: string[]) =>
    setDraft((d) => ({
      ...d,
      picks: {
        ...d.picks,
        [k]: values,
        // Another country: its states and cities are chosen again.
        ...(k === 'countries'
          ? { regions: [], cities: [] }
          : k === 'regions'
            ? { cities: [] }
            : {}),
      },
    }));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Filters"
        className={SHEET}
        bodyClassName="flex min-h-0 flex-1 flex-col"
        data-testid="filters-panel"
      >
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            onChange(draft);
            onClose();
          }}
        >
          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 pb-4">
            {mine.length ? (
              <section aria-label="Saved searches">
                <h3 className="mb-1 text-meta font-semibold text-text-muted">Saved searches</h3>
                <ul className="flex flex-col gap-1">
                  {mine.map((x) => (
                    <li key={x.id} className="flex items-center gap-1 rounded-xl bg-surface-sunken">
                      <button
                        type="button"
                        onClick={() => {
                          onChange(fromQueryString(x.query));
                          onClose();
                        }}
                        className="min-h-10 min-w-0 flex-1 truncate rounded-xl px-3 text-start text-meta text-text"
                      >
                        {x.name}
                      </button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        className="rounded-full"
                        aria-label={`Delete ${x.name}`}
                        onClick={() =>
                          void act('DELETE', `saved-searches/${x.id}`, 'Delete a saved search', [
                            'savedSearches',
                          ])
                        }
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <div>
              {setup
                ? PICKS.filter(has).map((k) => (
                    <FilterPick
                      key={k}
                      id={k}
                      query={draft}
                      setup={setup}
                      onChange={(v) => pick(k, v)}
                    />
                  ))
                : null}
            </div>
            {has('verified') ? (
              <label className="flex items-center gap-2.5 px-1 text-label font-normal text-text">
                <input
                  type="checkbox"
                  checked={draft.verified}
                  onChange={(e) => setDraft({ ...draft, verified: e.target.checked })}
                  className="size-[18px] accent-[rgb(var(--color-accent))]"
                />
                Only professional titles that were checked
              </label>
            ) : null}
            {FIELDS.filter(([k]) => k === 'title' || has(k)).map(([k, label, example]) => (
              <label key={k} className="flex flex-col gap-1.5 px-1 text-meta text-text-muted">
                {label}
                <Input
                  value={draft.fields[k] ?? ''}
                  maxLength={60}
                  placeholder={example}
                  onChange={(e) =>
                    setDraft({ ...draft, fields: { ...draft.fields, [k]: e.target.value } })
                  }
                  className="rounded-xl"
                />
              </label>
            ))}
            {children}
          </div>
          <div className="flex gap-2 border-t border-border pt-4">
            <Button
              type="button"
              variant="ghost"
              className="rounded-full"
              onClick={() =>
                setDraft({
                  ...NO_QUERY,
                  text: draft.text,
                  segment: draft.segment,
                  sort: draft.sort,
                })
              }
            >
              Clear
            </Button>
            <Button type="submit" className="flex-1 rounded-full" data-testid="filters-show">
              Show people
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
