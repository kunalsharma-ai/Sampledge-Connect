'use client';
import * as React from 'react';
import {
  ArrowRight,
  Atom,
  Briefcase,
  Check,
  ChartLine,
  Cpu,
  Earth,
  ExternalLink,
  Flag as FlagIcon,
  GraduationCap,
  HeartPulse,
  Landmark,
  Languages,
  Leaf,
  Megaphone,
  Newspaper,
  Plane,
  Rocket,
  Search,
  SlidersHorizontal,
  Sprout,
  Star,
  Telescope,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import {
  LEARN_HOME,
  LEARN_LANGS,
  LEARN_NEWS_CATS,
  learnNewsFresh,
  learnNewsLangs,
  learnRtl,
  type LearnLang,
  type LearnNewsCat,
  type LearnNewsItem,
  type LearnNewsPage,
  type LearnNewsPrefs,
  type LearnNewsStart,
  type LearnPaletteId,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, Switch, cn } from '@sampledge/ui';
import { query, useAsk, useSettled } from './ask';
import { Backdrop, LearnPage, Reveal, Section, Shelf, Tabs, Waiting, paletteVars, useKit } from './kit'; // prettier-ignore
import { ReportButton } from './library';
import { useMine } from './me';
import { SELECT } from './shelves';

/**
 * Daily Global News (docs/learning-hub.md → News). A headline, a few lines, who wrote it and when;
 * the article itself is read at the publisher's. No pictures: feeds rarely say who owns them.
 */
const LOOK: Record<LearnNewsCat, [LucideIcon, LearnPaletteId]> = {
  world: [Earth, 'ocean'],
  national: [FlagIcon, 'saffron'],
  business: [Briefcase, 'midnight'],
  finance: [ChartLine, 'mint'],
  startups: [Rocket, 'sunset'],
  marketing: [Megaphone, 'coral'],
  technology: [Cpu, 'electric'],
  science: [Atom, 'violet'],
  space: [Telescope, 'cosmos'],
  health: [HeartPulse, 'rose'],
  education: [GraduationCap, 'teal'],
  careers: [Briefcase, 'amber'],
  politics: [Landmark, 'bronze'],
  environment: [Leaf, 'forest'],
  agriculture: [Sprout, 'emerald'],
  travel: [Plane, 'sky'],
  culture: [Star, 'plum'],
  sports: [Trophy, 'reef'],
};
const look = (i: LearnNewsItem) => LOOK[i.cats[0] ?? 'world'];
const langName = (l: LearnLang) => LEARN_LANGS[l][0];

/** "3 hours ago" for today, the date after that. */
export function newsTime(iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (min < 60) return min < 2 ? 'Just now' : `${min} minutes ago`;
  if (min < 24 * 60) return min < 120 ? '1 hour ago' : `${Math.floor(min / 60)} hours ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); // prettier-ignore
}
const full = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' });

export function NewsCard({
  item: i,
  big,
  plain,
}: {
  item: LearnNewsItem;
  big?: boolean;
  plain?: boolean;
}) {
  // prettier-ignore
  const { call } = useMine();
  const [Icon, palette] = look(i);
  const dir = learnRtl(i.lang) ? 'rtl' : 'ltr';
  const fresh = learnNewsFresh(i);
  return (
    <article
      style={paletteVars(palette)}
      className={cn('lh lh-card lh-press flex w-full flex-col', big && 'lg:flex-row')}
      data-testid="news-card"
    >
      <div
        className={cn(
          'lh-hero flex shrink-0 items-center justify-between gap-3 px-4',
          big ? 'min-h-24 py-4 lg:w-[34%] lg:flex-col lg:items-start lg:p-7' : 'h-14',
        )}
      >
        <Backdrop kind={big ? 'waves' : 'dots'} />
        <span className="flex min-w-0 items-center gap-2 text-label text-white">
          <Icon aria-hidden className={cn('lh-wag shrink-0', big ? 'size-8' : 'size-5')} />
          <span className="truncate">{LEARN_NEWS_CATS[i.cats[0] ?? 'world']}</span>
        </span>
        <span className="flex shrink-0 gap-1.5">
          {i.featured ? (
            <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-meta text-white">
              Editor’s pick
            </span>
          ) : null}
          {fresh ? (
            <span className="rounded-full bg-white px-2.5 py-0.5 text-meta text-[var(--lh-deep)]">
              New
            </span>
          ) : null}
        </span>
      </div>
      <div className={cn('flex min-w-0 flex-1 flex-col gap-2 p-4', big && 'lg:p-7')}>
        <h3
          lang={i.lang}
          dir={dir}
          className={cn('break-words text-text', big ? 'text-h2' : 'line-clamp-4 text-h3')}
        >
          <a
            href={i.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => void call?.('POST', `/v1/learning/news/${i.id}/open`).catch(() => undefined)} // prettier-ignore
            className="outline-none after:absolute after:inset-0 focus-visible:after:rounded-[1.25rem] focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {i.title}
          </a>
        </h3>
        {i.text ? (
          <p
            lang={i.lang}
            dir={dir}
            className={cn('break-words text-body text-text-muted', big ? 'line-clamp-5' : 'line-clamp-3')} // prettier-ignore
          >
            {i.text}
          </p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2">
          <p className="min-w-0 text-meta font-normal text-text-muted">
            <span className="font-semibold text-text">{i.sourceName}</span>
            <br />
            {i.publishedAt ? (
              <time dateTime={i.publishedAt} title={full(i.publishedAt)}>
                {newsTime(i.publishedAt)}
              </time>
            ) : (
              <span title="The publisher gives no date">Found {newsTime(i.seenAt).toLowerCase()}</span> // prettier-ignore
            )}
            {i.lang === 'en' ? null : ` · ${langName(i.lang)}`}
          </p>
          <span className="lh-text flex items-center gap-1 text-label">
            Read <ExternalLink aria-hidden className="size-3.5" />
            <span className="sr-only">(opens the publisher’s page)</span>
          </span>
        </div>
        {plain ? null : (
          // Above the link that covers the card.
          <div className="relative z-10 -mb-2 -ml-3 w-fit max-w-full">
            <ReportButton about={i.title.slice(0, 100)} item={`news:${i.id}`} label="Report" />
          </div>
        )}
      </div>
    </article>
  );
}

/** Which languages the news is in: a suggestion until somebody chooses. */
function LanguageChoice({
  start,
  onChange,
  onClose,
}: {
  start: LearnNewsStart;
  onChange: (p: LearnNewsPrefs) => void;
  onClose: () => void;
}) {
  const [langs, setLangs] = React.useState<LearnLang[]>(
    start.chosen?.langs.length ? start.chosen.langs : start.suggested.slice(0, 2),
  );
  const [english, setEnglish] = React.useState(start.chosen?.english ?? false);
  // The suggested ones first, then those with the most news.
  const list = [...start.langs].sort(
    (a, b) =>
      Number(start.suggested.includes(b.id)) - Number(start.suggested.includes(a.id)) || b.n - a.n,
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Languages of your news"
        description="Choose one or more. Your choice is kept and works on all your devices."
        className="max-w-2xl"
      >
        <div className="flex flex-wrap gap-2" role="group" aria-label="Languages">
          {list.map(({ id, n }) => {
            const on = langs.includes(id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                disabled={!on && langs.length >= 12}
                onClick={() => setLangs(on ? langs.filter((x) => x !== id) : [...langs, id])}
                className={cn(
                  'flex min-h-11 items-center gap-2 rounded-full border px-4 text-label',
                  on
                    ? 'border-transparent bg-button text-button-fg'
                    : 'border-border bg-surface text-text hover:border-border-strong',
                )}
              >
                {on ? <Check aria-hidden className="size-4" /> : null}
                <span lang={id}>{langName(id)}</span>
                <span className={cn('text-meta font-normal', !on && 'text-text-muted')}>
                  {id === 'en' ? '' : `${LEARN_LANGS[id][1]}, `}
                  {n ? n : 'none now'}
                </span>
              </button>
            );
          })}
        </div>
        {langs.includes('en') || !start.langs.some((l) => l.id === 'en') ? null : (
          <label className="mt-4 flex items-center justify-between gap-4 rounded-xl border border-border p-3 text-label text-text">
            Also show world news in English
            <Switch label="Also show world news in English" checked={english} onChange={setEnglish} />
          </label>
        )}
        <p className="mt-4 text-meta font-normal text-text-muted">
          Every article stays in the language it was written in. Nothing is translated by a machine.
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          {start.chosen ? (
            <Button variant="ghost" onClick={() => onChange({ langs: [], english: true })}>
              Use the suggestion again
            </Button>
          ) : null}
          <Button
            disabled={!langs.length}
            onClick={() => onChange({ langs, english: english && !langs.includes('en') })}
            data-testid="news-langs-save"
          >
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  ); // prettier-ignore
}

const SignIn = ({ what }: { what: string }) => (
  <StateView state="empty" title={`Sign in to open ${what}`} />
);
export { SignIn };

export function NewsPage({ q: first = '', onBack }: { q?: string; onBack: () => void }) {
  const { call } = useMine();
  const start = useAsk<LearnNewsStart>('news/start');
  const [cat, setCat] = React.useState<LearnNewsCat | ''>('');
  const [sort, setSort] = React.useState<'new' | 'top'>('new');
  const [word, setWord] = React.useState(first);
  const [more, setMore] = React.useState(false);
  const [country, setCountry] = React.useState('');
  const [source, setSource] = React.useState('');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [picking, setPicking] = React.useState(false);
  const [oops, setOops] = React.useState('');
  const q = useSettled(word.trim());
  const s = start.data;
  const langs = s ? learnNewsLangs(s) : [];
  const ask = { langs: langs.join(','), cat, country, source, from, to, sort, q };
  const key = JSON.stringify(ask);
  const page = useAsk<LearnNewsPage>(s?.on ? `news${query(ask)}` : null);

  // Older ones are put under what is there; a new question starts over.
  const [older, setOlder] = React.useState<{ key: string; items: LearnNewsItem[]; page: number; more: boolean } | null>(null); // prettier-ignore
  const [loading, setLoading] = React.useState(false);
  const extra = older?.key === key ? older : null;
  const loadOlder = () => {
    if (!call) return;
    const at = (extra?.page ?? 0) + 1;
    const inLang = page.data?.instead ? { ...ask, langs: page.data.instead } : ask;
    setLoading(true);
    call<LearnNewsPage>('GET', `/v1/learning/news${query({ ...inLang, page: at })}`)
      .then(
        (p) => setOlder({ key, items: [...(extra?.items ?? []), ...p.items], page: at, more: p.more }), // prettier-ignore
        (e: Error) => setOops(e.message),
      )
      .finally(() => setLoading(false));
  };
  const known = new Set(page.data?.items.map((x) => x.id));
  const items = [
    ...(page.data?.items ?? []),
    ...(extra?.items ?? []).filter((x) => !known.has(x.id)),
  ];
  const hasMore = extra ? extra.more : !!page.data?.more;
  const filtered = !!(cat || country || source || from || to || q);
  const clear = () => {
    setCat('');
    setCountry('');
    setSource('');
    setFrom('');
    setTo('');
    setWord('');
    setSort('new'); // prettier-ignore
  };
  const choose = (p: LearnNewsPrefs) => {
    setPicking(false);
    call?.('PATCH', '/v1/learning/news/prefs', p).then(
      () => {
        setOops('');
        start.again();
      },
      (e: Error) => setOops(e.message),
    );
  };
  const countryName = React.useMemo(() => new Intl.DisplayNames(['en'], { type: 'region' }), []);

  return (
    <LearnPage
      category="news"
      onBack={onBack}
      tools={
        s?.on ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="sm"
              onClick={() => setPicking(true)}
              data-testid="news-langs"
              className="h-auto min-h-9 bg-white py-1.5 text-[var(--lh-deep)] hover:bg-white/90"
            >
              <Languages aria-hidden />
              <span className="whitespace-normal text-left">
                {langs.slice(0, 3).map(langName).join(', ')}
                {langs.length > 3 ? ` and ${langs.length - 3} more` : ''}
              </span>
            </Button>
            <p className="text-meta font-normal text-white/90">
              {s.chosen ? 'Your choice' : 'Suggested for you. You can change it.'}
              {s.updatedAt ? ` Updated ${newsTime(s.updatedAt).toLowerCase()}.` : ''}
            </p>
          </div>
        ) : null
      }
    >
      {picking && s ? <LanguageChoice start={s} onChange={choose} onClose={() => setPicking(false)} /> : null}
      {oops ? <p role="alert" className="text-label text-danger">{oops}</p> : null}
      {!call ? (
        <SignIn what="the news" />
      ) : start.error ? (
        <StateView state="error" title="The news could not be loaded" description={start.error} action={<Button onClick={start.again}>Try again</Button>} />
      ) : s && !s.on ? (
        <StateView state="empty" title="News is switched off right now" />
      ) : (
        <>
          <div className="space-y-3">
            <Tabs
              label="Kinds of news"
              value={cat}
              onChange={setCat}
              tabs={[
                { id: '' as const, label: 'All', icon: <Newspaper aria-hidden /> },
                ...(s?.cats ?? []).map(({ id }) => {
                  const Icon = LOOK[id][0];
                  return { id, label: LEARN_NEWS_CATS[id], icon: <Icon aria-hidden /> };
                }),
              ]}
            />
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-0 flex-1 basis-56">
                <span className="sr-only">Search the news</span>
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
                <input
                  type="search"
                  value={word}
                  maxLength={80}
                  onChange={(e) => setWord(e.target.value)}
                  placeholder="Search the news"
                  data-testid="news-search"
                  className="h-10 w-full rounded-full border border-input-border bg-input pl-9 pr-4 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </label>
              <select aria-label="Order" value={sort} onChange={(e) => setSort(e.target.value as 'new')} className={cn(SELECT, 'h-10')}>
                <option value="new">Latest first</option>
                <option value="top">Most opened this week</option>
              </select>
              <Button variant="secondary" aria-expanded={more} onClick={() => setMore(!more)}>
                <SlidersHorizontal aria-hidden /> Filters
              </Button>
            </div>
            {more ? (
              <div className="lh-card grid gap-3 p-4 grid-cols-2 lg:grid-cols-4">
                <Pick label="Country" value={country} onChange={setCountry} all="All countries" list={(s?.countries ?? []).map((c) => [c, countryName.of(c) ?? c])} />
                <Pick label="Source" value={source} onChange={setSource} all="All sources" list={(s?.sources ?? []).map((x) => [x.id, x.name])} />
                <DayPick label="From" value={from} max={to} onChange={setFrom} />
                <DayPick label="To" value={to} min={from} onChange={setTo} />
              </div>
            ) : null}
          </div>
          {page.data?.instead ? (
            <p role="status" className="lh-soft rounded-2xl px-4 py-3 text-label text-text" data-testid="news-instead">
              There is no {filtered ? 'such ' : ''}news in {langs.map(langName).join(' or ')} right now. These are in {LEARN_LANGS[page.data.instead][1]}, as they were written.
            </p>
          ) : null}
          {page.error ? (
            <StateView state="error" title="The news could not be loaded" description={page.error} action={<Button onClick={page.again}>Try again</Button>} />
          ) : !page.data ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"><Waiting n={6} className="h-64" /></div>
          ) : items.length ? (
            <div aria-busy={page.stale} className={cn('transition-opacity', page.stale && 'opacity-60')}>
              {filtered || items.length < 4 ? null : (
                <Reveal className="mb-4"><NewsCard item={items[0]!} big /></Reveal>
              )}
              <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" data-testid="news-list">
                {(filtered || items.length < 4 ? items : items.slice(1)).map((x, i) => (
                  <Reveal as="li" key={x.id} i={i % 3} className="flex min-w-0"><NewsCard item={x} /></Reveal>
                ))}
              </ul>
              {hasMore ? (
                <div className="mt-6 flex justify-center">
                  <Button variant="secondary" onClick={loadOlder} disabled={loading}>{loading ? 'Loading…' : 'Show more'}</Button>
                </div>
              ) : null}
            </div>
          ) : (
            <StateView
              state="empty"
              title={sort === 'top' ? 'Nothing was opened often enough yet' : 'No news found'}
              description={sort === 'top' ? 'This list fills from what people here really open.' : 'Try another word, category or language.'}
              action={filtered || sort === 'top' ? <Button onClick={clear}>Show all news</Button> : <Button onClick={() => setPicking(true)}>Choose languages</Button>}
            />
          )}
          <p className="text-meta font-normal text-text-muted">
            Headlines and first lines come from the publishers’ own free feeds, with their name and date. The full article is on their site.
          </p>
        </>
      )}
    </LearnPage>
  ); // prettier-ignore
}

export function Pick({
  label,
  value,
  onChange,
  all,
  list,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  all: string;
  list: readonly (readonly [string, string])[];
}) {
  return (
    <label className="min-w-0 text-label text-text">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cn(SELECT, 'mt-1 w-full')}>
        <option value="">{all}</option>
        {list.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  ); // prettier-ignore
}
function DayPick({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="min-w-0 text-label text-text">
      {label}
      <input type="date" value={value} min={min || undefined} max={max || new Date().toISOString().slice(0, 10)} onChange={(e) => onChange(e.target.value)} className={cn(SELECT, 'mt-1 w-full')} />
    </label>
  ); // prettier-ignore
}

/** On the first page: the newest few. Nothing at all while there is nothing. */
export function NewsHome({ onOpen }: { onOpen: () => void }) {
  const on = useKit().categories.some((c) => c.id === 'news' && c.on);
  const { data, error } = useAsk<LearnNewsPage>(on ? 'news' : null);
  const { call } = useMine();
  if (!on || !call || error || (data && !data.items.length)) return null;
  // One publisher after the other, so a busy one doesn't fill the row.
  const seen = new Map<string, number>();
  const list = (data?.items ?? [])
    .map((x) => {
      const n = seen.get(x.sourceName) ?? 0;
      seen.set(x.sourceName, n + 1);
      return { x, n };
    })
    .sort((a, b) => Number(b.x.featured) - Number(a.x.featured) || a.n - b.n)
    .slice(0, 9)
    .map(({ x }) => x);
  return (
    <Section
      title={LEARN_HOME.news}
      text="From free public sources around the world, in your languages"
      data-testid="learn-home-news"
      action={
        <Button size="sm" variant="secondary" onClick={onOpen}>
          All news <ArrowRight aria-hidden />
        </Button>
      }
    >
      <Shelf label={LEARN_HOME.news}>
        {data ? (
          list.map((x) => (
            <li key={x.id} className="flex w-[min(20rem,82vw)]">
              <NewsCard item={x} plain />
            </li>
          ))
        ) : (
          <Waiting n={3} className="h-60 w-80 shrink-0" />
        )}
      </Shelf>
    </Section>
  );
}
