'use client';
import * as React from 'react';
import { Languages } from 'lucide-react';
import {
  learnNumber,
  type LearnArt,
  type LearnBook,
  type LearnFollow,
  type LearnHomeRow,
  type LearnShelfLook,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { BookCard, BookRow } from './books';
import { Art } from './cover';
import { Pill } from './follow';
import { Section, Shelf, Tabs } from './kit';
import { useMine } from './me';
import { More } from './news';
import { useReading } from './reading';

/**
 * The home page of the E-Book Library, row by row (docs/learning-hub.md → Digital library). MADP
 * orders the rows, names them and picks a look for each; a shelf without books isn't there.
 */
export function HomeRow({ row: r }: { row: LearnHomeRow }) {
  const { books, collection } = useReading();
  const all = () => (r.find ? books(r.find) : collection(r.id));
  const more = <More onClick={all}>All {learnNumber(r.n)}</More>;
  if (r.look === 'langs') return <LangShelves row={r} />;
  if (r.look === 'shelf')
    return (
      <Section title={r.name} text={r.text} action={more} data-testid={`book-home-${r.id}`}>
        <BookRow label={r.name} list={r.books} />
      </Section>
    );
  return (
    <Band look={r.look} title={r.name} text={r.text} art={r.art as LearnArt} id={r.id} action={<Button size="sm" onClick={all} className="bg-black text-white hover:bg-black/80">See all {learnNumber(r.n)}</Button>} chips={r.look === 'kids' ? <KidsChips /> : null}>
      <BookRow label={r.name} list={r.books} />
    </Band>
  ); // prettier-ignore
}

const BANDS: Record<Exclude<LearnShelfLook, 'shelf' | 'langs'>, string> = {
  comics: 'lk-comics',
  kids: 'lk-kids',
  heritage: 'lk-heritage',
};
/** A shelf with a face of its own, so comics, children's stories and epics are told apart at once. */
export function Band({
  look,
  title,
  text,
  art,
  id,
  action,
  chips,
  children,
  top,
}: {
  look: Exclude<LearnShelfLook, 'shelf' | 'langs'>;
  title: string;
  text: string;
  art: LearnArt;
  id: string;
  action?: React.ReactNode;
  chips?: React.ReactNode;
  children?: React.ReactNode;
  /** The head of a page of its own. */
  top?: boolean;
}) {
  const head = React.useId();
  const Title = top ? 'h1' : 'h2';
  return (
    <section aria-labelledby={head} data-testid={`book-home-${id}`} className="overflow-hidden rounded-3xl border border-border bg-surface">
      <div className={cn('relative isolate px-5 py-5 md:px-7', BANDS[look])}>
        <span aria-hidden className={cn('absolute bottom-0 right-4 -z-10 w-28 md:right-8 md:w-36', top && 'md:w-44', chips && 'max-md:opacity-40')}><Art art={art} sizes="180px" className="lk-art !static !w-full" /></span>
        <div className="max-w-[calc(100%-7rem)] md:max-w-[calc(100%-12rem)]">
          <Title id={head} className={cn('leading-tight', top ? 'text-[2.1rem] md:text-[2.5rem]' : 'text-[1.5rem] md:text-[1.8rem]', look === 'heritage' ? 'font-display font-extrabold' : 'font-extrabold')}>{title}</Title>
          <p className="mt-1 text-label font-normal">{text}</p>
        </div>
        {chips ? <div className="mt-4 md:max-w-[calc(100%-12rem)]">{chips}</div> : null}
        {action ? <div className="mt-4">{action}</div> : null}
      </div>
      {children ? <div className="px-4 pb-5 pt-6 md:px-6">{children}</div> : null}
    </section>
  ); // prettier-ignore
}

/** Ages first, then themes: as many as have books. */
export function KidsChips({ age, genre }: { age?: string; genre?: string }) {
  const { library, books, genre: name } = useReading();
  const s = library.data;
  const ages = (s?.ages ?? []).filter((a) => a.id.startsWith('kids-'));
  // The shelf's own themes first, then the other genres children's books have.
  const own = (id: string) => Number(s?.genres.some((g) => g.id === id && g.parent === 'children'));
  const themes = [...(s?.kids ?? [])].sort((a, b) => own(b.id) - own(a.id)).slice(0, 9);
  const chip = (key: string, on: boolean, label: string, n: number, go: () => void) => (
    <li key={key}>
      <button type="button" aria-pressed={on} onClick={go} className={cn('min-h-11 whitespace-nowrap rounded-full border-2 px-4 text-label', on ? 'border-[#10233f] bg-[#10233f] text-white' : 'border-white bg-white text-[#10233f] hover:border-[#10233f]')}>
        {label} <span className="text-meta font-normal">{learnNumber(n)}</span>
      </button>
    </li>
  ); // prettier-ignore
  return (
    <div className="space-y-2" data-testid="kids-chips">
      <ul
        aria-label="Reading age"
        className="-mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:px-0"
      >
        {
          ages.map((a) => chip(a.id, age === a.id, a.name, a.n, () => books({ age: age === a.id ? 'kids' : a.id, genre }))) /* prettier-ignore */
        }
      </ul>
      <ul
        aria-label="Kinds of stories"
        className="-mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:px-0"
      >
        {
          themes.map((g) => chip(g.id, genre === g.id, name(g.id), g.n, () => books({ age: age ?? 'kids', genre: genre === g.id ? undefined : g.id }))) /* prettier-ignore */
        }
      </ul>
    </div>
  );
}

/** One shelf for every language: pick a language, see its books. */
function LangShelves({ row: r }: { row: LearnHomeRow }) {
  const { lang, books } = useReading();
  const [at, setAt] = React.useState(r.langs[0]?.id ?? '');
  const now = r.langs.find((l) => l.id === at) ?? r.langs[0];
  if (!now) return null;
  const [own, name] = lang(now.id);
  return (
    <Section title={r.name} text={`${r.text}. ${r.langs.length} languages, ${learnNumber(r.n)} books.`} data-testid={`book-home-${r.id}`}>
      <Tabs label={`Languages: ${r.name}`} value={now.id} onChange={setAt} tabs={r.langs.map((l) => { const [o, e] = lang(l.id); return { id: l.id, label: o === e ? o : `${o} · ${e}` }; })} />
      <div className="mt-5" key={now.id}>
        <Shelf label={`${name} books`}>
          {now.books.map((b: LearnBook) => <li key={b.id} className="w-36 md:w-[10.5rem]"><BookCard book={b} /></li>)}
        </Shelf>
        <Button size="sm" variant="secondary" className="mt-3" onClick={() => books({ lang: now.id })} data-testid={`book-lang-${now.id}`}>
          <span>All {learnNumber(now.n)} books in <span lang={now.id}>{own}</span></span>
        </Button>
      </div>
    </Section>
  ); // prettier-ignore
}

/** The languages somebody reads in: their shelves come first, on every device. */
export function MyLangs({ mine, onSaved }: { mine: string[]; onSaved: () => void }) {
  const { call } = useMine();
  const { library, books, lang } = useReading();
  const [open, setOpen] = React.useState(false);
  const [oops, setOops] = React.useState('');
  const [now, setNow] = React.useState(mine);
  React.useEffect(() => setNow(mine), [mine]);
  const list = library.data?.langs ?? [];
  const flip = (id: string) => {
    const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id].slice(0, 20);
    setNow(next);
    call?.<LearnFollow>('PATCH', '/v1/learning/follow', { langs: next }).then(onSaved, (e: Error) =>
      setOops(e.message),
    );
  };
  return (
    <div className="lh-card p-4" data-testid="book-langs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 flex items-center gap-2 text-label text-text"><Languages aria-hidden className="size-5" /> Read in your language</span>
        {(now.length ? now : list.slice(0, 6).map((l) => l.id)).map((id) => (
          <button key={id} type="button" onClick={() => books({ lang: id })} className="min-h-10 rounded-full border border-border px-3.5 text-label text-text hover:border-border-strong"><span lang={id}>{lang(id)[0]}</span></button>
        ))}
        <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="book-langs-edit">{open ? 'Done' : now.length ? 'Change' : 'Choose your languages'}</Button>
      </div>
      {open ? (
        <>
          <p className="mt-3 text-meta font-normal text-text-muted">Books stay in the language they were written in; nothing is translated by a machine. Your choice is private.</p>
          <div className="mt-2 flex max-h-72 flex-wrap gap-2 overflow-y-auto">
            {list.map((l) => <Pill key={l.id} on={now.includes(l.id)} onClick={() => flip(l.id)}><span lang={l.id}>{l.own}</span>{l.own === l.name ? null : <span className="text-meta font-normal">{l.name}</span>}</Pill>)}
          </div>
        </>
      ) : null}
      {oops ? <p role="alert" className="mt-2 text-label text-danger">{oops}</p> : null}
    </div>
  ); // prettier-ignore
}
