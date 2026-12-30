'use client';
import * as React from 'react';
import { ExternalLink } from 'lucide-react';
import {
  LEARN_CAT_ART,
  learnCatLook,
  learnLookScene,
  learnLookTone,
  isOwnNews,
  learnNewsJustIn,
  learnRtl,
  type LearnNewsCat,
  type LearnNewsItem,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { Flag } from '../auth/country';
import { Scene } from './cover';
import { countryName } from './follow';
import { NewsPicture, PhotoCredit } from './news-photo';
import { useReading } from './reading';

/**
 * How a story looks on a news page (docs/learning-hub.md → News → Pages): one lead over its picture,
 * cards, rows with a small picture, and plain lines. Each names its publisher and time and leads to
 * the original.
 */

/** "3 hours ago" for today, the date after that. */
export function newsTime(iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (min < 60) return min < 2 ? 'Just now' : `${min} minutes ago`;
  if (min < 24 * 60) return min < 120 ? '1 hour ago' : `${Math.floor(min / 60)} hours ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); // prettier-ignore
}
export const When = ({ item: i }: { item: LearnNewsItem }) => (
  <time dateTime={i.publishedAt} title={new Date(i.publishedAt).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })} className="whitespace-nowrap">{newsTime(i.publishedAt)}</time>
); // prettier-ignore
const words = (i: LearnNewsItem) => ({ lang: i.lang, dir: learnRtl(i.lang) ? 'rtl' : 'ltr' });

/** A story whose licence allows it is read here; every other one opens at its publisher. */
const Open = ({ item: i, className }: { item: LearnNewsItem; className?: string }) => {
  const { story } = useReading();
  const cls = 'text-start outline-none decoration-2 underline-offset-4 after:absolute after:inset-0 group-hover/story:underline focus-visible:after:rounded-2xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring'; // prettier-ignore
  return (
    <h3 {...words(i)} className={cn('break-words font-display font-extrabold', className)}>
      {i.whole || !i.url ? (
        <button type="button" onClick={() => story(i.id)} className={cls}>{i.title}</button>
      ) : (
        <a href={i.url} target="_blank" rel="noopener noreferrer" className={cls}>{i.title}<span className="sr-only"> (opens at {i.sourceName})</span></a>
      )}
    </h3>
  ); // prettier-ignore
};
const Badge = ({ item: i }: { item: LearnNewsItem }) =>
  i.breaking ? (
    <span className="rounded-md bg-red-700 px-2 py-0.5 text-meta font-bold text-white">Breaking</span>
  ) : learnNewsJustIn(i) ? (
    <span className="rounded-md bg-red-700 px-2 py-0.5 text-meta font-bold text-white">Just in</span>
  ) : null; // prettier-ignore
const Kicker = ({ item: i, className }: { item: LearnNewsItem; className?: string }) => {
  const { cat } = useReading();
  return (
    <p className={cn('flex flex-wrap items-center gap-2 text-meta font-semibold', className)}>
      <Badge item={i} /> <span>{cat(i.cats.find((c) => c !== 'national' && c !== 'world') ?? i.cats[0] ?? 'world')}</span>
    </p>
  ); // prettier-ignore
};
/** Who published it and when, and the way to the original. */
export const Source = ({ item: i, light, className }: { item: LearnNewsItem; light?: boolean; className?: string }) => (
  <div dir="ltr" lang="en" className={cn('text-meta font-normal', light ? 'text-white/90' : 'text-text-muted', className)}>
    <p className="flex min-w-0 items-center gap-1.5">
      {i.countries.slice(0, 3).map((c) => <span key={c} title={countryName(c)} className="shrink-0"><Flag code={c} className="h-3 w-[1.125rem]" /><span className="sr-only">{countryName(c)}</span></span>)}
      <span className={cn('min-w-0 truncate font-semibold', light ? 'text-white' : 'text-text')} title={i.sourceName}>{i.sourceName}</span>
      <span aria-hidden>·</span> <When item={i} />
    </p>
    {i.url ? <a href={i.url} target="_blank" rel="noopener noreferrer" data-testid="read-original" className={cn('relative z-10 -ml-1 mt-0.5 inline-flex min-h-8 items-center gap-1 rounded px-1 font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-current', light ? 'text-white' : 'text-text')}>
      {isOwnNews(i) ? 'More about this' : 'Read original'} <ExternalLink aria-hidden className="size-3" /><span className="sr-only">: {i.title}</span>
    </a> : null}
  </div>
); // prettier-ignore

/** The biggest one: headline over its picture. */
export function StoryLead({ item: i, className }: { item: LearnNewsItem; className?: string }) {
  return (
    <article data-testid="story-lead" className={cn('group/story relative isolate flex min-h-[23rem] w-full flex-col justify-end overflow-hidden rounded-2xl bg-black text-white lg:min-h-[28rem]', className)}>
      <NewsPicture item={i} eager credit={false} sizes="(min-width: 1024px) 800px, 100vw" className="cv-slow !absolute inset-0 -z-20" />
      <span aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-[85%] bg-gradient-to-t from-black via-black/70 to-transparent" />
      <div className="p-5 md:p-7">
        <Kicker item={i} className="text-white" />
        <Open item={i} className="mt-2 line-clamp-4 max-w-3xl text-[1.45rem] leading-tight text-white md:text-[1.95rem]" />
        {i.text ? <p {...words(i)} className="mt-2 line-clamp-2 max-w-2xl text-body text-white/90 max-md:hidden">{i.text}</p> : null}
        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
          <Source item={i} light className="min-w-0" />
          <PhotoCredit item={i} plain className="relative z-10 max-w-full truncate !text-white/85 md:max-w-[45%]" />
        </div>
      </div>
    </article>
  );
} // prettier-ignore
export function StoryTile({ item: i, text, tall, className }: { item: LearnNewsItem; text?: boolean; tall?: boolean; className?: string }) {
  return (
    <article data-testid="news-card" className={cn('group/story relative flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface transition-shadow hover:shadow-lg', className)}>
      <NewsPicture item={i} sizes="(min-width: 1024px) 380px, 90vw" className={cn('cv-slow w-full', tall ? 'aspect-[4/3]' : 'aspect-[16/9]')} />
      <div className="flex flex-1 flex-col p-4">
        <Kicker item={i} className="text-text-muted" />
        <Open item={i} className={cn('mt-1.5 line-clamp-4 leading-snug text-text', tall ? 'text-[1.3rem]' : 'text-[1.05rem]')} />
        {text && i.text ? <p {...words(i)} className="mt-1.5 line-clamp-2 break-words text-label font-normal leading-relaxed text-text-muted">{i.text}</p> : null}
        <Source item={i} className="mt-auto pt-3" />
      </div>
    </article>
  );
} // prettier-ignore
export function StoryRow({ item: i, className }: { item: LearnNewsItem; className?: string }) {
  return (
    <article data-testid="news-card" className={cn('group/story relative flex w-full min-w-0 items-center gap-4 rounded-2xl border border-border bg-surface p-3 transition-shadow hover:shadow-lg', className)}>
      <NewsPicture item={i} credit={false} sizes="150px" className="aspect-square w-24 shrink-0 self-stretch rounded-xl sm:w-32" />
      <div className="min-w-0 flex-1">
        <Kicker item={i} className="text-text-muted" />
        <Open item={i} className="mt-1 line-clamp-3 text-[1rem] leading-snug text-text" />
        <Source item={i} className="mt-1.5" />
        <PhotoCredit item={i} plain className="relative z-10 truncate" />
      </div>
    </article>
  );
} // prettier-ignore
/** Only words, for "Just in". */
export function StoryLine({ item: i }: { item: LearnNewsItem }) {
  return (
    <article className="group/story relative w-full min-w-0">
      <Kicker item={i} className="text-text-muted" />
      <Open item={i} className="mt-1 line-clamp-3 text-body leading-snug text-text" />
      <Source item={i} className="mt-1" />
    </article>
  );
} // prettier-ignore

export const catScene = (c: LearnNewsCat) => {
  const g = learnCatLook(c);
  return { hero: LEARN_CAT_ART[c], scene: learnLookScene(g), tone: learnLookTone(g) };
};
/** A category as a picture with its name. */
export function CatTile({ id, note, onOpen }: { id: LearnNewsCat; note?: string; onOpen: () => void }) {
  const { cat } = useReading();
  return (
    <button type="button" onClick={onOpen} data-testid={`news-cat-${id}`} className="cv-tilt group/story relative isolate flex h-40 w-full flex-col justify-end overflow-hidden rounded-2xl p-4 text-left text-white outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <Scene {...catScene(id)} place="end" sizes="180px" className="cv-slow !absolute inset-0 -z-20" />
      <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-tr from-black/80 via-black/35 to-transparent" />
      <span className="max-w-[56%] text-body font-semibold leading-tight">{cat(id)}</span>
      {note ? <span className="mt-0.5 text-meta font-normal text-white/90">{note}</span> : null}
    </button>
  );
} // prettier-ignore
