'use client';
import * as React from 'react';
import {
  BriefcaseBusiness,
  GraduationCap,
  Heart,
  LayoutGrid,
  List,
  MapPin,
  RectangleHorizontal,
  Search,
  SlidersHorizontal,
  Sparkles,
  Users,
  UsersRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  INDUSTRIES,
  listCountries,
  type MyNetworkProfile,
  type NetworkLook,
  type NetworkView,
  type PeopleGroup,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, cn } from '@sampledge/ui';
import { isConnect } from '@/lib/connect-mode';
import { useNet, useNetwork } from '@/lib/network';

/**
 * Everything above the list of people (docs/discovery.md → Discover): one search box, quick filters
 * as chips, and the rest in a panel that opens when somebody asks for it.
 */

const FIELDS = [
  ['interest', 'Interest or skill', 'Photography'],
  ['title', 'Role', 'Designer'],
  ['company', 'Organisation', 'Any'],
  ['school', 'School or course', 'Any'],
  ['city', 'City', 'Pune'],
] as const;
type FieldKey = (typeof FIELDS)[number][0] | 'industry' | 'country';

export interface PeopleQuery {
  text: string;
  groups: PeopleGroup[];
  fields: Partial<Record<FieldKey, string>>;
  sort: 'newest' | 'name';
}
export const NO_QUERY: PeopleQuery = { text: '', groups: [], fields: {}, sort: 'newest' };
const used = (q: PeopleQuery) =>
  Object.entries(q.fields).filter(([, v]) => v?.trim()) as [FieldKey, string][];
/** Whether somebody asked for anything; the order alone does not count. */
export const isAsked = (q: PeopleQuery) =>
  !!q.text.trim() || q.groups.length > 0 || used(q).length > 0;
export function queryString(q: PeopleQuery): string {
  const p = new URLSearchParams({ sort: q.sort });
  if (q.text.trim()) p.set('q', q.text.trim());
  if (q.groups.length) p.set('groups', q.groups.join(','));
  for (const [k, v] of used(q)) p.set(k, v.trim());
  return p.toString();
}

const CHIPS: { id: PeopleGroup; label: string; icon: LucideIcon }[] = [
  { id: 'interests', label: 'Interests', icon: Heart },
  { id: 'professionals', label: 'Professionals', icon: BriefcaseBusiness },
  { id: 'education', label: 'Education', icon: GraduationCap },
  { id: 'nearby', label: 'Location', icon: MapPin },
  { id: 'new', label: 'New members', icon: Sparkles },
  { id: 'mutual', label: 'Mutual connections', icon: Users },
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

export function PeopleToolbar({
  value: q,
  onChange,
  onNearby,
  search,
  end,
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
  /** More at the foot of the filters panel. */
  children?: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const fields = used(q);
  const flip = (g: PeopleGroup) => {
    if (g === 'nearby' && onNearby) return onNearby();
    onChange({
      ...q,
      groups: q.groups.includes(g) ? q.groups.filter((x) => x !== g) : [...q.groups, g],
    });
  };
  const clear = () => onChange({ ...NO_QUERY, text: q.text, sort: q.sort });
  return (
    <div className="flex flex-col gap-2.5" data-testid="people-toolbar">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          {search ?? <SearchBox value={q.text} onChange={(text) => onChange({ ...q, text })} />}
        </div>
        <Button
          variant="secondary"
          aria-haspopup="dialog"
          aria-label={fields.length ? `More filters, ${fields.length} in use` : 'More filters'}
          onClick={() => setOpen(true)}
          data-testid="more-filters"
          className="h-11 shrink-0 rounded-full px-3.5"
        >
          <SlidersHorizontal /> <span className="hidden sm:inline">More filters</span>
          {fields.length ? (
            <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-fg">
              {fields.length}
            </span>
          ) : null}
        </Button>
        {end}
      </div>
      <div
        role="group"
        aria-label="Quick filters"
        className="scroll-fade-x -mx-1 flex snap-x gap-1.5 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <button
          type="button"
          aria-pressed={!q.groups.length && !fields.length}
          onClick={clear}
          className={cn(pill, 'snap-start', !q.groups.length && !fields.length ? on : off)}
          data-testid="chip-all"
        >
          <UsersRound className="size-3.5" aria-hidden /> All
        </button>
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
      {fields.length ? (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Filters in use">
          {fields.map(([k, v]) => (
            <button
              key={k}
              type="button"
              onClick={() => onChange({ ...q, fields: { ...q.fields, [k]: '' } })}
              aria-label={`Remove filter ${v}`}
              className="flex h-7 max-w-full items-center gap-1 rounded-full bg-accent-soft pe-2 ps-3 text-meta text-text"
            >
              <span className="truncate">{k === 'country' ? countryName(v) : v}</span>
              <X className="size-3.5 shrink-0" aria-hidden />
            </button>
          ))}
          <Button size="sm" variant="ghost" className="rounded-full" onClick={clear}>
            Clear all
          </Button>
        </div>
      ) : null}
      {open ? (
        <FiltersPanel value={q} onChange={onChange} onClose={() => setOpen(false)}>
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
        placeholder="Name, interest, skill or work"
        aria-label="Search people"
        data-testid="connect-search"
        data-shortcut="app.findHere"
        maxLength={80}
        className="h-11 w-full rounded-full border border-border bg-surface pe-3 ps-11 text-label font-normal text-text shadow-sm transition-shadow placeholder:text-text-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15"
      />
    </div>
  );
}

const COUNTRIES = listCountries();
const countryName = (code: string) => COUNTRIES.find((c) => c.code === code)?.name ?? code;

/** A panel from the side on a computer, from below on a phone. */
export const SHEET =
  'left-0 top-auto bottom-0 flex max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col rounded-b-none rounded-t-3xl p-5 data-[state=open]:animate-[sc-fade-in_180ms_ease-out] sm:left-auto sm:right-0 sm:top-0 sm:h-dvh sm:max-h-none sm:w-[380px] sm:rounded-none sm:rounded-s-3xl sm:p-6';

function FiltersPanel({
  value,
  onChange,
  onClose,
  children,
}: {
  value: PeopleQuery;
  onChange: (q: PeopleQuery) => void;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  const [draft, setDraft] = React.useState(value);
  const set = (k: FieldKey, v: string) =>
    setDraft((d) => ({ ...d, fields: { ...d.fields, [k]: v } }));
  const select =
    'h-10 w-full rounded-xl border border-border bg-surface px-3 text-label font-normal text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="More filters"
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
          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-1 pb-4">
            <label className="flex flex-col gap-1.5 text-meta text-text-muted">
              Order
              <select
                className={select}
                value={draft.sort}
                onChange={(e) =>
                  setDraft({ ...draft, sort: e.target.value as PeopleQuery['sort'] })
                }
              >
                <option value="newest">Recently joined</option>
                <option value="name">A to Z</option>
              </select>
            </label>
            {FIELDS.filter(([k]) => k !== 'company' || !isConnect()).map(([k, label, example]) => (
              <label key={k} className="flex flex-col gap-1.5 text-meta text-text-muted">
                {label}
                <Input
                  value={draft.fields[k] ?? ''}
                  maxLength={60}
                  placeholder={example}
                  onChange={(e) => set(k, e.target.value)}
                  className="rounded-xl"
                />
              </label>
            ))}
            <label className="flex flex-col gap-1.5 text-meta text-text-muted">
              Industry
              <select
                className={select}
                value={draft.fields.industry ?? ''}
                onChange={(e) => set('industry', e.target.value)}
              >
                <option value="">Any</option>
                {INDUSTRIES.map((i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-meta text-text-muted">
              Country
              <select
                className={select}
                value={draft.fields.country ?? ''}
                onChange={(e) => set('country', e.target.value)}
              >
                <option value="">Any</option>
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {children}
          </div>
          <div className="flex gap-2 border-t border-border pt-4">
            <Button
              type="button"
              variant="ghost"
              className="rounded-full"
              onClick={() => setDraft({ ...NO_QUERY, text: draft.text })}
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
