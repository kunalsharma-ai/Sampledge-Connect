'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  BellRing,
  ChevronRight,
  Flame,
  MessageSquare,
  Pencil,
  SmilePlus,
  Trophy,
  UserRoundPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { profileStrength, type Notification } from '@sampledge/contracts';
import { Avatar, Skeleton, cn } from '@sampledge/ui';
import { AnimatedLogo } from '@/components/brand';
import { useConnect } from '@/lib/connect';
import type { useNotifications } from '@/lib/notifications';
import { useMyProfile } from '@/lib/profile';
import { AVAILABILITY_LABEL, useMyStatus } from '@/lib/status';
import { useStreaks } from '@/lib/streaks';
import type { useEngine } from '@/lib/engine';
import { StatusComposer, StatusRail, StatusViewer, onOpenStatus } from '../network/status';
import { PeopleYouMayKnow } from '../network/suggestions';
import { SectionIcon, useSectionStyles } from '../section/section-identity';
import type { ModuleDef, ModuleId } from '../workspace/modules';
import { relativeShort } from '../workspace/helpers';
import { actorOf, iconOf, verbOf } from '../workspace/notifications-screen';
import { StatusDialog } from '../workspace/status';

const card = 'min-w-0 rounded-3xl border border-border bg-surface p-4 sm:p-5';

function greeting() {
  const h = new Date().getHours();
  return h < 5
    ? 'Good night'
    : h < 12
      ? 'Good morning'
      : h < 17
        ? 'Good afternoon'
        : 'Good evening';
}

/**
 * My Space (docs/panel-network.md → My Space): who you are here, what waits for you, your people's statuses, what
 * happened, and your achievements. Every number is the one its own section shows; nothing is kept twice.
 */
export function ConnectHome({
  me,
  name,
  avatar,
  unread,
  requests,
  modules,
  directory,
  notifications,
  onOpen,
  onOpenNotification,
  onMessage,
}: {
  me: string;
  name: string;
  avatar?: string | null;
  unread: number;
  requests: number;
  modules: ModuleDef[];
  directory: ReturnType<typeof useEngine>['directory'];
  notifications: ReturnType<typeof useNotifications>;
  onOpen: (id: ModuleId) => void;
  onOpenNotification: (n: Notification) => void;
  onMessage: ((userId: string) => void) | null;
}) {
  const connect = useConnect()!;
  const network = connect.has('network');
  const streaks = connect.has('streaks-rewards');
  const profile = useMyProfile().data;
  const streak = useStreaks(streaks);
  const [saying, setSaying] = React.useState(false);
  return (
    <main
      data-testid="connect-home"
      className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-24 pt-4 sm:px-6 sm:pt-6 md:pb-8"
    >
      <h1 className="sr-only">My Space</h1>
      <div className="mx-auto flex max-w-6xl flex-col gap-4">
        <Hero name={name} avatar={avatar} onOpen={onOpen} onStatus={() => setSaying(true)} />
        <StatusDialog open={saying} onOpenChange={setSaying} />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="home-overview">
          {connect.has('messages') ? (
            <Tile
              icon={MessageSquare}
              label="Unread messages"
              n={unread}
              hot={unread > 0}
              onClick={() => onOpen('messages')}
            />
          ) : null}
          {network ? (
            <>
              <Tile
                icon={UserRoundPlus}
                label="New requests"
                n={requests}
                hot={requests > 0}
                onClick={() => onOpen('people')}
              />
              <Tile
                icon={Users}
                label="Connections"
                n={profile ? (profile.stats?.connections ?? 0) : null}
                onClick={() => onOpen('people')}
              />
            </>
          ) : null}
          {streaks ? (
            <Tile
              icon={Flame}
              label="Days in a row"
              n={streak.data ? streak.data.flame : null}
              onClick={() => onOpen('streaks')}
            />
          ) : null}
        </div>
        {network ? <Statuses onMessage={onMessage} /> : null}
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Activity
            me={me}
            directory={directory}
            items={notifications.items}
            onOpen={onOpenNotification}
            onAll={() => onOpen('notifications')}
          />
          <div className="flex min-w-0 flex-col gap-4">
            <Strength profile={profile} onOpen={() => onOpen('profile')} />
            {streaks && !(streak.error && !streak.data) ? (
              <Achievements data={streak.data} onOpen={() => onOpen('streaks')} />
            ) : null}
          </div>
        </div>
        {network ? <PeopleYouMayKnow onMessage={null} onMore={() => onOpen('people')} /> : null}
        <Shortcuts modules={modules} onOpen={onOpen} />
      </div>
    </main>
  );
}

function Hero({
  name,
  avatar,
  onOpen,
  onStatus,
}: {
  name: string;
  avatar?: string | null;
  onOpen: (id: ModuleId) => void;
  onStatus: () => void;
}) {
  const reduce = useReducedMotion();
  const { status, dnd } = useMyStatus();
  const said = [status.emoji, status.text].filter(Boolean).join(' ');
  return (
    <section
      aria-label="You"
      className="relative overflow-hidden rounded-3xl bg-[linear-gradient(120deg,#0B4F3B,#0F6B4F_45%,#0F766E)] p-5 text-white sm:p-7"
    >
      {[
        ['-top-16 end-10 size-52', 8],
        ['-bottom-24 end-52 size-64', 11],
      ].map(([place, s]) => (
        <motion.span
          key={place}
          aria-hidden
          className={cn('absolute rounded-full bg-white/10', place as string)}
          animate={reduce ? undefined : { y: [0, 14, 0] }}
          transition={{ duration: s as number, repeat: Infinity, ease: 'easeInOut' }}
        />
      ))}
      <div className="relative flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => onOpen('profile')}
          aria-label="Open my profile"
          className="rounded-full bg-white/25 p-1 transition-transform hover:scale-105"
        >
          <Avatar name={name} src={avatar ?? null} size="lg" />
        </button>
        <div className="min-w-0 flex-1 basis-48">
          <p className="break-words font-display text-h2 font-bold">
            {greeting()},{' '}
            <span className="bg-gradient-to-r from-[#FFE9A8] via-[#FFC94D] to-[#FFE9A8] bg-clip-text text-transparent">
              {name.split(' ')[0]}!
            </span>
          </p>
          <button
            type="button"
            data-testid="home-status"
            onClick={onStatus}
            className="mt-1.5 inline-flex min-h-9 max-w-full items-center gap-2 rounded-full bg-white/15 px-3.5 text-start text-label font-normal text-white hover:bg-white/25"
          >
            {said ? null : <SmilePlus className="size-4 shrink-0" aria-hidden />}
            <span className="truncate">{said || 'Set your status'}</span>
            {status.availability !== 'auto' || dnd ? (
              <span className="shrink-0 rounded-full bg-white/20 px-2 text-meta">
                {AVAILABILITY_LABEL[dnd ? 'dnd' : status.availability]}
              </span>
            ) : null}
            {said ? <Pencil className="size-3.5 shrink-0" aria-hidden /> : null}
          </button>
        </div>
        <AnimatedLogo mode="intro" className="hidden size-20 sm:block" />
        <button
          type="button"
          onClick={() => onOpen('profile')}
          className="min-h-11 rounded-full bg-white px-5 text-label font-semibold text-[#0F6B4F] hover:bg-white/90"
        >
          My profile
        </button>
      </div>
    </section>
  );
}

function Tile({
  icon: Icon,
  label,
  n,
  hot,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  /** Null while it loads. */
  n: number | null;
  /** Something waits for you here. */
  hot?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        card,
        'flex flex-col gap-2 text-start transition-[box-shadow,transform] hover:-translate-y-0.5 hover:shadow-md',
      )}
    >
      <span
        className={cn(
          'flex size-10 items-center justify-center rounded-2xl',
          hot ? 'bg-accent text-accent-fg' : 'bg-accent-soft text-text',
        )}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="font-display text-h2 font-bold tabular-nums text-text">
        {n === null ? <Skeleton className="h-7 w-10" /> : n.toLocaleString()}
      </span>
      <span className="text-meta text-text-muted">{label}</span>
    </button>
  );
}

/** The 24-hour statuses of your connections, and yours. */
function Statuses({ onMessage }: { onMessage: ((userId: string) => void) | null }) {
  const [composing, setComposing] = React.useState(false);
  const [viewing, setViewing] = React.useState<string | null>(null);
  React.useEffect(() => onOpenStatus(({ authorId }) => setViewing(authorId)), []);
  return (
    <section aria-label="Status" className={card} data-testid="home-statuses">
      <Head title="Status" hint="From your connections, for 24 hours" />
      <StatusRail onOpen={setViewing} onCompose={() => setComposing(true)} />
      <StatusComposer open={composing} onOpenChange={setComposing} />
      <StatusViewer
        authorId={viewing}
        onClose={() => setViewing(null)}
        onReplied={onMessage ?? undefined}
      />
    </section>
  );
}

function Head({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: { label: string; run: () => void };
}) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-h4 text-text">{title}</h2>
        {hint ? <p className="text-meta text-text-muted">{hint}</p> : null}
      </div>
      {action ? (
        <button
          type="button"
          onClick={action.run}
          className="flex min-h-9 shrink-0 items-center gap-1 rounded-full px-2.5 text-meta font-semibold text-accent hover:bg-surface-raised"
        >
          {action.label}
          <ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

const Quiet = ({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) => (
  <p className="flex items-center gap-3 rounded-2xl bg-surface-raised p-3.5 text-label font-normal text-text-muted">
    <Icon className="size-5 shrink-0" aria-hidden />
    <span>{children}</span>
  </p>
);

function Activity({
  me,
  directory,
  items,
  onOpen,
  onAll,
}: {
  me: string;
  directory: ReturnType<typeof useEngine>['directory'];
  items: Notification[] | null;
  onOpen: (n: Notification) => void;
  onAll: () => void;
}) {
  const newest = items?.filter((n) => !n.archivedAt && !n.doneAt).slice(0, 5);
  return (
    <section aria-label="Recent activity" className={card} data-testid="home-activity">
      <Head
        title="Recent activity"
        action={newest?.length ? { label: 'See all', run: onAll } : undefined}
      />
      {!newest ? (
        <Skeleton className="h-28 w-full rounded-2xl" />
      ) : newest.length ? (
        <ul className="flex flex-col gap-1">
          {newest.map((n) => {
            const who = actorOf(n, directory);
            const self = n.actorId === me;
            const Icon = iconOf(n);
            return (
              <li key={n.notificationId}>
                <button
                  type="button"
                  onClick={() => onOpen(n)}
                  className="flex w-full items-center gap-3 rounded-2xl p-2 text-start hover:bg-surface-raised"
                >
                  <span className="relative shrink-0">
                    <Avatar name={who.name} src={who.avatar} size="md" />
                    <span className="absolute -bottom-1 -end-1 grid size-5 place-items-center rounded-full border-2 border-surface bg-accent text-accent-fg">
                      <Icon className="size-3" aria-hidden />
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-label font-normal text-text">
                      <span className="font-semibold">{self ? 'You' : who.name}</span>{' '}
                      {verbOf({ ...n, conversationId: null }, self)}
                    </span>
                    <span className="block text-meta text-text-subtle">
                      {relativeShort(n.createdAt)}
                    </span>
                  </span>
                  {n.readAt ? null : (
                    <span className="size-2.5 shrink-0 rounded-full bg-accent">
                      <span className="sr-only">New</span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <Quiet icon={BellRing}>Requests, messages and good news from your people show here.</Quiet>
      )}
    </section>
  );
}

function Strength({
  profile,
  onOpen,
}: {
  profile: Parameters<typeof profileStrength>[0] | null;
  onOpen: () => void;
}) {
  if (!profile) return <Skeleton className="h-28 w-full rounded-3xl" />;
  const { score, missing } = profileStrength(profile);
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="home-strength"
      className={cn(card, 'text-start hover:shadow-md')}
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="font-display text-h4 text-text">Your profile</span>
        <span className="font-display text-h4 tabular-nums text-text">{score}%</span>
      </span>
      <span
        role="progressbar"
        aria-label="Profile completed"
        aria-valuenow={score}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-2.5 block h-2 overflow-hidden rounded-full bg-surface-raised"
      >
        <span className="block h-full rounded-full bg-accent" style={{ width: `${score}%` }} />
      </span>
      <span className="mt-2 block text-meta text-text-muted">
        {missing[0] ? `Next: ${missing[0].label}` : 'Complete. People can find you easily.'}
      </span>
    </button>
  );
}

function Achievements({
  data,
  onOpen,
}: {
  data: ReturnType<typeof useStreaks>['data'];
  onOpen: () => void;
}) {
  const badges = [...(data?.badges ?? [])]
    .sort((a, b) => b.earnedAt.localeCompare(a.earnedAt))
    .slice(0, 3);
  return (
    <section aria-label="Achievements" className={card} data-testid="home-achievements">
      <Head
        title="Achievements"
        hint={data ? `Level ${data.xp.level} · ${data.xp.tier.title}` : undefined}
        action={{ label: 'Rewards', run: onOpen }}
      />
      {!data ? (
        <Skeleton className="h-20 w-full rounded-2xl" />
      ) : badges.length ? (
        <ul className="grid grid-cols-3 gap-2">
          {badges.map((b) => (
            <li
              key={b.id}
              title={b.description}
              className="flex min-w-0 flex-col items-center gap-1.5 text-center"
            >
              <span
                aria-hidden
                className="grid size-11 place-items-center rounded-full text-xl"
                style={{ background: `${b.color}26` }}
              >
                {b.emoji}
              </span>
              <span className="line-clamp-2 text-meta text-text">{b.title}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Quiet icon={Trophy}>Come back each day and play a game: your first badge is close.</Quiet>
      )}
    </section>
  );
}

/** What has no tile of its own above. */
const SHOWN: ModuleId[] = ['network-home', 'messages', 'people', 'streaks'];

function Shortcuts({ modules, onOpen }: { modules: ModuleDef[]; onOpen: (id: ModuleId) => void }) {
  const list = modules.filter(
    (m) => !SHOWN.includes(m.id) && !/^(profile|notifications|settings)/.test(m.id),
  );
  const styles = useSectionStyles(
    list.map((m) => m.id),
    'network',
  );
  if (!list.length) return null;
  return (
    <section aria-label="Shortcuts" className={card} data-testid="home-shortcuts">
      <Head title="Explore" />
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {list.map((m) => (
          <li key={m.id} className="min-w-0">
            <button
              type="button"
              onClick={() => onOpen(m.id)}
              style={styles[m.id]}
              className="flex h-full min-h-[84px] w-full flex-col items-center justify-center gap-1.5 rounded-2xl px-1 py-2 text-center text-[12px] leading-tight text-text hover:bg-surface-raised"
            >
              <SectionIcon section={m.id} icon={m.icon} size={36} space="network" interactive />
              {m.label}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
