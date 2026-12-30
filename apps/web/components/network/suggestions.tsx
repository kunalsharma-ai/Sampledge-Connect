'use client';
import * as React from 'react';
import {
  Activity,
  Award,
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  Compass,
  Heart,
  MapPin,
  RefreshCw,
  Sparkles,
  UserRoundPlus,
  type LucideIcon,
} from 'lucide-react';
import {
  NETWORK_TOPICS,
  type ConnectPeoplePage,
  type PeopleGroup,
  type PeopleShelves,
  type SuggestedPerson,
} from '@sampledge/contracts';
import { Button, Switch, cn, identityVars } from '@sampledge/ui';
import { isConnect } from '@/lib/connect-mode';
import { useNet } from '@/lib/network';
import { useProfileViewer } from '../profile/profile-viewer';
import { useAct } from './connect';
import { Face } from './look';
import { NobodyHere } from './nobody-here';
import { PeopleSkeleton, PersonTile, TILES, TileSkeleton } from './person-card';
import { usePersonStyle } from './person-style';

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
/** The sign of a section, each in a colour of its own. */
const ColourIcon = ({ of, icon: Icon }: { of: string; icon: LucideIcon }) => (
  <span
    aria-hidden
    style={identityVars(of) as React.CSSProperties}
    className="grid size-10 shrink-0 place-items-center rounded-2xl bg-linear-135 from-(--id-mid) to-(--id-deep) text-white"
  >
    <Icon className="size-5" />
  </span>
);

/** A row that slides, with arrows on a computer. Every section looks the same: a title and people. */
function Shelf({
  title,
  hint,
  icon: Icon,
  onMore,
  more = 'See all',
  end,
  children,
  testId,
}: {
  title: string;
  hint?: string;
  icon: LucideIcon;
  onMore?: () => void;
  more?: string;
  end?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}) {
  const row = React.useRef<HTMLUListElement>(null);
  const slide = (way: 1 | -1) =>
    row.current?.scrollBy({
      left: way * row.current.clientWidth * 0.85,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  return (
    <section
      aria-label={title}
      className="min-w-0 rounded-2xl border border-border bg-surface p-3.5 sm:p-4"
      data-testid={testId}
    >
      <div className="mb-2.5 flex items-center gap-2.5 px-1">
        <ColourIcon of={title} icon={Icon} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-body font-extrabold text-text">{title}</h2>
          {hint ? <p className="truncate text-meta text-text-muted">{hint}</p> : null}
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
        className="-mx-1 flex snap-x gap-2.5 overflow-x-auto px-1 pb-1 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </ul>
    </section>
  );
}

export const useDismiss = () => {
  const act = useAct();
  return (p: { userId: string; displayName: string }) =>
    void act('DELETE', `suggestions/${p.userId}`, `Hide ${p.displayName}`, ['connections']);
};

/** Suggestions, page after page: "Refresh" brings the next people and keeps the old ones until then. */
export function useSuggestions(enabled = true) {
  const [round, setRound] = React.useState(0);
  const { data, loading } = useNet<SuggestedPerson[]>(
    enabled ? `/v1/network/suggestions${round ? `?round=${round}` : ''}` : null,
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

export const RefreshButton = ({ busy, onClick }: { busy: boolean; onClick: () => void }) => (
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

const CELL = 'w-[10.5rem] shrink-0 snap-start sm:w-[12.75rem]';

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
        <NobodyHere
          title="No suggestions yet"
          description="Add interests and skills to your profile, or look through everyone."
          action={<Button onClick={onDiscover}>Discover people</Button>}
        />
      )}
    </section>
  );
}

// ─── the sections of Discover ────────────────────────────────────────────────

const relationOf = (i: Item) => ({ ...i.relationship, mutualConnections: i.mutual });

/** What to look around by. In a panel nothing about health. */
export const topicsToBrowse = (): string[] =>
  [...NETWORK_TOPICS.Social, ...NETWORK_TOPICS.Professional].filter(
    (t) => t !== 'Healthcare' || !isConnect(),
  );

/** What to look around by, as plain words: one tap finds the people. */
function Topics({ onTopic }: { onTopic: (t: string) => void }) {
  const style = usePersonStyle();
  return (
    <section
      aria-label="Discover"
      data-testid="discover-topics"
      className="min-w-0 rounded-2xl border border-border bg-surface p-3.5 sm:p-4"
    >
      <h2 className="flex items-center gap-2.5 px-1 font-display text-body font-extrabold text-text">
        <ColourIcon of="Topics" icon={Compass} /> Find people by what they enjoy or do
      </h2>
      <ul className="mt-3 flex flex-wrap gap-2 px-1">
        {topicsToBrowse().map((t) => (
          <li key={t}>
            <button
              type="button"
              onClick={() => onTopic(t)}
              style={style(t)}
              className="h-9 rounded-full bg-accent-soft px-3.5 text-meta font-semibold text-(--p-ink) transition-colors hover:bg-accent hover:text-accent-fg"
            >
              {t}
            </button>
          </li>
        ))}
      </ul>
    </section>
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
  if (shelves.nearby?.length)
    return (
      <Shelf
        title="Near you"
        hint={shelves.city ? `In ${shelves.city}, by city only` : undefined}
        icon={MapPin}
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
      className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 sm:px-5"
    >
      <ColourIcon of="Near you" icon={MapPin} />
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-body font-extrabold text-text">Near you</h2>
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

/** Discover's sections: one look for all of them and nobody twice (docs/discovery.md). */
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
          <div key={i} className={CELL}>
            <TileSkeleton />
          </div>
        ))}
      </div>
    ) : null;
  const each = (list: Item[] | null) =>
    (list ?? []).map((item) => (
      <li key={item.person.userId} className={CELL}>
        <PersonTile
          person={item.person}
          relation={relationOf(item)}
          card={item.card}
          reason={item.card.interests?.slice(0, 2).join(', ')}
          onMessage={onMessage}
          onDismiss={() => dismiss(item.person)}
        />
      </li>
    ));
  return (
    <>
      {data.new.length ? (
        <Shelf
          title="New members"
          hint="Say hello to people who just joined"
          icon={Sparkles}
          onMore={() => onGroup('new')}
          testId="shelf-new"
        >
          {each(data.new)}
        </Shelf>
      ) : null}
      {data.interests.length ? (
        <Shelf
          title="Your interests"
          hint="They enjoy what you enjoy"
          icon={Heart}
          onMore={() => onGroup('interests')}
          testId="shelf-interests"
        >
          {each(data.interests)}
        </Shelf>
      ) : null}
      {data.professionals.length ? (
        <Shelf
          title="Professionals"
          hint="By what they do"
          icon={BriefcaseBusiness}
          onMore={() => onGroup('professionals')}
          testId="shelf-professionals"
        >
          {each(data.professionals)}
        </Shelf>
      ) : null}
      <Topics onTopic={onTopic} />
      {data.popular.length ? (
        <Shelf title="Popular" hint="People many others know" icon={Award} testId="shelf-popular">
          {each(data.popular)}
        </Shelf>
      ) : null}
      <Nearby shelves={data} onSwitch={onNearby} onMore={() => onGroup('nearby')}>
        {each(data.nearby)}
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
    <Shelf title="Recently active" icon={Activity} testId="recently-active">
      {data.map(({ person }) => (
        <li key={person.userId} className="w-[5.25rem] shrink-0 snap-start">
          <button
            type="button"
            onClick={() => openProfile(person.userId)}
            className="flex w-full flex-col items-center gap-1.5 rounded-xl text-center"
          >
            <Face person={person} className="size-16" />
            <span className="line-clamp-1 w-full break-all text-meta text-text">
              {person.displayName.split(' ')[0]}
            </span>
          </button>
        </li>
      ))}
    </Shelf>
  );
}
