'use client';
import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Save,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  LEARN_DAILY,
  LEARN_EFFECTS,
  LEARN_HOME,
  LEARN_MOTIONS,
  LEARN_NEXT,
  LEARN_PALETTES,
  LEARN_STATES,
  LearnArticleInputSchema,
  calendyDate,
  learnCategories,
  learnNorm,
  learnNumber,
  type LearnArticleInput,
  type LearnArticleRow,
  type LearnCategory,
  type LearnCountry,
  type LearnEffect,
  type LearnHomeId,
  type LearnMotion,
  type LearnPaletteId,
  type LearnPolicy,
  type LearnPolicyView,
  type LearnReport,
  type LearnState,
  type LearnTrend,
  type LearnUsage,
} from '@sampledge/contracts';
import { Badge, Button, Field, Input, StateView, Switch, Textarea, cn, useToast } from '@sampledge/ui'; // prettier-ignore
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { DEVICE_ZONE } from '@/lib/calendy';
import { loadCities, loadCountries, useLoaded } from '@/lib/learning';
import { CategoryCard } from '../learning/home';
import { KitRoot, paletteVars } from '../learning/kit';
import { errorText, usePlatformChange } from './api';
import { ConfirmDialog } from './confirm-dialog';
import { SpaceNumbers } from './learning-space';
import { LearningCoverage } from './learning-tab';

type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;
const PARTS = {
  look: 'Look and first page',
  articles: 'Articles',
  reports: 'Corrections',
  usage: 'Usage',
  coverage: 'Coverage and sources',
} as const;
type Part = keyof typeof PARTS;
const select =
  'h-10 rounded-md border border-input-border bg-input px-3 text-label text-text disabled:opacity-50';
const card = 'rounded-2xl border border-border bg-surface p-4 md:p-5';
const today = () => calendyDate(new Date(), DEVICE_ZONE);
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Console → Features & modules → Learning Hub (docs/learning-hub.md → Console). */
export function LearningTab({ online, canEdit }: { online: boolean; canEdit: boolean }) {
  const { getAccessToken } = useAuth();
  const [part, setPart] = React.useState<Part>(canEdit ? 'look' : 'coverage');
  const call = React.useCallback<Call>(
    async (method, path, body) =>
      apiRequest(method, `/v1/platform/learning/${path}`, { token: await getAccessToken(), body }),
    [getAccessToken],
  );
  return (
    <div className="space-y-5" data-testid="learning-desk">
      <p className="max-w-3xl text-label font-normal text-text-muted">
        Everything people see in the Learning Hub, on web and phone. To switch the hub or its 3D
        globe on or off, for everybody, a plan or one client, open Feature management.
      </p>
      {canEdit ? (
        <div role="tablist" aria-label="Learning Hub" className="flex flex-wrap gap-2">
          {(Object.keys(PARTS) as Part[]).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={part === p}
              onClick={() => setPart(p)}
              className={cn(
                'h-9 rounded-full border px-4 text-label',
                part === p
                  ? 'border-transparent bg-button text-button-fg'
                  : 'border-border bg-surface text-text-muted hover:text-text',
              )}
            >
              {PARTS[p]}
            </button>
          ))}
        </div>
      ) : null}
      {part === 'look' ? (
        <Look call={call} online={online} />
      ) : part === 'articles' ? (
        <Articles call={call} online={online} />
      ) : part === 'reports' ? (
        <Reports call={call} online={online} />
      ) : part === 'usage' ? (
        <Usage call={call} />
      ) : (
        <LearningCoverage />
      )}
    </div>
  );
}

/** Reads one address, again when another console changes something. */
function useDesk<T>(call: Call, path: string) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState('');
  const load = React.useCallback(
    () =>
      call<T>('GET', path).then(
        (d) => {
          setData(d);
          setError('');
        },
        (e) => setError(errorText(e)),
      ),
    [call, path],
  );
  React.useEffect(() => void load(), [load]);
  usePlatformChange(['content'], () => void load());
  return { data, setData, error, load };
}
const NotYet = ({ error, retry }: { error: string; retry: () => void }) =>
  error ? (
    <StateView
      state="error"
      title="This could not be loaded"
      description={error}
      action={<Button onClick={retry}>Try again</Button>}
    />
  ) : (
    <StateView state="loading" title="Loading…" />
  );

// ─── look and first page ────────────────────────────────────────────────────

const move = <T,>(list: T[], i: number, d: -1 | 1) => {
  const next = [...list];
  const [x] = next.splice(i, 1);
  next.splice(i + d, 0, x!);
  return next;
};
function Order({
  i,
  n,
  name,
  onMove,
}: {
  i: number;
  n: number;
  name: string;
  onMove: (d: -1 | 1) => void;
}) {
  return (
    <span className="flex">
      <Button
        size="icon"
        variant="ghost"
        disabled={!i}
        aria-label={`Move ${name} up`}
        onClick={() => onMove(-1)}
      >
        <ArrowUp aria-hidden />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        disabled={i === n - 1}
        aria-label={`Move ${name} down`}
        onClick={() => onMove(1)}
      >
        <ArrowDown aria-hidden />
      </Button>
    </span>
  );
}
function PalettePick({
  value,
  label,
  onChange,
}: {
  value: LearnPaletteId;
  label: string;
  onChange: (p: LearnPaletteId) => void;
}) {
  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden
        className="lh lh-line size-6 shrink-0 rounded-full"
        style={paletteVars(value)}
      />
      <select
        aria-label={label}
        className={cn(select, 'min-w-0 flex-1')}
        value={value}
        onChange={(e) => onChange(e.target.value as LearnPaletteId)}
      >
        {(Object.keys(LEARN_PALETTES) as LearnPaletteId[]).map((p) => (
          <option key={p} value={p}>
            {LEARN_PALETTES[p].label}
          </option>
        ))}
      </select>
    </span>
  );
}
function CountryPick({
  label,
  countries,
  onPick,
}: {
  label: string;
  countries: LearnCountry[];
  onPick: (code: string) => void;
}) {
  return (
    <select
      aria-label={label}
      className={select}
      value=""
      onChange={(e) => e.target.value && onPick(e.target.value)}
    >
      <option value="">{label}</option>
      {countries.map((c) => (
        <option key={c.code} value={c.code}>
          {c.name}
        </option>
      ))}
    </select>
  );
}
const Tag = ({ name, onRemove }: { name: string; onRemove: () => void }) => (
  <li className="flex items-center gap-1 rounded-full border border-border bg-surface-raised py-1 pl-3 pr-1 text-label text-text">
    {name}
    <button
      type="button"
      aria-label={`Remove ${name}`}
      onClick={onRemove}
      className="flex size-7 items-center justify-center rounded-full hover:bg-surface"
    >
      <X aria-hidden className="size-4" />
    </button>
  </li>
);

function Look({ call, online }: { call: Call; online: boolean }) {
  const { data: view, setData, error, load } = useDesk<LearnPolicyView>(call, 'policy');
  const [draft, setDraft] = React.useState<LearnPolicy | null>(null);
  const [busy, setBusy] = React.useState(false);
  const { toast } = useToast();
  const countries = useLoaded(loadCountries).data ?? [];
  const cities = useLoaded(loadCities).data;
  const [town, setTown] = React.useState('');
  const [name, setName] = React.useState('');
  const [day, setDay] = React.useState<{ date: string; kind: keyof typeof LEARN_DAILY }>({ date: today(), kind: 'country' }); // prettier-ignore
  React.useEffect(() => {
    if (view) setDraft((d) => d ?? view.policy);
  }, [view]);
  if (!view || !draft) return <NotYet error={error} retry={load} />;

  const set = (p: Partial<LearnPolicy>) => setDraft({ ...draft, ...p });
  const cats = learnCategories(draft);
  const nameOf = new Map(countries.map((c) => [c.code, c.name]));
  const rule = (id: string, p: Partial<LearnPolicy['categories'][string]>) =>
    set({
      categories: {
        ...draft.categories,
        [id]: { on: true, label: '', text: '', palette: null, ...draft.categories[id], ...p },
      },
    });
  const change = (
    c: LearnCategory,
    p: { on?: boolean; label?: string; text?: string; palette?: LearnPaletteId },
  ) =>
    c.module
      ? rule(c.id, p)
      : set({ own: draft.own.map((o) => (o.id === c.id ? { ...o, ...p } : o)) });
  const home: { id: LearnHomeId; on: boolean }[] = [
    ...draft.home,
    ...(Object.keys(LEARN_HOME) as LearnHomeId[])
      .filter((id) => !draft.home.some((h) => h.id === id))
      .map((id) => ({ id, on: true })),
  ];
  const dirty = JSON.stringify(draft) !== JSON.stringify(view.policy);
  const slug = learnNorm(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); // prettier-ignore
  const taken = cats.some((c) => c.id === slug);
  const found =
    town.trim().length > 1 && cities
      ? cities.filter((c) => learnNorm(c.name).startsWith(learnNorm(town))).slice(0, 8)
      : [];
  const save = async () => {
    setBusy(true);
    try {
      const v = await call<LearnPolicyView>('PUT', 'policy', draft);
      setData(v);
      setDraft(v.policy);
      toast({ title: 'Saved. Every open Learning Hub follows now.' });
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5 pb-20">
      <section className={card}>
        <h2 className="text-h3 text-text">Categories</h2>
        <p className="mt-1 text-label font-normal text-text-muted">
          Order, words, colours and visibility. An empty name or text uses the standard one.
        </p>
        <ul className="mt-3 divide-y divide-border">
          {cats.map((c, i) => {
            const own = c.module ? draft.categories[c.id] : c;
            return (
              <li
                key={c.id}
                className="grid items-center gap-2 py-3 md:grid-cols-[5rem_1fr_1.4fr_13rem_auto]"
              >
                <Order
                  i={i}
                  n={cats.length}
                  name={c.label}
                  onMove={(d) =>
                    set({
                      order: move(
                        cats.map((x) => x.id),
                        i,
                        d,
                      ),
                    })
                  }
                />
                <Input
                  aria-label={`Name of ${c.label}`}
                  value={own?.label ?? ''}
                  placeholder={c.label}
                  maxLength={40}
                  onChange={(e) => change(c, { label: e.target.value })}
                />
                <Input
                  aria-label={`Text of ${c.label}`}
                  value={own?.text ?? ''}
                  placeholder={c.text}
                  maxLength={120}
                  onChange={(e) => change(c, { text: e.target.value })}
                />
                <PalettePick
                  label={`Colours of ${c.label}`}
                  value={c.palette}
                  onChange={(palette) => change(c, { palette })}
                />
                <span className="flex items-center justify-end gap-1">
                  <Switch
                    label={`Show ${c.label}`}
                    checked={c.on}
                    onChange={(on) => change(c, { on })}
                  />
                  {c.module ? null : (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Delete ${c.label}`}
                      onClick={() =>
                        set({
                          own: draft.own.filter((o) => o.id !== c.id),
                          order: draft.order.filter((x) => x !== c.id),
                        })
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim().length < 2 || !slug || taken) return;
            set({
              own: [
                ...draft.own,
                { id: slug, label: name.trim(), text: '', palette: 'ocean', on: true },
              ],
            });
            setName('');
          }}
        >
          <Input
            aria-label="Name of a new category"
            placeholder="A new category for your articles"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            className="max-w-xs"
          />
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            disabled={name.trim().length < 2 || !slug || taken || draft.own.length >= 20}
          >
            <Plus aria-hidden /> Add
          </Button>
          {taken && name ? (
            <span className="text-label text-danger">This name is taken</span>
          ) : null}
        </form>
        <details className="mt-4">
          <summary className="cursor-pointer text-label text-text">
            See the cards as people will
          </summary>
          <KitRoot policy={draft}>
            <ul className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {cats
                .filter((c) => c.on)
                .map((c) => (
                  <li key={c.id} className="flex" inert>
                    <CategoryCard c={c} onOpen={() => undefined} />
                  </li>
                ))}
            </ul>
          </KitRoot>
        </details>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}>
          <h2 className="text-h3 text-text">First page</h2>
          <p className="mt-1 text-label font-normal text-text-muted">
            “Popular this week” only shows when enough people really opened something.
          </p>
          <ul className="mt-2 divide-y divide-border">
            {home.map((h, i) => (
              <li key={h.id} className="flex items-center gap-2 py-1.5">
                <Order
                  i={i}
                  n={home.length}
                  name={LEARN_HOME[h.id]}
                  onMove={(d) => set({ home: move(home, i, d) })}
                />
                <span className="flex-1 text-label text-text">{LEARN_HOME[h.id]}</span>
                <Switch
                  label={`Show ${LEARN_HOME[h.id]}`}
                  checked={h.on}
                  onChange={(on) =>
                    set({ home: home.map((x) => (x.id === h.id ? { ...x, on } : x)) })
                  }
                />
              </li>
            ))}
          </ul>
        </section>
        <section className={card}>
          <h2 className="text-h3 text-text">Movement</h2>
          <p className="mt-1 text-label font-normal text-text-muted">
            People who ask their device or SampConnect for less movement always get none.
          </p>
          <div role="radiogroup" aria-label="Movement" className="mt-3 flex gap-2">
            {(Object.keys(LEARN_MOTIONS) as LearnMotion[]).map((m) => (
              <Button
                key={m}
                size="sm"
                role="radio"
                aria-checked={draft.motion === m}
                variant={draft.motion === m ? 'primary' : 'secondary'}
                onClick={() => set({ motion: m })}
              >
                {LEARN_MOTIONS[m]}
              </Button>
            ))}
          </div>
          <ul className="mt-3 divide-y divide-border">
            {(Object.keys(LEARN_EFFECTS) as LearnEffect[]).map((k) => (
              <li
                key={k}
                className="flex items-center justify-between gap-3 py-2 text-label text-text"
              >
                {LEARN_EFFECTS[k]}
                <Switch
                  label={LEARN_EFFECTS[k]}
                  checked={draft.effects[k]}
                  disabled={draft.motion === 'off'}
                  onChange={(on) => set({ effects: { ...draft.effects, [k]: on } })}
                />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className={card}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-h3 text-text">Banner</h2>
          <Switch
            label="Show the banner"
            checked={draft.banner.on}
            onChange={(on) => set({ banner: { ...draft.banner, on } })}
          />
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <Field
            label="Title"
            htmlFor="lb-title"
            error={
              draft.banner.on && !draft.banner.title
                ? 'Without a title the banner stays hidden'
                : undefined
            }
          >
            <Input
              id="lb-title"
              maxLength={80}
              value={draft.banner.title}
              onChange={(e) => set({ banner: { ...draft.banner, title: e.target.value } })}
            />
          </Field>
          <Field label="Text" htmlFor="lb-text">
            <Input
              id="lb-text"
              maxLength={200}
              value={draft.banner.text}
              onChange={(e) => set({ banner: { ...draft.banner, text: e.target.value } })}
            />
          </Field>
          <Field label="Opens" htmlFor="lb-opens">
            <select
              id="lb-opens"
              className={select}
              value={draft.banner.opens}
              onChange={(e) => set({ banner: { ...draft.banner, opens: e.target.value } })}
            >
              <option value="">Nothing</option>
              <optgroup label="Categories">
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Countries">
                {countries.map((c) => (
                  <option key={c.code} value={`country:${c.code}`}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Colours" htmlFor="lb-colours">
              <PalettePick
                label="Colours of the banner"
                value={draft.banner.palette}
                onChange={(palette) => set({ banner: { ...draft.banner, palette } })}
              />
            </Field>
            <Field label="Last day (optional)" htmlFor="lb-until">
              <Input
                id="lb-until"
                type="date"
                value={draft.banner.until ?? ''}
                onChange={(e) =>
                  set({ banner: { ...draft.banner, until: e.target.value || null } })
                }
              />
            </Field>
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}>
          <h2 className="text-h3 text-text">Featured places</h2>
          <p className="mt-1 text-label font-normal text-text-muted">
            Up to 12 countries and 12 cities. Without any, the hub shows another choice from the
            whole world every day.
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {draft.featured.countries.map((c) => (
              <Tag
                key={c}
                name={nameOf.get(c) ?? c}
                onRemove={() =>
                  set({
                    featured: {
                      ...draft.featured,
                      countries: draft.featured.countries.filter((x) => x !== c),
                    },
                  })
                }
              />
            ))}
            {draft.featured.cities.map(([n, c]) => (
              <Tag
                key={`${n}${c}`}
                name={`${n}, ${nameOf.get(c) ?? c}`}
                onRemove={() =>
                  set({
                    featured: {
                      ...draft.featured,
                      cities: draft.featured.cities.filter((x) => x[0] !== n || x[1] !== c),
                    },
                  })
                }
              />
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            {draft.featured.countries.length < 12 ? (
              <CountryPick
                label="Add a country"
                countries={countries.filter((c) => !draft.featured.countries.includes(c.code))}
                onPick={(c) =>
                  set({
                    featured: { ...draft.featured, countries: [...draft.featured.countries, c] },
                  })
                }
              />
            ) : null}
            {draft.featured.cities.length < 12 ? (
              <Input
                type="search"
                aria-label="Find a city to add"
                placeholder="Find a city to add"
                value={town}
                onChange={(e) => setTown(e.target.value)}
                className="max-w-52"
              />
            ) : null}
          </div>
          {found.length ? (
            <ul className="mt-2 flex flex-wrap gap-2">
              {found.map((c) => (
                <li key={`${c.name}${c.country}${c.at}`}>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={draft.featured.cities.some(
                      (x) => x[0] === c.name && x[1] === c.country,
                    )}
                    onClick={() => {
                      set({
                        featured: {
                          ...draft.featured,
                          cities: [...draft.featured.cities, [c.name, c.country]],
                        },
                      });
                      setTown('');
                    }}
                  >
                    <Plus aria-hidden /> {c.name}, {nameOf.get(c.country) ?? c.country}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
        <section className={card}>
          <h2 className="text-h3 text-text">Chosen days</h2>
          <p className="mt-1 text-label font-normal text-text-muted">
            Your own country or flag of the day for a date. All other days are chosen by themselves.
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {[...draft.daily]
              .sort((a, b) => a.date.localeCompare(b.date))
              .map((d) => (
                <Tag
                  key={`${d.date}${d.kind}`}
                  name={`${d.date}: ${LEARN_DAILY[d.kind]}, ${nameOf.get(d.country) ?? d.country}`}
                  onRemove={() =>
                    set({
                      daily: draft.daily.filter((x) => x.date !== d.date || x.kind !== d.kind),
                    })
                  }
                />
              ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Input
              type="date"
              aria-label="Date"
              value={day.date}
              min={today()}
              onChange={(e) => setDay({ ...day, date: e.target.value })}
              className="w-auto"
            />
            <select
              aria-label="What to choose"
              className={select}
              value={day.kind}
              onChange={(e) => setDay({ ...day, kind: e.target.value as keyof typeof LEARN_DAILY })}
            >
              {Object.entries(LEARN_DAILY).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            {day.date ? (
              <CountryPick
                label="Choose a country"
                countries={countries.filter((c) => c.status === 'un')}
                onPick={(country) =>
                  set({
                    daily: [
                      ...draft.daily.filter(
                        (x) => (x.date !== day.date || x.kind !== day.kind) && x.date >= today(),
                      ),
                      { ...day, country },
                    ],
                  })
                }
              />
            ) : null}
          </div>
        </section>
      </div>

      <SpaceNumbers
        policy={draft}
        onChange={(solar) => set({ solar })}
        select={select}
        card={card}
      />

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-3 shadow-lg">
        <p className="flex-1 text-label font-normal text-text-muted" role="status">
          {dirty
            ? 'You have changes that nobody sees yet.'
            : view.updatedAt
              ? `Last changed ${when(view.updatedAt)}`
              : 'The standard look.'}
        </p>
        <Button
          size="sm"
          variant="ghost"
          disabled={!dirty || busy}
          onClick={() => setDraft(view.policy)}
        >
          <Undo2 aria-hidden /> Discard
        </Button>
        <Button
          size="sm"
          disabled={!dirty || busy || !online}
          onClick={() => void save()}
          data-testid="learning-save"
        >
          <Save aria-hidden /> Save for everybody
        </Button>
      </div>
    </div>
  );
}

// ─── articles ───────────────────────────────────────────────────────────────

const TONE: Record<LearnState, 'neutral' | 'warning' | 'accent' | 'success'> = {
  draft: 'neutral', review: 'warning', approved: 'accent', published: 'success', archived: 'neutral',
}; // prettier-ignore
const STEP: Record<LearnState, string> = {
  draft: 'Back to draft', review: 'Send to review', approved: 'Approve', published: 'Publish', archived: 'Archive',
}; // prettier-ignore

function Articles({ call, online }: { call: Call; online: boolean }) {
  const { data, error, load } = useDesk<LearnArticleRow[]>(call, 'articles');
  const policy = useDesk<LearnPolicyView>(call, 'policy').data?.policy;
  const [state, setState] = React.useState<LearnState | ''>('');
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState<LearnArticleRow | 'new' | null>(null);
  const [remove, setRemove] = React.useState<LearnArticleRow | null>(null);
  const [note, setNote] = React.useState<{ id: string; text: string } | null>(null);
  const { toast } = useToast();
  if (!data || !policy) return <NotYet error={error} retry={load} />;
  const cats = learnCategories(policy);
  if (open)
    return (
      <ArticleForm
        article={open === 'new' ? null : open}
        cats={cats}
        online={online}
        onClose={() => setOpen(null)}
        onSave={async (body) => {
          if (open === 'new') await call('POST', 'articles', body);
          else await call('PUT', `articles/${open.id}?version=${open.version}`, body);
          toast({ title: 'Saved as a draft. Send it to review when it is ready.' });
          setOpen(null);
          void load();
        }}
      />
    );
  const word = learnNorm(q);
  const list = data.filter(
    (a) =>
      (!state || a.state === state) &&
      (!word || learnNorm(`${a.title} ${a.summary}`).includes(word)),
  );
  const step = (a: LearnArticleRow, to: LearnState) =>
    call('POST', `articles/${a.id}/state`, {
      state: to,
      version: a.version,
      note: note?.id === a.id ? note.text : '',
    }).then(
      () => {
        setNote(null);
        void load();
      },
      (e) => {
        toast({ title: errorText(e), tone: 'danger' });
        void load();
      },
    );
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-label font-normal text-text-muted">
        Articles need a source. They go from draft to review, then approved, then published; any
        change to the words starts again at draft. Nobody outside the console sees them before that.
      </p>
      <div className="flex flex-wrap gap-2">
        <Input
          type="search"
          aria-label="Find an article"
          placeholder="Find an article"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-56"
        />
        <select
          aria-label="Status"
          className={select}
          value={state}
          onChange={(e) => setState(e.target.value as LearnState | '')}
        >
          <option value="">Every status</option>
          {(Object.keys(LEARN_STATES) as LearnState[]).map((s) => (
            <option key={s} value={s}>
              {LEARN_STATES[s]} ({data.filter((a) => a.state === s).length})
            </option>
          ))}
        </select>
        <Button
          className="ml-auto"
          onClick={() => setOpen('new')}
          data-testid="learning-new-article"
        >
          <Plus aria-hidden /> New article
        </Button>
      </div>
      {list.length ? (
        <ul className="space-y-3">
          {list.map((a) => (
            <li key={a.id} className={card} data-testid="learning-article">
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="text-body font-semibold text-text">{a.title}</p>
                  <p className="text-label font-normal text-text-muted">{a.summary}</p>
                  <p className="mt-1 text-meta font-normal text-text-subtle">
                    {cats.find((c) => c.id === a.category)?.label ?? a.category} · {a.source.name},
                    checked {a.source.checked} · changed {when(a.updatedAt)}
                  </p>
                </div>
                <Badge tone={TONE[a.state]}>{LEARN_STATES[a.state]}</Badge>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {LEARN_NEXT[a.state].map((to, i) => (
                  <Button
                    key={to}
                    size="sm"
                    variant={i ? 'secondary' : 'primary'}
                    disabled={!online}
                    onClick={() => void step(a, to)}
                  >
                    {STEP[to]}
                  </Button>
                ))}
                <Button size="sm" variant="ghost" onClick={() => setOpen(a)}>
                  <Pencil aria-hidden /> Read and edit
                </Button>
                {a.state === 'archived' ? (
                  <Button size="sm" variant="ghost" onClick={() => setRemove(a)}>
                    <Trash2 aria-hidden /> Delete
                  </Button>
                ) : null}
                <Input
                  aria-label={`Note for the history of ${a.title}`}
                  placeholder="Note for the history"
                  maxLength={300}
                  value={note?.id === a.id ? note.text : ''}
                  onChange={(e) => setNote({ id: a.id, text: e.target.value })}
                  className="h-8 max-w-56"
                />
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-meta text-text-muted">History</summary>
                <ul className="mt-1 space-y-1">
                  {[...a.history].reverse().map((h, i) => (
                    <li key={i} className="text-meta font-normal text-text-muted">
                      {when(h.at)} · {LEARN_STATES[h.state]} · {h.by}
                      {h.note ? ` · ${h.note}` : ''}
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <StateView
          state="empty"
          title={data.length ? 'Nothing matches' : 'No articles yet'}
          description={
            data.length
              ? 'Try another word or status.'
              : 'Write the first one about a country, a tradition or an idea.'
          }
        />
      )}
      {remove ? (
        <ConfirmDialog
          title="Delete this article?"
          what={`“${remove.title}” and its history are deleted for good.`}
          action="Delete"
          needsReason={false}
          onClose={() => setRemove(null)}
          onConfirm={() => call('DELETE', `articles/${remove.id}`).then(load)}
        />
      ) : null}
    </div>
  );
}

const EMPTY: LearnArticleInput = {
  category: 'facts', title: '', summary: '', body: '', countries: [], year: '', pinned: false,
  source: { name: '', url: '', licence: '', checked: '' },
}; // prettier-ignore
function ArticleForm({
  article,
  cats,
  online,
  onClose,
  onSave,
}: {
  article: LearnArticleRow | null;
  cats: LearnCategory[];
  online: boolean;
  onClose: () => void;
  onSave: (a: LearnArticleInput) => Promise<void>;
}) {
  const countries = useLoaded(loadCountries).data ?? [];
  const [a, setA] = React.useState<LearnArticleInput>(() => {
    if (!article) return { ...EMPTY, source: { ...EMPTY.source, checked: today() } };
    const { category, title, summary, body, countries: cc, year, pinned, source } = article;
    return { category, title, summary, body, countries: cc, year, pinned, source };
  });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const source = (p: Partial<LearnArticleInput['source']>) =>
    setA({ ...a, source: { ...a.source, ...p } });
  const save = async () => {
    const r = LearnArticleInputSchema.safeParse(a);
    if (!r.success)
      return setErrors(
        Object.fromEntries(
          r.error.issues.map((i) => [
            i.path.join('.'),
            i.code === 'too_small' ? `Write at least ${i.minimum} characters` : i.message,
          ]),
        ),
      );
    setBusy(true);
    setErrors({});
    try {
      await onSave(r.data);
    } catch (e) {
      setErrors({ form: errorText(e) });
      setBusy(false);
    }
  };
  return (
    <form
      className={cn(card, 'space-y-4')}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h2 className="text-h3 text-text">{article ? 'Edit article' : 'New article'}</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Title" htmlFor="la-title" error={errors.title}>
          <Input
            id="la-title"
            maxLength={120}
            value={a.title}
            onChange={(e) => setA({ ...a, title: e.target.value })}
          />
        </Field>
        <Field label="Category" htmlFor="la-cat" error={errors.category}>
          <select
            id="la-cat"
            className={select}
            value={a.category}
            onChange={(e) => setA({ ...a, category: e.target.value })}
          >
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Short text" htmlFor="la-sum" error={errors.summary} hint="Shown on the card">
        <Textarea
          id="la-sum"
          rows={2}
          maxLength={300}
          value={a.summary}
          onChange={(e) => setA({ ...a, summary: e.target.value })}
        />
      </Field>
      <Field
        label="Article"
        htmlFor="la-body"
        error={errors.body}
        hint="Plain text in neutral words. An empty line starts a new paragraph."
      >
        <Textarea
          id="la-body"
          rows={12}
          maxLength={12000}
          value={a.body}
          onChange={(e) => setA({ ...a, body: e.target.value })}
        />
      </Field>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Countries it is about" htmlFor="la-cc">
          <div className="flex flex-wrap items-center gap-2">
            <ul className="contents">
              {a.countries.map((c) => (
                <Tag
                  key={c}
                  name={countries.find((x) => x.code === c)?.name ?? c}
                  onRemove={() => setA({ ...a, countries: a.countries.filter((x) => x !== c) })}
                />
              ))}
            </ul>
            {a.countries.length < 20 ? (
              <CountryPick
                label="Add a country"
                countries={countries.filter((c) => !a.countries.includes(c.code))}
                onPick={(c) => setA({ ...a, countries: [...a.countries, c] })}
              />
            ) : null}
          </div>
        </Field>
        <Field label="Year or period (optional)" htmlFor="la-year" error={errors.year}>
          <Input
            id="la-year"
            maxLength={40}
            value={a.year}
            onChange={(e) => setA({ ...a, year: e.target.value })}
          />
        </Field>
      </div>
      <fieldset className="grid gap-4 rounded-xl border border-border p-4 md:grid-cols-2">
        <legend className="px-1 text-label text-text">Source</legend>
        <Field label="Name" htmlFor="la-sn" error={errors['source.name']}>
          <Input
            id="la-sn"
            maxLength={160}
            value={a.source.name}
            onChange={(e) => source({ name: e.target.value })}
          />
        </Field>
        <Field label="Address" htmlFor="la-su" error={errors['source.url']}>
          <Input
            id="la-su"
            type="url"
            placeholder="https://"
            value={a.source.url}
            onChange={(e) => source({ url: e.target.value })}
          />
        </Field>
        <Field
          label="Licence or permission"
          htmlFor="la-sl"
          error={errors['source.licence']}
          hint="For example: facts only, own words"
        >
          <Input
            id="la-sl"
            maxLength={80}
            value={a.source.licence}
            onChange={(e) => source({ licence: e.target.value })}
          />
        </Field>
        <Field label="Compared with the source on" htmlFor="la-sc" error={errors['source.checked']}>
          <Input
            id="la-sc"
            type="date"
            max={today()}
            value={a.source.checked}
            onChange={(e) => source({ checked: e.target.value })}
          />
        </Field>
      </fieldset>
      <label className="flex items-center gap-3 text-label text-text">
        <Switch
          label="First on the hub’s first page"
          checked={a.pinned}
          onChange={(pinned) => setA({ ...a, pinned })}
        />
        First on the hub’s first page
      </label>
      {article && article.state !== 'draft' ? (
        <p className="text-label font-normal text-text-muted">
          Saving takes the article back to draft
          {article.state === 'published'
            ? ', so people no longer see it until it is published again'
            : ''}
          .
        </p>
      ) : null}
      {errors.form ? (
        <p role="alert" className="text-label text-danger">
          {errors.form}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !online}>
          <Save aria-hidden /> Save as draft
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// ─── corrections ────────────────────────────────────────────────────────────

function Reports({ call, online }: { call: Call; online: boolean }) {
  const { data, error, load } = useDesk<LearnReport[]>(call, 'reports');
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  const { toast } = useToast();
  if (!data) return <NotYet error={error} retry={load} />;
  if (!data.length)
    return (
      <StateView
        state="empty"
        title="No corrections"
        description="When somebody presses “Report a mistake” in the hub, it shows here. You never see who sent it."
      />
    );
  const answer = (r: LearnReport, open: boolean) =>
    call('PATCH', `reports/${r.id}`, { open, note: notes[r.id] ?? r.note }).then(
      () => void load(),
      (e) => toast({ title: errorText(e), tone: 'danger' }),
    );
  return (
    <ul className="space-y-3">
      {data.map((r) => (
        <li key={r.id} className={cn(card, !r.open && 'opacity-75')} data-testid="learning-report">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="text-body font-semibold text-text">{r.about}</p>
            <Badge tone={r.open ? 'warning' : 'neutral'}>{r.open ? 'Open' : 'Handled'}</Badge>
          </div>
          <p className="mt-1 whitespace-pre-line text-body text-text">{r.text}</p>
          <p className="mt-1 text-meta font-normal text-text-subtle">
            {when(r.createdAt)}
            {r.item ? ` · ${r.item}` : ''}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Input
              aria-label={`What you did about ${r.about}`}
              placeholder="What you did about it"
              maxLength={300}
              value={notes[r.id] ?? r.note}
              onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
              className="max-w-sm"
            />
            <Button variant="secondary" disabled={!online} onClick={() => void answer(r, !r.open)}>
              {r.open ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              {r.open ? 'Mark as handled' : 'Open again'}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

// ─── usage ──────────────────────────────────────────────────────────────────

function Usage({ call }: { call: Call }) {
  const { data: u, error, load } = useDesk<LearnUsage>(call, 'usage');
  const policy = useDesk<LearnPolicyView>(call, 'policy').data?.policy;
  const countries = useLoaded(loadCountries).data ?? [];
  if (!u || !policy) return <NotYet error={error} retry={load} />;
  const cats = learnCategories(policy);
  const nameOf = (t: string) =>
    t.startsWith('country:')
      ? (countries.find((c) => c.code === t.slice(8))?.name ?? t.slice(8))
      : (cats.find((c) => c.id === t)?.label ?? t);
  const tiles: [string, string, string?][] = [
    ['Opened in 30 days', learnNumber(u.days.reduce((n, d) => n + d.opens, 0)), 'Categories and countries'],
    ['Learners this week', learnNumber(u.learners.week)],
    ['Learners this month', learnNumber(u.learners.month)],
    ['Quiz rounds finished', learnNumber(u.rounds)],
    ['Answers', learnNumber(u.answered), u.answered ? `${Math.round((u.right / u.answered) * 100)}% right` : undefined],
    ['Open corrections', learnNumber(u.openReports)],
  ]; // prettier-ignore
  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-label font-normal text-text-muted">
        Totals of what was really opened. What one person reads, saves or answers is private and is
        never shown here.
      </p>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {tiles.map(([k, v, s]) => (
          <div key={k} className="rounded-xl border border-border bg-surface p-3">
            <dt className="text-meta font-normal text-text-muted">{k}</dt>
            <dd className="mt-1 text-h3 tabular-nums text-text">{v}</dd>
            {s ? <dd className="text-meta font-normal text-text-subtle">{s}</dd> : null}
          </div>
        ))}
      </dl>
      <div className="grid gap-5 lg:grid-cols-2">
        <Most title="Most opened categories" list={u.categories} nameOf={nameOf} />
        <Most title="Most opened countries" list={u.countries} nameOf={nameOf} />
      </div>
    </div>
  );
}
function Most({
  title,
  list,
  nameOf,
}: {
  title: string;
  list: LearnTrend[];
  nameOf: (t: string) => string;
}) {
  return (
    <section className={card}>
      <h2 className="text-h3 text-text">{title}</h2>
      {list.length ? (
        <ol className="mt-2 divide-y divide-border">
          {list.slice(0, 15).map((t) => (
            <li key={t.topic} className="flex justify-between gap-3 py-2 text-label text-text">
              <span>{nameOf(t.topic)}</span>
              <span className="tabular-nums">{learnNumber(t.n)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 text-label font-normal text-text-muted">Nothing was opened yet.</p>
      )}
    </section>
  );
}
