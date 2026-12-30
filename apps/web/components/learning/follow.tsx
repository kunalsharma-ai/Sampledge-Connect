'use client';
import * as React from 'react';
import { Check, Plus, X } from 'lucide-react';
import {
  LEARN_LANGS,
  type LearnFollow,
  type LearnLang,
  type LearnNewsCat,
  type LearnNewsStart,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Switch, cn } from '@sampledge/ui';
import { useMine } from './me';
import { useReading } from './reading';
import { SELECT } from './shelves';

/** What somebody wants to read (docs/learning-hub.md → Yours in the Knowledge Hub). */
export const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
export const countryName = (c: string) => countryNames.of(c) ?? c;
export const langName = (l: LearnLang) => LEARN_LANGS[l][0];

export const Pill = ({ on, onClick, children, ...rest }: { on: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" aria-pressed={on} onClick={onClick} {...rest} className={cn('flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-label disabled:opacity-50', on ? 'border-transparent bg-button text-button-fg' : 'border-border bg-surface text-text hover:border-border-strong')}>
    {on ? <Check aria-hidden className="size-4" /> : null}{children}
  </button>
); // prettier-ignore

/** One press on a page: follow or no longer. */
export function useFollow() {
  const { call } = useMine();
  const { start } = useReading();
  const follow = start.data?.follow;
  const save = (p: Partial<LearnFollow>) => {
    start.set((s) => ({ ...s, follow: { ...s.follow, ...p } }));
    return call!<LearnFollow>('PATCH', '/v1/learning/follow', p).then(() => undefined, () => start.again()); // prettier-ignore
  };
  return {
    follow,
    save,
    toggleCat: (c: LearnNewsCat) =>
      follow && save({ cats: follow.cats.includes(c) ? follow.cats.filter((x) => x !== c) : [...follow.cats, c] }), // prettier-ignore
    toggleTopic: (t: string) =>
      follow && save({ topics: follow.topics.includes(t) ? follow.topics.filter((x) => x !== t) : [...follow.topics, t] }), // prettier-ignore
  };
}

export function Personalise({
  start: s,
  onDone,
}: {
  start: LearnNewsStart;
  onDone: (saved: boolean) => void;
}) {
  const { call } = useMine();
  const { cat, library } = useReading();
  const [langs, setLangs] = React.useState<LearnLang[]>(s.chosen?.langs.length ? s.chosen.langs : s.suggested.slice(0, 2)); // prettier-ignore
  const [english, setEnglish] = React.useState(s.chosen?.english ?? false);
  const [touched, setTouched] = React.useState(false);
  const [f, setF] = React.useState<LearnFollow>(s.follow);
  const [topic, setTopic] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [oops, setOops] = React.useState('');
  const list = [...s.langs].sort((a, b) => Number(s.suggested.includes(b.id)) - Number(s.suggested.includes(a.id)) || b.n - a.n); // prettier-ignore
  const flip = <K extends keyof LearnFollow>(k: K, v: LearnFollow[K][number]) =>
    setF((x) => {
      const all = x[k] as string[];
      return { ...x, [k]: all.includes(v) ? all.filter((y) => y !== v) : [...all, v] };
    });
  const lang = (then: () => void) => {
    setTouched(true);
    then();
  };
  const add = () => {
    const t = topic.trim();
    if (t.length < 2) return;
    setTopic('');
    if (!f.topics.some((x) => x.toLowerCase() === t.toLowerCase())) flip('topics', t);
  };
  const save = (reset = false) => {
    setBusy(true);
    const prefs = reset ? { langs: [], english: true } : { langs, english: english && !langs.includes('en') }; // prettier-ignore
    Promise.all([
      call!('PATCH', '/v1/learning/follow', f),
      ...(touched || reset ? [call!('PATCH', '/v1/learning/news/prefs', prefs)] : []),
    ]).then(
      () => onDone(true),
      (e: Error) => {
        setBusy(false);
        setOops(e.message);
      },
    );
  };
  const countries = [...new Set([...s.countries.map((c) => c.id), 'IN', 'US', 'GB', 'CA', 'AU', 'AE', 'SG', 'ZA', 'BR', 'DE', 'FR', 'JP'])].filter((c) => !f.countries.includes(c)).sort((a, b) => countryName(a).localeCompare(countryName(b))); // prettier-ignore
  const Part = ({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) => (
    <fieldset className="mt-6">
      <legend className="text-label text-text">{title}</legend>
      {text ? <p className="text-meta font-normal text-text-muted">{text}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">{children}</div>
    </fieldset>
  ); // prettier-ignore
  return (
    <Dialog open onOpenChange={(o) => !o && onDone(false)}>
      <DialogContent title="Make it yours" description="Your choice is kept and works on all your devices. Nobody else sees it." className="max-w-2xl">
        <div className="-mr-2 max-h-[62vh] overflow-y-auto pr-2">
          {Part({
            title: 'Languages of your news',
            text: 'Every article stays in the language it was written in.',
            children: list.map(({ id, n }) => (
              <Pill key={id} on={langs.includes(id)} disabled={!langs.includes(id) && langs.length >= 12} onClick={() => lang(() => setLangs(langs.includes(id) ? langs.filter((x) => x !== id) : [...langs, id]))}>
                <span lang={id}>{langName(id)}</span>
                <span className="text-meta font-normal">{id === 'en' ? '' : `${LEARN_LANGS[id][1]}, `}{n || 'none now'}</span>
              </Pill>
            )),
          })}
          {langs.includes('en') || !s.langs.some((l) => l.id === 'en') ? null : (
            <label className="mt-3 flex items-center justify-between gap-4 text-label text-text">
              Also show world news in English
              <Switch label="Also show world news in English" checked={english} onChange={(v) => lang(() => setEnglish(v))} />
            </label>
          )}
          {Part({ title: 'Categories you follow', children: s.cats.map((c) => <Pill key={c.id} on={f.cats.includes(c.id)} onClick={() => flip('cats', c.id)}>{cat(c.id)}</Pill>) })}
          {Part({
            title: 'Countries you follow',
            text: 'Until you choose, the country of your connection is used as a hint.',
            children: (
              <>
                {f.countries.map((c) => <Pill key={c} on onClick={() => flip('countries', c)}>{countryName(c)}</Pill>)}
                <select aria-label="Add a country" value="" onChange={(e) => e.target.value && flip('countries', e.target.value)} className={cn(SELECT, 'h-10')}>
                  <option value="">Add a country</option>
                  {countries.map((c) => <option key={c} value={c}>{countryName(c)}</option>)}
                </select>
              </>
            ),
          })}
          {Part({
            title: 'Topics you follow',
            children: (
              <>
                {f.topics.map((t) => (
                  <button key={t} type="button" onClick={() => flip('topics', t)} aria-label={`No longer follow ${t}`} className="flex min-h-10 items-center gap-1.5 rounded-full bg-button px-3.5 text-label text-button-fg">{t} <X aria-hidden className="size-4" /></button>
                ))}
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
                  <input aria-label="Your own topic" value={topic} maxLength={40} onChange={(e) => setTopic(e.target.value)} placeholder="For example: solar power" className={cn(SELECT, 'h-10 w-52 placeholder:font-normal placeholder:text-text-subtle')} />
                  <Button type="submit" variant="secondary" aria-label="Add this topic"><Plus aria-hidden /></Button>
                </form>
                {s.topics.filter((t) => !f.topics.includes(t)).slice(0, 10).map((t) => <Pill key={t} on={false} onClick={() => flip('topics', t)}>{t}</Pill>)}
              </>
            ),
          })}
          {Part({
            title: 'Kinds of books you like',
            children: (library.data?.genres ?? []).filter((g) => !g.parent).map((g) => <Pill key={g.id} on={f.genres.includes(g.id)} onClick={() => flip('genres', g.id)}>{g.name}</Pill>),
          })}
          {library.data?.langs.length ? Part({
            title: 'Languages you read books in',
            text: 'Their shelves come first in the E-Book Library.',
            children: library.data.langs.map((l) => <Pill key={l.id} on={f.langs.includes(l.id)} onClick={() => flip('langs', l.id)}><span lang={l.id}>{l.own}</span><span className="text-meta font-normal">{l.id === 'en' ? l.n : `${l.name}, ${l.n}`}</span></Pill>),
          }) : null}
        </div>
        {oops ? <p role="alert" className="mt-3 text-label text-danger">{oops}</p> : null}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          {s.chosen ? <Button variant="ghost" disabled={busy} onClick={() => save(true)}>Suggest languages again</Button> : null}
          <Button disabled={busy || !langs.length} onClick={() => save()} data-testid="news-langs-save">Save</Button>
        </div>
      </DialogContent>
    </Dialog>
  ); // prettier-ignore
}
