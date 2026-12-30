'use client';
import * as React from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, Type } from 'lucide-react';
import {
  isOwnNews,
  learnRtl,
  type LearnNewsArticle,
  type LearnNewsItem,
  type LearnNewsPicture,
  type LearnNote,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { useAsk } from './ask';
import { Reveal, Section, Waiting } from './kit';
import { ReportButton } from './library';
import { Block } from './marking';
import { NewsPhotos, NewsPicture, PhotoCredit, newsPictureUrl } from './news-photo';
import { MARGINS, SIZES, SPACES, keepSettings, keptSettings, type Settings } from './reader';
import { useReading } from './reading';
import { StoryTile, When } from './story';

/**
 * One story (docs/learning-hub.md → News → Article). The whole text where its licence allows it;
 * otherwise its first lines and the way to the publisher. Copying isn't stopped here: open licences
 * forbid that. Letters, spacing and margins are the reader's own settings; what somebody reads here
 * is written down nowhere.
 */
export function ArticleView({ id, onBack }: { id: string; onBack: () => void }) {
  // prettier-ignore
  const { data: a, error, again } = useAsk<LearnNewsArticle>(`news/${encodeURIComponent(id)}`);
  if (error)
    return <StateView state="error" title="This story could not be opened" description={error} action={<span className="flex gap-2"><Button onClick={again}>Try again</Button><Button variant="secondary" onClick={onBack}>Back</Button></span>} />; // prettier-ignore
  if (!a)
    return <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6"><Waiting className="h-[22rem]" /><Waiting className="mx-auto h-80 max-w-2xl" /></div>; // prettier-ignore
  return <Story a={a} onBack={onBack} />;
}
const Credit = ({ p }: { p: LearnNewsPicture }) => (
  <figcaption className="mt-2 text-meta font-normal text-text-muted" dir="ltr">
    {p.alt ? `${p.alt} · ` : ''}
    {p.from ? <a href={p.from} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Photo: {p.credit}</a> : `Photo: ${p.credit}`}
  </figcaption>
); // prettier-ignore

function Story({ a, onBack }: { a: LearnNewsArticle; onBack: () => void }) {
  const { item: i } = a;
  const own = isOwnNews(i);
  const { cat, news, story } = useReading();
  const [set, setSet] = React.useState<Settings>(keptSettings);
  const [look, setLook] = React.useState(false);
  const change = (p: Partial<Settings>) => {
    const next = { ...set, ...p };
    setSet(next);
    keepSettings(next);
  };
  const dir = learnRtl(i.lang) ? 'rtl' : 'ltr';
  const tool = 'flex size-11 items-center justify-center rounded-full text-text hover:bg-surface-raised aria-expanded:bg-surface-raised aria-pressed:text-[var(--lh-accent)] focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-5'; // prettier-ignore
  const step = 'flex h-11 min-w-11 flex-1 items-center justify-center rounded-lg border px-2 text-label'; // prettier-ignore
  const row = (label: string, list: readonly (string | number)[], value: number, pick: (n: number) => void) => (
    <div role="group" aria-label={label} className="min-w-0">
      <p className="mb-1 text-meta text-text-muted">{label}</p>
      <div className="flex gap-1">{list.map((x, n) => <button key={x} type="button" aria-pressed={n === value} onClick={() => pick(n)} className={cn(step, n === value ? 'border-text font-semibold' : 'border-border font-normal text-text-muted')}>{x}</button>)}</div>
    </div>
  ); // prettier-ignore
  return (
    <NewsPhotos items={[i, ...a.related]}>
      <div className="sticky top-0 z-30 border-b border-border bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-1 px-2 py-1 md:px-4">
          <Button size="sm" variant="ghost" onClick={onBack}><ArrowLeft aria-hidden /> Back</Button>
          <span className="flex-1" />
          {i.url ? <Button asChild size="sm" variant="secondary"><a href={i.url} target="_blank" rel="noopener noreferrer">{own ? 'More about this' : 'Read original'} <ExternalLink aria-hidden /></a></Button> : null}
          <button type="button" className={tool} aria-expanded={look} aria-label="Letters and spacing" title="Letters and spacing" onClick={() => setLook(!look)}><Type aria-hidden /></button>
        </div>
        {look ? (
          <div className="mx-auto grid max-w-5xl gap-4 border-t border-border px-4 py-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="article-panel">
            {row('Size', SIZES.slice(0, 6), set.size, (size) => change({ size }))}
            {row('Line spacing', SPACES, set.space, (space) => change({ space }))}
            {row('Margins', MARGINS.map((m) => m[0]), set.margin, (margin) => change({ margin }))}
            {row('Letters', ['Book', 'Plain'], set.serif ? 0 : 1, (n) => change({ serif: !n }))}
          </div>
        ) : null}
      </div>

      <article lang={i.lang} dir={dir} className="lh-page pb-10" data-testid="article">
        <header className="mx-auto max-w-3xl px-4 pt-8 text-center md:pt-12">
          <button type="button" onClick={() => news({ cat: i.cats[0] ?? 'world' })} className="lh-text min-h-8 text-label hover:underline">{cat(i.cats[0] ?? 'world')}</button>
          <h1 className="mt-1 break-words font-display text-[2.1rem] font-extrabold leading-[1.16] text-text md:text-[2.7rem]">{i.title}</h1>
          {i.text && a.whole && !own ? <p className="mx-auto mt-4 line-clamp-4 max-w-2xl text-[1.1rem] leading-relaxed text-text-muted">{i.text}</p> : null}
          <p className="mt-4 text-label font-normal text-text-muted" dir="ltr">
            {i.author ? <><span className="text-text">{i.author}</span>, </> : null}{own ? <span className="font-semibold text-text">{i.sourceName}</span> : <a href={i.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-text underline underline-offset-4">{i.sourceName}</a>} · <When item={i} />{a.whole ? ` · ${i.minutes} min read` : ''}
          </p>
        </header>
        <figure className="mx-auto mt-7 max-w-5xl md:px-6">
          <NewsPicture item={i} eager credit={false} sizes="(min-width: 1024px) 980px, 100vw" className="aspect-[16/10] w-full md:aspect-[2/1] md:rounded-2xl" />
          <div className="px-4 md:px-0">{i.picture ? <Credit p={i.picture} /> : <PhotoCredit item={i} plain className="mt-2" />}</div>
        </figure>
        <div data-testid="article-text" className={cn('mx-auto mt-6 break-words text-text [&_h3]:text-start [&_h3]:text-[1.25em]', set.serif ? 'font-serif' : 'font-sans')} style={{ fontSize: SIZES[set.size], lineHeight: SPACES[set.space], maxWidth: MARGINS[set.margin]![1], paddingInline: MARGINS[set.margin]![2] }}>
          {a.blocks.map((b, n) => (
            <React.Fragment key={n}>
              <div className="flow-root"><Block b={b} from={0} notes={NONE} onNote={noNote} /></div>
              {a.pictures.filter((p) => p.after === n && p.picture.id !== i.picture?.id).map(({ picture: p }) => (
                <figure key={p.id} className="my-[1.6em] select-none font-sans">
                  <img src={newsPictureUrl(p.id)} alt={p.alt} width={p.w} height={p.h} loading="lazy" decoding="async" className="h-auto w-full rounded-xl" />
                  <Credit p={p} />
                </figure>
              ))}
            </React.Fragment>
          ))}
        </div>
        <footer dir="ltr" lang="en" className="mx-auto mt-8 max-w-2xl px-4">
          {own ? (
            <p className="border-t border-border pt-4 text-meta font-normal text-text-muted" data-testid="article-own">
              {i.licence}.{i.url ? <> More about this: <a href={i.url} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">{new URL(i.url).hostname}</a></> : null}
            </p>
          ) : a.whole ? (
            <p className="border-t border-border pt-4 text-meta font-normal text-text-muted">
              By {i.author || i.sourceName}, first published by <a href={i.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{i.sourceName}</a>. <a href={i.terms} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{i.licence}</a>. Set again for reading here, words unchanged.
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
    </NewsPhotos>
  ); // prettier-ignore
}
const NONE: readonly LearnNote[] = [];
const noNote = () => undefined;
const Turn = ({ item: i, label, end, onOpen }: { item: LearnNewsItem; label: string; end?: boolean; onOpen: (id: string) => void }) => (
  <button type="button" onClick={() => onOpen(i.id)} className={cn('flex min-h-14 items-center gap-3 rounded-xl p-2 text-left hover:bg-surface-raised', end && 'sm:flex-row-reverse sm:text-right')}>
    {end ? <ChevronRight aria-hidden className="size-5 shrink-0" /> : <ChevronLeft aria-hidden className="size-5 shrink-0" />}
    <span className="min-w-0">
      <span className="block text-meta font-normal text-text-muted">{label}</span>
      <span lang={i.lang} className="line-clamp-2 text-label text-text">{i.title}</span>
    </span>
  </button>
); // prettier-ignore
