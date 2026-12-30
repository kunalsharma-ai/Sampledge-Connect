'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, ExternalLink, FolderPlus, NotebookPen, Type } from 'lucide-react'; // prettier-ignore
import {
  learnBlockText,
  learnRtl,
  type LearnArticlePicture,
  type LearnInk,
  type LearnNewsArticle,
  type LearnNewsItem,
  type LearnNewsMine,
  type LearnNote,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { useAsk } from './ask';
import { NewsPicture } from './cover';
import { Reveal, Section, Waiting } from './kit';
import { ReportButton } from './library';
import { ListPicker } from './lists';
import { Block, NoteList, NoteSheet, PickedTools, starts as startsOf, useNotes, usePicked, type Draft } from './marking'; // prettier-ignore
import { useMine } from './me';
import { MARGINS, SIZES, SPACES, keepSettings, keptSettings, type Settings } from './reader';
import { useReading } from './reading';
import { StoryTile, When } from './story';

/**
 * One story (docs/learning-hub.md → News → Article). The whole text where its licence allows it;
 * otherwise its first lines and the way to the publisher. Copying isn't stopped here: open licences
 * forbid that. Letters, spacing and margins are the reader's own settings.
 */
export function ArticleView({
  id,
  letter,
  onBack,
}: {
  id: string;
  letter?: number;
  onBack: () => void;
}) {
  // prettier-ignore
  const { data: a, error, again } = useAsk<LearnNewsArticle>(`news/${encodeURIComponent(id)}`);
  if (error)
    return <StateView state="error" title="This story could not be opened" description={error} action={<span className="flex gap-2"><Button onClick={again}>Try again</Button><Button variant="secondary" onClick={onBack}>Back</Button></span>} />; // prettier-ignore
  if (!a)
    return <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6"><Waiting className="h-[22rem]" /><Waiting className="mx-auto h-80 max-w-2xl" /></div>; // prettier-ignore
  return <Story a={a} letter={letter} onBack={onBack} />;
}
const Credit = ({ p }: { p: LearnArticlePicture | NonNullable<LearnNewsItem['picture']> }) => (
  <figcaption className="mt-2 text-meta font-normal text-text-muted">
    {p.alt ? `${p.alt} ` : ''}
    {'from' in p && p.from ? (
      <a href={p.from} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
        Picture: {p.credit}
      </a>
    ) : (
      `Picture: ${p.credit}`
    )}
  </figcaption>
); // prettier-ignore

function Story({
  a,
  letter,
  onBack,
}: {
  a: LearnNewsArticle;
  letter?: number;
  onBack: () => void;
}) {
  const { item: i } = a;
  const { call } = useMine();
  const { cat, news, story, mine: openMine } = useReading();
  const path = `/v1/learning/news/${i.id}`;
  const [set, setSet] = React.useState<Settings>(keptSettings);
  const [mine, setMine] = React.useState<LearnNewsMine | null>(a.mine);
  const [panel, setPanel] = React.useState<'look' | 'notes' | 'lists' | null>(null);
  const [said, setSaid] = React.useState('');
  const [at, setAt] = React.useState(0);
  const text = React.useRef<HTMLDivElement>(null);
  const starts = React.useMemo(() => startsOf(a.blocks), [a.blocks]);
  const change = (p: Partial<Settings>) => {
    const next = { ...set, ...p };
    setSet(next);
    keepSettings(next);
  };

  // ── how far ──
  const here = React.useRef(0);
  const scroller = () => text.current?.closest<HTMLElement>('[data-testid=learning-hub]') ?? null;
  React.useEffect(() => {
    void call?.('POST', `${path}/open`).catch(() => undefined);
    const box = scroller();
    if (!box) return;
    let sent = -1;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const send = () => {
      if (Math.abs(here.current - sent) < 0.01) return;
      sent = here.current;
      void call?.('PATCH', path, { at: here.current }).catch(() => undefined);
    };
    const read = () => {
      const r = text.current!.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      // Read is what has come up from below; the end counts when the last line is on the screen.
      here.current = Math.max(0, Math.min(1, (b.bottom - 60 - r.top) / Math.max(1, r.height)));
      if (r.top > b.top + b.height * 0.5) here.current = 0;
      setAt(here.current);
      clearTimeout(timer);
      timer = setTimeout(send, 1500);
    };
    read();
    box.addEventListener('scroll', read, { passive: true });
    return () => {
      box.removeEventListener('scroll', read);
      clearTimeout(timer);
      send();
    };
  }, [call, path]);
  React.useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(''), 2500);
    return () => clearTimeout(t);
  }, [said]);

  // ── highlights and notes ──
  const notes = useNotes('news', i.id);
  const { picked, drop } = usePicked(text, a);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [found, setFound] = React.useState(letter ?? -1);
  const openNote = React.useCallback((note: LearnNote) => setDraft({ note }), []);
  React.useEffect(() => {
    if (found < 0) return;
    const t = setTimeout(() => text.current?.querySelector('.lh-found')?.scrollIntoView({ block: 'center' }), 60); // prettier-ignore
    return () => clearTimeout(t);
  }, [found]);
  const ink = (c: LearnInk) => {
    if (!picked) return;
    const { from, to } = picked;
    drop();
    notes.add({ scope: 'words', from, to, ink: c }).then(() => setSaid('Highlight kept in My Reading'), (e: Error) => setSaid(e.message)); // prettier-ignore
  };
  const write = (scope: 'words' | 'all') => {
    const spot = scope === 'words' && picked ? { from: picked.from, to: picked.to } : { from: 0, to: 0 }; // prettier-ignore
    const quote = scope === 'words' ? (picked?.text ?? '') : '';
    drop();
    setDraft({ new: { scope, ...spot }, quote });
  };
  /** Without a mouse: the paragraph that has the keyboard's place on the screen. */
  const markTop = () => {
    const box = scroller()!.getBoundingClientRect();
    const paras = [...(text.current?.querySelectorAll<HTMLElement>('[data-from]') ?? [])];
    const n = Math.max(0, paras.findIndex((p) => p.getBoundingClientRect().bottom > box.top + box.height * 0.3)); // prettier-ignore
    const b = a.blocks[n];
    if (!b) return;
    const all = learnBlockText(b);
    setDraft({ new: { scope: 'words', from: starts.list[n]!, to: starts.list[n]! + Math.min(2000, all.length) }, quote: all }); // prettier-ignore
  };
  const keep = () => {
    const saved = !mine?.saved;
    setMine((m) => ({ ...(m ?? { at: 0, percent: 0, done: false, openedAt: null }), saved }));
    call?.<LearnNewsMine>('PATCH', path, { saved }).then(
      () => setSaid(saved ? 'Saved in My Reading' : 'No longer saved'),
      (e: Error) => {
        setMine((m) => m && { ...m, saved: !saved });
        setSaid(e.message);
      },
    );
  };
  const dir = learnRtl(i.lang) ? 'rtl' : 'ltr';
  const tool = 'flex size-11 items-center justify-center rounded-full text-text hover:bg-surface-raised aria-expanded:bg-surface-raised aria-pressed:text-[var(--lh-accent)] focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-5'; // prettier-ignore
  const open = (what: typeof panel) => setPanel(panel === what ? null : what);
  const step = 'flex h-11 min-w-11 flex-1 items-center justify-center rounded-lg border px-2 text-label'; // prettier-ignore
  const row = (label: string, list: readonly (string | number)[], value: number, pick: (n: number) => void) => (
    <div role="group" aria-label={label} className="min-w-0">
      <p className="mb-1 text-meta text-text-muted">{label}</p>
      <div className="flex gap-1">{list.map((x, n) => <button key={x} type="button" aria-pressed={n === value} onClick={() => pick(n)} className={cn(step, n === value ? 'border-text font-semibold' : 'border-border font-normal text-text-muted')}>{x}</button>)}</div>
    </div>
  ); // prettier-ignore
  return (
    <>
      <div className="sticky top-0 z-30 border-b border-border bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-1 px-2 py-1 md:px-4">
          <Button size="sm" variant="ghost" onClick={onBack}><ArrowLeft aria-hidden /> Back</Button>
          <span className="flex-1" />
          <button type="button" className={tool} aria-pressed={!!mine?.saved} aria-label="Save this story" title="Save" onClick={keep} data-testid="article-save">{mine?.saved ? <BookmarkCheck aria-hidden className="fill-current" /> : <Bookmark aria-hidden />}</button>
          <button type="button" className={tool} aria-expanded={panel === 'lists'} aria-label="Add to a reading list" title="Add to a reading list" onClick={() => open('lists')}><FolderPlus aria-hidden /></button>
          <button type="button" className={tool} aria-expanded={panel === 'notes'} aria-label="Highlights and notes" title="Highlights and notes" onClick={() => open('notes')} data-testid="article-notes"><NotebookPen aria-hidden /></button>
          <button type="button" className={tool} aria-expanded={panel === 'look'} aria-label="Letters and spacing" title="Letters and spacing" onClick={() => open('look')}><Type aria-hidden /></button>
        </div>
        {panel ? (
          <div className="mx-auto max-h-[55vh] max-w-5xl overflow-y-auto border-t border-border px-4 py-3" data-testid="article-panel">
            {panel === 'look' ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {row('Size', SIZES.slice(0, 6), set.size, (size) => change({ size }))}
                {row('Line spacing', SPACES, set.space, (space) => change({ space }))}
                {row('Margins', MARGINS.map((m) => m[0]), set.margin, (margin) => change({ margin }))}
                {row('Letters', ['Book', 'Plain'], set.serif ? 0 : 1, (n) => change({ serif: !n }))}
              </div>
            ) : panel === 'lists' ? (
              <ListPicker kind="news" item={i.id} onSaid={setSaid} />
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => write('all')} data-testid="note-on-all">Note on this story</Button>
                  <Button size="sm" variant="secondary" onClick={markTop} data-testid="note-on-words">Mark the paragraph on screen</Button>
                  <Button size="sm" variant="ghost" onClick={() => openMine('notes')}>All my notes</Button>
                </div>
                {notes.list.length ? <div className="mt-2"><NoteList notes={notes.list} soft="text-text-muted" onEdit={openNote} onOpen={(n) => { setPanel(null); setFound(-1); setTimeout(() => setFound(n.from)); }} /></div> : <p className="mt-3 text-label font-normal text-text-muted">Mark words in the story, then pick a colour or write a note. Only you can see them.</p>}
              </>
            )}
          </div>
        ) : null}
        <div role="progressbar" aria-label="How far you have read" aria-valuenow={Math.round(at * 100)} aria-valuemin={0} aria-valuemax={100} className="absolute inset-x-0 -bottom-px h-[3px]">
          <div className="lh-line h-full origin-left" style={{ transform: `scaleX(${at})` }} />
        </div>
      </div>

      <article lang={i.lang} dir={dir} className="lh-page pb-10" data-testid="article">
        <header className="mx-auto max-w-3xl px-4 pt-8 text-center md:pt-12">
          <button type="button" onClick={() => news({ cat: i.cats[0] ?? 'world' })} className="lh-text min-h-8 text-label hover:underline">{cat(i.cats[0] ?? 'world')}</button>
          <h1 className="mt-1 break-words font-display text-[2.1rem] font-extrabold leading-[1.16] text-text md:text-[2.7rem]">{i.title}</h1>
          {i.text && a.whole ? <p className="mx-auto mt-4 line-clamp-4 max-w-2xl text-[1.1rem] leading-relaxed text-text-muted">{i.text}</p> : null}
          <p className="mt-4 text-label font-normal text-text-muted" dir="ltr">
            {i.author ? <><span className="text-text">{i.author}</span>, </> : null}<a href={i.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-text underline underline-offset-4">{i.sourceName}</a> · <When item={i} />{a.whole ? ` · ${i.minutes} min read` : ''}
          </p>
        </header>
        <figure className="mx-auto mt-7 max-w-5xl md:px-6">
          <NewsPicture item={i} eager sizes="(min-width: 1024px) 980px, 100vw" className="aspect-[16/10] w-full md:aspect-[2/1] md:rounded-2xl" />
          {i.picture ? <div className="px-4 md:px-0"><Credit p={i.picture} /></div> : null}
        </figure>
        <div ref={text} data-testid="article-text" className={cn('mx-auto mt-6 break-words text-text [&_h3]:text-start [&_h3]:text-[1.25em]', set.serif ? 'font-serif' : 'font-sans')} style={{ fontSize: SIZES[set.size], lineHeight: SPACES[set.space], maxWidth: MARGINS[set.margin]![1], paddingInline: MARGINS[set.margin]![2] }}>
          {a.blocks.map((b, n) => {
            const from = starts.list[n]!;
            const to = starts.list[n + 1] ?? starts.all;
            return (
              <React.Fragment key={n}>
                <div data-from={from} className={cn('flow-root', from <= found && found < to && 'lh-found')}><Block b={b} from={from} notes={notes.list} onNote={openNote} /></div>
                {a.pictures.filter((p) => p.after === n && p.picture.id !== i.picture?.id).map(({ picture: p }) => (
                  <figure key={p.id} className="my-[1.6em] select-none font-sans">
                    <img src={`/api/v1/learning/news/pictures/${p.id}`} alt={p.alt} width={p.w} height={p.h} loading="lazy" decoding="async" className="h-auto w-full rounded-xl" />
                    <Credit p={p} />
                  </figure>
                ))}
              </React.Fragment>
            );
          })}
        </div>
        <footer dir="ltr" lang="en" className="mx-auto mt-8 max-w-2xl px-4">
          {a.whole ? (
            <p className="border-t border-border pt-4 text-meta font-normal text-text-muted">
              By {i.author || i.sourceName}, first published by <a href={i.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{i.sourceName}</a>. {i.licence}. Set again for reading here, words unchanged.
            </p>
          ) : (
            <div className="lh-soft rounded-2xl p-5 text-center" data-testid="article-more">
              <p className="text-body text-text">These are the first lines. {i.sourceName} keeps the full story on its own site.</p>
              <Button asChild className="mt-3"><a href={i.url} target="_blank" rel="noopener noreferrer">Read the full story <ExternalLink aria-hidden /></a></Button>
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {i.topics.slice(0, 6).map((t) => <button key={t} type="button" onClick={() => news({ topic: t })} className="min-h-9 rounded-full border border-border px-3.5 text-label font-normal text-text hover:border-border-strong">{t}</button>)}
            <ReportButton about={i.title.slice(0, 100)} item={`news:${i.id}`} label="Report" />
          </div>
        </footer>
      </article>

      <div className="mx-auto max-w-7xl space-y-12 px-4 pb-14 md:px-6">
        {a.prev || a.next ? (
          <nav aria-label="More in this category" className="grid gap-3 border-y border-border py-4 sm:grid-cols-2">
            {a.prev ? <Turn item={a.prev} label="Newer" onOpen={story} /> : <span />}
            {a.next ? <Turn item={a.next} label="Older" end onOpen={story} /> : null}
          </nav>
        ) : null}
        {a.related.length ? (
          <Section title="Related stories">
            <ul className="grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">{a.related.map((x, n) => <Reveal as="li" key={x.id} i={n % 3} className="flex"><StoryTile item={x} /></Reveal>)}</ul>
          </Section>
        ) : null}
      </div>
      {picked && !draft ? <PickedTools picked={picked} onInk={ink} onNote={() => write('words')} onClose={drop} /> : null}
      {/* Outside the page, so that the phone's menu does not lie on its buttons. */}
      {draft ? createPortal(<div className="lh fixed inset-0 z-50"><NoteSheet draft={draft} notes={notes} onClose={() => setDraft(null)} onSaid={setSaid} /></div>, document.body) : null}
      {said ? <p role="status" className="fixed bottom-20 left-1/2 z-40 w-max max-w-[90vw] -translate-x-1/2 truncate rounded-full bg-text px-5 py-2 text-label text-bg md:bottom-6">{said}</p> : null}
    </>
  ); // prettier-ignore
}
const Turn = ({ item: i, label, end, onOpen }: { item: LearnNewsItem; label: string; end?: boolean; onOpen: (id: string) => void }) => (
  <button type="button" onClick={() => onOpen(i.id)} className={cn('flex min-h-14 items-center gap-3 rounded-xl p-2 text-left hover:bg-surface-raised', end && 'sm:flex-row-reverse sm:text-right')}>
    {end ? <ChevronRight aria-hidden className="size-5 shrink-0" /> : <ChevronLeft aria-hidden className="size-5 shrink-0" />}
    <span className="min-w-0">
      <span className="block text-meta font-normal text-text-muted">{label}</span>
      <span lang={i.lang} className="line-clamp-2 text-label text-text">{i.title}</span>
    </span>
  </button>
); // prettier-ignore
