'use client';
import * as React from 'react';
import { ArrowRight, BookOpenText, CircleHelp, ListChecks, NotebookPen } from 'lucide-react';
import { learnMinutes, type LearnAid, type LearnArt } from '@sampledge/contracts';
import { Art } from './cover';
import './pages.css';

/** What stands around the words of a book (docs/learning-hub.md → Books → Pages). Never in them. */

/** Behind the page: the book's pattern, and two of its things where there is room. */
export const Room = ({ arts }: { arts: readonly LearnArt[] }) => (
  <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
    <span className="rd-pattern" />
    {arts.slice(0, 2).map((a, i) => (
      <span key={i} className="rd-aside" style={i ? { right: '1.5rem' } : { left: '1.5rem' }}>
        <Art art={a} sizes="136px" />
      </span>
    ))}
  </div>
);

const Scenery = () => (
  <>
    <span className="cv-scene" />
    <span className="rd-shade" />
  </>
);
const long = (s: string) => (s.length > 46 ? 'yes' : 'no');

export function ChapterOpening({
  title,
  lang,
  n,
  of,
  words,
  arts,
}: {
  title: string;
  lang: string;
  n: number;
  of: number;
  words: number;
  arts: readonly LearnArt[];
}) {
  return (
    <div className="rd-banner" data-testid="chapter-opening">
      <span aria-hidden className="absolute inset-0">
        <Scenery />
        <span className="rd-banner-hero"><Art art={arts[0]!} eager sizes="240px" /></span>
        {arts[1] ? <span className="rd-banner-side"><Art art={arts[1]} eager sizes="110px" /></span> : null}
      </span>
      <div className="rd-banner-words">
        <p className="rd-kicker font-sans" lang="en">
          {of > 1 ? `Chapter ${n + 1} of ${of}, ` : ''}{learnMinutes(words)} min
        </p>
        <h2 lang={lang} dir="auto" className="rd-title" data-long={long(title)}>{title}</h2>
      </div>
    </div>
  ); // prettier-ignore
}

/** Beside a long paragraph. */
export const SmallPicture = ({ art }: { art: LearnArt }) => (
  <span aria-hidden className="rd-small">
    <span className="cv-scene" />
    <Art art={art} sizes="140px" />
  </span>
);

/** After the last words of a chapter: what the library's admins wrote for it, and the way on. */
export function ChapterEnd({
  aid,
  lang,
  n,
  of,
  next,
  plain,
  arts,
  onNext,
  onWrite,
}: {
  aid: LearnAid | null;
  lang: string;
  n: number;
  of: number;
  next: string | null;
  plain: boolean;
  arts: readonly LearnArt[];
  onNext: () => void;
  onWrite: (question: string) => void;
}) {
  return (
    <section aria-label="After this chapter" className="rd-after font-sans text-body" data-testid="chapter-end">
      {plain ? null : <span aria-hidden className="rd-mark" />}
      {aid?.points.length ? (
        <div className="rd-card rd-points" data-testid="chapter-points">
          <h3 className="text-label"><ListChecks aria-hidden className="size-5" /> Key points of this chapter</h3>
          <ul lang={lang} dir="auto">{aid.points.map((p, i) => <li key={i}>{p}</li>)}</ul>
        </div>
      ) : null}
      {aid?.words.length || aid?.question ? (
        <div className="rd-pair">
          {aid.words.length ? (
            <div className="rd-card" data-testid="chapter-words">
              <h3 className="text-label"><BookOpenText aria-hidden className="size-5" /> Words to know</h3>
              <dl lang={lang} dir="auto" className="grid gap-2">
                {aid.words.map((w, i) => <div key={i}><dt className="font-semibold">{w.word}</dt><dd>{w.means}</dd></div>)}
              </dl>
            </div>
          ) : null}
          {aid.question ? (
            <div className="rd-card rd-ask" data-testid="chapter-question">
              <h3 className="text-label"><CircleHelp aria-hidden className="size-5" /> Think about it</h3>
              <p lang={lang} dir="auto">{aid.question}</p>
              <button type="button" className="rd-go mt-3 text-label" onClick={() => onWrite(aid.question)} data-testid="chapter-write"><NotebookPen aria-hidden className="size-4" /> Write in my notepad</button>
            </div>
          ) : null}
        </div>
      ) : null}
      {next === null ? null : plain ? (
        <button type="button" className="rd-go mx-auto text-label" onClick={onNext} data-testid="chapter-next">Next: {next} <ArrowRight aria-hidden className="size-4" /></button>
      ) : (
        <div className="rd-end">
          <span aria-hidden className="rd-end-art">
            <Scenery />
            <span className="rd-end-hero"><Art art={arts[0]!} sizes="150px" /></span>
          </span>
          <div className="rd-banner-words">
            <p className="rd-kicker">Chapter {n + 1} of {of} finished</p>
            <p lang={lang} dir="auto" className="rd-title" data-long={long(next)}>{next}</p>
            <button type="button" className="rd-go text-label" onClick={onNext} data-testid="chapter-next">Read chapter {n + 2} <ArrowRight aria-hidden className="size-4" /></button>
          </div>
        </div>
      )}
    </section>
  ); // prettier-ignore
}

/** A leaf goes over the page while the next one is already underneath. */
export function useLeaf(on: boolean) {
  const [leaf, setLeaf] = React.useState<{ d: 1 | -1; key: number } | null>(null);
  const turn = React.useCallback(
    (d: 1 | -1) => on && setLeaf((l) => ({ d, key: (l?.key ?? 0) + 1 })),
    [on],
  );
  const view = leaf ? (
    <div key={leaf.key} aria-hidden className="rd-turn" data-to={leaf.d > 0 ? 'right' : 'left'}>
      <div className="rd-leaf" onAnimationEnd={() => setLeaf(null)} />
    </div>
  ) : null;
  return { turn, view };
}
