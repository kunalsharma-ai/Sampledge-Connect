'use client';
import * as React from 'react';
import { CalendarDays, Expand, Quote, Users } from 'lucide-react';
import type { LearnPicture, LearnWhoWhen } from '@sampledge/contracts';
import { Dialog, DialogContent } from '@sampledge/ui';
import { bookPicture } from './cover';
import './plates.css';

/**
 * What stands between the paragraphs of a book (docs/learning-hub.md → Books → Pictures, Cards):
 * pictures that belong to the paragraph above them, and cards with the book's own words. The frame
 * follows the book's kind; `data-motif` on the page chooses it in plates.css.
 */
const no = (e: React.SyntheticEvent) => e.preventDefault();
const Credit = ({ p }: { p: LearnPicture }) => (
  <span className="pl-credit" lang="en" dir="ltr">
    {p.link ? <a href={p.link} target="_blank" rel="noopener noreferrer">{p.credit}</a> : p.credit}. {p.licence}
  </span>
); // prettier-ignore

export function BookPicture({ p, onOpen }: { p: LearnPicture; onOpen: (p: LearnPicture) => void }) {
  const [gone, setGone] = React.useState(false);
  if (gone) return null;
  const way = p.w / p.h < 0.95 ? 'tall' : 'wide';
  return (
    <figure className="pl font-sans" data-kind={p.kind} data-way={way} data-testid="book-picture">
      <button type="button" className="pl-frame" style={{ aspectRatio: `${p.w} / ${p.h}` }} onClick={() => onOpen(p)} aria-label={`${p.alt}. Look closer`}>
        <img src={bookPicture(p.pic)} width={p.w} height={p.h} alt="" loading="lazy" decoding="async" draggable={false} onContextMenu={no} onError={() => setGone(true)} />
        <Expand aria-hidden className="pl-more" />
      </button>
      <figcaption>
        {p.caption ? <span className="pl-caption">{p.caption}</span> : null}
        <Credit p={p} />
      </figcaption>
    </figure>
  ); // prettier-ignore
}

export const LookCloser = ({ p, onClose }: { p: LearnPicture; onClose: () => void }) => (
  <Dialog open onOpenChange={(o) => !o && onClose()}>
    <DialogContent title={p.caption || p.alt} className="max-h-[94dvh] max-w-5xl overflow-y-auto">
      <img src={bookPicture(p.pic)} width={p.w} height={p.h} alt={p.alt} draggable={false} onContextMenu={no} className="mx-auto h-auto max-h-[72dvh] w-auto max-w-full rounded-lg bg-white object-contain" data-testid="picture-closer" />
      <p className="mt-3 text-center text-label font-normal text-text-secondary"><Credit p={p} /></p>
    </DialogContent>
  </Dialog>
); // prettier-ignore

/** A line of this chapter, printed large. Its words are in the text already, so it is not read twice. */
export const QuoteCard = ({ text, by }: { text: string; by: string }) => (
  <div aria-hidden className="pl-quote" data-testid="quote-card">
    <Quote className="pl-quote-mark" />
    <p>{text}</p>
    {by ? <span className="font-sans">{by}</span> : null}
  </div>
);

/** After the last words of a chapter: the names it says most, and its years with their sentences. */
export function WhoAndWhen({ facts, lang, onFind }: { facts: LearnWhoWhen; lang: string; onFind: (words: string) => void }) {
  if (!facts.names.length && !facts.years.length) return null;
  return (
    <section aria-label="Names and dates of this chapter" className="pl-facts font-sans text-body" data-testid="who-when">
      {facts.names.length ? (
        <div className="rd-card">
          <h3 className="text-label"><Users aria-hidden className="size-5" /> Names in this chapter</h3>
          <div className="flex flex-wrap gap-2" lang={lang}>
            {facts.names.map((n) => <button key={n} type="button" className="pl-name text-label" title={`Find ${n} in this book`} onClick={() => onFind(n)}>{n}</button>)}
          </div>
        </div>
      ) : null}
      {facts.years.length ? (
        <div className="rd-card">
          <h3 className="text-label"><CalendarDays aria-hidden className="size-5" /> Dates in this chapter</h3>
          <ol className="pl-years">
            {facts.years.map((y) => <li key={y.year}><b className="tabular-nums">{y.year}</b><span lang={lang} dir="auto">{y.text}</span></li>)}
          </ol>
        </div>
      ) : null}
    </section>
  );
} // prettier-ignore
