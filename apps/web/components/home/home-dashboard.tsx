'use client';
import * as React from 'react';
import { AnimatePresence, animate, motion, useReducedMotion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowRight,
  BellRing,
  Cake,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Clock3,
  Gift,
  MessagesSquare,
  PartyPopper,
  Sparkles,
  Target,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import {
  homeItemKey,
  isActiveNotification,
  withHidden,
  type Approval,
  type BirthdayPerson,
  type HomeSummary,
  type Meeting,
  type MyBirthdayToday,
  type Notification,
  type Task,
  type UpcomingBirthdays,
} from '@sampledge/contracts';
import { SECTION_COLORS, type SectionId } from '@sampledge/design-tokens';
import { Avatar, Button, Skeleton, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useEngine } from '@/lib/engine';
import {
  useCelebrations,
  useCelebrationState,
  useMyBirthdayToday,
  wishedOnThisDevice,
} from '@/lib/celebrations';
import type { NotificationsApi } from '@/lib/notifications';
import { useLiveQuery } from 'dexie-react-hooks';
import { CountUp, SectionIcon } from './dashboard';
import type { HomeLook } from './mood-hero';
import type { PeopleListKind } from './social-overview';

/**
 * The Home dashboard (docs/home.md). One layout for the work account and the personal space:
 *
 *   Welcome (greeting, mood, clock) + a few quick actions
 *   Needs you        what is waiting for you, most important first; done items leave on their own
 *   Coming up        meetings, birthdays and deadlines in the next 7 days
 *   Catch up         unread chats and new statuses/posts (never an activity log: Kunal)
 *   Your progress    tasks done this week, open, overdue (work)
 *   Your network     connections/followers in one compact card
 *   Workspace        owner only: members, devices, integrations, security
 *
 * Everything comes from data the app already caches (no dummy data). Motion is short,
 * transform/opacity only, and off with reduced motion.
 */

// ─── Attention ("Needs you") ─────────────────────────────────────────────────────────────

export type AttentionTone = 'urgent' | 'action' | 'celebrate' | 'mention' | 'info';

export interface AttentionAction {
  label: string;
  icon?: LucideIcon;
  run: () => void | Promise<void>;
  /** Shown as a success toast when it worked, and the item leaves the list. */
  done?: string;
}

export interface AttentionItem {
  key: string;
  /** Lower comes first. */
  rank: number;
  tone: AttentionTone;
  section: SectionId;
  icon: LucideIcon;
  person?: { name: string; src?: string | null; userId?: string };
  /** Several people (requests, wishes): a small stack of photos. */
  people?: { name: string; src?: string | null }[];
  title: string;
  detail?: string;
  /** ISO time it happened, for the small "5m" label. */
  at?: string;
  primary?: AttentionAction;
  secondary?: AttentionAction;
  /** Tapping the row (not a button). */
  open?: () => void;
  /** Clear it without acting ("I've dealt with this"). */
  dismiss?: () => void;
}

const TONE: Record<AttentionTone, { rail: string; label: string; chip: string }> = {
  urgent: { rail: 'bg-danger', label: 'Overdue', chip: 'bg-danger/12 text-danger' },
  action: { rail: 'bg-accent', label: 'To do', chip: 'bg-accent-soft text-accent' },
  celebrate: {
    rail: 'bg-[linear-gradient(180deg,#ff4d8d,#7c3aed,#ffb020)]',
    label: 'Celebrate',
    chip: 'bg-[#ff4d8d]/12 text-[#d6336c] dark:text-[#ff8fb5]',
  },
  mention: { rail: 'bg-[#2563EB]', label: 'For you', chip: 'bg-[#2563EB]/12 text-[#2563EB]' },
  info: { rail: 'bg-border-strong', label: 'Update', chip: 'bg-surface-raised text-text-muted' },
};

/** Short "5m", "3h", "2d" label. */
function ago(iso?: string) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86_400)}d`;
}

const photo = (src?: string | null) => (src ? toApiUrl(src) : null);

/** A card with a quiet header: icon tile, title, optional count and one link on the right. */
export function HomeCard({
  section,
  icon,
  title,
  count,
  action,
  children,
  className,
  testId,
  id,
}: {
  section: SectionId;
  icon: LucideIcon;
  title: string;
  count?: number | null;
  action?: { label: string; run: () => void };
  children: React.ReactNode;
  className?: string;
  testId?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      data-testid={testId}
      className={cn(
        'sc-home-card relative flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-4 shadow-sm transition-shadow duration-300 hover:shadow-md sm:p-5',
        className,
      )}
    >
      <header className="mb-3 flex items-center gap-2.5">
        <SectionIcon section={section} icon={icon} size="sm" />
        <h2 className="font-display text-body font-semibold text-text">{title}</h2>
        {count ? (
          <span
            className="grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-meta font-semibold tabular-nums text-white"
            style={{ background: SECTION_COLORS[section].from }}
          >
            {count}
          </span>
        ) : null}
        {action ? (
          <button
            onClick={action.run}
            className="group ms-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-meta font-medium text-text-muted transition-colors hover:bg-surface-raised hover:text-text"
          >
            {action.label}
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </button>
        ) : null}
      </header>
      {children}
    </section>
  );
}

/** "Needs you": the most important things first, at most five until you ask for more. */
export function AttentionCard({
  items,
  loading,
  onCleared,
}: {
  items: AttentionItem[];
  loading?: boolean;
  /** Called with the key after an item was acted on or cleared (to hide it right away). */
  onCleared?: (key: string) => void;
}) {
  const reduce = useReducedMotion();
  const { toast } = useToast();
  const [gone, setGone] = React.useState<Set<string>>(new Set());
  const [expanded, setExpanded] = React.useState(false);
  const shown = items.filter((i) => !gone.has(i.key)).sort((a, b) => a.rank - b.rank);
  const visible = expanded ? shown : shown.slice(0, 5);
  const more = shown.length - visible.length;

  const settle = async (item: AttentionItem, act?: AttentionAction) => {
    setGone((s) => new Set(s).add(item.key));
    onCleared?.(item.key);
    try {
      await (act ? act.run() : item.dismiss?.());
      if (act?.done) toast({ title: act.done, tone: 'success' });
    } catch (e) {
      setGone((s) => {
        const n = new Set(s);
        n.delete(item.key);
        return n;
      });
      toast({ title: (e as Error).message || 'That didn’t work. Try again.', tone: 'danger' });
    }
  };

  return (
    <HomeCard
      section="notifications"
      icon={Target}
      title="Needs you"
      count={shown.length || null}
      testId="home-attention"
      id="home-attention"
    >
      {loading && shown.length === 0 ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <AllCaughtUp />
      ) : (
        <ul className="flex flex-col gap-2" data-testid="home-attention-list">
          <AnimatePresence initial={false} mode="popLayout">
            {visible.map((item) => (
              <motion.li
                key={item.key}
                layout={!reduce}
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={
                  reduce
                    ? { opacity: 0 }
                    : { opacity: 0, x: 48, scale: 0.97, transition: { duration: 0.25 } }
                }
                transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                data-testid="home-attention-item"
                data-key={item.key}
              >
                <AttentionRow item={item} onAct={(a) => void settle(item, a)} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      {more > 0 || (expanded && shown.length > 5) ? (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="mt-2 inline-flex items-center gap-1 self-center rounded-full px-3 py-1 text-meta font-medium text-text-muted transition-colors hover:bg-surface-raised hover:text-text"
          aria-expanded={expanded}
        >
          {expanded ? 'Show less' : `Show ${more} more`}
          <ChevronDown
            className={cn('size-3.5 transition-transform duration-300', expanded && 'rotate-180')}
          />
        </button>
      ) : null}
    </HomeCard>
  );
}

function AttentionRow({
  item,
  onAct,
}: {
  item: AttentionItem;
  onAct: (a?: AttentionAction) => void;
}) {
  const t = TONE[item.tone];
  const Icon = item.icon;
  return (
    <div className="group/att relative flex flex-wrap items-center gap-x-3 gap-y-1.5 overflow-hidden rounded-xl border border-border/70 bg-surface-sunken/40 py-2.5 pe-2.5 ps-4 transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-px hover:bg-surface-raised hover:shadow-sm">
      <span aria-hidden className={cn('absolute inset-y-0 start-0 w-1', t.rail)} />
      <button
        type="button"
        onClick={item.open}
        disabled={!item.open}
        className="flex min-w-0 flex-1 basis-[15rem] items-center gap-3 text-start disabled:cursor-default"
      >
        <span className="relative shrink-0">
          {item.person ? (
            <Avatar
              name={item.person.name}
              src={photo(item.person.src)}
              size="md"
              userId={item.person.userId}
            />
          ) : item.people?.length ? (
            <span className="flex -space-x-3">
              {item.people.slice(0, 3).map((p, i) => (
                <span key={i} className="rounded-full ring-2 ring-surface">
                  <Avatar name={p.name} src={photo(p.src)} size="sm" />
                </span>
              ))}
            </span>
          ) : (
            <SectionIcon section={item.section} icon={Icon} />
          )}
          {item.person || item.people?.length ? (
            <span
              className="absolute -bottom-1 -end-1 grid size-5 place-items-center rounded-full border-2 border-surface text-white"
              style={{ background: SECTION_COLORS[item.section].from }}
              aria-hidden
            >
              <Icon className="size-2.5" />
            </span>
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-label font-semibold text-text">{item.title}</span>
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 text-meta text-text-subtle">
            <span
              className={cn('shrink-0 rounded-full px-1.5 py-px text-[10px] font-semibold', t.chip)}
            >
              {item.tone === 'urgent' ? 'Overdue' : t.label}
            </span>
            {item.detail ? <span className="truncate">{item.detail}</span> : null}
            {item.at ? <span className="shrink-0">· {ago(item.at)}</span> : null}
          </span>
        </span>
      </button>
      <div className="ms-auto flex shrink-0 items-center gap-1.5">
        {item.secondary ? (
          <Button size="sm" variant="ghost" onClick={() => onAct(item.secondary)}>
            {item.secondary.icon ? <item.secondary.icon /> : null}
            {item.secondary.label}
          </Button>
        ) : null}
        {item.primary ? (
          <Button
            size="sm"
            variant={item.tone === 'celebrate' ? 'primary' : 'secondary'}
            onClick={() => (item.primary!.done ? onAct(item.primary) : void item.primary!.run())}
            data-testid="home-attention-primary"
          >
            {item.primary.icon ? <item.primary.icon /> : null}
            {item.primary.label}
          </Button>
        ) : null}
        {item.dismiss ? (
          <button
            type="button"
            onClick={() => onAct()}
            aria-label={`Clear “${item.title}”`}
            title="Clear: I’ve dealt with this"
            data-testid="home-attention-dismiss"
            className="grid size-8 place-items-center rounded-full text-text-subtle opacity-70 transition-[opacity,background-color,color] hover:bg-surface hover:text-text group-hover/att:opacity-100"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function AllCaughtUp() {
  const reduce = useReducedMotion();
  return (
    <div
      className="flex items-center gap-4 rounded-xl bg-success/8 px-4 py-5"
      data-testid="home-caught-up"
    >
      <motion.span
        initial={reduce ? false : { scale: 0.4, rotate: -20, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 16 }}
        className="grid size-12 shrink-0 place-items-center rounded-full bg-success text-white shadow-md"
      >
        <CheckCircle2 className="size-6" />
      </motion.span>
      <div>
        <p className="font-display text-body font-semibold text-text">You’re all caught up</p>
        <p className="text-meta text-text-muted">
          Nothing is waiting for you. New requests, approvals and birthdays appear here.
        </p>
      </div>
    </div>
  );
}

// ─── Builders: turning live data into "Needs you" items ─────────────────────────────────

/** Kinds that show in "Needs you" as themselves (others have their own card or live in the bell). */
const ATTENTION_KINDS = new Set<Notification['kind']>([
  'mention',
  'reply',
  'comment_reply',
  'post_mention',
  'alert',
  'reminder',
  'prospect_reminder',
  'achievement',
  'post_failed',
]);
/** Kinds whose item comes from live data instead (so it disappears when the thing is done). */
const COVERED_KINDS = new Set<Notification['kind']>([
  'task',
  'approval',
  'birthday_today',
  'birthday_tomorrow',
  'birthday_wish',
  'request',
  'follow_request',
]);

const VERB: Partial<Record<Notification['kind'], string>> = {
  mention: 'mentioned you',
  reply: 'replied to you',
  comment_reply: 'replied to your comment',
  post_mention: 'mentioned you in a post',
  alert: 'sent an alert',
  reminder: 'Reminder',
  prospect_reminder: 'Time to invite',
  achievement: 'You unlocked an achievement',
  post_failed: 'A scheduled post failed',
};

/** Unread mentions, replies, reminders... as items. Opening or clearing them makes them done. */
export function notificationItems(
  api: Pick<NotificationsApi, 'items' | 'markDone'> | null,
  opts: {
    me: string;
    nameOf: (n: Notification) => { name: string; src?: string | null };
    where?: (n: Notification) => string | null;
    onOpen: (n: Notification) => void;
  },
): AttentionItem[] {
  const now = Date.now();
  return (api?.items ?? [])
    .filter((n) => ATTENTION_KINDS.has(n.kind) && !COVERED_KINDS.has(n.kind))
    .filter((n) => isActiveNotification(n, now))
    .slice(0, 12)
    .map((n) => {
      const who = opts.nameOf(n);
      const self = n.actorId === opts.me;
      const verb = VERB[n.kind] ?? 'sent you an update';
      const place = opts.where?.(n);
      const personal =
        n.kind === 'mention' ||
        n.kind === 'reply' ||
        n.kind === 'comment_reply' ||
        n.kind === 'post_mention';
      return {
        key: `n:${n.notificationId}`,
        rank: personal ? 50 : n.kind === 'reminder' ? 45 : 70,
        tone: personal ? 'mention' : n.kind === 'reminder' ? 'action' : 'info',
        section: personal ? 'messages' : 'notifications',
        icon: personal ? MessagesSquare : n.kind === 'reminder' ? BellRing : Sparkles,
        person:
          self || n.kind === 'reminder' || n.kind === 'achievement'
            ? undefined
            : { name: who.name, src: who.src, userId: n.actorId },
        title:
          self ||
          n.kind === 'reminder' ||
          n.kind === 'achievement' ||
          n.kind === 'post_failed' ||
          n.kind === 'prospect_reminder'
            ? n.preview || verb
            : `${who.name} ${verb}${place ? ` in ${place}` : ''}`,
        detail: self || n.kind === 'reminder' ? undefined : n.preview || undefined,
        at: n.createdAt,
        open: () => opts.onOpen(n),
        dismiss: () => api?.markDone([n.notificationId]),
      } satisfies AttentionItem;
    });
}

/** Approvals waiting on your decision, with Approve / Reject right on Home. */
export function approvalItems(
  approvals: Approval[] | null,
  opts: {
    me: string;
    nameOf: (id: string) => string;
    avatarOf: (id: string) => string | null | undefined;
    decide: (a: Approval, d: 'approve' | 'reject') => Promise<void>;
    open: (a: Approval) => void;
  },
): AttentionItem[] {
  return (approvals ?? [])
    .filter((a) => a.status === 'pending' && !a.decisions.some((d) => d.userId === opts.me))
    .map((a) => ({
      key: `approval:${a.approvalId}`,
      rank: 10,
      tone: 'action',
      section: 'approvals',
      icon: Check,
      person: {
        name: opts.nameOf(a.requesterId),
        src: opts.avatarOf(a.requesterId),
        userId: a.requesterId,
      },
      title: a.title,
      detail: `${opts.nameOf(a.requesterId)} asks for your approval${
        a.amount
          ? ` · ${new Intl.NumberFormat(undefined, { style: 'currency', currency: a.amount.currency }).format(a.amount.amountMinor / 100)}`
          : ''
      }`,
      at: a.createdAt,
      primary: {
        label: 'Approve',
        icon: Check,
        run: () => opts.decide(a, 'approve'),
        done: `Approved “${a.title}”`,
      },
      secondary: {
        label: 'Reject',
        run: () => opts.decide(a, 'reject'),
        done: `Rejected “${a.title}”`,
      },
      open: () => opts.open(a),
    }));
}

const endOfToday = () => {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.getTime();
};

/** Your open tasks that are overdue or due today, each with a one-tap Done. */
export function taskItems(
  tasks: Task[] | null,
  opts: {
    complete: (t: Task) => Promise<void>;
    open: (t: Task) => void;
    where?: (t: Task) => string | null;
  },
): AttentionItem[] {
  const now = Date.now();
  const eod = endOfToday();
  return (tasks ?? [])
    .filter(
      (t) =>
        (t.status === 'open' || t.status === 'in_progress' || t.status === 'blocked') &&
        t.dueAt &&
        Date.parse(t.dueAt) <= eod,
    )
    .map((t) => {
      const overdue = Date.parse(t.dueAt!) < now;
      const place = opts.where?.(t);
      return {
        key: `task:${t.taskId}`,
        rank: overdue ? 20 : 60,
        tone: overdue ? 'urgent' : 'action',
        section: 'tasks',
        icon: overdue ? CircleAlert : Clock3,
        title: t.title,
        detail: `${overdue ? overdueText(t.dueAt!) : 'Due today'}${place ? ` · ${place}` : ''}`,
        primary: {
          label: 'Done',
          icon: Check,
          run: () => opts.complete(t),
          done: `Nice! “${t.title}” is done 🎉`,
        },
        open: () => opts.open(t),
      } satisfies AttentionItem;
    });
}

function overdueText(iso: string) {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return days <= 0 ? 'Due earlier today' : days === 1 ? '1 day overdue' : `${days} days overdue`;
}

/** Pending connection and follow requests as one item. */
export function requestItems(
  summary: HomeSummary | null | undefined,
  onReview: (k: PeopleListKind) => void,
): AttentionItem[] {
  const r = summary?.updates?.requests;
  if (!r || r.count === 0) return [];
  const first = r.people[0];
  return [
    {
      key: `requests:${r.count}:${first?.userId ?? ''}`,
      rank: 40,
      tone: 'action',
      section: 'network',
      icon: UserPlus,
      people: r.people.map((p) => ({ name: p.displayName, src: p.avatarUrl })),
      title:
        r.count === 1 && first
          ? `${first.displayName} wants to connect`
          : `${r.count} people want to connect with you`,
      detail: 'Connection and follow requests',
      at: first?.at,
      primary: { label: 'Review', run: () => onReview('requests') },
      open: () => onReview('requests'),
    },
  ];
}

/** Hidden Home items (synced in your dashboard settings). */
export function useHiddenHomeItems(look: HomeLook) {
  const hidden = React.useMemo(() => new Set(look.prefs.hidden ?? []), [look.prefs.hidden]);
  const hide = React.useCallback(
    (key: string) => look.setPrefs({ hidden: withHidden(look.prefs.hidden, key) }),
    [look],
  );
  return { hidden, hide };
}

/**
 * Birthdays today that you haven't wished yet, and your own birthday. Wishing someone (here,
 * on their page, or on another device) or clearing it removes it; the matching notification
 * becomes done on the server too.
 */
export function useBirthdayItems(opts: {
  me: string;
  look: HomeLook;
  notifications: Pick<NotificationsApi, 'items' | 'markDone'> | null;
  onOpenBirthday?: (userId: string) => void;
}): { items: AttentionItem[]; soon: BirthdayPerson[]; loading: boolean } {
  const { policy } = useCelebrationState();
  const { data, loading } = useCelebrations<UpcomingBirthdays>('/v1/celebrations/birthdays', [
    'birthdays',
    'wishes',
    'prefs',
  ]);
  const mine = useMyBirthdayToday();
  const { db } = useEngine();
  // Wishes written on this device that haven't reached the server yet count as sent.
  const pending =
    useLiveQuery(
      () =>
        db.actions
          .filter((a) => a.key.startsWith('celebr|wish|'))
          .toArray()
          .then((rows) => rows.map((r) => r.key.split('|')[2] ?? '')),
      [db],
    ) ?? [];
  const { hidden, hide } = useHiddenHomeItems(opts.look);
  const year = new Date().getFullYear();
  const open = opts.onOpenBirthday;
  const notes = opts.notifications;

  const items: AttentionItem[] = [];
  if (!policy.birthdaysEnabled) return { items, soon: [], loading: false };

  const me = mine.data as MyBirthdayToday | undefined;
  if (me?.celebrating && me.celebration && !hidden.has(homeItemKey('my-birthday', opts.me, year))) {
    const n = me.celebration.wishCount;
    items.push({
      key: homeItemKey('my-birthday', opts.me, year),
      rank: 5,
      tone: 'celebrate',
      section: 'home',
      icon: PartyPopper,
      title: 'Happy birthday! 🎉',
      detail: n ? `${n} wish${n === 1 ? '' : 'es'} on your wall` : 'Your celebration is live',
      primary: open ? { label: 'Open', icon: Gift, run: () => open(opts.me) } : undefined,
      open: open ? () => open(opts.me) : undefined,
      dismiss: () => hide(homeItemKey('my-birthday', opts.me, year)),
    });
  }

  for (const p of data?.today ?? []) {
    if (
      p.userId === opts.me ||
      p.wishedByMe ||
      pending.includes(p.userId) ||
      wishedOnThisDevice(p.userId)
    )
      continue;
    const key = homeItemKey('birthday', p.userId, year);
    if (hidden.has(key)) continue;
    const related = (notes?.items ?? [])
      .filter(
        (x) =>
          (x.kind === 'birthday_today' || x.kind === 'birthday_tomorrow') &&
          x.actorId === p.userId &&
          !x.doneAt,
      )
      .map((x) => x.notificationId);
    items.push({
      key,
      rank: 30,
      tone: 'celebrate',
      section: 'home',
      icon: Cake,
      person: { name: p.displayName, src: p.avatarUrl, userId: p.userId },
      title: `It’s ${p.displayName}’s birthday today`,
      detail: p.celebrating ? 'Send a wish, a card or a video' : 'Their day starts soon',
      primary: open ? { label: 'Wish', icon: PartyPopper, run: () => open(p.userId) } : undefined,
      open: open ? () => open(p.userId) : undefined,
      dismiss: () => {
        hide(key);
        if (related.length) void notes?.markDone(related);
      },
    });
  }
  const soon = [...(data?.tomorrow ?? []), ...(data?.soon ?? [])].filter(
    (p) => p.userId !== opts.me && p.daysUntil <= 7,
  );
  return { items, soon, loading: loading && !data };
}

// ─── Coming up ──────────────────────────────────────────────────────────────────────────

export interface UpcomingEntry {
  key: string;
  at: Date;
  kind: 'meeting' | 'birthday' | 'deadline';
  title: string;
  detail?: string;
  /** A meeting starting within 10 minutes or running now. */
  live?: boolean;
  run: () => void;
  person?: { name: string; src?: string | null };
}

const KIND_LOOK: Record<UpcomingEntry['kind'], { section: SectionId; icon: LucideIcon }> = {
  meeting: { section: 'meetings', icon: Video },
  birthday: { section: 'home', icon: Cake },
  deadline: { section: 'tasks', icon: Clock3 },
};

export function upcomingFrom(opts: {
  meetings?: Meeting[] | null;
  birthdays?: BirthdayPerson[];
  tasks?: Task[] | null;
  formatTime: (iso: string) => string;
  onOpenMeeting?: (m: Meeting) => void;
  onOpenBirthday?: (userId: string) => void;
  onOpenTask?: (t: Task) => void;
}): UpcomingEntry[] {
  const now = Date.now();
  const week = now + 7 * 86_400_000;
  const eod = endOfToday();
  const out: UpcomingEntry[] = [];
  for (const m of opts.meetings ?? []) {
    if (m.status !== 'scheduled' || Date.parse(m.endsAt) < now) continue;
    const start = Date.parse(m.startsAt);
    if (start > week) continue;
    out.push({
      key: `m:${m.meetingId}:${m.startsAt}`,
      at: new Date(start),
      kind: 'meeting',
      title: m.title,
      detail: `${opts.formatTime(m.startsAt)} – ${opts.formatTime(m.endsAt)} · ${m.attendees.length} ${m.attendees.length === 1 ? 'person' : 'people'}`,
      live: start - now < 10 * 60_000,
      run: () => opts.onOpenMeeting?.(m),
    });
  }
  for (const p of opts.birthdays ?? []) {
    const d = new Date();
    d.setHours(9, 0, 0, 0);
    d.setDate(d.getDate() + p.daysUntil);
    out.push({
      key: `b:${p.userId}`,
      at: d,
      kind: 'birthday',
      title: `${p.displayName}’s birthday`,
      detail: p.daysUntil === 1 ? 'Tomorrow · set a reminder or plan a wish' : 'Plan a wish',
      run: () => opts.onOpenBirthday?.(p.userId),
      person: { name: p.displayName, src: p.avatarUrl },
    });
  }
  for (const t of opts.tasks ?? []) {
    if (!t.dueAt || t.status === 'done' || t.status === 'cancelled') continue;
    const due = Date.parse(t.dueAt);
    if (due <= eod || due > week) continue;
    out.push({
      key: `t:${t.taskId}`,
      at: new Date(due),
      kind: 'deadline',
      title: t.title,
      detail: `Task due ${opts.formatTime(t.dueAt)}`,
      run: () => opts.onOpenTask?.(t),
    });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

function dayLabel(d: Date) {
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
}

export function UpcomingCard({
  entries,
  loading,
  onOpenCalendar,
  emptyText = 'Nothing in the next 7 days. Enjoy the calm.',
}: {
  entries: UpcomingEntry[];
  loading?: boolean;
  onOpenCalendar?: () => void;
  emptyText?: string;
}) {
  const [all, setAll] = React.useState(false);
  const shown = all ? entries : entries.slice(0, 5);
  const groups: { label: string; items: UpcomingEntry[] }[] = [];
  for (const e of shown) {
    const label = dayLabel(e.at);
    const g = groups.at(-1);
    if (g?.label === label) g.items.push(e);
    else groups.push({ label, items: [e] });
  }
  return (
    <HomeCard
      section="meetings"
      icon={CalendarClock}
      title="Coming up"
      action={onOpenCalendar ? { label: 'Calendar', run: onOpenCalendar } : undefined}
      testId="home-upcoming"
    >
      {loading && entries.length === 0 ? (
        <div className="flex flex-col gap-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-11 w-full rounded-xl" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <p className="flex items-center gap-2 rounded-xl bg-surface-sunken/50 px-3 py-4 text-meta text-text-muted">
          <Sparkles className="size-4 shrink-0 text-accent" /> {emptyText}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map((g) => (
            <div key={g.label}>
              <p className="mb-1 px-1 text-overline uppercase tracking-wide text-text-subtle">
                {g.label}
              </p>
              <ol className="relative flex flex-col border-s border-border/80 ps-3">
                {g.items.map((e) => {
                  const k = KIND_LOOK[e.kind];
                  return (
                    <li key={e.key} className="relative">
                      <span
                        aria-hidden
                        className="absolute -start-[17px] top-1/2 size-2 -translate-y-1/2 rounded-full ring-4 ring-surface"
                        style={{ background: SECTION_COLORS[k.section].from }}
                      />
                      <button
                        onClick={e.run}
                        className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start transition-colors hover:bg-surface-raised"
                      >
                        <span className="w-12 shrink-0 text-meta font-semibold tabular-nums text-text-muted">
                          {e.kind === 'birthday'
                            ? '🎂'
                            : e.at.toLocaleTimeString(undefined, {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-label text-text">{e.title}</span>
                          {e.detail ? (
                            <span className="block truncate text-meta text-text-subtle">
                              {e.detail}
                            </span>
                          ) : null}
                        </span>
                        {e.live ? (
                          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-success px-2.5 py-1 text-meta font-semibold text-white shadow-sm">
                            <span className="relative flex size-2">
                              <span className="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-70 motion-reduce:hidden" />
                              <span className="relative inline-flex size-2 rounded-full bg-white" />
                            </span>
                            Join
                          </span>
                        ) : (
                          <k.icon className="size-4 shrink-0 text-text-subtle" aria-hidden />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
          {entries.length > 5 ? (
            <button
              onClick={() => setAll((a) => !a)}
              className="inline-flex items-center gap-1 self-center rounded-full px-3 py-1 text-meta font-medium text-text-muted hover:bg-surface-raised hover:text-text"
              aria-expanded={all}
            >
              {all ? 'Show less' : `Show ${entries.length - 5} more`}
              <ChevronDown className={cn('size-3.5 transition-transform', all && 'rotate-180')} />
            </button>
          ) : null}
        </div>
      )}
    </HomeCard>
  );
}

// ─── Catch up ───────────────────────────────────────────────────────────────────────────

export interface ChatEntry {
  id: string;
  title: string;
  subtitle: string;
  at?: string | null;
  unread: number;
  avatar: React.ReactNode;
  run: () => void;
}

export function CatchUpCard({
  chats,
  extras,
  onOpenMessages,
}: {
  chats: ChatEntry[];
  /** New statuses, new posts... one line each. */
  extras?: {
    key: string;
    icon: React.ReactNode;
    title: string;
    detail?: string;
    run: () => void;
  }[];
  onOpenMessages?: () => void;
}) {
  const rows = extras ?? [];
  return (
    <HomeCard
      section="messages"
      icon={MessagesSquare}
      title="Catch up"
      count={chats.reduce((n, c) => n + c.unread, 0) || null}
      action={onOpenMessages ? { label: 'Messages', run: onOpenMessages } : undefined}
      testId="home-catchup"
    >
      {chats.length === 0 && rows.length === 0 ? (
        <p className="flex items-center gap-2 rounded-xl bg-surface-sunken/50 px-3 py-4 text-meta text-text-muted">
          <CheckCircle2 className="size-4 shrink-0 text-success" /> No unread chats. You’re up to
          date.
        </p>
      ) : (
        <ul className="flex flex-col" data-testid="home-unread">
          {rows.map((r) => (
            <li key={r.key}>
              <button
                onClick={r.run}
                className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start transition-colors hover:bg-surface-raised"
              >
                {r.icon}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-medium text-text">{r.title}</span>
                  {r.detail ? (
                    <span className="block truncate text-meta text-text-subtle">{r.detail}</span>
                  ) : null}
                </span>
                <ArrowRight className="size-4 text-text-subtle" />
              </button>
            </li>
          ))}
          {chats.slice(0, 5).map((c) => (
            <li key={c.id}>
              <button
                onClick={c.run}
                className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start transition-colors hover:bg-surface-raised"
              >
                {c.avatar}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-medium text-text">{c.title}</span>
                  <span className="block truncate text-meta text-text-subtle">{c.subtitle}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-[11px] text-text-subtle">{ago(c.at ?? undefined)}</span>
                  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-semibold tabular-nums text-accent-fg">
                    {c.unread}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {chats.length > 5 && onOpenMessages ? (
            <li>
              <button
                onClick={onOpenMessages}
                className="w-full rounded-xl px-2 py-2 text-center text-meta font-medium text-text-muted hover:bg-surface-raised hover:text-text"
              >
                {chats.length - 5} more unread chat{chats.length - 5 === 1 ? '' : 's'}
              </button>
            </li>
          ) : null}
        </ul>
      )}
    </HomeCard>
  );
}

// ─── Progress ───────────────────────────────────────────────────────────────────────────

/** A ring that fills to `value` (0..1) once, smoothly. */
function ProgressRing({ value, size = 84 }: { value: number; size?: number }) {
  const reduce = useReducedMotion();
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  const [shown, setShown] = React.useState(reduce ? value : 0);
  React.useEffect(() => {
    if (reduce) return setShown(value);
    const ctl = animate(0, value, { duration: 1, ease: [0.16, 1, 0.3, 1], onUpdate: setShown });
    return () => ctl.stop();
  }, [value, reduce]);
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="-rotate-90"
      aria-hidden
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth="8"
        className="stroke-surface-sunken"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth="8"
        strokeLinecap="round"
        stroke="url(#sc-progress)"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - shown)}
      />
      <defs>
        <linearGradient id="sc-progress" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={SECTION_COLORS.tasks.from} />
          <stop offset="100%" stopColor={SECTION_COLORS.tasks.to} />
        </linearGradient>
      </defs>
    </svg>
  );
}

export interface ProgressData {
  doneThisWeek: number;
  open: number;
  overdue: number;
  approvals: number;
  meetingsToday: number;
}

export function ProgressCard({
  data,
  onOpenTasks,
}: {
  data: ProgressData | null;
  onOpenTasks?: () => void;
}) {
  if (!data)
    return (
      <HomeCard section="tasks" icon={Target} title="Your progress">
        <Skeleton className="h-24 w-full rounded-xl" />
      </HomeCard>
    );
  const total = data.doneThisWeek + data.open;
  const pct = total ? data.doneThisWeek / total : 0;
  const line =
    total === 0
      ? 'No tasks yet this week. A clean slate.'
      : data.open === 0
        ? 'Everything done. Brilliant work! 🎉'
        : pct >= 0.5
          ? 'More than halfway there. Keep going! 💪'
          : data.overdue
            ? `Start with the ${data.overdue} overdue ${data.overdue === 1 ? 'task' : 'tasks'}.`
            : 'One task at a time. You’ve got this.';
  const stats: { label: string; value: number; tone?: string }[] = [
    { label: 'Open', value: data.open },
    { label: 'Overdue', value: data.overdue, tone: data.overdue ? 'text-danger' : undefined },
    { label: 'Approvals', value: data.approvals },
    { label: 'Meetings', value: data.meetingsToday },
  ];
  return (
    <HomeCard
      section="tasks"
      icon={Target}
      title="Your progress"
      action={onOpenTasks ? { label: 'Tasks', run: onOpenTasks } : undefined}
      testId="home-progress"
    >
      <div className="flex items-center gap-4">
        <div className="relative grid shrink-0 place-items-center">
          <ProgressRing value={pct} />
          <span className="absolute text-center">
            <span className="block font-display text-h3 font-semibold leading-none text-text">
              <CountUp value={Math.round(pct * 100)} />%
            </span>
            <span className="text-[10px] text-text-subtle">this week</span>
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-label text-text">
            <span className="font-semibold">{data.doneThisWeek}</span> done this week
          </p>
          <p className="mt-0.5 text-meta text-text-muted">{line}</p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-4 gap-1 border-t border-border pt-3 text-center">
        {stats.map((s) => (
          <div key={s.label} className="min-w-0">
            <dt className="truncate text-[10px] uppercase tracking-wide text-text-subtle">
              {s.label}
            </dt>
            <dd className={cn('font-display text-h3 font-semibold text-text', s.tone)}>
              <CountUp value={s.value} />
            </dd>
          </div>
        ))}
      </dl>
    </HomeCard>
  );
}

// ─── Network ────────────────────────────────────────────────────────────────────────────

export function NetworkCard({
  summary,
  onOpenList,
  onOpenInsights,
}: {
  summary: HomeSummary | null | undefined;
  onOpenList: (k: PeopleListKind) => void;
  onOpenInsights?: () => void;
}) {
  if (!summary?.linked || !summary.counts) return null;
  const c = summary.counts;
  const tiles: { k: PeopleListKind; label: string; value: number }[] = [
    { k: 'connections', label: 'Connections', value: c.connections },
    { k: 'followers', label: 'Followers', value: c.followers },
    { k: 'following', label: 'Following', value: c.following },
  ];
  const newFollowers = summary.updates?.newFollowers.count ?? 0;
  return (
    <HomeCard
      section="network"
      icon={UserPlus}
      title="Your network"
      action={onOpenInsights ? { label: 'Insights', run: onOpenInsights } : undefined}
      testId="home-network"
    >
      <div className="grid grid-cols-3 gap-2">
        {tiles.map((t) => (
          <button
            key={t.k}
            onClick={() => onOpenList(t.k)}
            className="rounded-xl bg-surface-sunken/50 px-2 py-2.5 text-center transition-[transform,background-color] hover:-translate-y-0.5 hover:bg-surface-raised"
          >
            <span className="block font-display text-h3 font-semibold text-text">
              <CountUp value={t.value} />
            </span>
            <span className="block truncate text-[11px] text-text-subtle">{t.label}</span>
          </button>
        ))}
      </div>
      {newFollowers ? (
        <p className="mt-3 flex items-center gap-1.5 text-meta text-text-muted">
          <Sparkles className="size-3.5 text-accent" />
          {newFollowers} new follower{newFollowers === 1 ? '' : 's'} this week
        </p>
      ) : null}
    </HomeCard>
  );
}

// ─── Quick actions ──────────────────────────────────────────────────────────────────────

export interface QuickAction {
  id: string;
  label: string;
  icon: LucideIcon;
  section: SectionId;
  run: () => void;
  disabled?: boolean;
  badge?: number;
}

/** At most six shortcuts, each in its section's colour. A row that scrolls on phones. */
export function QuickActions({ actions }: { actions: QuickAction[] }) {
  return (
    <nav
      aria-label="Quick actions"
      className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:grid sm:grid-cols-3 sm:overflow-visible lg:grid-cols-6"
      data-testid="home-quick-actions"
    >
      {actions.slice(0, 6).map((a) => (
        <button
          key={a.id}
          onClick={a.run}
          disabled={a.disabled}
          className="group relative flex min-w-[112px] shrink-0 items-center gap-2.5 rounded-xl border border-border bg-surface px-3 py-2.5 text-start shadow-sm transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md active:translate-y-0 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 sm:min-w-0"
        >
          <SectionIcon section={a.section} icon={a.icon} size="sm" />
          <span className="truncate text-label font-medium text-text">{a.label}</span>
          {a.badge ? (
            <span className="absolute -end-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white shadow">
              {a.badge > 99 ? '99+' : a.badge}
            </span>
          ) : null}
        </button>
      ))}
    </nav>
  );
}

// ─── Layout ─────────────────────────────────────────────────────────────────────────────

const enter = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0 },
};

/** Fades and lifts each block in, one after another, once. */
export function HomeGrid({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : 'hidden'}
      animate="show"
      transition={{ staggerChildren: 0.06, delayChildren: 0.04 }}
    >
      {children}
    </motion.div>
  );
}

export function HomeBlock({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      className={cn('min-w-0', className)}
      variants={enter}
      transition={{ type: 'spring', stiffness: 240, damping: 26 }}
    >
      {children}
    </motion.div>
  );
}

/** Scrolls smoothly to "Needs you" (the hero's summary chip). */
export function scrollToAttention() {
  document.getElementById('home-attention')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
