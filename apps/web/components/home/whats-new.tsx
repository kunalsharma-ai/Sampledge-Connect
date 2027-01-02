'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronRight, Plus, Sparkles } from 'lucide-react';
import type { HomePerson, HomeSummary, HomeUpdateGroup } from '@sampledge/contracts';
import { Avatar, Skeleton, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { MoodPicker, type HomeLook } from './mood-hero';
import type { PeopleListKind } from './social-overview';

/**
 * Home's "What's new": your mood and status as your own chat bubble, people's statuses as
 * story bubbles, and everything new for you (followers, connections, requests, posts) as
 * chat-style bubbles that open the right place. Real data from GET /v1/network/home.
 */

type Bubble = {
  key: string;
  emoji: string;
  color: string;
  people: HomePerson[];
  text: React.ReactNode;
  at: string | null;
  action: string;
  run: () => void;
  testId: string;
};

const first = (p: HomePerson) => p.displayName.split(' ')[0] || p.displayName;

/** "Aarav", "Aarav and Sara", "Aarav, Sara and 3 others". */
function names(g: { count: number; people: HomePerson[] }) {
  const shown = g.people.slice(0, 2).map(first);
  const rest = Math.max(0, g.count - shown.length);
  if (!shown.length) return `${g.count} people`;
  if (rest === 0) return shown.join(' and ');
  if (shown.length === 1) return `${shown[0]} and ${rest} other${rest === 1 ? '' : 's'}`;
  return `${shown[0]}, ${shown[1]} and ${rest} other${rest === 1 ? '' : 's'}`;
}

function ago(iso: string | null, now: number) {
  if (!iso) return '';
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86_400)}d`;
}

function PersonAvatar({
  p,
  size = 'sm',
  className,
}: {
  p: Pick<HomePerson, 'userId' | 'displayName' | 'avatarUrl'>;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  return (
    <Avatar
      name={p.displayName}
      who={p.userId}
      src={p.avatarUrl ? toApiUrl(p.avatarUrl) : null}
      presence={null}
      size={size}
      className={className}
    />
  );
}

function Stack({ people, emoji, color }: { people: HomePerson[]; emoji: string; color: string }) {
  const shown = people.slice(0, 2);
  const step = 22;
  return (
    <span
      aria-hidden
      className="relative h-9 shrink-0"
      style={{ width: `${32 + Math.max(0, shown.length - 1) * step + 6}px` }}
    >
      {shown.length ? (
        shown.map((p, i) => (
          <span
            key={p.userId}
            className="absolute top-0 rounded-full ring-2 ring-surface"
            style={{ left: `${i * step}px`, zIndex: 3 - i }}
          >
            <PersonAvatar p={p} size="sm" />
          </span>
        ))
      ) : (
        <span
          className="absolute top-0 grid size-8 place-items-center rounded-full"
          style={{ background: color }}
        >
          <Sparkles className="size-4 text-white" />
        </span>
      )}
      <span className="absolute -bottom-0.5 right-0 z-10 grid size-[18px] place-items-center rounded-full bg-surface text-[10px] shadow ring-1 ring-border">
        {emoji}
      </span>
    </span>
  );
}

export function WhatsNew({
  summary,
  look,
  name,
  onOpenList,
  onOpenStatus,
  onComposeStatus,
  onExploreFeed,
}: {
  summary: HomeSummary | undefined;
  look: HomeLook;
  name: string;
  onOpenList: (kind: PeopleListKind) => void;
  /** A person's statuses (null: your own). */
  onOpenStatus: (userId: string | null) => void;
  onComposeStatus?: () => void;
  onExploreFeed: () => void;
}) {
  const reduce = useReducedMotion();
  const [moodOpen, setMoodOpen] = React.useState(false);
  const u = summary?.updates ?? null;
  const now = Date.now();
  const me = summary?.profile ?? null;
  const t = look.theme;

  const bubbles: Bubble[] = [];
  if (u) {
    const add = (
      g: HomeUpdateGroup,
      b: Omit<Bubble, 'people' | 'at'> & { people?: HomePerson[] },
    ) => {
      if (g.count > 0)
        bubbles.push({ ...b, people: b.people ?? g.people, at: g.people[0]?.at ?? null });
    };
    const unseenPeople = u.statuses.people.filter((p) => p.unseen > 0);
    add(
      { count: unseenPeople.length, people: unseenPeople },
      {
        key: 'statuses',
        emoji: '⭕',
        color: '#B85E32',
        text: (
          <>
            <b>{names({ count: unseenPeople.length, people: unseenPeople })}</b>{' '}
            {unseenPeople.length === 1 ? 'shared a new status' : 'shared new statuses'}
          </>
        ),
        action: 'View',
        run: () => onOpenStatus(unseenPeople[0]?.userId ?? null),
        testId: 'home-new-statuses',
      },
    );
    add(u.newFollowers, {
      key: 'followers',
      emoji: '💜',
      color: '#A74F21',
      text: (
        <>
          <b>{names(u.newFollowers)}</b>{' '}
          {u.newFollowers.count === 1 ? 'started following you' : 'started following you'}
          {u.newFollowers.count > 1 ? (
            <span className="text-text-subtle"> · {u.newFollowers.count} new followers</span>
          ) : null}
        </>
      ),
      action: 'See followers',
      run: () => onOpenList('followers'),
      testId: 'home-new-followers',
    });
    add(u.newConnections, {
      key: 'connections',
      emoji: '🤝',
      color: '#068456',
      text: (
        <>
          You're now connected with <b>{names(u.newConnections)}</b>
        </>
      ),
      action: 'Connections',
      run: () => onOpenList('connections'),
      testId: 'home-new-connections',
    });
    add(u.requests, {
      key: 'requests',
      emoji: '👋',
      color: '#F59E0B',
      text: (
        <>
          <b>{names(u.requests)}</b> {u.requests.count === 1 ? 'wants' : 'want'} to connect with you
        </>
      ),
      action: 'Review',
      run: () => onOpenList('requests'),
      testId: 'home-new-requests',
    });
    add(u.posts, {
      key: 'posts',
      emoji: '📝',
      color: '#DB2777',
      text: (
        <>
          <b>{names({ count: u.posts.people.length, people: u.posts.people })}</b>{' '}
          {u.posts.count === 1 ? 'posted something new' : `shared ${u.posts.count} new posts`} today
        </>
      ),
      action: 'Explore',
      run: onExploreFeed,
      testId: 'home-new-posts',
    });
  }
  bubbles.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  const total = bubbles.length;

  const mood = look.mood;
  const myStatus = u?.statuses.mine ?? 0;

  return (
    <section
      className="relative overflow-hidden rounded-3xl border border-border bg-surface shadow-sm"
      data-testid="home-whats-new"
    >
      {/* A soft wash in the mood's colours behind the conversation. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-56 opacity-[0.12] [mask-image:linear-gradient(to_bottom,black,transparent)]"
        style={{ backgroundImage: `linear-gradient(120deg, ${t.accent}, ${t.accent2})` }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.35] [mask-image:linear-gradient(to_bottom,black,transparent_60%)]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgb(127 127 127 / 0.18) 1px, transparent 0)',
          backgroundSize: '18px 18px',
        }}
      />
      <div className="relative flex items-center gap-2.5 px-5 pt-4">
        <span
          aria-hidden
          className="grid size-8 place-items-center rounded-xl text-white shadow-md"
          style={{ backgroundImage: `linear-gradient(135deg, ${t.accent}, ${t.accent2})` }}
        >
          <Sparkles className="size-4" />
        </span>
        <h2 className="text-label font-semibold text-text">What's new for you</h2>
        {total ? (
          <span
            className="rounded-full px-2 py-0.5 text-meta font-semibold tabular-nums text-white"
            style={{ background: t.accent }}
          >
            {total} update{total === 1 ? '' : 's'}
          </span>
        ) : null}
      </div>

      {/* Stories: you first, then people with statuses. */}
      <div
        className="relative flex gap-4 overflow-x-auto px-5 pb-1 pt-4 scrollbar-none scroll-fade-x"
        data-testid="home-story-bubbles"
      >
        <button
          onClick={() => (myStatus ? onOpenStatus(null) : onComposeStatus?.())}
          className="group flex w-16 shrink-0 flex-col items-center gap-1.5 focus-visible:outline-none"
        >
          <span
            className={cn(
              'relative rounded-full p-[2.5px] transition-transform group-hover:scale-105 group-focus-visible:ring-2 group-focus-visible:ring-accent',
              myStatus ? '' : 'bg-border',
            )}
            style={
              myStatus
                ? { backgroundImage: `conic-gradient(${t.accent}, ${t.accent2}, ${t.accent})` }
                : undefined
            }
          >
            <span className="block rounded-full bg-surface p-[2px]">
              <PersonAvatar
                p={{
                  userId: me?.userId ?? '',
                  displayName: name,
                  avatarUrl: me?.avatarUrl ?? null,
                }}
                size="lg"
                className="[&>span:first-child]:size-12"
              />
            </span>
            {myStatus ? null : onComposeStatus ? (
              <span className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-accent text-white ring-2 ring-surface">
                <Plus className="size-3" aria-hidden />
              </span>
            ) : null}
          </span>
          <span className="w-full truncate text-center text-meta text-text">
            {myStatus ? 'My status' : 'Add status'}
          </span>
        </button>
        {u === null && summary === undefined
          ? Array.from({ length: 4 }, (_, i) => (
              <span key={i} className="flex w-16 shrink-0 flex-col items-center gap-1.5">
                <Skeleton className="size-[3.6rem] rounded-full" />
                <Skeleton className="h-3 w-10" />
              </span>
            ))
          : (u?.statuses.people ?? []).map((p, i) => (
              <motion.button
                key={p.userId}
                initial={reduce ? false : { opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.05 * i, type: 'spring', stiffness: 380, damping: 24 }}
                onClick={() => onOpenStatus(p.userId)}
                className="group flex w-16 shrink-0 flex-col items-center gap-1.5 focus-visible:outline-none"
              >
                <span
                  className="rounded-full p-[2.5px] transition-transform group-hover:scale-105 group-focus-visible:ring-2 group-focus-visible:ring-accent"
                  style={{
                    backgroundImage: p.unseen
                      ? 'conic-gradient(#F59E0B, #EC4899, #BD6236, #FDC943, #F59E0B)'
                      : 'linear-gradient(var(--color-border), var(--color-border))',
                  }}
                >
                  <span className="block rounded-full bg-surface p-[2px]">
                    <PersonAvatar p={p} size="lg" className="[&>span:first-child]:size-12" />
                  </span>
                </span>
                <span
                  className={cn(
                    'w-full truncate text-center text-meta',
                    p.unseen ? 'font-medium text-text' : 'text-text-subtle',
                  )}
                >
                  {first(p)}
                </span>
              </motion.button>
            ))}
      </div>

      {/* The conversation: your mood on the right, updates for you on the left. */}
      <div className="relative flex flex-col gap-2.5 px-5 pb-5 pt-3">
        <div className="flex justify-end">
          <button
            onClick={() => setMoodOpen(true)}
            className="max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2 text-left text-label text-white shadow-md transition-transform hover:scale-[1.02]"
            style={{ backgroundImage: `linear-gradient(135deg, ${t.accent}, ${t.accent2})` }}
            data-testid="home-my-mood"
          >
            <span className="me-1" aria-hidden>
              {mood.emoji}
            </span>
            {mood.id === 'default'
              ? 'No mood set yet, tap to pick one'
              : `Feeling ${mood.label.toLowerCase()}`}
            {myStatus ? (
              <span className="text-white/85">
                {' '}
                · {myStatus} live status{myStatus === 1 ? '' : 'es'}
              </span>
            ) : null}
          </button>
        </div>

        {summary === undefined ? (
          <>
            <Skeleton className="h-12 w-3/4 rounded-2xl" />
            <Skeleton className="h-12 w-2/3 rounded-2xl" />
          </>
        ) : bubbles.length ? (
          bubbles.map((b, i) => (
            <motion.div
              key={b.key}
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.06 * i, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center gap-2.5"
            >
              <Stack people={b.people} emoji={b.emoji} color={b.color} />
              <button
                onClick={b.run}
                data-testid={b.testId}
                className="group relative flex min-w-0 max-w-[min(100%,34rem)] flex-1 items-center gap-3 overflow-hidden rounded-2xl rounded-bl-md border border-border bg-surface-raised px-3.5 py-2.5 text-left transition-[border-color,box-shadow] hover:border-[color:var(--b)] hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                style={{ ['--b' as string]: b.color }}
              >
                <span
                  aria-hidden
                  className="absolute inset-y-0 left-0 w-1"
                  style={{ background: b.color }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-label text-text [&_b]:font-semibold">{b.text}</span>
                  <span className="mt-0.5 flex items-center gap-1 text-meta text-text-subtle">
                    {ago(b.at, now)}
                    <span aria-hidden>·</span>
                    <span className="font-medium" style={{ color: b.color }}>
                      {b.action}
                    </span>
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-text-subtle transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </button>
            </motion.div>
          ))
        ) : (
          <div className="flex items-center gap-2.5">
            <Stack people={[]} emoji="✨" color={t.accent} />
            <p className="rounded-2xl rounded-bl-md border border-border bg-surface-raised px-3.5 py-2.5 text-label text-text">
              You're all caught up. New followers, connections, statuses and posts will show up
              here.
            </p>
          </div>
        )}
      </div>
      <MoodPicker open={moodOpen} onOpenChange={setMoodOpen} look={look} />
    </section>
  );
}
