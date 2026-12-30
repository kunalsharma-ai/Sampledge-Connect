'use client';
import * as React from 'react';
import {
  Activity,
  Award,
  BookOpen,
  BriefcaseBusiness,
  Camera,
  ChartNoAxesColumn,
  ChevronLeft,
  ChevronRight,
  Coins,
  Compass,
  Cpu,
  Dumbbell,
  Gamepad2,
  GraduationCap,
  HandHeart,
  Heart,
  MapPin,
  Megaphone,
  Microscope,
  Music,
  Palette,
  Plane,
  RefreshCw,
  Sparkles,
  Stethoscope,
  TrendingUp,
  Trophy,
  UserRoundPlus,
  Utensils,
  type LucideIcon,
} from 'lucide-react';
import {
  NETWORK_TOPICS,
  type ConnectPeoplePage,
  type PeopleGroup,
  type PeopleShelves,
  type SuggestedPerson,
} from '@sampledge/contracts';
import { Avatar, Button, Skeleton, StateView, Switch, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { isConnect } from '@/lib/connect-mode';
import { useNet } from '@/lib/network';
import { BlueTick } from '../profile/blue-tick';
import { useProfileViewer } from '../profile/profile-viewer';
import { MainAction, useAct } from './connect';
import {
  Common,
  DismissButton,
  PeopleSkeleton,
  PersonTile,
  TILES,
  headlineOf,
} from './person-card';

type OnMessage = ((id: string) => void) | null;
type Item = ConnectPeoplePage['items'][number];
const CHANGES: Parameters<typeof useNet>[1] = [
  'connections',
  'requests',
  'follows',
  'blocks',
  'profile',
  'config',
];
/** A soft tint of a section's own colour that works on light and on dark. */
const tint = (tone: string, percent: number) =>
  `color-mix(in oklab, ${tone} ${percent}%, var(--sc-color-surface))`;

/** The same colour as words or a small icon: readable on light and on dark. */
const ink = (tone: string) => `color-mix(in oklab, ${tone} 62%, var(--sc-color-text))`;

/** A row that slides, with its own icon and colour, and arrows on a computer. */
function Shelf({
  title,
  hint,
  icon: Icon,
  tone,
  onMore,
  more = 'See all',
  end,
  children,
  testId,
  rows = 'flex',
}: {
  title: string;
  hint?: string;
  icon: LucideIcon;
  tone: string;
  onMore?: () => void;
  more?: string;
  end?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
  rows?: string;
}) {
  const row = React.useRef<HTMLUListElement>(null);
  const slide = (way: 1 | -1) =>
    row.current?.scrollBy({
      left: way * row.current.clientWidth * 0.85,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  return (
    <section aria-label={title} className="min-w-0" data-testid={testId}>
      <div className="mb-2 flex items-center gap-2.5 px-1">
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-xl shadow-sm"
          style={{ background: tint(tone, 18), color: ink(tone) }}
        >
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-label font-semibold text-text">{title}</h2>
          {hint ? <p className="truncate text-[12px] text-text-muted">{hint}</p> : null}
        </div>
        {end}
        {onMore ? (
          <Button size="sm" variant="ghost" className="shrink-0 rounded-full" onClick={onMore}>
            {more}
          </Button>
        ) : null}
        <span className="hidden sm:flex">
          <Button
            size="icon-sm"
            variant="ghost"
            className="rounded-full"
            aria-label={`${title}, back`}
            onClick={() => slide(-1)}
          >
            <ChevronLeft className="rtl:-scale-x-100" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            className="rounded-full"
            aria-label={`${title}, more`}
            onClick={() => slide(1)}
          >
            <ChevronRight className="rtl:-scale-x-100" />
          </Button>
        </span>
      </div>
      <ul
        ref={row}
        className={cn(
          '-mx-1 snap-x gap-2.5 overflow-x-auto px-1 pb-2 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          rows,
        )}
      >
        {children}
      </ul>
    </section>
  );
}

const useDismiss = () => {
  const act = useAct();
  return (p: { userId: string; displayName: string }) =>
    void act('DELETE', `suggestions/${p.userId}`, `Hide ${p.displayName}`, ['connections']);
};

/** Suggestions, page after page: "Refresh" brings the next people and keeps the old ones until then. */
function useSuggestions() {
  const [round, setRound] = React.useState(0);
  const { data, loading } = useNet<SuggestedPerson[]>(
    `/v1/network/suggestions${round ? `?round=${round}` : ''}`,
    CHANGES,
  );
  const last = React.useRef(data);
  if (data) last.current = data;
  return {
    data: data ?? last.current,
    loading,
    busy: loading && !data,
    refresh: () => setRound((r) => r + 1),
  };
}

const RefreshButton = ({ busy, onClick }: { busy: boolean; onClick: () => void }) => (
  <Button
    size="icon-sm"
    variant="ghost"
    className="shrink-0 rounded-full"
    aria-label="Show other suggestions"
    title="Show other suggestions"
    disabled={busy}
    onClick={onClick}
    data-testid="suggestions-refresh"
  >
    <RefreshCw className={cn(busy && 'animate-spin')} />
  </Button>
);

const CELL = 'w-[9.75rem] shrink-0 snap-start sm:w-[10.75rem]';

/**
 * People you may know (docs/discovery.md): each with why, one button to connect and one to put them
 * away for good.
 */
export function PeopleYouMayKnow({
  onMessage,
  onMore,
}: {
  onMessage: OnMessage;
  onMore?: () => void;
}) {
  const { data, busy, refresh } = useSuggestions();
  const dismiss = useDismiss();
  if (!data?.length) return null;
  return (
    <Shelf
      title="People you may know"
      icon={UserRoundPlus}
      tone="#db2777"
      onMore={onMore}
      end={<RefreshButton busy={busy} onClick={refresh} />}
      testId="suggestions"
    >
      {data.slice(0, 20).map((s) => (
        <li key={s.person.userId} className={CELL}>
          <PersonTile
            person={s.person}
            relation={s.relationship}
            card={s.card}
            reason={s.reason}
            onMessage={onMessage}
            onDismiss={() => dismiss(s.person)}
          />
        </li>
      ))}
    </Shelf>
  );
}

/** Everybody suggested to you on a page of their own. */
export function SuggestedPage({
  onMessage,
  onProfile,
  onDiscover,
}: {
  onMessage: OnMessage;
  onProfile: () => void;
  onDiscover: () => void;
}) {
  const { data, loading, busy, refresh } = useSuggestions();
  const dismiss = useDismiss();
  return (
    <section aria-label="People you may know" data-testid="suggested-page">
      <div className="mb-3 flex flex-wrap items-center gap-2 px-1">
        <Button
          size="icon-sm"
          variant="ghost"
          className="rounded-full"
          aria-label="Back to Discover"
          onClick={onDiscover}
        >
          <ChevronLeft className="rtl:-scale-x-100" />
        </Button>
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="text-body font-semibold text-text">People you may know</h2>
          <p className="text-meta text-text-muted">
            From the interests and skills on your profile, and who you both know.
          </p>
        </div>
        <RefreshButton busy={busy} onClick={refresh} />
        <Button size="sm" variant="secondary" className="rounded-full" onClick={onProfile}>
          <Sparkles /> Improve my suggestions
        </Button>
      </div>
      {data?.length ? (
        <ul className={TILES}>
          {data.map((s) => (
            <li key={s.person.userId}>
              <PersonTile
                person={s.person}
                relation={s.relationship}
                card={s.card}
                reason={s.reason}
                onMessage={onMessage}
                onDismiss={() => dismiss(s.person)}
              />
            </li>
          ))}
        </ul>
      ) : loading ? (
        <PeopleSkeleton view="grid" />
      ) : (
        <StateView
          state="empty"
          title="No suggestions yet"
          description="Add interests and skills to your profile, or look through everyone."
          action={<Button onClick={onDiscover}>Discover people</Button>}
        />
      )}
    </section>
  );
}

// ─── the sections of Discover ────────────────────────────────────────────────

interface CellProps {
  item: Item;
  onMessage: OnMessage;
  onDismiss: () => void;
}
const relationOf = (i: Item) => ({ ...i.relationship, mutualConnections: i.mutual });

function Photo({ item, className }: { item: Item; className?: string }) {
  return (
    <Avatar
      name={item.person.displayName}
      src={item.person.avatarUrl ? toApiUrl(item.person.avatarUrl) : null}
      userId={item.person.userId}
      profile={false}
      size="lg"
      className={className}
    />
  );
}

function Name({ item, className }: { item: Item; className?: string }) {
  const { openProfile } = useProfileViewer();
  return (
    <button
      type="button"
      onClick={() => openProfile(item.person.userId)}
      className={cn(
        'block max-w-full truncate rounded text-start text-label font-semibold text-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
        className,
      )}
    >
      {item.person.displayName}
      <BlueTick userId={item.person.userId} />
    </button>
  );
}

/** Your interests: a slim pill with the shared interest, in two rows that slide together. */
function InterestPill({ item, onMessage, onDismiss, tone }: CellProps & { tone: string }) {
  return (
    <li
      aria-label={item.person.displayName}
      className="flex w-[16.5rem] snap-start items-center gap-2.5 rounded-full border border-border p-1.5 pe-2 shadow-sm transition-transform hover:-translate-y-0.5 motion-reduce:hover:translate-y-0"
      style={{
        background: `linear-gradient(90deg, ${tint(tone, 14)}, var(--sc-color-surface) 65%)`,
      }}
    >
      <Photo item={item} className="[&>span:first-child]:size-11 [&>span:first-child]:text-label" />
      <div className="min-w-0 flex-1">
        <Name item={item} className="text-meta" />
        <p className="truncate text-[12px] text-text-muted">
          {item.card?.interests?.slice(0, 2).join(', ') || headlineOf(item.person, item.card)}
        </p>
      </div>
      <MainAction person={item.person} relation={relationOf(item)} onMessage={onMessage} iconOnly />
      <DismissButton name={item.person.displayName} onClick={onDismiss} />
    </li>
  );
}

/** Professionals: the look of a business card. */
function BusinessCard({ item, onMessage, onDismiss, tone }: CellProps & { tone: string }) {
  const c = item.card;
  return (
    <li
      aria-label={item.person.displayName}
      className="relative flex w-[15.5rem] shrink-0 snap-start flex-col gap-3 overflow-hidden rounded-xl border border-border bg-surface p-3.5 shadow-sm transition-[transform,box-shadow] hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0"
    >
      <span
        aria-hidden
        className="absolute -end-8 -top-10 size-28 rounded-full"
        style={{ background: tint(tone, 12) }}
      />
      <span className="absolute end-1 top-1">
        <DismissButton name={item.person.displayName} onClick={onDismiss} />
      </span>
      <div className="relative min-w-0 pe-7">
        <Name item={item} />
        <p className="truncate text-meta" style={{ color: ink(tone) }}>
          {c?.title || item.person.headline || 'Professional'}
        </p>
        <p className="truncate text-[12px] text-text-subtle">
          {[c?.company, c?.industry].filter(Boolean).join(' · ') ||
            c?.skills?.slice(0, 2).join(', ')}
        </p>
      </div>
      <div className="relative mt-auto flex items-end justify-between gap-2">
        <Photo item={item} className="[&>span:first-child]:size-9 [&>span:first-child]:text-meta" />
        <MainAction
          person={item.person}
          relation={relationOf(item)}
          onMessage={onMessage}
          className="rounded-full"
        />
      </div>
    </li>
  );
}

/** Popular: the photo large, the name on a soft light. */
function Spotlight({ item, onMessage, onDismiss, tone }: CellProps & { tone: string }) {
  return (
    <li
      aria-label={item.person.displayName}
      className="group relative flex w-[12.5rem] shrink-0 snap-start flex-col items-center rounded-3xl border border-border p-4 text-center shadow-sm transition-[transform,box-shadow] hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0"
      style={{
        background: `radial-gradient(120% 70% at 50% 0%, ${tint(tone, 26)}, var(--sc-color-surface) 72%)`,
      }}
    >
      <span className="absolute end-1.5 top-1.5">
        <DismissButton name={item.person.displayName} onClick={onDismiss} />
      </span>
      <span
        className="rounded-full p-[3px] transition-transform duration-200 group-hover:scale-105 motion-reduce:group-hover:scale-100"
        style={{ background: `linear-gradient(135deg, ${tone}, ${tint(tone, 30)})` }}
      >
        <span className="block rounded-full bg-surface p-[2px]">
          <Photo
            item={item}
            className="[&>span:first-child]:size-16 [&>span:first-child]:text-h3"
          />
        </span>
      </span>
      <Name item={item} className="mt-2 text-center" />
      <p className="line-clamp-1 max-w-full text-[12px] text-text-muted">
        {headlineOf(item.person, item.card) || `@${item.person.handle}`}
      </p>
      <Common person={item.person} relation={relationOf(item)} className="mt-1" />
      <div className="mt-2 w-full">
        <MainAction person={item.person} relation={relationOf(item)} onMessage={onMessage} />
      </div>
    </li>
  );
}

/** New members: a round photo with a small button on it, like a hello. */
function Hello({ item, onMessage, tone }: CellProps & { tone: string }) {
  const { openProfile } = useProfileViewer();
  return (
    <li
      aria-label={item.person.displayName}
      className="flex w-[5.75rem] shrink-0 snap-start flex-col items-center text-center"
    >
      <span className="relative">
        <button
          type="button"
          onClick={() => openProfile(item.person.userId)}
          className="block rounded-full p-[3px] transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:hover:scale-100"
          style={{ background: tint(tone, 35) }}
        >
          {/* The photo says the name itself; a label over it would hide the initials from it. */}
          <span className="sr-only">Open the profile of </span>
          <Photo
            item={item}
            className="[&>span:first-child]:size-16 [&>span:first-child]:text-h3"
          />
        </button>
        <span className="absolute -bottom-2 -end-2 rounded-full bg-surface p-[2px]">
          <MainAction
            person={item.person}
            relation={{ ...item.relationship }}
            onMessage={onMessage}
            iconOnly
          />
        </span>
      </span>
      <span className="mt-2.5 line-clamp-1 w-full break-all text-meta font-medium text-text">
        {item.person.displayName.split(' ')[0]}
      </span>
      <span className="line-clamp-1 w-full text-[11.5px] text-text-subtle">
        {item.card?.title || item.card?.interests?.[0] || 'New here'}
      </span>
    </li>
  );
}

const TOPIC_LOOK: Record<string, [LucideIcon, string]> = {
  Research: [Microscope, '#0e7490'],
  Marketing: [Megaphone, '#c2410c'],
  Design: [Palette, '#be185d'],
  Technology: [Cpu, '#1d4ed8'],
  Finance: [Coins, '#a16207'],
  Sales: [TrendingUp, '#15803d'],
  Healthcare: [Stethoscope, '#0f766e'],
  Education: [GraduationCap, '#6d28d9'],
  Data: [ChartNoAxesColumn, '#4338ca'],
  Travel: [Plane, '#0369a1'],
  Music: [Music, '#a21caf'],
  Photography: [Camera, '#4d7c0f'],
  Cooking: [Utensils, '#b91c1c'],
  Sports: [Trophy, '#b45309'],
  Gaming: [Gamepad2, '#7e22ce'],
  Reading: [BookOpen, '#0f766e'],
  Fitness: [Dumbbell, '#be123c'],
};
/** What to look around by. In a panel nothing about health. */
export const topicsToBrowse = (): string[] =>
  [...NETWORK_TOPICS.Social, ...NETWORK_TOPICS.Professional].filter(
    (t) => t !== 'Healthcare' || !isConnect(),
  );

/** Discover: a small colourful tile for every topic. */
function Topics({ onTopic }: { onTopic: (t: string) => void }) {
  return (
    <Shelf
      title="Discover"
      hint="Find people by what they enjoy or do"
      icon={Compass}
      tone="#4338ca"
      testId="discover-topics"
      rows="grid grid-flow-col grid-rows-2 auto-cols-max"
    >
      {topicsToBrowse().map((t) => {
        const [Icon, tone] = TOPIC_LOOK[t] ?? [HandHeart, '#4338ca'];
        return (
          <li key={t} className="snap-start">
            <button
              type="button"
              onClick={() => onTopic(t)}
              className="flex h-12 w-[8.75rem] items-center gap-2.5 rounded-2xl border border-border px-2.5 text-start text-meta font-medium text-text shadow-sm transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] motion-reduce:hover:translate-y-0"
              style={{ background: tint(tone, 9) }}
            >
              <span
                aria-hidden
                className="grid size-7 shrink-0 place-items-center rounded-lg text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.35),0_2px_4px_rgb(0_0_0/0.18)]"
                style={{ background: tone }}
              >
                <Icon className="size-4" />
              </span>
              <span className="truncate">{t}</span>
            </button>
          </li>
        );
      })}
    </Shelf>
  );
}

/** Nearby is off until somebody switches it on; here they can. */
function Nearby({
  shelves,
  onSwitch,
  onMore,
  children,
}: {
  shelves: PeopleShelves;
  onSwitch: () => void;
  onMore: () => void;
  children: React.ReactNode;
}) {
  const tone = '#0f766e';
  if (shelves.nearby?.length)
    return (
      <Shelf
        title="Near you"
        hint={shelves.city ? `In ${shelves.city}, by city only` : undefined}
        icon={MapPin}
        tone={tone}
        onMore={onMore}
        testId="shelf-nearby"
      >
        {children}
      </Shelf>
    );
  return (
    <section
      aria-label="Near you"
      data-testid="nearby-card"
      className="relative flex items-center gap-3.5 overflow-hidden rounded-2xl border border-border p-4 shadow-sm"
      style={{
        background: `linear-gradient(100deg, ${tint(tone, 16)}, var(--sc-color-surface) 70%)`,
      }}
    >
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-2xl text-white shadow-md"
        style={{ background: tone }}
      >
        <MapPin className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-label font-semibold text-text">Near you</h2>
        <p className="text-meta text-text-muted">
          {shelves.nearby
            ? shelves.city
              ? `Nobody else in ${shelves.city} has switched this on yet.`
              : 'Add your city to your profile to see people near you.'
            : 'See people of your city, and let them see you. Only the city, never where you are.'}
        </p>
      </div>
      <Switch checked={!!shelves.nearby} onChange={onSwitch} label="People near you" />
    </section>
  );
}

/** Discover's sections, each with a look of its own and nobody twice (docs/discovery.md). */
export function DiscoverSections({
  onMessage,
  onGroup,
  onTopic,
  onNearby,
}: {
  onMessage: OnMessage;
  onGroup: (g: PeopleGroup) => void;
  onTopic: (t: string) => void;
  onNearby: () => void;
}) {
  const { data, loading } = useNet<PeopleShelves>('/v1/network/shelves', CHANGES);
  const dismiss = useDismiss();
  if (!data)
    return loading ? (
      <div className="flex gap-2.5 overflow-hidden" role="status" aria-label="Loading people">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-28 w-56 shrink-0 rounded-2xl" />
        ))}
      </div>
    ) : null;
  const each = (
    list: Item[] | null,
    Cell: React.ComponentType<CellProps & { tone: string }>,
    tone: string,
  ) =>
    (list ?? []).map((item) => (
      <Cell
        key={item.person.userId}
        item={item}
        tone={tone}
        onMessage={onMessage}
        onDismiss={() => dismiss(item.person)}
      />
    ));
  return (
    <>
      {data.new.length ? (
        <Shelf
          title="New members"
          hint="Say hello to people who just joined"
          icon={Sparkles}
          tone="#ea580c"
          onMore={() => onGroup('new')}
          testId="shelf-new"
        >
          {each(data.new, Hello, '#ea580c')}
        </Shelf>
      ) : null}
      {data.interests.length ? (
        <Shelf
          title="Your interests"
          hint="They enjoy what you enjoy"
          icon={Heart}
          tone="#7c3aed"
          onMore={() => onGroup('interests')}
          testId="shelf-interests"
          rows={cn('grid grid-flow-col auto-cols-max', data.interests.length > 3 && 'grid-rows-2')}
        >
          {each(data.interests, InterestPill, '#7c3aed')}
        </Shelf>
      ) : null}
      {data.professionals.length ? (
        <Shelf
          title="Professionals"
          hint="By what they do"
          icon={BriefcaseBusiness}
          tone="#1d4ed8"
          onMore={() => onGroup('professionals')}
          testId="shelf-professionals"
        >
          {each(data.professionals, BusinessCard, '#1d4ed8')}
        </Shelf>
      ) : null}
      <Topics onTopic={onTopic} />
      {data.popular.length ? (
        <Shelf
          title="Popular"
          hint="People many others know"
          icon={Award}
          tone="#b45309"
          testId="shelf-popular"
        >
          {each(data.popular, Spotlight, '#b45309')}
        </Shelf>
      ) : null}
      <Nearby shelves={data} onSwitch={onNearby} onMore={() => onGroup('nearby')}>
        {each(data.nearby, InterestPill, '#0f766e')}
      </Nearby>
    </>
  );
}

/** Who was here lately, as small round photos. Only people who show it. */
export function RecentlyActive() {
  const { data } = useNet<ConnectPeoplePage['items']>('/v1/network/active', [
    'connections',
    'blocks',
    'config',
  ]);
  const { openProfile } = useProfileViewer();
  if (!data?.length) return null;
  return (
    <Shelf title="Recently active" icon={Activity} tone="#15803d" testId="recently-active">
      {data.map(({ person }) => (
        <li key={person.userId} className="w-[4.75rem] shrink-0 snap-start">
          <button
            type="button"
            onClick={() => openProfile(person.userId)}
            className="flex w-full flex-col items-center gap-1.5 rounded-xl text-center"
          >
            <span className="rounded-full bg-gradient-to-tr from-accent to-accent-2 p-[2px]">
              <span className="block rounded-full bg-surface p-[2px]">
                <Avatar
                  name={person.displayName}
                  src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
                  userId={person.userId}
                  profile={false}
                  size="lg"
                />
              </span>
            </span>
            <span className="line-clamp-1 w-full break-all text-[12px] text-text">
              {person.displayName.split(' ')[0]}
            </span>
          </button>
        </li>
      ))}
    </Shelf>
  );
}
