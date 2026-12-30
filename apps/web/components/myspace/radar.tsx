'use client';
import * as React from 'react';
import { Radar } from 'lucide-react';
import { useReducedMotionConfig } from 'motion/react';
import {
  RADAR_GLOW_COLORS,
  RADAR_ME_SIZE,
  RADAR_REL_COLORS,
  RADAR_REL_LABELS,
  RADAR_RINGS,
  RADAR_SWEEP_S,
  compactCount,
  radarPing,
  radarPlacement,
  radarPrimaryRel,
  type MySpaceSummary,
  type RadarPerson,
  type RadarRelation,
} from '@sampledge/contracts';
import { Avatar, Dialog, DialogContent, PersonLink, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { CountUp } from '../home/dashboard';
import { CardEmpty, CardLoading, MyCard, ago } from './parts';

const RADAR_WHAT = {
  status: 'shared a story',
  post: 'posted',
  follow: 'followed you',
  connect: 'connected with you',
} as const;
const FULL = ['friend', 'colleague', 'following', 'follower'] as const;
/** What they did; panel members know a story as a status. */
const did = (what: keyof typeof RADAR_WHAT, relations: readonly RadarRelation[]) =>
  what === 'status' && !relations.includes('colleague') ? 'shared a status' : RADAR_WHAT[what];
/** Members of MADP's panels have connections, and no work side. */
const PANEL = ['friend', 'following', 'follower'] as const;
type RadarFilter = 'all' | 'active' | RadarRelation;

const labelOf = (r: RadarRelation, relations: readonly RadarRelation[]) =>
  r === 'friend' && !relations.includes('colleague') ? 'Connections' : RADAR_REL_LABELS[r];
const photo = (url: string | null | undefined) => (url ? toApiUrl(url) : null);
const pct = (n: number) => `${n * 100}%`;
/** Specks of light on the disc: fixed places, so nothing jumps when the card draws again. */
const SPECKS = Array.from({ length: 14 }, (_, i) => ({
  left: `${(i * 37 + 11) % 96}%`,
  top: `${(i * 53 + 7) % 96}%`,
  animationDelay: `-${i * 0.43}s`,
}));
const BITS = Array.from({ length: 20 }, (_, i) => {
  const a = (i / 20) * 2 * Math.PI;
  const far = 22 + ((i * 37) % 18);
  return {
    background: ['#FFD773', '#FF7A45', '#FFFFFF', '#7DFFD9'][i % 4],
    '--x': `${Math.cos(a) * far}cqw`,
    '--y': `${Math.sin(a) * far}cqw`,
  } as React.CSSProperties;
});

/**
 * Social Activity Radar (docs/home.md → MySpace): you in the middle, everyone around you on three
 * turning rings. A light goes round, and people active in the last 24 hours glow when it passes them.
 * Somebody who just connected flies in. The same card in the full app and in MADP's panels, where
 * `panel` leaves out what members don't have (docs/panel-network.md).
 */
export function ActivityRadar({
  name,
  avatar,
  radar,
  loading,
  rows = 5,
  panel = false,
  onOpenProfile,
  onOpenStatus,
  onMessage,
  onOpenCommunities,
}: {
  name: string;
  avatar?: string | null;
  radar: MySpaceSummary['radar'] | undefined;
  loading: boolean;
  /** Lines in the activity list. */
  rows?: number;
  panel?: boolean;
  onOpenProfile(userId: string): void;
  onOpenStatus(userId: string): void;
  onMessage?: ((userId: string) => void) | null;
  onOpenCommunities?: () => void;
}) {
  const animate = !useReducedMotionConfig();
  const [listOpen, setListOpen] = React.useState<RadarFilter | null>(null);
  const [only, setOnly] = React.useState<RadarRelation | null>(null);
  const [chosen, setChosen] = React.useState<string | null>(null);
  const relations: readonly RadarRelation[] = panel ? PANEL : FULL;
  const people = radar?.people ?? [];
  const blips = radar?.blips ?? [];
  const communities = onOpenCommunities ? (radar?.communities ?? []) : [];
  const totals = radar?.totals;
  const arrived = useArrival(radar);
  React.useEffect(() => {
    if (arrived) setChosen(arrived);
  }, [arrived]);
  const byId = new Map(people.map((p) => [p.person.userId, p]));
  const focus = byId.get(chosen ?? '') ?? people[0];
  const open = (p: RadarPerson) =>
    p.active?.what === 'status' ? onOpenStatus(p.person.userId) : onOpenProfile(p.person.userId);
  return (
    <MyCard
      tone="radar"
      icon={Radar}
      title="Social Activity Radar"
      action={people.length ? { label: 'See everyone', run: () => setListOpen('all') } : null}
      testId="myspace-radar"
    >
      {loading && !radar ? (
        <CardLoading rows={3} />
      ) : !people.length && !blips.length && !communities.length ? (
        <CardEmpty
          emoji="📡"
          text={
            panel
              ? 'No one here yet. Connect with people and they show up on your radar.'
              : 'No one here yet. Connect with friends, follow people or invite colleagues and they show up on your radar.'
          }
        />
      ) : (
        <>
          {totals?.all ? (
            <p className="mb-3 text-meta text-text-muted">
              <b className="font-semibold text-text">
                <CountUp value={totals.all} />
              </b>{' '}
              {totals.all === 1 ? 'person' : 'people'},{' '}
              <b className="font-semibold text-text">
                <CountUp value={totals.active} />
              </b>{' '}
              active today
            </p>
          ) : null}
          {people.length ? (
            <Disc
              name={name}
              avatar={avatar}
              people={people}
              relations={relations}
              only={only}
              chosen={focus?.person.userId ?? null}
              arrived={arrived}
              animate={animate}
              onChoose={setChosen}
              onMore={() => setListOpen('all')}
            />
          ) : null}
          {focus ? (
            <div
              className="mt-4 flex min-h-16 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-accent-soft px-3 py-2.5"
              data-testid="radar-focus"
            >
              <Avatar
                name={focus.person.displayName}
                who={focus.person.userId}
                src={photo(focus.person.avatarUrl)}
                size="md"
                profile={false}
              />
              <p className="min-w-0 flex-1 basis-28 text-label font-normal text-text">
                <b className="block break-words font-semibold">{focus.person.displayName}</b>
                <span className="block text-meta text-text-muted">
                  {focus.active
                    ? `${did(focus.active.what, relations)} · ${ago(focus.active.at)}`
                    : 'Quiet today'}
                </span>
              </p>
              <FocusButton p={focus} panel={panel} onOpen={open} onMessage={onMessage ?? null} />
            </div>
          ) : null}
          <ul className="mt-2 flex flex-col">
            {blips.slice(0, rows).map((b) => {
              const rels = byId.get(b.person.userId)?.rels ?? [
                b.ring === 1 ? 'friend' : b.ring === 2 ? 'following' : 'follower',
              ];
              return (
                <li key={b.person.userId}>
                  <button
                    onClick={() =>
                      b.what === 'status'
                        ? onOpenStatus(b.person.userId)
                        : onOpenProfile(b.person.userId)
                    }
                    className="flex min-h-11 w-full items-center gap-3 rounded-xl px-1.5 py-1.5 text-start hover:bg-surface-raised"
                  >
                    <span
                      className="shrink-0 rounded-full p-0.5"
                      style={{ boxShadow: `0 0 0 2px ${RADAR_REL_COLORS[radarPrimaryRel(rels)]}` }}
                    >
                      <Avatar
                        name={b.person.displayName}
                        who={b.person.userId}
                        src={photo(b.person.avatarUrl)}
                        size="xs"
                        profile={false}
                      />
                    </span>
                    <span className="min-w-0 flex-1 break-words text-meta text-text">
                      <b className="font-semibold">
                        <PersonLink userId={b.person.userId} name={b.person.displayName} />
                      </b>{' '}
                      {did(b.what, relations)}
                    </span>
                    <span className="shrink-0 text-[11px] text-text-subtle">{ago(b.at)}</span>
                  </button>
                </li>
              );
            })}
            {communities.slice(0, 3).map((cm) => (
              <li key={cm.communityId}>
                <button
                  onClick={onOpenCommunities}
                  className="flex min-h-11 w-full items-center gap-3 rounded-xl px-1.5 py-1.5 text-start hover:bg-surface-raised"
                >
                  <span
                    className="mx-2 size-2.5 shrink-0 rounded-full"
                    style={{ background: cm.avatarColor }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 break-words text-meta text-text">
                    <b className="font-semibold">{cm.name}</b> is buzzing · {cm.activeGroups} active
                    group{cm.activeGroups === 1 ? '' : 's'}
                  </span>
                  <span className="shrink-0 text-[11px] text-text-subtle">{ago(cm.lastAt)}</span>
                </button>
              </li>
            ))}
          </ul>
          {totals ? (
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Show on the radar">
              {relations.map((rel) => (
                <button
                  key={rel}
                  onClick={() => setOnly(only === rel ? null : rel)}
                  disabled={!totals[rel]}
                  aria-pressed={only === rel}
                  className={cn(
                    'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-meta transition-colors disabled:opacity-60',
                    only === rel
                      ? 'border-transparent bg-accent text-accent-fg'
                      : 'border-border text-text-muted enabled:hover:bg-surface-raised',
                  )}
                >
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: RADAR_REL_COLORS[rel] }}
                    aria-hidden
                  />
                  {labelOf(rel, relations)}
                  <b className="font-semibold">{compactCount(totals[rel])}</b>
                </button>
              ))}
            </div>
          ) : null}
        </>
      )}
      <RadarPeopleDialog
        filter={listOpen}
        onFilter={setListOpen}
        people={people}
        totals={totals}
        relations={relations}
        onOpen={(p) => {
          setListOpen(null);
          open(p);
        }}
      />
    </MyCard>
  );
}

function FocusButton({
  p,
  panel,
  onOpen,
  onMessage,
}: {
  p: RadarPerson;
  panel: boolean;
  onOpen(p: RadarPerson): void;
  onMessage: ((userId: string) => void) | null;
}) {
  const status = p.active?.what === 'status';
  const write = !status && onMessage && p.rels.includes('friend') ? onMessage : null;
  return (
    <button
      onClick={() => (write ? write(p.person.userId) : onOpen(p))}
      className="min-h-10 shrink-0 rounded-full bg-accent px-4 text-meta font-semibold text-accent-fg transition-transform hover:scale-[1.03] active:scale-95"
    >
      {status ? (panel ? 'See status' : 'See story') : write ? 'Message' : 'View profile'}
    </button>
  );
}

/** The person who connected since the last answer, once: they fly in. Nobody on the first look. */
function useArrival(radar: MySpaceSummary['radar'] | undefined): string | null {
  const known = React.useRef<Set<string> | null>(null);
  const [arrived, setArrived] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!radar) return;
    const before = known.current;
    known.current = new Set(
      radar.people.filter((p) => p.rels.includes('friend')).map((p) => p.person.userId),
    );
    const fresh =
      before && radar.people.find((p) => p.rels.includes('friend') && !before.has(p.person.userId));
    if (fresh) setArrived(fresh.person.userId);
  }, [radar]);
  return arrived;
}

/** The turning picture. Only transforms and opacity move, and nothing moves while it is off screen. */
function Disc({
  name,
  avatar,
  people,
  relations,
  only,
  chosen,
  arrived,
  animate,
  onChoose,
  onMore,
}: {
  name: string;
  avatar?: string | null;
  people: RadarPerson[];
  relations: readonly RadarRelation[];
  only: RadarRelation | null;
  chosen: string | null;
  arrived: string | null;
  animate: boolean;
  onChoose(userId: string): void;
  onMore(): void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [seen, setSeen] = React.useState(true);
  React.useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((e) => setSeen(e.at(-1)!.isIntersecting));
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  const { placed, more } = radarPlacement(people);
  const who = placed.map((x) => x.p.person.userId + (x.p.active ? '+' : '')).join();
  // Rings, faces and the light count from the same moment, also for a face that came later:
  // faces stay upright, and glow exactly when the light is there.
  React.useLayoutEffect(() => {
    if (!animate || !seen) return;
    for (const a of ref.current?.getAnimations?.({ subtree: true }) ?? [])
      if (/^sc-radar-(turn|ping|ripple)$/.test((a as CSSAnimation).animationName ?? ''))
        a.startTime = 0;
  }, [animate, seen, who]);
  return (
    <div className="relative mx-auto w-full max-w-[26rem]">
      <div
        ref={ref}
        className={cn('sc-radar', !animate && 'sc-radar-still', !seen && 'sc-radar-paused')}
        data-testid="myspace-radar-map"
      >
        {animate ? (
          <span aria-hidden>
            {SPECKS.map((s) => (
              <i key={s.left + s.top} className="sc-radar-speck" style={s} />
            ))}
            <i className="sc-radar-wave" />
            <i className="sc-radar-wave [animation-delay:-2.4s]" />
            <i className="sc-radar-light" style={{ animationDuration: `${RADAR_SWEEP_S}s` }} />
          </span>
        ) : null}
        {([3, 2, 1] as const).map((ring) => {
          const { radius, size, orbit } = RADAR_RINGS[ring];
          const turn = {
            animationDuration: `${Math.abs(orbit)}s`,
            animationDirection: orbit < 0 ? 'reverse' : 'normal',
          };
          return (
            <React.Fragment key={ring}>
              <i aria-hidden className="sc-radar-line" style={{ inset: pct(0.5 - radius) }} />
              <div className="sc-radar-ring" style={turn}>
                {placed
                  .filter((x) => x.p.ring === ring)
                  .map(({ p, angle }) => {
                    const { every, first } = radarPing(ring, angle);
                    const label = p.active
                      ? `${p.person.displayName} ${did(p.active.what, relations)} · ${ago(p.active.at)}`
                      : `${p.person.displayName} · ${p.rels
                          .filter((r) => relations.includes(r))
                          .map((r) => labelOf(r, relations))
                          .join(', ')}`;
                    return (
                      <button
                        key={p.person.userId}
                        onClick={() => onChoose(p.person.userId)}
                        className="sc-radar-face"
                        style={{
                          left: pct(0.5 + radius * Math.cos(angle)),
                          top: pct(0.5 + radius * Math.sin(angle)),
                          width: pct(size),
                          height: pct(size),
                          animationDuration: turn.animationDuration,
                          animationDirection: orbit < 0 ? 'normal' : 'reverse',
                          opacity: only && !p.rels.includes(only) ? 0.15 : undefined,
                        }}
                        title={label}
                        aria-label={label}
                        aria-pressed={chosen === p.person.userId}
                        data-active={p.active ? 'true' : undefined}
                      >
                        <span
                          className={cn(
                            'block size-full',
                            arrived === p.person.userId && 'sc-radar-arrive',
                          )}
                        >
                          <span
                            className="sc-radar-photo"
                            style={
                              {
                                '--c': RADAR_GLOW_COLORS[radarPrimaryRel(p.rels)],
                                animationDuration: `${every}s`,
                                animationDelay: `${first - every}s`,
                              } as React.CSSProperties
                            }
                          >
                            <Face
                              name={p.person.displayName}
                              src={photo(p.person.avatarUrl)}
                              size={size}
                            />
                          </span>
                        </span>
                      </button>
                    );
                  })}
              </div>
            </React.Fragment>
          );
        })}
        <span aria-hidden className="sc-radar-me" style={{ inset: pct(0.5 - RADAR_ME_SIZE / 2) }}>
          <Face name={name} src={photo(avatar)} size={RADAR_ME_SIZE} />
        </span>
        {animate && arrived ? (
          <span key={arrived} aria-hidden>
            <i className="sc-radar-burst" />
            {BITS.map((b, i) => (
              <i key={i} className="sc-radar-bit" style={b} />
            ))}
          </span>
        ) : null}
      </div>
      {more > 0 ? (
        <button
          onClick={onMore}
          className="absolute bottom-0 end-0 min-h-9 rounded-full border border-border bg-surface px-3 text-meta font-semibold text-text shadow-sm hover:bg-surface-raised"
          aria-label={`See ${more} more people`}
        >
          +{compactCount(more)}
        </button>
      ) : null}
    </div>
  );
}

/** A photo or initials as big as its place, which grows with the card. */
function Face({ name, src, size }: { name: string; src: string | null; size: number }) {
  return (
    <span className="block size-full" style={{ fontSize: `${size * 38}cqw` }}>
      <Avatar
        name={name}
        src={src}
        profile={false}
        className="!flex size-full [&>span:first-child]:!size-full [&>span:first-child]:![font-size:inherit]"
      />
    </span>
  );
}

/** The radar as a list: everyone, active first, with search and relation filters. */
function RadarPeopleDialog({
  filter,
  onFilter,
  people,
  totals,
  relations,
  onOpen,
}: {
  filter: RadarFilter | null;
  onFilter(f: RadarFilter | null): void;
  people: RadarPerson[];
  totals: MySpaceSummary['radar']['totals'] | undefined;
  relations: readonly RadarRelation[];
  onOpen(p: RadarPerson): void;
}) {
  const [q, setQ] = React.useState('');
  const needle = q.trim().toLowerCase();
  const shown = people.filter(
    (p) =>
      (filter === 'all' || filter === null
        ? true
        : filter === 'active'
          ? !!p.active
          : p.rels.includes(filter)) &&
      (!needle ||
        p.person.displayName.toLowerCase().includes(needle) ||
        p.person.handle.toLowerCase().includes(needle)),
  );
  const chips: { id: RadarFilter; label: string; n: number | undefined }[] = [
    { id: 'all', label: 'All', n: totals?.all },
    { id: 'active', label: 'Active today', n: totals?.active },
    ...relations.map((r) => ({ id: r, label: labelOf(r, relations), n: totals?.[r] })),
  ];
  return (
    <Dialog open={filter !== null} onOpenChange={(o) => !o && onFilter(null)}>
      <DialogContent
        title="Everyone on your radar"
        description="Active people first. Blocked people never show."
        className="max-w-lg"
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name or @ID"
          aria-label="Search people on your radar"
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-body text-text placeholder:text-text-subtle"
        />
        <div className="scroll-fade-x mt-2 flex gap-1.5 overflow-x-auto pb-1">
          {chips.map((ch) => (
            <button
              key={ch.id}
              onClick={() => onFilter(ch.id)}
              className={cn(
                'shrink-0 rounded-full border px-2.5 py-1 text-meta',
                filter === ch.id
                  ? 'border-transparent bg-accent text-accent-fg'
                  : 'border-border text-text-muted hover:bg-surface-raised',
              )}
              aria-pressed={filter === ch.id}
            >
              {ch.label}
              {ch.n !== undefined ? ` ${compactCount(ch.n)}` : ''}
            </button>
          ))}
        </div>
        <ul
          className="mt-2 flex max-h-[55vh] flex-col gap-0.5 overflow-y-auto"
          data-testid="radar-people-list"
        >
          {shown.map((p) => (
            <li key={p.person.userId}>
              <button
                onClick={() => onOpen(p)}
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start hover:bg-surface-raised"
              >
                <span className={cn('relative rounded-full', !p.active && 'opacity-60')}>
                  <Avatar
                    name={p.person.displayName}
                    who={p.person.userId}
                    src={p.person.avatarUrl ? toApiUrl(p.person.avatarUrl) : null}
                    size="sm"
                  />
                  {p.active ? (
                    <span
                      className="absolute -bottom-0.5 -end-0.5 size-2.5 rounded-full ring-2 ring-surface"
                      style={{ background: RADAR_REL_COLORS[radarPrimaryRel(p.rels)] }}
                      aria-hidden
                    />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-semibold text-text">
                    <PersonLink userId={p.person.userId} name={p.person.displayName} />
                  </span>
                  <span className="block truncate text-meta text-text-subtle">
                    {p.active
                      ? `${did(p.active.what, relations)} · ${ago(p.active.at)}`
                      : `@${p.person.handle}`}
                  </span>
                </span>
                <span className="flex shrink-0 gap-1">
                  {p.rels
                    .filter((r) => relations.includes(r))
                    .map((r) => (
                      <span
                        key={r}
                        className="inline-flex items-center gap-1 rounded-full bg-surface-raised px-2 py-0.5 text-[11px] font-semibold text-text"
                      >
                        <span
                          className="size-2 rounded-full"
                          style={{ background: RADAR_REL_COLORS[r] }}
                          aria-hidden
                        />
                        {labelOf(r, relations).replace(/s$/, '')}
                      </span>
                    ))}
                </span>
              </button>
            </li>
          ))}
          {!shown.length ? (
            <li className="px-2 py-6 text-center text-meta text-text-subtle">No one matches.</li>
          ) : null}
        </ul>
        {totals && totals.all > people.length ? (
          <p className="mt-2 text-[11px] text-text-subtle">
            Showing the {people.length} most recent of {totals.all}. Search People to find anyone
            else.
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
