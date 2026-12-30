'use client';
import * as React from 'react';
import {
  learnGrave,
  learnNewsArt,
  learnNewsHard,
  learnPicture,
  learnPictureSource,
  type LearnFilePhoto,
  type LearnNewsItem,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { loadNewsPhotos, useLoaded } from '@/lib/learning';
import { Scene } from './cover';
import { countryName } from './follow';

/**
 * Pictures of news (docs/learning-hub.md → News → Pictures), in this order: the photo that came with
 * the story, where its licence allows that; a real photo of the story's country, which says "File
 * photo"; our own artwork. Whoever made a photo is named on it.
 */
type Plan = ReadonlyMap<string, LearnFilePhoto>;
const PlanContext = React.createContext<Plan>(new Map());

const mayHaveFile = (i: LearnNewsItem) => {
  const text = `${i.title} ${i.text} ${i.topics.join(' ')}`;
  return !i.picture && i.lang === 'en' && !!i.countries.length && !i.cats.includes('space') && !learnGrave(text) && !learnNewsHard(text); // prettier-ignore
};
/** Gives each photo to one story only, so a page doesn't show the same sight twice. */
export function planPhotos(items: readonly LearnNewsItem[], photos: Record<string, LearnFilePhoto[]>): Plan {
  const plan = new Map<string, LearnFilePhoto>();
  const used = new Set<string>();
  for (const i of items) {
    if (!mayHaveFile(i) || plan.has(i.id)) continue;
    const p = i.countries.flatMap((c) => photos[c] ?? []).find((x) => !used.has(x[0]));
    if (!p) continue;
    used.add(p[0]);
    plan.set(i.id, p);
  }
  return plan;
} // prettier-ignore
/** Around everything that shows stories: decides which of them get a photo of a place. */
export function NewsPhotos({
  items,
  children,
}: {
  items: readonly LearnNewsItem[];
  children: React.ReactNode;
}) {
  const photos = useLoaded(loadNewsPhotos).data;
  const plan = React.useMemo(() => planPhotos(items, photos ?? {}), [items, photos]);
  return <PlanContext.Provider value={plan}>{children}</PlanContext.Provider>;
}

const picUrl = (id: string) => `/api/v1/learning/news/pictures/${id}`;
/** Pictures that did not load: nobody asks for them again on this page. */
const broken = new Set<string>();

export function NewsPicture({
  item: i,
  className,
  sizes = '320px',
  eager,
  credit = true,
}: {
  item: LearnNewsItem;
  className?: string;
  sizes?: string;
  eager?: boolean;
  /** The maker's name on the picture; off where it stands below. */
  credit?: boolean;
}) {
  const file = React.useContext(PlanContext).get(i.id);
  const [, again] = React.useReducer((n: number) => n + 1, 0);
  const look = React.useMemo(() => learnNewsArt(i), [i]);
  const own = i.picture && !broken.has(i.picture.id) ? i.picture : null;
  if (!own && !(file && !broken.has(file[0])))
    return <Scene {...look} className={className} sizes={sizes} eager={eager} />;
  const key = own ? own.id : file![0];
  return (
    <span className={cn('cv-photo', className)} data-testid={own ? 'news-photo' : 'news-file-photo'}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={key}
        src={own ? picUrl(own.id) : learnPicture(file![0])}
        width={own ? own.w : 480}
        height={own ? own.h : 320}
        alt={own ? own.alt || i.title : `${file![1]}, ${countryName(i.countries[0]!)}`}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        onError={() => { broken.add(key); again(); }}
      />
      {credit ? <PhotoCredit item={i} className="absolute inset-x-0 bottom-0 z-10" /> : null}
    </span>
  ); // prettier-ignore
}
/** "Photo: …" or "File photo: …", a link to where it comes from. Nothing under our own artwork. */
export function PhotoCredit({
  item: i,
  className,
  plain,
}: {
  item: LearnNewsItem;
  className?: string;
  plain?: boolean;
}) {
  const file = React.useContext(PlanContext).get(i.id);
  const own = i.picture && !broken.has(i.picture.id) ? i.picture : null;
  if (!own && !file) return null;
  const text = own ? `Photo: ${own.credit}` : `File photo: ${file![1]}. ${file![2]}, ${file![3]}`;
  const href = own ? (own.from ?? i.url) : learnPictureSource(file![4]);
  const cls = cn(
    'text-meta font-normal',
    href && 'hover:underline focus-visible:underline',
    plain
      ? 'block text-text-muted'
      : 'block truncate bg-gradient-to-t from-black/80 to-black/0 px-3 pb-1.5 pt-5 text-white',
    className,
  );
  // A picture of our own team's story leads nowhere.
  if (!href)
    return (
      <span title={text} dir="ltr" lang="en" data-testid="photo-credit" className={cls}>
        {text}
      </span>
    );
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={text}
      dir="ltr"
      lang="en"
      data-testid="photo-credit"
      className={cls}
    >
      {text}
    </a>
  );
}
export const newsPictureUrl = picUrl;
