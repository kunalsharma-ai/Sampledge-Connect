'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import {
  Amphora, Atom, Bird, BookOpen, Bookmark, Brush, Bug, Building2, CalendarDays, Castle, Compass,
  Crown, Drum, ExternalLink, FerrisWheel, Fish, Flame, Globe, HandHeart, Landmark, Leaf, Lightbulb,
  MapPin, MessageSquareWarning, Moon, Mountain, Music, Orbit, PartyPopper, PawPrint, PenTool, Radio, Rabbit, Rocket,
  Satellite, ScrollText, Share2, Shirt, Sigma, Sparkles, Star, Stethoscope, Sun, Telescope,
  Trees, Trophy, Turtle, Utensils, Waves, Wheat, Briefcase, DraftingCompass, type LucideIcon,
} from 'lucide-react'; // prettier-ignore
import {
  LEARN_IUCN,
  LEARN_KINDS,
  LEARN_MISSING,
  LEARN_SHELVES,
  learnNorm,
  learnPicture,
  learnPictureSource,
  learnSize,
  learnWhc,
  learnWiki,
  learnWikidata,
  learnYear,
  learnYears,
  type LearnCountry,
  type LearnItem,
  type LearnShelf,
  type LearnThing,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Textarea, cn } from '@sampledge/ui';
import { loadPictures, useLoaded } from '@/lib/learning';
import { Flag } from '../brain/geo/geo-visuals';
import { Chip, Press, Tint, useCategory } from './kit';
import { useMine } from './me';

/**
 * The library's shared parts (docs/learning-hub.md → Library): a picture with its maker's name, a
 * card, and the window that opens from every card in the hub.
 */
export const KIND_ICON: Record<string, LucideIcon> = {
  heritage: Landmark, landmark: Castle, food: Utensils, spice: Wheat, festival: PartyPopper,
  holiday: CalendarDays, dance: FerrisWheel, music: Music, instrument: Drum, dress: Shirt,
  craft: Amphora, state: Crown, science: Atom, maths: Sigma, medicine: Stethoscope,
  invention: Lightbulb, exploration: Compass, writing: PenTool, art: Brush,
  architecture: DraftingCompass, ideas: BookOpen, sport: Trophy, business: Briefcase,
  humanity: HandHeart, mammal: PawPrint, bird: Bird, reptile: Turtle, amphibian: Rabbit,
  fish: Fish, insect: Bug, plant: Leaf, mountain: Mountain, volcano: Flame, river: Waves,
  lake: Waves, desert: Sun, forest: Trees, park: Trees, island: Globe, moon: Moon, dwarf: Orbit,
  star: Star, constellation: Sparkles, galaxy: Orbit, nebula: Sparkles, cluster: Sparkles,
  comet: Star, probe: Rocket, telescope: Telescope, station: Satellite, agency: Building2,
  element: Atom, radio: Radio, page: ScrollText,
}; // prettier-ignore

/** The picture of a thing, or drawn shapes in its category's colours when we have none. */
export function Pic({
  q,
  kind,
  alt = '',
  credit,
  only,
  className,
}: {
  q: string;
  kind: string;
  alt?: string;
  /** Show who made it: needed once wherever the picture is the subject. */
  credit?: boolean;
  /** Nothing at all instead of drawn shapes. */
  only?: boolean;
  className?: string;
}) {
  const all = useLoaded(loadPictures).data;
  const [failed, setFailed] = React.useState(false);
  const made = failed ? undefined : all?.credits[q];
  const Icon = KIND_ICON[kind] ?? Sparkles;
  if (only && !made) return null;
  return (
    <span className={cn('lh-fill relative block overflow-hidden', className)}>
      {made ? (
        // Small ready-made files: next/image would only add work for the server.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={learnPicture(q)}
          alt={alt}
          width={480}
          height={320}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="lh-zoom absolute inset-0 size-full object-cover"
        />
      ) : (
        <span aria-hidden className="lh-zoom absolute inset-0 flex items-center justify-center">
          <svg
            viewBox="0 0 240 160"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 size-full"
          >
            <circle cx="190" cy="34" r="64" fill="var(--lh-bright)" opacity=".28" />
            <circle cx="42" cy="140" r="74" fill="var(--lh-spark)" opacity=".3" />
            <path d="M0 122Q60 92 120 116T240 100V160H0Z" fill="#fff" opacity=".1" />
          </svg>
          <Icon className="lh-wag relative size-12 text-white/90 drop-shadow" strokeWidth={1.6} />
        </span>
      )}
      {made && credit ? (
        <a
          href={learnPictureSource(made[2])}
          target="_blank"
          rel="noreferrer"
          className="absolute bottom-0 right-0 max-w-full truncate rounded-tl-lg bg-black/65 px-2 py-1 text-meta font-normal text-white hover:underline"
        >
          Photo: {made[0]}, {made[1]}
        </a>
      ) : null}
    </span>
  );
}

const shelfOf = (t: LearnThing): LearnShelf =>
  // "invention" and "music" are on two shelves; people have a life, the others don't end.
  LEARN_SHELVES.find((s) => LEARN_KINDS[s][t.kind]) ?? 'heritage';
export const kindName = (t: LearnThing, shelf = shelfOf(t)) =>
  LEARN_KINDS[shelf][t.kind]?.[0] ?? '';

/** The one line under a name. */
export function thingLine(t: LearnThing, shelf: LearnShelf): string {
  if (shelf === 'heritage' && t.year) return `World Heritage since ${t.year}`;
  if (shelf === 'history' || shelf === 'people') return learnYears(t);
  if (shelf === 'inventions')
    return [t.from !== undefined ? learnYear(t.from) : '', t.by?.join(', ')].filter(Boolean).join(' · '); // prettier-ignore
  if (t.day) return t.day;
  if (t.iucn) return LEARN_IUCN[t.iucn];
  return learnSize(t) || (t.of ? `Moon of ${t.of}` : '') || (t.from ? `Launched ${t.from}` : '') || kindName(t, shelf); // prettier-ignore
}

interface Library {
  open: (t: LearnThing, shelf: LearnShelf) => void;
  byCode: Map<string, LearnCountry>;
}
const LibraryContext = React.createContext<Library | null>(null);
export const useLibrary = () => React.useContext(LibraryContext)!;

export function LibraryWindow({
  byCode,
  onCountry,
  onMap,
  onSeen,
  children,
}: {
  byCode: Map<string, LearnCountry>;
  onCountry: (code: string) => void;
  onMap: (at: [number, number], name: string) => void;
  onSeen: (topic: string) => void;
  children: React.ReactNode;
}) {
  const [on, setOn] = React.useState<{ t: LearnThing; shelf: LearnShelf } | null>(null);
  const mine = useMine();
  const visit = React.useRef({ go: mine.visit, onSeen });
  visit.current = { go: mine.visit, onSeen };
  const library = React.useMemo<Library>(
    () => ({
      byCode,
      open: (t, shelf) => {
        setOn({ t, shelf });
        visit.current.go(itemOf(t, shelf));
        visit.current.onSeen(shelf);
      },
    }),
    [byCode],
  );
  const close = () => setOn(null);
  return (
    <LibraryContext.Provider value={library}>
      {children}
      <Dialog open={!!on} onOpenChange={(o) => !o && close()}>
        {on ? (
          <ThingWindow
            key={on.t.q}
            {...on}
            byCode={byCode}
            onCountry={(c) => {
              close();
              onCountry(c);
            }}
            onMap={(at, name) => {
              close();
              onMap(at, name);
            }}
          />
        ) : null}
      </Dialog>
    </LibraryContext.Provider>
  );
}
export const itemOf = (t: LearnThing, shelf: LearnShelf): LearnItem => ({
  kind: 'thing',
  id: t.q,
  name: t.name,
  shelf,
  ...(t.cc[0] ? { cc: t.cc[0] } : {}),
});

function ThingWindow({
  t,
  shelf,
  byCode,
  onCountry,
  onMap,
}: {
  t: LearnThing;
  shelf: LearnShelf;
  byCode: Map<string, LearnCountry>;
  onCountry: (code: string) => void;
  onMap: (at: [number, number], name: string) => void;
}) {
  const c = useCategory(shelf);
  const rows: [string, React.ReactNode][] = [
    ['Scientific name', t.sci ? <i key="s">{t.sci}</i> : null],
    ['World Heritage', t.year ? `Listed in ${t.year}` : null],
    ['Date', t.day],
    [shelf === 'people' ? 'Lived' : shelf === 'inventions' || shelf === 'science' ? 'Year' : shelf === 'space' ? 'Launched' : 'Time', shelf === 'space' ? t.from : shelf === 'inventions' || shelf === 'science' ? (t.from === undefined ? '' : learnYear(t.from)) : learnYears(t)],
    ['Credited to', t.by?.join(', ')],
    ['Size', learnSize(t)],
    ['Goes round', t.of],
    ['Atomic number', t.no],
    ['Coordinates', t.at ? `${Math.abs(t.at[0]).toFixed(2)}° ${t.at[0] < 0 ? 'S' : 'N'}, ${Math.abs(t.at[1]).toFixed(2)}° ${t.at[1] < 0 ? 'W' : 'E'}` : null],
  ]; // prettier-ignore
  return (
    <DialogContent
      title={t.name}
      description={[kindName(t, shelf), thingLine(t, shelf)]
        .filter((x, i, l) => x && l.indexOf(x) === i)
        .join(' · ')}
      className="w-[min(600px,calc(100vw-2rem))]"
      data-testid="learn-thing"
    >
      <Tint palette={c.palette} className="space-y-4">
        <Pic
          q={t.q}
          kind={t.kind}
          alt={`Picture of ${t.name}`}
          credit
          className="lh-pop aspect-[3/2] w-full rounded-2xl"
        />
        <p className={cn('text-body', t.text ? 'text-text' : 'text-text-subtle')}>
          {t.text ? `${t.text}${/[.…!?]$/.test(t.text) ? '' : '.'}` : LEARN_MISSING}
        </p>
        {t.iucn ? <IucnScale status={t.iucn} /> : null}
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-label">
          {rows
            .filter(([, v]) => v || v === 0)
            .map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="font-normal text-text-muted">{k}</dt>
                <dd className="text-right text-text">{v}</dd>
              </React.Fragment>
            ))}
        </dl>
        {t.cc.length ? (
          <div>
            <p className="text-label font-normal text-text-muted">
              {shelf === 'people'
                ? 'Born in what is now'
                : shelf === 'inventions'
                  ? 'Its maker was born in what is now'
                  : shelf === 'history'
                    ? 'Its capitals were in what is now'
                    : shelf === 'food'
                      ? 'Origin, as Wikidata gives it'
                      : t.sci
                        ? 'Lives only in'
                        : 'Belongs to'}
            </p>
            <ul className="mt-1.5 flex flex-wrap gap-2">
              {t.cc.slice(0, 24).map((x) =>
                byCode.has(x) ? (
                  <li key={x}>
                    <button
                      type="button"
                      onClick={() => onCountry(x)}
                      className="flex items-center gap-2 rounded-full border border-border bg-surface-raised px-3 py-1.5 text-label text-text hover:border-border-strong"
                    >
                      <Flag code={x} className="w-6 rounded-sm" alt="" /> {byCode.get(x)!.name}
                    </button>
                  </li>
                ) : null,
              )}
            </ul>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <SaveButton item={itemOf(t, shelf)} />
          {t.at ? (
            <Button size="sm" variant="secondary" onClick={() => onMap(t.at!, t.name)}>
              <MapPin aria-hidden /> See it on the globe
            </Button>
          ) : null}
          <ShareButton
            title={t.name}
            text={t.text}
            url={t.wiki ? learnWiki(t.q) : learnWikidata(t.q)}
          />
          <ReportButton about={t.name} item={`thing:${t.q}`} />
        </div>
        <p className="border-t border-border pt-3 text-meta font-normal text-text-subtle">
          Source: <Out href={learnWikidata(t.q)}>Wikidata</Out> (CC0)
          {t.wiki ? (
            <>
              . Read more on <Out href={learnWiki(t.q)}>Wikipedia</Out>
            </>
          ) : null}
          {t.id ? (
            <>
              . Official page at <Out href={learnWhc(t.id)}>UNESCO</Out>
            </>
          ) : null}
          . Checked 27 December 2026.
        </p>
      </Tint>
    </DialogContent>
  );
}
/** "Something is wrong here": goes to the SampConnect team's desk in the console. */
export function ReportButton({
  about,
  item,
  label = 'Report a mistake',
}: {
  about: string;
  item: string;
  label?: string;
}) {
  const { call } = useMine();
  const [state, setState] = React.useState<'shut' | 'open' | 'sending' | 'sent'>('shut');
  const [text, setText] = React.useState('');
  const [error, setError] = React.useState('');
  if (!call) return null;
  if (state === 'sent')
    return (
      <p role="status" className="lh-pop text-label text-text">
        {inConnect('Thank you. The SampConnect team will check it.')}
      </p>
    );
  if (state === 'shut')
    return (
      <Button size="sm" variant="ghost" onClick={() => setState('open')} data-testid="learn-report">
        <MessageSquareWarning aria-hidden /> {label}
      </Button>
    );
  return (
    <form
      className="w-full space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        setState('sending');
        setError('');
        call('POST', '/v1/learning/reports', { about, item, text }).then(
          () => setState('sent'),
          (x: Error) => {
            setError(x.message);
            setState('open');
          },
        );
      }}
    >
      <label className="block text-label text-text">
        What is wrong with “{about}”?
        <Textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1000}
          rows={3}
          className="mt-1.5"
          placeholder="If you can, say where the right information is"
        />
      </label>
      {error ? (
        <p role="alert" className="text-label text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={state === 'sending' || text.trim().length < 5}>
          Send
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setState('shut')}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
export const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="lh-text underline underline-offset-2">
    {children}
    <ExternalLink aria-hidden className="ml-0.5 inline size-3" />
  </a>
);

export function SaveButton({ item, onDark }: { item: LearnItem; onDark?: boolean }) {
  const { has, toggle } = useMine();
  const on = has(item);
  return (
    <Button
      size="sm"
      variant={onDark ? 'ghost' : 'secondary'}
      aria-pressed={on}
      onClick={() => toggle(item)}
      data-testid="learn-save"
      className={
        onDark ? 'border border-white/35 text-white hover:bg-white/15 hover:text-white' : undefined
      }
    >
      <Bookmark aria-hidden key={String(on)} className={on ? 'lh-pop fill-current' : undefined} />
      {on ? 'Saved' : 'Save'}
    </Button>
  );
}
/** The device's own share sheet, or a copied link where there is none. */
export function ShareButton({ title, text, url }: { title: string; text: string; url: string }) {
  const [done, setDone] = React.useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      onClick={async () => {
        try {
          if (navigator.share) return await navigator.share({ title, text, url });
          await navigator.clipboard.writeText(`${title}. ${text}\n${url}`);
          setDone(true);
          setTimeout(() => setDone(false), 2500);
        } catch {
          // Closed without sharing.
        }
      }}
    >
      <Share2 aria-hidden /> <span aria-live="polite">{done ? 'Copied' : 'Share'}</span>
    </Button>
  );
}

const SCALE = ['LC', 'NT', 'VU', 'EN', 'CR', 'EW', 'EX'] as const;
/** Where a species stands between "least concern" and "extinct". */
export function IucnScale({ status }: { status: NonNullable<LearnThing['iucn']> }) {
  const at = SCALE.indexOf(status as (typeof SCALE)[number]);
  return (
    <div>
      <p className="text-label font-normal text-text-muted">
        Conservation status (IUCN): <span className="text-text">{LEARN_IUCN[status]}</span>
      </p>
      <span aria-hidden className="mt-2 flex gap-1">
        {SCALE.map((s, i) => (
          <span
            key={s}
            className={cn(
              'flex h-7 flex-1 items-center justify-center rounded-md text-meta',
              i === at ? 'lh-fill lh-pop' : 'bg-surface-raised text-text-subtle',
            )}
          >
            {s}
          </span>
        ))}
      </span>
    </div>
  );
}

/** A card from the library. `wide` puts the picture beside the words. */
export function ThingCard({
  t,
  shelf,
  wide,
  className,
}: {
  t: LearnThing;
  shelf: LearnShelf;
  wide?: boolean;
  className?: string;
}) {
  const { open, byCode } = useLibrary();
  const place = t.cc.length === 1 ? byCode.get(t.cc[0]!) : undefined;
  return (
    <Press
      tilt={!wide}
      onClick={() => open(t, shelf)}
      data-testid="learn-card"
      className={cn(wide ? 'flex items-stretch' : 'h-full', className)}
    >
      <Pic
        q={t.q}
        kind={t.kind}
        className={wide ? 'w-28 shrink-0 self-stretch' : 'aspect-[3/2] w-full'}
      />
      <span className="block min-w-0 p-3">
        <span className="line-clamp-2 text-body font-semibold text-text">{t.name}</span>
        <span className="lh-text mt-0.5 block text-label">{thingLine(t, shelf)}</span>
        {t.text ? (
          <span className="mt-1 line-clamp-2 text-label font-normal text-text-muted">{t.text}</span>
        ) : null}
        {place ? (
          <span className="mt-2 flex items-center gap-1.5 text-meta font-normal text-text-muted">
            <Flag code={place.code} className="w-5 rounded-[2px]" alt="" /> {place.name}
          </span>
        ) : t.cc.length > 1 ? (
          <span className="mt-2 block text-meta font-normal text-text-muted">
            {t.cc.length} countries
          </span>
        ) : null}
      </span>
    </Press>
  );
}

export const matchThing = (t: LearnThing, word: string) =>
  !word || learnNorm(`${t.name} ${t.text} ${t.sci ?? ''} ${t.by?.join(' ') ?? ''}`).includes(word);

export const KindChip = ({ kind, children }: { kind: string; children: React.ReactNode }) => {
  const Icon = KIND_ICON[kind] ?? Sparkles;
  return (
    <Chip>
      <Icon aria-hidden /> {children}
    </Chip>
  );
};
