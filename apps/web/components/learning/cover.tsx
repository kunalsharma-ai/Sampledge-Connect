'use client';
import * as React from 'react';
import {
  LEARN_TONES,
  learnCover,
  learnNewsArt,
  learnRtl,
  learnTonePale,
  type LearnArt,
  type LearnBook,
  type LearnCover,
  type LearnNewsItem,
  type LearnScene,
  type LearnTone,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { coverTitle, fit } from './cover-type';
import './cover.css';

/**
 * Book covers and pictures for news (docs/learning-hub.md → Covers): our own rendered 3D objects in
 * front of our own scenes, put together in the browser from small shared files, so 5,000 different
 * covers weigh no more than a few photographs.
 */
const AT = '/learning/covers';
export const artUrl = (a: LearnArt, small = false) => `${AT}/art/${a}${small ? '-s' : ''}.webp`;
export const Art = ({
  art,
  sizes = '160px',
  eager,
  className,
}: {
  art: LearnArt;
  sizes?: string;
  eager?: boolean;
  className?: string;
}) => (
  <img
    src={artUrl(art, true)}
    srcSet={`${artUrl(art, true)} 240w, ${artUrl(art)} 480w`}
    sizes={sizes}
    width={480}
    height={480}
    alt=""
    aria-hidden
    loading={eager ? 'eager' : 'lazy'}
    decoding="async"
    draggable={false}
    className={cn('cv-art', className)}
  />
);
export const toneVars = (t: LearnTone, scene?: LearnScene) => {
  const [dark, light, accent] = LEARN_TONES[t];
  return { '--cv-d': dark, '--cv-l': light, '--cv-a': accent, ...(scene ? { '--cv-scene': `url(${AT}/scenes/${scene}.webp)` } : {}) } as React.CSSProperties; // prettier-ignore
};

const byline = (a: readonly string[]) => (a.length > 2 ? `${a[0]} and others` : a.join(' & '));
/** Where words stand: width and height of the box in hundredths of the cover's width. */
const BOX = {
  top: { w: 82, h: 44, most: 19 },
  foot: { w: 82, h: 42, most: 19 },
  panel: { w: 82, h: 38, most: 17 },
  plate: { w: 68, h: 38, most: 15 },
} as const;

function Letters({ book: b, look: c }: { book: Covered; look: LearnCover }) {
  const box = BOX[c.layout];
  const t = React.useMemo(() => {
    const plain = coverTitle(b.title);
    // Capitals suit short titles; long ones are easier to read without.
    const title = c.face === 'roman' || (c.face === 'bold' && plain.length < 34) ? plain.toLocaleUpperCase(b.lang) : plain;
    return { title: fit(c.face, title, box.w, box.h, box.most), by: fit(c.face, byline(b.authors), box.w, 12, 6.6, 4.6) };
  }, [b.title, b.authors, b.lang, c.face, box]);
  return (
    <span className="cv-words" lang={b.lang} dir={(b.rtl ?? learnRtl(b.lang)) ? 'rtl' : 'ltr'}>
      <span className="cv-title" style={{ fontSize: `${t.title.size}cqw`, lineHeight: `${t.title.step}cqw` }}>
        {t.title.lines.map((l, i) => <span key={i} className="cv-line">{l}</span>)}
      </span>
      <span className="cv-rule" />
      <span className="cv-by" style={{ fontSize: `${t.by.size}cqw`, lineHeight: `${t.by.step}cqw` }}>
        {t.by.lines.map((l, i) => <span key={i} className="cv-line">{l}</span>)}
      </span>
    </span>
  );
} // prettier-ignore

export type Covered = Pick<LearnBook, 'id' | 'title' | 'text' | 'genres' | 'authors' | 'lang'> &
  Partial<Pick<LearnBook, 'cover' | 'look' | 'rtl'>>;
export const bookPicture = (id: string) => `/api/v1/learning/books/pictures/${id}`;
/** `sizes`: how wide it is drawn, for the right file. `live`: big, on its own, in slow movement. */
export const Cover = React.memo(function Cover({
  book: b,
  className,
  sizes = '(min-width: 1024px) 180px, 45vw',
  live,
  eager,
}: {
  book: Covered;
  className?: string;
  sizes?: string;
  live?: boolean;
  eager?: boolean;
}) {
  const c = React.useMemo(() => learnCover(b), [b]);
  // Its own cover, or the first page of a comic; if it can't be had, the one the app draws.
  const [broken, setBroken] = React.useState('');
  if (b.cover && broken !== b.cover)
    return (
      <span aria-hidden data-testid="cover" data-own="yes" style={toneVars(c.tone, c.scene)} className={cn('cv', className)}>
        <span className="cv-board">
          <img src={bookPicture(b.cover)} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} onError={() => setBroken(b.cover!)} className="cv-own" />
          <span className="cv-gloss" />
        </span>
      </span>
    ); // prettier-ignore
  return (
    <span
      aria-hidden
      data-testid="cover"
      data-layout={c.layout}
      data-face={c.face}
      data-trim={c.trim}
      data-side={c.side.length}
      data-pale={learnTonePale(c.tone) ? 'yes' : 'no'}
      data-flip={c.flip ? 'yes' : 'no'}
      data-live={live ? 'yes' : 'no'}
      style={toneVars(c.tone, c.scene)}
      className={cn('cv', className)}
    >
      <span className="cv-board">
        <span className="cv-scene" />
        <span className="cv-light" />
        <span className="cv-stage">
          {c.side.map((a, i) => <Art key={a} art={a} sizes="80px" eager={eager} className={i ? 'cv-side cv-side-2' : 'cv-side'} />)}
          <Art art={c.hero} sizes={sizes} eager={eager} className="cv-hero" />
        </span>
        <span className="cv-shade" />
        <span className="cv-trim" />
        <Letters book={b} look={c} />
        <span className="cv-gloss" />
      </span>
    </span>
  );
}); // prettier-ignore

/** A wide picture out of the same parts, for news, banners, categories and genres. */
export const Scene = React.memo(function Scene({
  hero,
  side,
  scene,
  tone,
  className,
  sizes = '320px',
  eager,
  place = 'center',
}: {
  hero: LearnArt;
  side?: readonly LearnArt[];
  scene: LearnScene;
  tone: LearnTone;
  className?: string;
  sizes?: string;
  eager?: boolean;
  /** `end`: room for words at the start. */
  place?: 'center' | 'end';
}) {
  return (
    <span aria-hidden data-place={place} data-side={side?.length ?? 0} style={toneVars(tone, scene)} className={cn('cv-wide', className)}>
      <span className="cv-scene" />
      <span className="cv-light" />
      {side?.map((a, i) => <Art key={a} art={a} sizes="120px" eager={eager} className={i ? 'cv-side cv-side-2' : 'cv-side'} />)}
      <Art art={hero} sizes={sizes} eager={eager} className="cv-hero" />
    </span>
  );
}); // prettier-ignore

/** An article's own free picture with its maker's name, or one of ours. */
export function NewsPicture({
  item: i,
  className,
  sizes = '(min-width: 1024px) 400px, 100vw',
  eager,
}: {
  item: LearnNewsItem;
  className?: string;
  sizes?: string;
  eager?: boolean;
}) {
  const [broken, setBroken] = React.useState(false);
  const look = React.useMemo(() => learnNewsArt(i), [i]);
  if (!i.picture || broken)
    return <Scene {...look} className={className} sizes="320px" eager={eager} />;
  return (
    <span className={cn('cv-photo', className)}>
      <img
        src={`/api/v1/learning/news/pictures/${i.picture.id}`}
        sizes={sizes}
        width={i.picture.w}
        height={i.picture.h}
        alt={i.picture.alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        onError={() => setBroken(true)}
      />
    </span>
  );
}

/** The book opens before the reader comes: a second of paper, or nothing at all with less movement. */
export function Opening({ book, onDone }: { book: Covered; onDone: () => void }) {
  const done = React.useRef(onDone);
  done.current = onDone;
  React.useEffect(() => {
    const t = setTimeout(() => done.current(), 1050);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="cv-opening" role="status" data-testid="book-opening">
      <span className="sr-only">Opening {book.title}</span>
      <span aria-hidden className="cv-open-book">
        <span className="cv-page" />
        <span className="cv-page cv-page-2" />
        <span className="cv-page cv-page-3" />
        <Cover book={book} eager sizes="260px" />
      </span>
    </div>
  );
}
