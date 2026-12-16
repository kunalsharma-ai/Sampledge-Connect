'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlarmClock,
  AtSign,
  Bell,
  Cake,
  CalendarDays,
  CheckSquare,
  Gamepad2,
  Heart,
  MessageCircle,
  MessageSquare,
  Newspaper,
  Phone,
  PhoneMissed,
  Repeat2,
  UserPlus,
  Users,
  X,
  Radar,
  Send,
} from 'lucide-react';
import {
  notificationCategoryOf,
  ringtoneFor,
  stripFormatting,
  toneFor,
  type Conversation,
  type Message,
  type Notification,
  type NotificationCategory,
  type WebPushPayload,
} from '@sampledge/contracts';
import { Avatar, cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useCallSounds } from '@/lib/call-sounds';
import { useEngine } from '@/lib/engine';
import { useNotificationPrefs } from '@/lib/notification-prefs';
import { firstTime, playTone } from '@/lib/notification-sounds';
import { useMyStatus } from '@/lib/status';
import { onOtherSpaceAlert, spaceLabel } from '@/lib/other-space';
import { avatarOf, nameOf } from './helpers';
import { NOTIFICATION_KIND, actorOf } from './notifications-screen';

/** Where a banner or a system notification leads (same fields as a push's data). */
export type PushTarget = Record<string, unknown>;

const META: Record<NotificationCategory, { icon: typeof Bell; tint: string }> = {
  messages: { icon: MessageCircle, tint: 'from-emerald-500 to-teal-500' },
  groups: { icon: Users, tint: 'from-teal-500 to-cyan-500' },
  mentions: { icon: AtSign, tint: 'from-amber-500 to-orange-500' },
  calls: { icon: Phone, tint: 'from-green-500 to-emerald-600' },
  missed_calls: { icon: PhoneMissed, tint: 'from-rose-500 to-red-500' },
  connections: { icon: UserPlus, tint: 'from-sky-500 to-blue-600' },
  reactions: { icon: Heart, tint: 'from-pink-500 to-rose-500' },
  comments: { icon: MessageSquare, tint: 'from-violet-500 to-purple-500' },
  shares: { icon: Repeat2, tint: 'from-indigo-500 to-blue-500' },
  posts: { icon: Newspaper, tint: 'from-slate-500 to-slate-700' },
  meetings: { icon: CalendarDays, tint: 'from-blue-500 to-indigo-500' },
  work: { icon: CheckSquare, tint: 'from-lime-500 to-green-600' },
  celebrations: { icon: Cake, tint: 'from-yellow-400 to-amber-500' },
  reminders: { icon: AlarmClock, tint: 'from-orange-400 to-amber-500' },
  games: { icon: Gamepad2, tint: 'from-fuchsia-500 to-violet-600' },
  online: { icon: Radar, tint: 'from-emerald-400 to-sky-500' },
  publishing: { icon: Send, tint: 'from-rose-500 to-indigo-500' },
};

interface Banner {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  avatar: string | null;
  target: PushTarget;
  /** From the other account signed in on this browser. */
  otherSpace?: string;
}

const MAX_BANNERS = 3;
const BANNER_MS = 6500;

function messagePreview(m: Message): string {
  const text = stripFormatting(m.content.text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text) return text.length > 140 ? `${text.slice(0, 139)}…` : text;
  const n = m.attachments?.length ?? 0;
  return n ? (n > 1 ? `📎 ${n} attachments` : '📎 Attachment') : 'New message';
}

/**
 * Everything that tells you something happened while you're using SampConnect, and the bridge
 * for when you aren't (docs/notifications.md):
 *  - banners (top right) with each category's tone, for new messages, mentions, calls,
 *    connection requests, likes, comments, reposts, meetings…;
 *  - answers the service worker: a push for this tab in front becomes a banner here; a push
 *    while this tab is in the background plays the tone here and the system notification
 *    stays silent, so the sound is SampConnect's own;
 *  - while the tab is hidden and no push came (push not turned on), shows the system
 *    notification itself.
 * Respects the notification settings: categories, banners, sounds, volume, do not disturb.
 */
export function NotificationCenter({
  me,
  activeConversationId,
  messagesOpen,
  conversations,
  onOpen,
}: {
  me: string;
  activeConversationId: string | null;
  messagesOpen: boolean;
  conversations: Conversation[];
  onOpen: (target: PushTarget) => void;
}) {
  const { engine, directory } = useEngine();
  const { space } = useAuth();
  const { prefs } = useNotificationPrefs();
  const { prefs: callPrefs } = useCallSounds();
  const { dnd } = useMyStatus();
  const [banners, setBanners] = React.useState<Banner[]>([]);

  // Latest values for the long-lived listeners below.
  const live = React.useRef({
    prefs,
    callPrefs,
    dnd,
    space,
    conversations,
    activeConversationId,
    messagesOpen,
    directory,
    onOpen,
  });
  live.current = {
    prefs,
    callPrefs,
    dnd,
    space,
    conversations,
    activeConversationId,
    messagesOpen,
    directory,
    onOpen,
  };

  const dismiss = React.useCallback(
    (id: string) => setBanners((bs) => bs.filter((b) => b.id !== id)),
    [],
  );

  /** The tone for a category (missed calls use the missed-call sound from Call sounds). */
  const toneOf = React.useCallback((category: NotificationCategory, priority: boolean) => {
    const { prefs: p, callPrefs: cp, dnd: quiet } = live.current;
    if (quiet && !priority) return null;
    if (category === 'missed_calls')
      return p.sounds && cp.missed !== 'none' && p.categories.missed_calls.inApp ? cp.missed : null;
    return toneFor(p, category);
  }, []);

  const visible = () =>
    typeof document !== 'undefined' &&
    document.visibilityState === 'visible' &&
    document.hasFocus();

  /**
   * One notification, from whichever source got here first. Shows a banner when the tab is in
   * front, plays the tone, and returns what it did for the service worker.
   */
  const handle = React.useCallback(
    async (
      keys: string[],
      b: Omit<Banner, 'id'>,
      opts: { priority?: boolean; fromPush?: boolean } = {},
    ): Promise<'shown' | 'sound' | 'none'> => {
      const ids = keys.filter(Boolean);
      const id = ids[0] ?? `${b.title}|${b.body}`;
      const { prefs: p } = live.current;
      const cat = p.categories[b.category];
      const front = visible();
      // About the chat you're looking at (your move, a reaction): you can already see it.
      const L0 = live.current;
      if (
        front &&
        L0.messagesOpen &&
        typeof b.target.conversationId === 'string' &&
        b.target.conversationId === L0.activeConversationId &&
        b.target.type !== 'test' &&
        !b.otherSpace
      ) {
        ids.forEach((k) => firstTime(k, 'seen'));
        return 'shown';
      }
      const fresh = ids.every((k) => firstTime(k, 'seen'));
      ids.forEach((k) => firstTime(k, 'seen'));
      if (opts.fromPush) ids.forEach((k) => firstTime(k, 'os'));
      if (front && fresh && cat.inApp && p.popups)
        setBanners((bs) => [{ ...b, id }, ...bs.filter((x) => x.id !== id)].slice(0, MAX_BANNERS));
      const tone = cat.inApp ? toneOf(b.category, !!opts.priority) : null;
      if (front) {
        // In front: the banner (or at least the tone) is the notification. Answer at once.
        if (tone) void playTone(id, tone, p.volume);
        return cat.inApp ? 'shown' : 'none';
      }
      const played = tone ? await playTone(id, tone, p.volume) : false;
      if (!opts.fromPush && fresh && (cat.push || cat.inApp)) {
        // Hidden tab: if no push arrives for it (push not turned on), show it ourselves.
        setTimeout(() => {
          if (!ids.every((k) => firstTime(k, 'os'))) return;
          void showSystemNotification(b, id, played);
        }, 1500);
      }
      return played || !tone ? 'sound' : 'none';
    },
    [toneOf],
  );

  // In-app notifications (mentions, replies, requests, follows, likes, comments, reposts…).
  React.useEffect(
    () =>
      engine.onNotification((e) => {
        if (e.type !== 'new') return;
        const n: Notification = e.notification;
        const category = notificationCategoryOf({ kind: n.kind });
        const actor = actorOf(n, live.current.directory);
        const conv = n.conversationId
          ? live.current.conversations.find((c) => c.conversationId === n.conversationId)
          : null;
        const verb = NOTIFICATION_KIND[n.kind]?.verb ?? 'sent you a notification';
        const where = conv ? ` ${conv.name ?? ''}`.trimEnd() : '';
        void handle(
          [n.notificationId, n.conversationId ? n.messageId : ''],
          {
            category,
            title: actor.name,
            body: n.preview ? `${verb}${where}: ${n.preview}` : `${verb}${where}`,
            avatar: actor.avatar,
            target: {
              type: n.taskId || n.approvalId ? 'work' : n.conversationId ? 'message' : 'network',
              kind: n.kind,
              taskId: n.taskId ?? undefined,
              approvalId: n.approvalId ?? undefined,
              notificationId: n.notificationId,
              conversationId: n.conversationId,
              messageId: n.messageId,
              actorId: n.actorId,
              postId: n.postId ?? undefined,
              statusId: n.statusId ?? undefined,
            },
          },
          { priority: live.current.prefs.priorityUserIds.includes(n.actorId) },
        );
      }),
    [engine, handle],
  );

  // New messages in direct chats and groups that aren't open on screen.
  React.useEffect(
    () =>
      engine.onIncomingMessage((m) => {
        if (m.senderId === me || m.deletedAt) return;
        if (Date.now() - Date.parse(m.createdAt) > 2 * 60_000) return;
        const L = live.current;
        const conv = L.conversations.find((c) => c.conversationId === m.conversationId);
        if (!conv) return;
        const level = conv.myNotifyLevel ?? 'all';
        const kind = conv.kind === 'dm' ? 'dm' : conv.kind === 'group' ? 'group' : null;
        // Channels and mention-only chats: the mention notification covers it.
        if (!kind || level !== 'all') return;
        // Looking at that chat right now: nothing to tell.
        if (visible() && L.messagesOpen && L.activeConversationId === m.conversationId) return;
        const sender = nameOf(m.senderId, L.directory);
        void handle(
          [m.messageId],
          {
            category: kind === 'dm' ? 'messages' : 'groups',
            title: kind === 'dm' ? sender : `${sender} in ${conv.name ?? 'a group'}`,
            body: L.prefs.showPreviews ? messagePreview(m) : 'New message',
            avatar: avatarOf(m.senderId, L.directory),
            target: {
              type: 'message',
              conversationId: m.conversationId,
              messageId: m.messageId,
            },
          },
          { priority: L.prefs.priorityUserIds.includes(m.senderId) },
        );
      }),
    [engine, handle, me],
  );

  // Your other account (Work while you are in Network, and back): its notifications, messages
  // and calls arrive here too, labelled with the account (lib/other-space.tsx).
  React.useEffect(
    () =>
      onOtherSpaceAlert((a) => {
        const L = live.current;
        const otherSpace = spaceLabel(a.target.space === 'network' ? 'network' : 'work');
        if (a.ringing) {
          const id = a.keys[0]!;
          if (!firstTime(id, 'ring')) return;
          if (!L.dnd) {
            const ring = ringtoneFor(L.callPrefs, a.ringing);
            if (ring) void playTone(id, ring, L.callPrefs.volume);
          }
          if (visible())
            setBanners((bs) =>
              [
                {
                  id,
                  category: 'calls' as const,
                  title: a.title,
                  body: `${a.body} · tap to answer`,
                  avatar: a.avatar,
                  target: a.target,
                  otherSpace,
                },
                ...bs.filter((x) => x.id !== id),
              ].slice(0, MAX_BANNERS),
            );
          else
            void handle(a.keys, {
              category: 'calls',
              title: a.title,
              body: a.body,
              avatar: a.avatar,
              target: a.target,
              otherSpace,
            });
          return;
        }
        const verb =
          a.target.type === 'network' || a.target.notificationId
            ? (NOTIFICATION_KIND[String(a.target.kind) as keyof typeof NOTIFICATION_KIND]?.verb ??
              'sent you a notification')
            : null;
        void handle(
          a.keys,
          {
            category: a.category,
            title: a.title,
            body: verb ? (a.body ? `${verb}: ${a.body}` : verb) : a.body,
            avatar: a.avatar,
            target: a.target,
            otherSpace,
          },
          { priority: !!a.actorId && L.prefs.priorityUserIds.includes(a.actorId) },
        );
      }),
    [handle],
  );

  // The service worker asks what to do with a push (public/sw.js).
  React.useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== 'push') return;
      const port = e.ports[0];
      const reply = (handled: 'shown' | 'sound' | 'none') => port?.postMessage({ handled });
      const p = e.data.payload as WebPushPayload;
      const d = (p.data ?? {}) as PushTarget;
      const category =
        (p.category as NotificationCategory | undefined) ??
        notificationCategoryOf({
          kind: typeof d.kind === 'string' ? (d.kind as never) : null,
          type: typeof d.type === 'string' ? d.type : null,
        });
      const L = live.current;
      const sameSpace = !p.space || p.space === L.space;
      if (d.type === 'call') {
        // This account's ringing screen handles its own calls.
        if (sameSpace) return reply(visible() ? 'shown' : 'sound');
        if (!visible()) return reply('none');
        const ring = ringtoneFor(L.callPrefs, {
          media: d.media === 'video' ? 'video' : 'audio',
          group: d.group === '1',
          kind: d.kind === 'business' ? 'business' : 'personal',
        });
        if (ring) void playTone(String(d.callId), ring, L.callPrefs.volume);
        setBanners((bs) =>
          [
            {
              id: String(d.callId),
              category: 'calls' as const,
              title: p.title,
              body: `${p.body} · tap to answer`,
              avatar: null,
              target: { ...d, answer: '1' },
              otherSpace: p.space === 'network' ? 'Personal account' : 'Work account',
            },
            ...bs,
          ].slice(0, MAX_BANNERS),
        );
        return reply('shown');
      }
      void handle(
        [
          typeof d.notificationId === 'string' ? d.notificationId : '',
          typeof d.messageId === 'string' ? d.messageId : '',
          typeof d.callId === 'string' ? d.callId : '',
          p.tag,
        ],
        {
          category,
          title: p.title,
          body: p.body,
          avatar: null,
          target: d,
          ...(sameSpace
            ? {}
            : { otherSpace: p.space === 'network' ? 'Personal account' : 'Work account' }),
        },
        { fromPush: true, priority: !!p.priority },
      ).then(reply, () => reply('none'));
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, [handle]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 top-16 z-[80] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2"
      data-testid="notification-banners"
      data-account-overlay=""
    >
      <AnimatePresence initial={false}>
        {banners.map((b) => (
          <BannerCard
            key={b.id}
            banner={b}
            onClose={() => dismiss(b.id)}
            onOpen={() => {
              dismiss(b.id);
              live.current.onOpen(b.target);
            }}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}

function BannerCard({
  banner,
  onClose,
  onOpen,
}: {
  banner: Banner;
  onClose: () => void;
  onOpen: () => void;
}) {
  const meta = META[banner.category];
  const Icon = meta.icon;
  const [paused, setPaused] = React.useState(false);
  // Closes by itself after a few seconds. The parent hands a new onClose on every render (and it
  // re-renders on every live update), so the timer must not restart with it: that kept pop-ups
  // up until the X was pressed. Hovering pauses the countdown; leaving resumes what was left.
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  const left = React.useRef(banner.category === 'calls' ? 30_000 : BANNER_MS);
  React.useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const t = setTimeout(() => closeRef.current(), left.current);
    return () => {
      clearTimeout(t);
      left.current = Math.max(1500, left.current - (Date.now() - started));
    };
  }, [paused]);
  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 60, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 60, scale: 0.96, transition: { duration: 0.18 } }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="pointer-events-auto relative overflow-hidden rounded-2xl border border-border bg-surface/95 shadow-xl ring-1 ring-black/5 backdrop-blur"
      data-testid="notification-banner"
      data-category={banner.category}
    >
      <span
        aria-hidden
        className={cn('absolute inset-y-0 left-0 w-1 bg-gradient-to-b', meta.tint)}
      />
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-start gap-3 p-3 pl-4 text-left hover:bg-surface-raised/60"
      >
        <span className="relative shrink-0">
          {banner.avatar ? (
            <Avatar src={banner.avatar} name={banner.title} size="md" />
          ) : (
            <span
              className={cn(
                'flex size-10 items-center justify-center rounded-full bg-gradient-to-br text-white',
                meta.tint,
              )}
            >
              <Icon className="size-5" aria-hidden />
            </span>
          )}
          {banner.avatar ? (
            <span
              className={cn(
                'absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full bg-gradient-to-br text-white ring-2 ring-surface',
                meta.tint,
              )}
            >
              <Icon className="size-3" aria-hidden />
            </span>
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-label text-text">{banner.title}</span>
            <span className="shrink-0 text-meta text-text-subtle">now</span>
          </span>
          {banner.otherSpace ? (
            <span className="block text-meta font-medium text-accent">{banner.otherSpace}</span>
          ) : null}
          <span className="line-clamp-2 text-meta text-text-muted">{banner.body}</span>
        </span>
      </button>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onClose}
        className="absolute right-2 top-2 rounded-full p-1 text-text-subtle hover:bg-surface-raised hover:text-text"
      >
        <X className="size-3.5" />
      </button>
    </motion.div>
  );
}

/** The app link for a target (same shape as the server's push links, see push-provider.ts). */
export function targetUrl(t: PushTarget): string {
  const q = new URLSearchParams();
  const str = (k: string) => (typeof t[k] === 'string' && t[k] ? (t[k] as string) : null);
  if (t.space === 'network') q.set('space', 'network');
  if (str('conversationId')) q.set('c', str('conversationId')!);
  if (str('messageId') && t.type === 'message') q.set('m', str('messageId')!);
  if (t.type === 'call' && str('callId')) q.set('call', str('callId')!);
  if (str('postId')) q.set('post', str('postId')!);
  if (str('statusId')) q.set('status', str('statusId')!);
  if (str('meetingId')) q.set('meeting', str('meetingId')!);
  if (str('taskId')) q.set('task', str('taskId')!);
  if (str('approvalId')) q.set('approval', str('approvalId')!);
  if (t.type === 'network' && str('actorId') && !t.postId && !t.statusId)
    q.set('person', str('actorId')!);
  if (t.type === 'call.missed') q.set('open', 'calls');
  if (str('notificationId')) q.set('n', str('notificationId')!);
  if (str('kind')) q.set('k', str('kind')!);
  const s = q.toString();
  return s ? `/app?${s}` : '/app';
}

/** The target an app link points at (the reverse of targetUrl). */
export function targetFromQuery(q: URLSearchParams): PushTarget | null {
  const t: PushTarget = {};
  const map: [string, string][] = [
    ['c', 'conversationId'],
    ['m', 'messageId'],
    ['call', 'callId'],
    ['post', 'postId'],
    ['status', 'statusId'],
    ['meeting', 'meetingId'],
    ['task', 'taskId'],
    ['approval', 'approvalId'],
    ['person', 'actorId'],
    ['n', 'notificationId'],
    ['k', 'kind'],
    ['space', 'space'],
    ['answer', 'answer'],
  ];
  for (const [from, to] of map) {
    const v = q.get(from);
    if (v) t[to] = v;
  }
  if (q.get('open') === 'calls') t.type = 'call.missed';
  else if (t.callId) t.type = 'call';
  else if (t.conversationId) t.type = 'message';
  else if (t.meetingId) t.type = 'meeting';
  else if (t.taskId || t.approvalId) t.type = 'work';
  else if (t.actorId || t.postId || t.statusId) t.type = 'network';
  return Object.keys(t).length ? t : null;
}

/** A system notification from the page itself (tab hidden, no push for it). */
async function showSystemNotification(b: Omit<Banner, 'id'>, tag: string, silent: boolean) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = {
      body: b.body,
      tag,
      icon: '/icon.svg',
      badge: '/icon.svg',
      silent,
      data: { url: targetUrl(b.target), ...b.target, fromPage: true },
    } as NotificationOptions;
    if (reg) await reg.showNotification(b.title, opts);
    else new Notification(b.title, opts).onclick = () => window.focus();
  } catch {
    /* notifications not available */
  }
}
