'use client';
import * as React from 'react';
import { Bookmark, BookmarkCheck, ExternalLink } from 'lucide-react';
import {
  LEARN_CAT_ART,
  learnCatLook,
  learnLookScene,
  learnLookTone,
  learnRtl,
  type LearnNewsCat,
  type LearnNewsItem,
  type LearnNewsMine,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { NewsPicture, Scene } from './cover';
import { useMine } from './me';
import { useReading } from './reading';

/**
 * How a story looks on a news page (docs/learning-hub.md → News → Pages): one lead over its picture,
 * tiles with the picture on top, rows with a small one, and plain lines. No frame around them; the
 * picture and white space keep them apart.
 */

/** "3 hours ago" for today, the date after that. */
export function newsTime(iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (min < 60) return min < 2 ? 'Just now' : `${min} minutes ago`;
  if (min < 24 * 60) return min < 120 ? '1 hour ago' : `${Math.floor(min / 60)} hours ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); // prettier-ignore
}
export const When = ({ item: i }: { item: LearnNewsItem }) =>
  i.publishedAt ? (
    <time dateTime={i.publishedAt} title={new Date(i.publishedAt).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}>{newsTime(i.publishedAt)}</time>
  ) : (
    <span title="The publisher gives no date">found {newsTime(i.seenAt).toLowerCase()}</span>
  ); // prettier-ignore
const words = (i: LearnNewsItem) => ({ lang: i.lang, dir: learnRtl(i.lang) ? 'rtl' : 'ltr' });

/** Kept for later; the page doesn't wait for the server. */
export function KeepStory({ item: i, className }: { item: LearnNewsItem; className?: string }) {
  const { call } = useMine();
  const [on, setOn] = React.useState(!!i.saved);
  React.useEffect(() => setOn(!!i.saved), [i.id, i.saved]);
  if (!call) return null;
  const Icon = on ? BookmarkCheck : Bookmark;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`Save: ${i.title.slice(0, 80)}`}
      title={on ? 'Saved' : 'Save for later'}
      data-testid="story-save"
      onClick={() => {
        setOn(!on);
        call<LearnNewsMine>('PATCH', `/v1/learning/news/${i.id}`, { saved: !on }).catch(() => setOn(on)); // prettier-ignore
      }}
      className={cn(
        'relative z-10 -m-2 flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-current',
        className,
      )}
    >
      <Icon aria-hidden className={cn('size-[1.15rem]', on && 'fill-current')} />
    </button>
  );
}
const Open = ({ item: i, className }: { item: LearnNewsItem; className?: string }) => (
  <h3 {...words(i)} className={cn('break-words', className)}>
    <OpenButton item={i} />
  </h3>
);
function OpenButton({ item: i }: { item: LearnNewsItem }) {
  const { story } = useReading();
  return (
    <button
      type="button"
      onClick={() => story(i.id)}
      className="text-start outline-none decoration-1 underline-offset-4 after:absolute after:inset-0 group-hover/story:underline focus-visible:after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-ring"
    >
      {i.title}
    </button>
  );
}
function Kicker({ item: i, className }: { item: LearnNewsItem; className?: string }) {
  const { cat } = useReading();
  return <p className={cn('text-meta', className)}>{cat(i.cats[0] ?? 'world')}</p>;
}
const Meta = ({ item: i, className }: { item: LearnNewsItem; className?: string }) => (
  <div className={cn('flex items-center justify-between gap-3 text-meta font-normal text-text-muted', className)}>
    <p className="min-w-0">
      <span className="font-semibold">{i.sourceName}</span> · <When item={i} />
      {i.whole ? ` · ${i.minutes} min` : (
        <span className="whitespace-nowrap"> · <ExternalLink aria-hidden className="inline size-3 align-[-1px]" /> summary</span>
      )}
    </p>
    <KeepStory item={i} />
  </div>
); // prettier-ignore

/** The biggest one: headline over its picture. */
export function StoryLead({ item: i, className }: { item: LearnNewsItem; className?: string }) {
  return (
    <article data-testid="story-lead" className={cn('group/story relative isolate flex min-h-[25rem] flex-col justify-end overflow-hidden rounded-2xl bg-black text-white lg:min-h-[31rem]', className)}>
      <NewsPicture item={i} eager sizes="(min-width: 1024px) 800px, 100vw" className="cv-slow !absolute inset-0 -z-20" />
      <span aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-[96%] bg-gradient-to-t from-black via-black/75 to-transparent" />
      <div className="p-5 md:p-8">
        <Kicker item={i} className="text-white" />
        <Open item={i} className="mt-2 max-w-3xl font-display text-[1.7rem] font-extrabold leading-[1.15] text-white md:text-[2.2rem] xl:text-[2.6rem]" />
        {i.text ? <p {...words(i)} className="mt-3 line-clamp-2 max-w-2xl text-body text-white/90 max-md:hidden">{i.text}</p> : null}
        <Meta item={i} className="mt-4 text-white/90" />
      </div>
    </article>
  );
} // prettier-ignore
export function StoryTile({ item: i, text, tall, className }: { item: LearnNewsItem; text?: boolean; tall?: boolean; className?: string }) {
  return (
    <article data-testid="news-card" className={cn('group/story relative flex w-full min-w-0 flex-col', className)}>
      <NewsPicture item={i} sizes="(min-width: 1024px) 380px, 90vw" className={cn('w-full rounded-xl', tall ? 'aspect-[4/3]' : 'aspect-[16/10]')} />
      <Kicker item={i} className="lh-text mt-3" />
      <Open item={i} className={cn('mt-1 line-clamp-4 font-display font-extrabold leading-snug text-text', tall ? 'text-[1.6rem]' : 'text-[1.15rem]')} />
      {text && i.text ? <p {...words(i)} className="mt-1.5 line-clamp-3 break-words text-label font-normal leading-relaxed text-text-muted">{i.text}</p> : null}
      <Meta item={i} className="mt-auto pt-3" />
    </article>
  );
} // prettier-ignore
export function StoryRow({ item: i, className }: { item: LearnNewsItem; className?: string }) {
  return (
    <article data-testid="news-card" className={cn('group/story relative flex w-full min-w-0 gap-4', className)}>
      <div className="flex min-w-0 flex-1 flex-col">
        <Kicker item={i} className="lh-text" />
        <Open item={i} className="mt-0.5 line-clamp-3 font-display text-[1.15rem] font-bold leading-snug text-text" />
        <Meta item={i} className="mt-auto pt-2" />
      </div>
      <NewsPicture item={i} sizes="130px" className="aspect-square w-24 shrink-0 self-start rounded-lg sm:w-28" />
    </article>
  );
} // prettier-ignore
/** Only words, for "Just in" and "Trending". */
export function StoryLine({ item: i, n }: { item: LearnNewsItem; n?: number }) {
  return (
    <article className="group/story relative flex w-full gap-4">
      {n ? <span aria-hidden className="lh-text w-9 shrink-0 font-display text-[2.2rem] font-extrabold leading-none tabular-nums opacity-80">{n}</span> : null}
      <div className="min-w-0">
        {n ? null : <p className="lh-text text-meta tabular-nums"><When item={i} /></p>}
        <Open item={i} className="line-clamp-3 text-body font-semibold leading-snug text-text" />
        <p className="mt-1 text-meta font-normal text-text-muted">{i.sourceName}{n ? <> · <When item={i} /></> : null}</p>
      </div>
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
