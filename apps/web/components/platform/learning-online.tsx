'use client';
import * as React from 'react';
import {
  BookOpen,
  ExternalLink,
  Eye,
  EyeOff,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Star,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  LEARN_AGES,
  LEARN_BOOK_LANGS,
  learnAgeName,
  learnBookLangName,
  learnGenreName,
  isLearnBaseGenre,
  LEARN_BOOK_STATES,
  LEARN_COUNTRY_LANGS,
  LEARN_GENRES,
  LEARN_GENRE_IDS,
  LEARN_LANGS,
  LEARN_LANG_IDS,
  LEARN_LICENCES,
  LEARN_NEWS_CATS,
  LEARN_NEWS_CAT_IDS,
  LEARN_NEWS_SOURCES,
  LEARN_READING,
  LearnBookInputSchema,
  LearnNewsSourceSchema,
  learnNewsSources,
  learnNorm,
  learnNumber,
  type LearnAge,
  type LearnBookDesk,
  type LearnBookInput,
  type LearnBookPart,
  type LearnBookPolicy,
  type LearnBookRow,
  type LearnBookState,
  type LearnGenre,
  type LearnLang,
  type LearnLicence,
  type LearnNewsCat,
  type LearnNewsDesk,
  type LearnNewsDeskItem,
  type LearnNewsPolicy,
  type LearnNewsSource,
  type LearnReading,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Switch,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { loadCountries, useLoaded } from '@/lib/learning';
import { query, useSettled } from '../learning/ask';
import { countryName } from '../learning/follow';
import { errorText } from './api';
import { CountryPick, NotYet, Tag, card, select, useDesk, when, type Call } from './learning-parts';

/** Console → Learning Hub → News and E-books (docs/learning-hub.md → Console). */
interface Props {
  call: Call;
  online: boolean;
}
const langName = (l: LearnLang) => LEARN_LANGS[l][1];
export const Text = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-1 max-w-3xl text-label font-normal text-text-muted">{children}</p>
);

/** The policy as somebody is changing it, and the bar that saves it. */
export function useDraft<P extends object, D extends { policy: P }>(
  path: string,
  call: Call,
  desk: D | null,
  setDesk: (d: D) => void,
) {
  const [draft, setDraft] = React.useState<P | null>(null);
  const [busy, setBusy] = React.useState(false);
  const { toast } = useToast();
  React.useEffect(() => {
    if (desk) setDraft((d) => d ?? desk.policy);
  }, [desk]);
  const dirty = !!desk && !!draft && JSON.stringify(draft) !== JSON.stringify(desk.policy);
  const save = async () => {
    setBusy(true);
    try {
      const d = await call<D>('PUT', path, draft);
      setDesk(d);
      setDraft(d.policy);
      toast({ title: 'Saved. It counts from now on.' });
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const bar = (online: boolean) =>
    dirty ? (
      <div
        className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 rounded-2xl border border-border bg-surface p-3 shadow-lg"
        data-testid="desk-save"
      >
        <span className="mr-auto text-label text-text">Not saved yet</span>
        <Button variant="ghost" disabled={busy} onClick={() => setDraft(desk.policy)}>
          <Undo2 aria-hidden /> Undo changes
        </Button>
        <Button loading={busy} disabled={!online} onClick={() => void save()}>
          <Save aria-hidden /> Save
        </Button>
      </div>
    ) : null;
  return { draft, set: (p: Partial<P>) => setDraft((d) => (d ? { ...d, ...p } : d)), dirty, bar };
}
/** Runs one action and says when it did not work. */
export function useAct(call: Call, after: () => void) {
  const { toast } = useToast();
  return (method: string, path: string, body?: unknown, said?: string) =>
    call(method, path, body).then(
      () => {
        if (said) toast({ title: said });
        after();
        return true;
      },
      (e) => {
        toast({ title: errorText(e), tone: 'danger' });
        return false;
      },
    );
}
/** Pressed = on. */
export function Chips<T extends string>({
  label,
  list,
  on,
  onChange,
}: {
  label: string;
  list: readonly (readonly [T, string])[];
  on: readonly T[];
  onChange: (on: T[]) => void;
}) {
  return (
    <div role="group" aria-label={label} className="mt-3 flex flex-wrap gap-2">
      {list.map(([id, name]) => {
        const yes = on.includes(id);
        return (
          <button
            key={id}
            type="button"
            aria-pressed={yes}
            onClick={() => onChange(yes ? on.filter((x) => x !== id) : [...on, id])}
            className={cn(
              'min-h-9 rounded-full border px-3.5 text-label',
              yes
                ? 'border-transparent bg-button text-button-fg'
                : 'border-border bg-surface text-text-muted hover:text-text',
            )}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}
function Num({
  label,
  hint,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const id = React.useId();
  const [text, setText] = React.useState(String(value));
  React.useEffect(() => setText(String(value)), [value]);
  const put = () => {
    const n = Math.min(max, Math.max(min, Math.round(Number(text) || min)));
    setText(String(n));
    if (n !== value) onChange(n);
  };
  return (
    <Field label={label} htmlFor={id} hint={hint ?? `${min} to ${max}`}>
      <Input
        id={id}
        inputMode="numeric"
        value={text}
        onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
        onBlur={put}
        className="max-w-32"
      />
    </Field>
  );
}
export function Choose<T extends string>({
  label,
  value,
  list,
  onChange,
  none,
}: {
  label: string;
  value: T | '';
  list: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  none?: string;
}) {
  const id = React.useId();
  return (
    <Field label={label} htmlFor={id}>
      <select
        id={id}
        className={cn(select, 'w-full')}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {none === undefined ? null : <option value="">{none}</option>}
        {list.map(([v, name]) => (
          <option key={v} value={v}>
            {name}
          </option>
        ))}
      </select>
    </Field>
  );
}
/** Other names for a fixed list; an empty one keeps the standard name. */
function Names<T extends string>({
  title,
  list,
  names,
  onChange,
}: {
  title: string;
  list: readonly (readonly [T, string])[];
  names: Partial<Record<T, string>>;
  onChange: (n: Partial<Record<T, string>>) => void;
}) {
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-label text-text">{title}</summary>
      <ul className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map(([id, name]) => (
          <li key={id}>
            <Written
              label={name}
              value={names[id] ?? ''}
              most={40}
              onPut={(v) => {
                const next = { ...names };
                if (v.length > 1) next[id] = v;
                else delete next[id];
                onChange(next);
              }}
            />
          </li>
        ))}
      </ul>
    </details>
  );
}
/** A line that counts once it is left, so that half a word is never sent. */
function Written({
  label,
  value,
  most,
  hint,
  onPut,
}: {
  label: string;
  value: string;
  most: number;
  hint?: string;
  onPut: (v: string) => void;
}) {
  const id = React.useId();
  const [text, setText] = React.useState(value);
  React.useEffect(() => setText(value), [value]);
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <Input
        id={id}
        value={text}
        maxLength={most}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text.trim() !== value && onPut(text.trim())}
      />
    </Field>
  );
}
/** Countries where a part of the hub is not offered. */
function OffCountries({
  what,
  value,
  onChange,
}: {
  what: string;
  value: readonly string[];
  onChange: (c: string[]) => void;
}) {
  const countries = useLoaded(loadCountries).data ?? [];
  return (
    <>
      <h3 className="mt-5 text-label text-text">Countries without {what}</h3>
      <Text>
        By where the connection comes from. Everybody else sees it; the country is not kept.
      </Text>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <CountryPick
          label="Add a country"
          countries={countries.filter((c) => !value.includes(c.code))}
          onPick={(code) => onChange([...value, code])}
        />
        <ul className="contents">
          {value.map((c) => (
            <Tag
              key={c}
              name={countries.find((x) => x.code === c)?.name ?? c}
              onRemove={() => onChange(value.filter((x) => x !== c))}
            />
          ))}
        </ul>
      </div>
    </>
  );
}
const BOOK_LANGS = Object.entries(LEARN_BOOK_LANGS).map(
  ([l, [, name]]) => [l, name] as [string, string],
);
const LANGS = LEARN_LANG_IDS.map((l) => [l, langName(l)] as const);
const CATS = LEARN_NEWS_CAT_IDS.map((c) => [c, LEARN_NEWS_CATS[c]] as const);
const GENRES = LEARN_GENRE_IDS.map((g) => [g, LEARN_GENRES[g]] as const);
const LICENCES = (Object.keys(LEARN_LICENCES) as LearnLicence[]).map(
  (l) => [l, LEARN_LICENCES[l].name] as const,
);
const AGES = Object.entries(LEARN_AGES) as [LearnAge, string][];
const LEVELS = Object.entries(LEARN_READING) as [LearnReading, string][];
const NEWS_LANGS = LANGS.filter(([l]) => LEARN_NEWS_SOURCES.some((s) => s.lang === l));

// ─── news ───────────────────────────────────────────────────────────────────

export function NewsDesk({ call, online }: Props) {
  const { data: desk, setData, error, load } = useDesk<LearnNewsDesk>(call, 'news');
  const { draft, set, bar, dirty } = useDraft<LearnNewsPolicy, LearnNewsDesk>(
    'news',
    call,
    desk,
    setData,
  );
  const act = useAct(call, load);
  const [adding, setAdding] = React.useState(false);
  const [words, setWords] = React.useState<string | null>(null);
  if (!desk || !draft) return <NotYet error={error} retry={load} />;
  const state = new Map(desk.sources.map((s) => [s.id, s]));
  const sources = learnNewsSources(draft);
  const turn = (s: LearnNewsSource, on: boolean) =>
    LEARN_NEWS_SOURCES.some((x) => x.id === s.id)
      ? set({
          offSources: on ? draft.offSources.filter((x) => x !== s.id) : [...draft.offSources, s.id],
        })
      : set({ sources: draft.sources.map((x) => (x.id === s.id ? { ...x, on } : x)) });
  const langs = [
    ...NEWS_LANGS,
    ...LANGS.filter(
      ([l]) => draft.sources.some((s) => s.lang === l) && !NEWS_LANGS.some(([x]) => x === l),
    ),
  ];
  return (
    <div className="space-y-5" data-testid="news-desk">
      <section className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-h3 text-text">Daily Global News</h2>
            <Text>
              Free public feeds only. The whole article is shown here where its licence allows that;
              for all others the headline, a few lines and the link to the original. Every server
              reads the feeds each half hour into its memory; no story is stored, and each leaves
              after 24 hours.{' '}
              {desk.lastRunAt ? `Last read ${when(desk.lastRunAt)}.` : 'Not read yet.'}
            </Text>
          </div>
          <Switch label="Show news" checked={draft.on} onChange={(on) => set({ on })} />
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <Button
            variant="secondary"
            disabled={!online || desk.running || dirty || !desk.policy.on}
            onClick={() =>
              void act(
                'POST',
                'news/run',
                undefined,
                'Reading the feeds. It takes a minute or two.',
              )
            }
            data-testid="news-run"
          >
            <Play aria-hidden /> {desk.running ? 'Reading now…' : 'Read the feeds now'}
          </Button>
        </div>
      </section>

      <section className={card}>
        <h2 className="text-h3 text-text">Languages</h2>
        <Text>What people can choose. News is shown as it was written; nothing is translated.</Text>
        <Chips
          label="Languages of the news"
          list={langs}
          on={draft.langs}
          onChange={(l) => l.length && set({ langs: l })}
        />
        <h3 className="mt-5 text-label text-text">Categories</h3>
        <Chips
          label="Categories of the news"
          list={CATS}
          on={LEARN_NEWS_CAT_IDS.filter((c) => !draft.hiddenCats.includes(c))}
          onChange={(on) => set({ hiddenCats: LEARN_NEWS_CAT_IDS.filter((c) => !on.includes(c)) })}
        />
        <Names
          title="Other names for the categories"
          list={CATS}
          names={draft.names}
          onChange={(names) => set({ names })}
        />
        <details className="mt-4">
          <summary className="cursor-pointer text-label text-text">
            Words that put an English article in a category
          </summary>
          <Text>Besides the standard ones. With a comma between them.</Text>
          <ul className="mt-3 grid gap-x-4 gap-y-3 md:grid-cols-2">
            {CATS.map(([c, name]) => (
              <li key={c}>
                <Written
                  label={name}
                  value={(draft.words[c] ?? []).join(', ')}
                  most={2000}
                  onPut={(v) => {
                    const list = [...new Set(v.split(',').map((w) => w.trim()))]
                      .filter((w) => w.length > 1 && w.length <= 40)
                      .slice(0, 60);
                    const words = { ...draft.words };
                    if (list.length) words[c] = list;
                    else delete words[c];
                    set({ words });
                  }}
                />
              </li>
            ))}
          </ul>
        </details>
        <OffCountries
          what="news"
          value={draft.offCountries}
          onChange={(offCountries) => set({ offCountries })}
        />
      </section>

      <CountryLangs draft={draft} set={set} />

      <section className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-h3 text-text">Sources</h2>
            <Text>
              Only feeds that are free and whose terms allow this use on a company’s site without
              asking the publisher.
            </Text>
          </div>
          <Button variant="secondary" onClick={() => setAdding(true)} data-testid="news-add">
            <Plus aria-hidden /> Add a source
          </Button>
        </div>
        <ul className="mt-3 divide-y divide-border" data-testid="news-sources">
          {sources.map((s) => {
            const f = state.get(s.id);
            const own = draft.sources.some((x) => x.id === s.id);
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="break-words text-label text-text">
                    {s.name}, {langName(s.lang)}, {LEARN_NEWS_CATS[s.category]},{' '}
                    {s.country ? countryName(s.country) : 'all countries'}
                  </p>
                  <p className="break-all text-meta font-normal text-text-muted">{s.feed}</p>
                  <p className="text-meta font-normal text-text-muted">
                    <a
                      href={s.terms}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      {s.licence}
                    </a>
                    {s.checked ? `, allowed without asking. Terms read ${when(s.checked)}` : ''}
                  </p>
                  <p className="text-meta font-normal text-text-muted">
                    {f?.lastOkAt ? `Last answered ${when(f.lastOkAt)}` : 'Has not answered yet'}
                  </p>
                </div>
                <Badge
                  tone={
                    !s.on ? 'neutral' : f?.fails ? 'danger' : f?.lastOkAt ? 'success' : 'neutral'
                  }
                >
                  {!s.on
                    ? 'Off'
                    : f?.fails
                      ? `Broken, ${f.fails} ${f.fails === 1 ? 'time' : 'times in a row'}`
                      : f?.lastOkAt
                        ? `Works, ${learnNumber(f.items)} today`
                        : 'Not read yet'}
                </Badge>
                {f?.fails && f.error ? (
                  <span className="max-w-60 break-words text-meta font-normal text-danger">
                    {f.error}
                  </span>
                ) : null}
                <Switch
                  label={`Read ${s.name}, ${s.id}`}
                  checked={s.on}
                  onChange={(on) => turn(s, on)}
                />
                {own ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Remove ${s.name}`}
                    onClick={() => set({ sources: draft.sources.filter((x) => x.id !== s.id) })}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <section className={card}>
        <Field
          label="Blocked words"
          htmlFor="news-blocked"
          hint="One on each line. An article with one of them in its headline or lines is not shown. Sexual content is always blocked."
        >
          <Textarea
            id="news-blocked"
            rows={4}
            value={words ?? draft.blockedWords.join('\n')}
            onChange={(e) => setWords(e.target.value)}
            onBlur={() => {
              if (words !== null)
                set({
                  blockedWords: [
                    ...new Set(
                      words
                        .split('\n')
                        .map((w) => w.trim())
                        .filter((w) => w.length > 1 && w.length <= 60),
                    ),
                  ].slice(0, 300),
                });
              setWords(null);
            }}
          />
        </Field>
      </section>
      {bar(online)}
      <Articles call={call} online={online} />
      {adding ? (
        <AddSource
          call={call}
          taken={sources.map((s) => s.id)}
          onClose={() => setAdding(false)}
          onAdd={(s) => {
            set({ sources: [...draft.sources, s], langs: [...new Set([...draft.langs, s.lang])] });
            setAdding(false);
          }}
        />
      ) : null}
    </div>
  );
}

function CountryLangs({
  draft,
  set,
}: {
  draft: LearnNewsPolicy;
  set: (p: Partial<LearnNewsPolicy>) => void;
}) {
  const countries = useLoaded(loadCountries).data ?? [];
  const [code, setCode] = React.useState('');
  const has = draft.countryLangs[code];
  const list = has ?? (LEARN_COUNTRY_LANGS[code] as LearnLang[] | undefined) ?? [];
  const name = (c: string) => countries.find((x) => x.code === c)?.name ?? c;
  const put = (l: LearnLang[]) =>
    set({ countryLangs: { ...draft.countryLangs, [code]: l.slice(0, 12) } });
  const changed = Object.keys(draft.countryLangs);
  return (
    <section className={card}>
      <h2 className="text-h3 text-text">Languages offered in a country</h2>
      <Text>
        A suggestion only: what a person chooses always wins. The first one is offered first.
      </Text>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select
          aria-label="Country"
          className={select}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        >
          <option value="">Choose a country</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
        {changed.length ? (
          <span className="text-meta font-normal text-text-muted">
            Changed: {changed.map(name).join(', ')}
          </span>
        ) : null}
      </div>
      {code ? (
        <>
          <p className="mt-3 text-label text-text">
            {list.length
              ? list.map(langName).join(', then ')
              : 'The browser’s language, then English'}
          </p>
          <Chips
            label={`Languages for ${name(code)}`}
            list={LANGS.filter(([l]) => draft.langs.includes(l))}
            on={list}
            onChange={put}
          />
          {has ? (
            <Button
              className="mt-3"
              size="sm"
              variant="ghost"
              onClick={() =>
                set({
                  countryLangs: Object.fromEntries(
                    Object.entries(draft.countryLangs).filter(([c]) => c !== code),
                  ),
                })
              }
            >
              <Undo2 aria-hidden /> Use the standard ones
            </Button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

interface Tried {
  n: number;
  /** Those that say when they came out; the others are never shown. */
  dated: number;
  items: { title: string; publishedAt: string | null; cats: LearnNewsCat[] }[];
}
function AddSource({
  call,
  taken,
  onClose,
  onAdd,
}: {
  call: Call;
  taken: string[];
  onClose: () => void;
  onAdd: (s: LearnNewsSource) => void;
}) {
  const [s, setS] = React.useState({
    name: '',
    feed: '',
    home: '',
    lang: 'en' as LearnLang,
    category: 'world' as LearnNewsCat,
    country: '',
    licence: '',
    terms: '',
    summary: true,
    whole: false,
    pictures: 'none' as LearnNewsSource['pictures'],
  });
  const [tried, setTried] = React.useState<(Tried & { feed: string }) | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [free, setFree] = React.useState(false);
  const put = (p: Partial<typeof s>) => setS({ ...s, ...p });
  const base =
    learnNorm(s.name)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'source';
  let id = base.length > 1 ? base : `${base}-1`;
  for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`;
  const whole = LearnNewsSourceSchema.safeParse({ ...s, id, country: s.country || null, checked: new Date().toISOString().slice(0, 10) }); // prettier-ignore
  const test = async () => {
    setBusy(true);
    setError('');
    setTried(null);
    try {
      setTried({
        ...(await call<Tried>('POST', 'news/try', {
          feed: s.feed,
          lang: s.lang,
          category: s.category,
        })),
        feed: s.feed,
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const field = (
    k: 'name' | 'feed' | 'home' | 'licence' | 'terms',
    label: string,
    hint?: string,
  ) => (
    <Field label={label} htmlFor={`ns-${k}`} hint={hint}>
      <Input
        id={`ns-${k}`}
        value={s[k]}
        maxLength={k === 'name' ? 80 : k === 'licence' ? 120 : 500}
        onChange={(e) => put({ [k]: e.target.value })}
      />
    </Field>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Add a news source"
        description="A free RSS or Atom feed whose terms allow headlines and links on a company’s site."
      >
        <div className="flex max-h-[70dvh] flex-col gap-4 overflow-y-auto p-1">
          {field('name', 'Publisher')}
          {field('feed', 'Address of the feed', 'Begins with https://')}
          {field('home', 'Publisher’s page')}
          <div className="grid gap-4 sm:grid-cols-2">
            <Choose
              label="Language"
              value={s.lang}
              list={LANGS}
              onChange={(lang) => put({ lang })}
            />
            <Choose
              label="Category"
              value={s.category}
              list={CATS}
              onChange={(category) => put({ category })}
            />
          </div>
          <Field
            label="Only about one country (optional)"
            htmlFor="ns-country"
            hint="Two letters, for example IN"
          >
            <Input
              id="ns-country"
              value={s.country}
              maxLength={2}
              className="max-w-24"
              onChange={(e) => put({ country: e.target.value.toUpperCase() })}
            />
          </Field>
          {field('licence', 'What the terms allow', 'For example: Creative Commons Attribution')}
          {field('terms', 'Where the terms stand')}
          <div className="flex items-center justify-between gap-3 text-label text-text">
            <span aria-hidden>Show the feed’s first lines, not only the headline</span>
            <Switch
              label="Show the feed’s first lines, not only the headline"
              checked={s.summary}
              onChange={(summary) => put({ summary })}
            />
          </div>
          <div className="flex items-center justify-between gap-3 text-label text-text">
            <span aria-hidden>The licence allows the whole article here</span>
            <Switch
              label="The licence allows the whole article here"
              checked={s.whole}
              onChange={(yes) => put({ whole: yes })}
            />
          </div>
          <Choose
            label="Its pictures"
            value={s.pictures}
            list={[
              ['none', 'None, our own 3D picture instead'],
              ['free', 'Only those whose caption names a free licence'],
              ['all', 'All, the publisher owns them and allows it'],
            ]}
            onChange={(pictures) => put({ pictures })}
          />
          {error ? (
            <p role="alert" className="text-meta text-danger">
              {error}
            </p>
          ) : null}
          {tried ? (
            <div
              role="status"
              className="rounded-xl border border-border p-3 text-label font-normal text-text"
            >
              <p>
                {tried.dated
                  ? `It works: ${tried.dated} of ${tried.n} articles say when they came out.`
                  : 'None of its articles say when they came out, so none of them can be shown.'}
              </p>
              <ul className="mt-1 list-disc pl-5">
                {tried.items.map((i) => (
                  <li key={i.title}>{i.title}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-3 text-label text-text">
            <span aria-hidden>
              I read the terms: it is free, a company may show it, and nobody has to be asked
            </span>
            <Switch
              label="I read the terms: it is free, a company may show it, and nobody has to be asked"
              checked={free}
              onChange={setFree}
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              loading={busy}
              disabled={!s.feed.startsWith('https://')}
              onClick={() => void test()}
            >
              Try the feed
            </Button>
            <Button
              disabled={!whole.success || !free || !tried?.dated || tried.feed !== s.feed}
              onClick={() => whole.success && onAdd(whole.data)}
            >
              Add
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Articles({ call, online }: Props) {
  const [q, setQ] = React.useState('');
  const [page, setPage] = React.useState(0);
  const word = useSettled(q.trim());
  React.useEffect(() => setPage(0), [word]);
  const { data, error, load } = useDesk<LearnNewsDeskItem[]>(
    call,
    `news/items${query({ q: word, page })}`,
  );
  const act = useAct(call, load);
  return (
    <section className={card}>
      <h2 className="text-h3 text-text">Articles</h2>
      <Text>
        The last 24 hours, as this server holds them. Hide one that should not be here, or put one
        at the top.
      </Text>
      <Input
        type="search"
        aria-label="Find an article"
        placeholder="Find an article"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="mt-3 max-w-sm"
      />
      {!data ? (
        <NotYet error={error} retry={load} />
      ) : !data.length ? (
        <StateView
          state="empty"
          title={word || page ? 'No article found' : 'No articles yet'}
          description={
            word || page
              ? undefined
              : 'Nothing came out in the last 24 hours, or the feeds are being read.'
          }
        />
      ) : (
        <ul className="mt-2 divide-y divide-border" data-testid="news-items">
          {data.map((i) => (
            <li
              key={i.id}
              className={cn('flex flex-wrap items-center gap-2 py-3', i.hidden && 'opacity-60')}
            >
              <div className="min-w-0 flex-1 basis-64">
                <a
                  href={i.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  lang={i.lang}
                  className="break-words text-label text-text hover:underline"
                >
                  {i.title}
                </a>
                <p className="text-meta font-normal text-text-muted">
                  {i.sourceName}, {langName(i.lang)}, {when(i.publishedAt)}
                </p>
              </div>
              {i.hidden ? <Badge tone="warning">Hidden</Badge> : null}
              <Button
                size="sm"
                variant="ghost"
                disabled={!online || i.hidden}
                aria-pressed={i.featured}
                onClick={() => void act('PATCH', `news/items/${i.id}`, { featured: !i.featured })}
              >
                <Star aria-hidden className={cn(i.featured && 'fill-current')} />{' '}
                {i.featured ? 'Featured' : 'Feature'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={!online}
                onClick={() => void act('PATCH', `news/items/${i.id}`, { hidden: !i.hidden })}
              >
                {i.hidden ? <Eye aria-hidden /> : <EyeOff aria-hidden />}{' '}
                {i.hidden ? 'Show again' : 'Hide'}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} more={data?.length === 50} onPage={setPage} />
    </section>
  );
}
const Pager = ({
  page,
  more,
  onPage,
}: {
  page: number;
  more: boolean;
  onPage: (n: number) => void;
}) =>
  page || more ? (
    <div className="mt-3 flex items-center justify-center gap-3">
      <Button size="sm" variant="secondary" disabled={!page} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <span className="text-label text-text">Page {page + 1}</span>
      <Button size="sm" variant="secondary" disabled={!more} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </div>
  ) : null;

// ─── e-books ────────────────────────────────────────────────────────────────

const STATES = Object.keys(LEARN_BOOK_STATES) as LearnBookState[];
export function BooksDesk({ call, online }: Props) {
  const { data: desk, setData, error, load } = useDesk<LearnBookDesk>(call, 'books');
  const { draft, set, bar } = useDraft<LearnBookPolicy, LearnBookDesk>(
    'books',
    call,
    desk,
    setData,
  );
  const act = useAct(call, load);
  if (!desk || !draft) return <NotYet error={error} retry={load} />;
  return (
    <div className="space-y-5" data-testid="books-desk">
      <section className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-h3 text-text">Free E-Book Library</h2>
            <Text>
              Public-domain books are read here with copying, printing and downloading switched off.
              All others open on their own site, because their licences forbid locks.
            </Text>
          </div>
          <Switch label="Show the library" checked={draft.on} onChange={(on) => set({ on })} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
          {STATES.map((s) => (
            <div key={s} className="rounded-xl border border-border p-3">
              <dt className="text-meta font-normal text-text-muted">{LEARN_BOOK_STATES[s]}</dt>
              <dd className="mt-1 text-h3 tabular-nums text-text" data-testid={`books-${s}`}>
                {learnNumber(desk.counts[s] ?? 0)}
              </dd>
            </div>
          ))}
        </dl>
        {desk.error ? (
          <p role="alert" className="mt-3 break-words text-label text-danger">
            The last lookup did not work: {desk.error}
          </p>
        ) : null}
        <Text>
          {desk.lastFetchAt ? `Last text fetched ${when(desk.lastFetchAt)}. ` : ''}
          {desk.lastSearchAt
            ? `Last look for new books ${when(desk.lastSearchAt)}.`
            : 'New books have not been looked for yet.'}
        </Text>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={!online}
            onClick={() =>
              void act(
                'POST',
                'books/search',
                undefined,
                'Looking for new books. What is found waits for your approval.',
              )
            }
          >
            <Search aria-hidden /> Look for new books now
          </Button>
          {desk.counts.failed ? (
            <Button
              variant="secondary"
              disabled={!online}
              onClick={() => void act('POST', 'books/retry', undefined, 'They get another chance.')}
            >
              <RotateCcw aria-hidden /> Try failed ones again
            </Button>
          ) : null}
        </div>
      </section>

      <section className={card}>
        <h2 className="text-h3 text-text">New books every week</h2>
        <Text>
          From Project Gutenberg, the Directory of Open Access Books and OpenStax. Each one waits
          for approval below.
        </Text>
        <div className="mt-3 flex flex-wrap gap-4">
          <Num
            label="Classics to read here"
            value={draft.classicsAWeek}
            min={0}
            max={200}
            onChange={(classicsAWeek) => set({ classicsAWeek })}
          />
          <Num
            label="Links to open books"
            value={draft.linksAWeek}
            min={0}
            max={500}
            onChange={(linksAWeek) => set({ linksAWeek })}
          />
          <Num
            label="Chapters a person may open in an hour"
            hint="Stops programs that copy whole books"
            value={draft.partsAnHour}
            min={20}
            max={2000}
            onChange={(partsAnHour) => set({ partsAnHour })}
          />
        </div>
        <h3 className="mt-4 text-label text-text">Languages to look for</h3>
        <Chips
          label="Languages to look for"
          list={LANGS}
          on={draft.langs}
          onChange={(l) => l.length && set({ langs: l })}
        />
        <h3 className="mt-5 text-label text-text">Genres people see</h3>
        <Chips
          label="Genres"
          list={GENRES}
          on={LEARN_GENRE_IDS.filter((g) => !draft.hiddenGenres.includes(g))}
          onChange={(on) =>
            set({
              hiddenGenres: [
                ...LEARN_GENRE_IDS.filter((g) => !on.includes(g)),
                ...draft.hiddenGenres.filter((g) => !isLearnBaseGenre(g)),
              ],
            })
          }
        />
        <Names
          title="Other names for the genres"
          list={GENRES}
          names={draft.names}
          onChange={(names) => set({ names })}
        />
        <OffCountries
          what="the library"
          value={draft.offCountries}
          onChange={(offCountries) => set({ offCountries })}
        />
      </section>
      {bar(online)}
      <Rows call={call} online={online} counts={desk.counts} />
    </div>
  );
}

function Rows({ call, online, counts }: Props & { counts: LearnBookDesk['counts'] }) {
  const [state, setState] = React.useState<LearnBookState>(counts.review ? 'review' : 'published');
  const [q, setQ] = React.useState('');
  const [genre, setGenre] = React.useState<LearnGenre | ''>('');
  const [page, setPage] = React.useState(0);
  const [picked, setPicked] = React.useState<string[]>([]);
  const [note, setNote] = React.useState('');
  const [edit, setEdit] = React.useState<LearnBookRow | 'new' | null>(null);
  const [show, setShow] = React.useState<LearnBookRow | null>(null);
  const word = useSettled(q.trim());
  const path = `books/rows${query({ state, q: word, genre, page })}`;
  React.useEffect(() => setPage(0), [state, word, genre]);
  React.useEffect(() => setPicked([]), [path]);
  const { data, error, load } = useDesk<{ items: LearnBookRow[]; total: number }>(call, path);
  const act = useAct(call, load);
  const move = async (ids: string[], to: 'published' | 'hidden') => {
    if (
      await act(
        'POST',
        'books/move',
        { ids, to, note: note.trim() },
        to === 'published' ? 'Published' : 'Hidden',
      )
    ) {
      setPicked([]);
      setNote('');
    }
  };
  const items = data?.items ?? [];
  const canShow = state === 'review' || state === 'hidden';
  return (
    <section className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-h3 text-text">Books</h2>
        <Button variant="secondary" onClick={() => setEdit('new')} data-testid="book-add">
          <Plus aria-hidden /> Add a book
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <select
          aria-label="State"
          className={select}
          value={state}
          onChange={(e) => setState(e.target.value as LearnBookState)}
          data-testid="books-state"
        >
          {STATES.map((s) => (
            <option key={s} value={s}>
              {LEARN_BOOK_STATES[s]} ({learnNumber(counts[s] ?? 0)})
            </option>
          ))}
        </select>
        <select
          aria-label="Genre"
          className={select}
          value={genre}
          onChange={(e) => setGenre(e.target.value as LearnGenre)}
        >
          <option value="">All genres</option>
          {GENRES.map(([g, n]) => (
            <option key={g} value={g}>
              {n}
            </option>
          ))}
        </select>
        <Input
          type="search"
          aria-label="Find a book"
          placeholder="Title, author or subject"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-xs"
        />
      </div>
      {!data ? (
        <NotYet error={error} retry={load} />
      ) : !items.length ? (
        <StateView state="empty" title="No books here" />
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="flex min-h-10 items-center gap-2 text-label text-text">
              <input
                type="checkbox"
                className="size-5"
                checked={picked.length === items.length}
                onChange={(e) => setPicked(e.target.checked ? items.map((b) => b.id) : [])}
              />
              Choose all {items.length} on this page
            </label>
            {picked.length ? (
              <>
                <Input
                  aria-label="Note"
                  placeholder="Note (optional)"
                  value={note}
                  maxLength={300}
                  onChange={(e) => setNote(e.target.value)}
                  className="max-w-xs"
                />
                {canShow ? (
                  <Button
                    disabled={!online}
                    onClick={() => void move(picked, 'published')}
                    data-testid="books-publish"
                  >
                    <Eye aria-hidden /> Publish {picked.length}
                  </Button>
                ) : null}
                {state !== 'hidden' ? (
                  <Button
                    variant="secondary"
                    disabled={!online}
                    onClick={() => void move(picked, 'hidden')}
                  >
                    <EyeOff aria-hidden /> {state === 'published' ? 'Hide' : 'Reject'}{' '}
                    {picked.length}
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
          <ul className="mt-1 divide-y divide-border" data-testid="book-rows">
            {items.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                <input
                  type="checkbox"
                  aria-label={`Choose ${b.title}`}
                  className="size-5"
                  checked={picked.includes(b.id)}
                  onChange={(e) =>
                    setPicked(
                      e.target.checked ? [...picked, b.id] : picked.filter((x) => x !== b.id),
                    )
                  }
                />
                <div className="min-w-0 flex-1 basis-64">
                  <p lang={b.lang} className="break-words text-label text-text">
                    {b.title}
                  </p>
                  <p className="break-words text-meta font-normal text-text-muted">
                    {[
                      b.authors.join(', '),
                      learnBookLangName(b.lang)[0],
                      b.genres.map(learnGenreName).join(', '),
                      learnAgeName(b.age),
                      LEARN_LICENCES[b.licence].name,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {b.note ? (
                    <p className="break-words text-meta font-normal text-text">{b.note}</p>
                  ) : null}
                </div>
                {b.openReports ? (
                  <Badge tone="danger">
                    {b.openReports} {b.openReports === 1 ? 'report' : 'reports'}
                  </Badge>
                ) : null}
                {b.linkOk ? null : <Badge tone="warning">Link does not work</Badge>}
                {b.readers ? (
                  <Badge>
                    {learnNumber(b.readers)} {b.readers === 1 ? 'reader' : 'readers'}
                  </Badge>
                ) : null}
                <span className="flex">
                  {state === 'published' ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={!online}
                      aria-pressed={b.featured}
                      aria-label={`Editor’s pick: ${b.title}`}
                      title="Editor’s pick"
                      onClick={() =>
                        void act('PATCH', `books/rows/${encodeURIComponent(b.id)}`, {
                          featured: !b.featured,
                        })
                      }
                    >
                      <Star aria-hidden className={cn(b.featured && 'fill-current')} />
                    </Button>
                  ) : null}
                  {b.parts ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Look into ${b.title}`}
                      title="Look into the book"
                      onClick={() => setShow(b)}
                    >
                      <BookOpen aria-hidden />
                    </Button>
                  ) : (
                    <Button size="icon" variant="ghost" asChild>
                      <a
                        href={b.source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${b.title} at ${b.source.name}`}
                        title={`Open at ${b.source.name}`}
                      >
                        <ExternalLink aria-hidden />
                      </a>
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Change ${b.title}`}
                    title="Change"
                    onClick={() => setEdit(b)}
                  >
                    <Pencil aria-hidden />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
          <Pager page={page} more={(page + 1) * 50 < data.total} onPage={setPage} />
        </>
      )}
      {edit ? (
        <EditBook
          call={call}
          online={online}
          book={edit === 'new' ? null : edit}
          onClose={() => setEdit(null)}
          onDone={() => {
            setEdit(null);
            void load();
          }}
        />
      ) : null}
      {show ? <LookInto call={call} book={show} onClose={() => setShow(null)} /> : null}
    </section>
  );
}

function LookInto({
  call,
  book: b,
  onClose,
}: {
  call: Call;
  book: LearnBookRow;
  onClose: () => void;
}) {
  const [n, setN] = React.useState(0);
  const { data, error, load } = useDesk<LearnBookPart>(
    call,
    `books/rows/${encodeURIComponent(b.id)}/parts/${n}`,
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={b.title} description={`Chapter ${n + 1} of ${b.parts}`}>
        <div
          className="max-h-[60dvh] space-y-3 overflow-y-auto text-body text-text"
          lang={b.lang}
          tabIndex={0}
          role="region"
          aria-label="Text of the chapter"
        >
          {data?.n === n ? (
            <>
              <h3 className="text-label">{data.title}</h3>
              {data.blocks.map((x, i) => (
                <p key={i} className="whitespace-pre-line break-words">
                  {x.s.join('')}
                </p>
              ))}
            </>
          ) : (
            <NotYet error={error} retry={load} />
          )}
        </div>
        <div className="mt-3 flex justify-between">
          <Button variant="secondary" disabled={!n} onClick={() => setN(n - 1)}>
            Previous
          </Button>
          <Button variant="secondary" disabled={n + 1 >= b.parts} onClick={() => setN(n + 1)}>
            Next
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EditBook({
  call,
  online,
  book,
  onClose,
  onDone,
}: Props & { book: LearnBookRow | null; onClose: () => void; onDone: () => void }) {
  const [b, setB] = React.useState(() => ({
    title: book?.title ?? '',
    authors: book?.authors.join('\n') ?? '',
    text: book?.text ?? '',
    genres: book?.genres ?? ([] as LearnGenre[]),
    lang: book?.lang ?? 'en',
    publisher: book?.publisher ?? '',
    year: book?.year?.toString() ?? '',
    licence: book?.licence ?? ('cc-by' as LearnLicence),
    sourceName: book?.source.name ?? '',
    sourceUrl: book?.source.url ?? '',
    age: book?.age ?? ('general' as LearnAge),
    level: book?.level ?? ('' as LearnReading | ''),
  }));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const put = (p: Partial<typeof b>) => setB({ ...b, ...p });
  const whole = LearnBookInputSchema.safeParse({
    title: b.title,
    authors: b.authors
      .split('\n')
      .map((a) => a.trim())
      .filter(Boolean),
    text: b.text,
    genres: b.genres,
    lang: b.lang,
    publisher: b.publisher,
    year: /^-?\d+$/.test(b.year) ? Number(b.year) : null,
    licence: b.licence,
    source: { name: b.sourceName, url: b.sourceUrl },
    age: b.age,
    level: b.level || null,
    // Set in MADP's library; kept as they are.
    subtitle: book?.subtitle ?? '',
    country: book?.country ?? '',
    edition: book?.edition ?? '',
    isbn: book?.isbn ?? '',
    rating: book?.rating ?? 'all',
    credit: book?.credit ?? '',
    holder: book?.holder ?? '',
    permission: book?.permission ?? '',
  } satisfies LearnBookInput);
  const save = async () => {
    if (!whole.success) return;
    setBusy(true);
    setError('');
    try {
      await (book
        ? call('PATCH', `books/rows/${encodeURIComponent(book.id)}`, whole.data)
        : call('POST', 'books/rows', whole.data));
      onDone();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={book ? 'Change a book' : 'Add a book'}
        description={
          book
            ? book.title
            : 'A link to a free book. A gutenberg.org address with “Public domain” is fetched and read here.'
        }
      >
        <div className="flex max-h-[70dvh] flex-col gap-4 overflow-y-auto p-1">
          <Field label="Title" htmlFor="be-title">
            <Input
              id="be-title"
              value={b.title}
              maxLength={300}
              onChange={(e) => put({ title: e.target.value })}
            />
          </Field>
          <Field label="Authors" htmlFor="be-authors" hint="One on each line">
            <Textarea
              id="be-authors"
              rows={2}
              value={b.authors}
              onChange={(e) => put({ authors: e.target.value })}
            />
          </Field>
          <Field label="About the book" htmlFor="be-text">
            <Textarea
              id="be-text"
              rows={3}
              maxLength={600}
              value={b.text}
              onChange={(e) => put({ text: e.target.value })}
            />
          </Field>
          <div>
            <p className="text-label text-text">Genres, one to four</p>
            <Chips
              label="Genres of the book"
              list={GENRES}
              on={b.genres}
              onChange={(genres) => genres.length < 5 && put({ genres })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Choose
              label="Licence"
              value={b.licence}
              list={LICENCES}
              onChange={(licence) => put({ licence })}
            />
            <Choose
              label="Language"
              value={b.lang}
              list={BOOK_LANGS}
              onChange={(lang) => put({ lang })}
            />
            <Choose label="For whom" value={b.age} list={AGES} onChange={(age) => put({ age })} />
            <Choose
              label="Reading level"
              value={b.level}
              list={LEVELS}
              none="Not known"
              onChange={(level) => put({ level })}
            />
            <Field label="Publisher" htmlFor="be-pub">
              <Input
                id="be-pub"
                value={b.publisher}
                maxLength={160}
                onChange={(e) => put({ publisher: e.target.value })}
              />
            </Field>
            <Field label="Year" htmlFor="be-year">
              <Input
                id="be-year"
                value={b.year}
                maxLength={5}
                onChange={(e) => put({ year: e.target.value })}
              />
            </Field>
            <Field label="Source" htmlFor="be-src">
              <Input
                id="be-src"
                value={b.sourceName}
                maxLength={120}
                onChange={(e) => put({ sourceName: e.target.value })}
              />
            </Field>
            <Field label="Address of the book" htmlFor="be-url" hint="Begins with https://">
              <Input
                id="be-url"
                value={b.sourceUrl}
                maxLength={500}
                onChange={(e) => put({ sourceUrl: e.target.value })}
              />
            </Field>
          </div>
          {error ? (
            <p role="alert" className="text-meta text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={busy} disabled={!online || !whole.success} onClick={() => void save()}>
              {book ? 'Save' : 'Add'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
