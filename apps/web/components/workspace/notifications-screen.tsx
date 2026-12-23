'use client';
import * as React from 'react';
import { useAccountView } from '@/lib/auth';
import { otherSpaceOf, useAccountEntry } from '@/lib/accounts';
import { AnimatePresence, motion } from 'motion/react';
import {
  Timer,
  AlarmClock,
  Flame,
  AtSign,
  Bell,
  CakeSlice,
  CalendarCheck,
  CalendarHeart,
  CheckCheck,
  CheckSquare,
  CircleAlert,
  CircleDashed,
  CornerUpLeft,
  Heart,
  Medal,
  MessageCircle,
  MessageSquare,
  Newspaper,
  PartyPopper,
  Quote,
  Repeat2,
  Stamp,
  UserCheck,
  UserPlus,
  UserRoundPlus,
  Gamepad2,
  Trophy,
  Zap,
  Send as SendIcon,
  Square,
  Trash2,
  ListChecks,
  Infinity as InfinityIcon,
  LibraryBig,
  ShieldAlert,
  Archive,
  CalendarClock,
  HardDrive,
} from 'lucide-react';
import { DeleteConfirm, useSelection } from './delete-confirm';
import {
  isActiveNotification,
  notificationLifecycle,
  type Conversation,
  type Notification,
} from '@sampledge/contracts';
import { Check as DoneIcon, X as DismissIcon } from 'lucide-react';
import { Avatar, Button, StateView, cn } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import type { NotificationsApi } from '@/lib/notifications';
import { toApiUrl } from '@/lib/config';
import { avatarOf, conversationTitle, formatDay, nameOf, relativeShort } from './helpers';
import { FeatureHelp } from '../feature-help';
import { SectionIcon } from '../section/section-identity';

/**
 * active: what still needs you (unread updates, and anything asking you to act that you have
 * not done yet). unread: not opened. all: the full history, done items marked "Done".
 */
type Filter = 'active' | 'unread' | 'all';
const FILTER_LABEL: Record<Filter, string> = {
  active: 'Needs you',
  unread: 'Unread',
  all: 'History',
};

export const NOTIFICATION_KIND: Record<
  Notification['kind'],
  { icon: typeof AtSign; verb: string }
> = {
  mention: { icon: AtSign, verb: 'mentioned you in' },
  reply: { icon: CornerUpLeft, verb: 'replied to you in' },
  task: { icon: CheckSquare, verb: 'gave you a task in' },
  approval: { icon: Stamp, verb: 'needs your approval in' },
  alert: { icon: Bell, verb: 'posted an update in' },
  reminder: { icon: AlarmClock, verb: 'set a reminder in' },
  // SampConnect Network (issue #143). These three have no conversation.
  request: { icon: UserRoundPlus, verb: 'wants to connect with you' },
  connected: { icon: UserCheck, verb: 'accepted your connection request' },
  follow: { icon: UserPlus, verb: 'started following you' },
  follow_request: { icon: UserRoundPlus, verb: 'asked to follow you' },
  follow_accepted: { icon: UserCheck, verb: 'accepted your follow request' },
  // People discovery (docs/discovery.md).
  invite_joined: { icon: PartyPopper, verb: 'joined through your invite' },
  prospect_reminder: { icon: AlarmClock, verb: 'is on your To invite list' },
  message: { icon: MessageSquare, verb: 'sent you a message in' },
  // Status updates: these open the status viewer.
  status: { icon: CircleDashed, verb: 'posted a new status' },
  status_like: { icon: Heart, verb: 'reacted to your status' },
  status_comment: { icon: MessageCircle, verb: 'commented on a status' },
  // Status duration reminders to the author (actor reads "Your status").
  status_expiring: { icon: Timer, verb: 'ends in 30 minutes' },
  status_expired: { icon: Timer, verb: 'has ended' },
  status_duration: { icon: Timer, verb: 'was shortened by a moderator' },
  // Celebrations (docs/celebrations.md): no conversation; open the birthday page.
  birthday_today: { icon: CakeSlice, verb: 'has a birthday today 🎉' },
  birthday_tomorrow: { icon: CakeSlice, verb: 'has a birthday coming up tomorrow' },
  birthday_wish: { icon: PartyPopper, verb: 'sent you birthday wishes' },
  achievement: { icon: Medal, verb: 'unlocked an achievement' },
  // Posts (docs/posts.md): no conversation; they open the post.
  post_new: { icon: Newspaper, verb: 'shared a new post' },
  post_reaction: { icon: Heart, verb: 'reacted to your post' },
  post_comment: { icon: MessageCircle, verb: 'commented on your post' },
  comment_reply: { icon: CornerUpLeft, verb: 'replied to your comment' },
  comment_reaction: { icon: Heart, verb: 'liked your comment' },
  post_repost: { icon: Repeat2, verb: 'reposted your post' },
  post_quote: { icon: Quote, verb: 'quoted your post' },
  post_mention: { icon: AtSign, verb: 'mentioned you in a post' },
  post_published: { icon: CalendarCheck, verb: 'Your scheduled post is live' },
  post_failed: { icon: CircleAlert, verb: 'Your scheduled post couldn’t be posted' },
  // Games hub (docs/games-hub.md): no conversation; they open the game room.
  game_invite: { icon: Gamepad2, verb: 'invited you to a game' },
  game_joined: { icon: Gamepad2, verb: 'joined your game' },
  game_declined: { icon: Gamepad2, verb: 'can’t play right now' },
  game_start: { icon: Gamepad2, verb: 'started the game' },
  game_turn: { icon: Gamepad2, verb: 'made a move. It’s your turn' },
  game_result: { icon: Trophy, verb: 'finished a game with you' },
  game_daily: { icon: Gamepad2, verb: 'has new daily challenges for you' },
  game_achievement: { icon: Trophy, verb: 'gave you a new badge' },
  game_points: { icon: Trophy, verb: 'added your game points' },
  game_rank: { icon: Trophy, verb: 'moved you up the leaderboard' },
  game_overtaken: { icon: Gamepad2, verb: 'passed you on the leaderboard' },
  streak_reminder: { icon: Flame, verb: '· your streak is waiting for you' },
  streak_at_risk: { icon: Flame, verb: '· a friend streak ends tonight' },
  streak_milestone: { icon: Flame, verb: '· you reached a streak milestone' },
  streak_recovered: { icon: Flame, verb: '· your streak is restored' },
  reward_unlocked: { icon: Trophy, verb: '· you unlocked a new badge' },
  level_up: { icon: Trophy, verb: '· you reached a new level' },
  reward_redeemed: { icon: Trophy, verb: '· you redeemed a reward' },
  reward_expiring: { icon: Flame, verb: '· last day to restore a streak' },
  business_alert: { icon: Zap, verb: '· from a Business workflow' },
  social_published: { icon: SendIcon, verb: '· your post is live everywhere' },
  social_failed: { icon: SendIcon, verb: '· some of your posts didn’t publish' },
  social_action: { icon: SendIcon, verb: '· finish your post in the app' },
  // My Calendar (docs/my-calendy.md): the words are in the preview.
  calendar_reminder: { icon: CalendarHeart, verb: '· reminder from My Calendar' },
  calendar_invite: { icon: CalendarHeart, verb: 'invited you to an event' },
  calendar_update: { icon: CalendarHeart, verb: 'has news about an event' },
  special_day: { icon: CalendarHeart, verb: '· a special day' },
  loop_update: { icon: InfinityIcon, verb: 'updated a Loop component in' },
  loop_assigned: { icon: InfinityIcon, verb: 'assigned you a task in' },
  loop_due: { icon: InfinityIcon, verb: '· something of yours is due in' },
  loop_closed: { icon: InfinityIcon, verb: '· voting closed in' },
  knowledge_shared: { icon: LibraryBig, verb: 'shared with you' },
  knowledge_comment: { icon: LibraryBig, verb: 'commented on' },
  // Sign-in protection (docs/sign-in.md): opens Settings › Sign-in and security.
  security_sign_in: { icon: ShieldAlert, verb: 'signed in on a new device' },
  // Vault (docs/vault.md)
  storage_alert: { icon: HardDrive, verb: '· your storage is filling up' },
  vault_backup: { icon: Archive, verb: '· time to back up your Vault' },
  vault_expiry: { icon: CalendarClock, verb: '· a document is ending' },
};

/** Who did it: the directory, else the name the server sent with a network event. */
export function actorOf(n: Notification, directory: Map<string, DirectoryEntry>) {
  const d = directory.get(n.actorId);
  return {
    name: d?.displayName ?? n.actorName ?? nameOf(n.actorId, directory),
    avatar:
      avatarOf(n.actorId, directory) ?? (n.actorAvatarUrl ? toApiUrl(n.actorAvatarUrl) : null),
  };
}

/** The notification inbox: mentions, replies, tasks, approvals and module alerts, newest first. */
export function NotificationsScreen({
  api,
  conversations,
  me,
  directory,
  onOpen,
  onOpenOther,
}: {
  api: NotificationsApi;
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpen: (n: Notification) => void;
  /** A notification of your other account (one list for both, docs/unified-app.md). */
  onOpenOther?: (n: Notification) => void;
}) {
  const account = useAccountView();
  const other = useAccountEntry(account.dual ? otherSpaceOf(account.space) : null);
  const networkEntry = useAccountEntry(account.dual ? 'network' : null);
  const otherIds = React.useMemo(
    () => new Set((other?.notifications ?? []).map((n) => n.notificationId)),
    [other?.notifications],
  );
  const isOther = (n: Notification) => otherIds.has(n.notificationId);
  const isExternal = (n: Notification) =>
    account.dual &&
    (isOther(n) ? other?.space : account.space) === 'network' &&
    !networkEntry?.colleagues.has(n.actorId);
  const [filter, setFilter] = React.useState<Filter>('all');
  // Delete controls (docs/delete-controls.md): one, selected, or all of this account's.
  const sel = useSelection<string>();
  const [confirm, setConfirm] = React.useState<string[] | 'all' | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const ownCount = api.items?.length ?? 0;
  const doDelete = async () => {
    if (!confirm) return;
    setDeleting(true);
    try {
      await api.remove(confirm);
      sel.stop();
    } finally {
      setDeleting(false);
      setConfirm(null);
    }
  };
  const byId = React.useMemo(
    () =>
      new Map(
        [...conversations, ...(other?.conversations ?? [])].map((c) => [c.conversationId, c]),
      ),
    [conversations, other?.conversations],
  );
  const now = Date.now();
  const items = [...(api.items ?? []), ...(other?.notifications ?? [])]
    .filter((n) =>
      filter === 'all' ? true : filter === 'unread' ? !n.readAt : isActiveNotification(n, now),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const groups: { day: string; items: Notification[] }[] = [];
  for (const n of items) {
    const day = formatDay(n.createdAt);
    const g = groups.at(-1);
    if (g?.day === day) g.items.push(n);
    else groups.push({ day, items: [n] });
  }

  const where = (id: string | null) => {
    if (!id) return '';
    const c = byId.get(id);
    if (!c) return 'a conversation';
    const title = conversationTitle(c, me, directory);
    return c.kind === 'dm' ? 'a direct message' : c.kind === 'group' ? title : `#${title}`;
  };

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
      <header className="sc-screen-header flex min-h-[60px] shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b py-2 border-border px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <span className="relative flex">
            <span aria-hidden className="sc-pulse-ring" />
            <SectionIcon section="notifications" icon={Bell} size={34} />
          </span>
          <h1 className="font-display text-h3 text-text">Notifications</h1>
          <FeatureHelp id="notifications" />
        </div>
        {api.unreadCount > 0 ? (
          <span className="rounded-full bg-accent px-2 text-meta font-semibold text-accent-fg">
            {api.unreadCount} new
          </span>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          <div
            role="tablist"
            aria-label="Filter"
            className="flex rounded-md border border-border bg-surface p-0.5"
          >
            {(['active', 'unread', 'all'] as const).map((f) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                data-testid={`notif-filter-${f}`}
                className={cn(
                  'whitespace-nowrap rounded-sm px-3 py-1 text-meta transition-colors',
                  filter === f ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
                )}
              >
                {FILTER_LABEL[f]}
              </button>
            ))}
          </div>
          <Button
            variant="ghost"
            size="sm"
            disabled={api.unreadCount === 0 || !api.online}
            onClick={() => void api.markRead({ all: true })}
            aria-label="Mark all read"
            data-shortcut="app.markAllRead"
          >
            <CheckCheck />
            <span className="hidden sm:inline">Mark all read</span>
          </Button>
          <Button
            variant={sel.on ? 'secondary' : 'ghost'}
            size="sm"
            disabled={ownCount === 0}
            onClick={() => (sel.on ? sel.stop() : sel.start())}
            aria-label={sel.on ? 'Done selecting' : 'Select notifications'}
            data-testid="notif-select"
          >
            <ListChecks />
            <span className="hidden sm:inline">{sel.on ? 'Done' : 'Select'}</span>
          </Button>
        </div>
      </header>
      {sel.on ? (
        <div
          data-testid="notif-bulk-bar"
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2 sm:px-6"
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              sel.setAll(items.filter((n) => !isOther(n)).map((n) => n.notificationId))
            }
          >
            <CheckSquare /> Select all
          </Button>
          <span className="text-meta text-text-muted">{sel.count} selected</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              variant="danger"
              size="sm"
              disabled={sel.count === 0}
              onClick={() => setConfirm([...sel.ids])}
              data-testid="notif-delete-selected"
            >
              <Trash2 /> Delete {sel.count || ''}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirm('all')}
              data-testid="notif-delete-all"
            >
              Delete all
            </Button>
          </div>
        </div>
      ) : null}
      <DeleteConfirm
        open={!!confirm}
        count={confirm === 'all' ? ownCount : (confirm?.length ?? 0)}
        action="permanent"
        singular="notification"
        confirmLabel={confirm === 'all' ? 'Delete all notifications' : undefined}
        title={confirm === 'all' ? 'Permanently delete all your notifications?' : undefined}
        details={[
          confirm === 'all'
            ? 'Every notification of this account is deleted on all of your devices, including older ones not loaded here.'
            : 'They are deleted on all of your devices.',
          'The messages, tasks and posts they point to are not touched.',
        ]}
        busy={deleting}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void doDelete()}
        testId="notif-delete-confirm"
      />

      {!api.online ? (
        <p className="border-b border-border bg-warning/10 px-4 py-2 text-meta text-warning sm:px-6">
          You’re offline. Showing notifications from your last connection.
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {api.items === null ? (
          <StateView state={api.online ? 'loading' : 'offline'} />
        ) : items.length === 0 ? (
          <StateView
            state="empty"
            title={filter === 'all' ? 'No notifications yet' : 'You’re all caught up'}
            description="When someone @mentions you, replies to you, gives you a task, asks for your approval, or wants to connect, it shows up here."
          />
        ) : (
          <div className="mx-auto max-w-3xl px-2 py-3 sm:px-4">
            {groups.map((g) => (
              <section key={g.day} className="mb-3">
                <h2 className="px-3 pb-1 pt-2 text-overline uppercase text-text-subtle">{g.day}</h2>
                <ul className="flex flex-col gap-0.5">
                  <AnimatePresence initial={false}>
                    {g.items.map((n) => {
                      const who = actorOf(n, isOther(n) ? other!.directory : directory);
                      const self = n.actorId === (isOther(n) ? other!.me : me);
                      const actor = self ? 'You' : who.name;
                      const base = NOTIFICATION_KIND[n.kind] ?? NOTIFICATION_KIND.alert;
                      // Your own birthday and milestones read "You …".
                      const k =
                        self && n.kind === 'birthday_today'
                          ? { ...base, verb: 'have a birthday today 🎂' }
                          : self && n.kind === 'achievement'
                            ? { ...base, verb: 'unlocked an achievement' }
                            : base;
                      const Icon = k.icon;
                      return (
                        <motion.li
                          key={n.notificationId}
                          layout
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: 40, height: 0, transition: { duration: 0.22 } }}
                          className="group/notif relative"
                        >
                          <button
                            onClick={() =>
                              sel.on
                                ? !isOther(n) && sel.toggle(n.notificationId)
                                : isOther(n)
                                  ? onOpenOther?.(n)
                                  : onOpen(n)
                            }
                            aria-pressed={sel.on ? sel.has(n.notificationId) : undefined}
                            className={cn(
                              'group relative flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left transition-colors',
                              n.readAt
                                ? 'hover:bg-surface-raised'
                                : 'bg-accent-soft hover:bg-surface-raised',
                              sel.on && sel.has(n.notificationId) && 'ring-2 ring-accent',
                            )}
                          >
                            {sel.on ? (
                              <span className="mt-2 shrink-0 text-accent" aria-hidden>
                                {isOther(n) ? (
                                  <Square className="size-4 opacity-30" />
                                ) : sel.has(n.notificationId) ? (
                                  <CheckSquare className="size-4" />
                                ) : (
                                  <Square className="size-4 text-text-muted" />
                                )}
                              </span>
                            ) : null}
                            <span className="relative shrink-0">
                              <Avatar name={actor} src={who.avatar} size="md" userId={n.actorId} />
                              <span className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full border-2 border-bg bg-accent text-accent-fg">
                                <Icon className="size-3" />
                              </span>
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-label font-normal text-text-muted">
                                {account.dual && isExternal(n) ? (
                                  <span className="me-1.5 rounded-full bg-[color-mix(in_oklab,#F59E0B_22%,transparent)] px-1.5 align-middle text-[10px] font-semibold text-text">
                                    External
                                  </span>
                                ) : null}
                                <span className="font-semibold text-text">{actor}</span> {k.verb}
                                {n.conversationId ? (
                                  <>
                                    {' '}
                                    <span className="font-semibold text-text">
                                      {where(n.conversationId)}
                                    </span>
                                  </>
                                ) : null}
                              </span>
                              {n.preview ? (
                                <span className="mt-0.5 line-clamp-2 block text-label font-normal text-text">
                                  {n.preview}
                                </span>
                              ) : null}
                            </span>
                            <span className="flex shrink-0 flex-col items-end gap-2">
                              <span className="text-meta text-text-subtle">
                                {relativeShort(n.createdAt)}
                              </span>
                              {n.doneAt ? (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-success/12 px-1.5 text-meta text-success">
                                  <DoneIcon className="size-3" /> {n.doneLabel ?? 'Done'}
                                </span>
                              ) : !n.readAt ? (
                                <span
                                  aria-label="Unread"
                                  className="size-2 rounded-full bg-accent"
                                />
                              ) : null}
                            </span>
                          </button>
                          {!sel.on && !isOther(n) ? (
                            <button
                              type="button"
                              onClick={() => setConfirm([n.notificationId])}
                              aria-label="Delete notification"
                              title="Delete notification"
                              data-testid="notif-delete-one"
                              className={cn(
                                'absolute top-2 hidden size-7 place-items-center rounded-full border border-border bg-surface text-text-muted shadow-sm hover:text-danger group-hover/notif:grid group-focus-within/notif:grid',
                                !n.doneAt && notificationLifecycle(n.kind) === 'action'
                                  ? 'right-11'
                                  : 'right-2',
                              )}
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          ) : null}
                          {!sel.on &&
                          !n.doneAt &&
                          !isOther(n) &&
                          notificationLifecycle(n.kind) === 'action' ? (
                            <button
                              type="button"
                              onClick={() => void api.markDone([n.notificationId])}
                              aria-label="Clear: I’ve dealt with this"
                              title="Clear: I’ve dealt with this"
                              className="absolute right-2 top-2 hidden size-7 place-items-center rounded-full border border-border bg-surface text-text-muted shadow-sm hover:text-text group-hover/notif:grid group-focus-within/notif:grid"
                            >
                              <DismissIcon className="size-3.5" />
                            </button>
                          ) : null}
                        </motion.li>
                      );
                    })}
                  </AnimatePresence>
                </ul>
              </section>
            ))}
            {api.hasMore && filter === 'all' ? (
              <div className="flex justify-center py-3">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={api.loadingMore}
                  disabled={!api.online}
                  onClick={() => void api.loadMore()}
                >
                  Load older
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </main>
  );
}
