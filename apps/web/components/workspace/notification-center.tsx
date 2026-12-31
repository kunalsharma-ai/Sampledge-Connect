'use client';
import { vibrate } from '@/lib/vibrate';
import * as React from 'react';
import { AnimatePresence } from 'motion/react';
import { BellOff, Check, ExternalLink, X } from 'lucide-react';
import {
  activeMute,
  notificationCategoryOf,
  notificationLevelOf,
  planInAppNotification,
  ringtoneFor,
  stripFormatting,
  type Conversation,
  type Message,
  type Notification,
  type NotificationCategory,
  type NotificationPrefs,
  WORK_CARD_LOOK,
  workKindOf,
  type WebPushPayload,
  type WorkCardMetadata,
} from '@sampledge/contracts';
import { toApiUrl } from '@/lib/config';
import {
  NotificationPopup,
  lookScale,
  popupContainerClass,
  type PopupData,
} from '../notifications/popup';
import { LiveAlert, liveAlertOf, type LiveAlertData } from '../notifications/live-alert';
import { cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { usePanelNews } from '@/lib/panel-news';
import { useConnect } from '@/lib/connect';
import { takeSoftSound } from '@/lib/soft-sounds';
import { PANEL_NEWS_TONE, usePanelPopup } from '../connect/panel-news';
import { useMyBlockedIds } from '@/lib/my-safety';
import { useCallSounds } from '@/lib/call-sounds';
import { useEngine, useEngineChange } from '@/lib/engine';
import { useNotificationPrefs } from '@/lib/notification-prefs';
import { desktopApp } from '@/lib/desktop';
import { firstTime, playTone } from '@/lib/notification-sounds';
import { withApp } from '@/lib/app-chats';
import { otherAppOf, viaApp } from '@/lib/company-apps';
import { embedAllows, embedHidden, embedNotify, embedded, onEmbedOpen } from '@/lib/embed';
import { useMyStatus } from '@/lib/status';
import { onOtherSpaceAlert, spaceLabel } from '@/lib/other-space';
import { avatarOf, nameOf } from './helpers';
import { NOTIFICATION_KIND, actorOf, iconOf, verbOf } from './notification-words';
import { useCalls } from '@/lib/calls';

/** Where a banner or a system notification leads (same fields as a push's data). */
import { notificationTargetOf, targetUrl, type PushTarget } from '@/lib/notification-links';
import { useNetworkOptional } from '@/lib/network';
import { useAnswerRequest } from '../network/connect';
import { useOnScreenEvent } from '@/lib/account-events';
export type { PushTarget } from '@/lib/notification-links';
export { targetFromQuery } from '@/lib/notification-links';

interface Banner extends PopupData {
  target: PushTarget;
  /** Same chat / person / kind (grouping). */
  groupKey?: string;
  /** Close after this long; null = stays until closed. */
  durationMs?: number | null;
  /** A connection request: answered in the pop-up itself. */
  request?: { requestId: string; name: string };
  /** Somebody is live: shown as its own card, with Join. */
  live?: LiveAlertData;
}

/** Tasks, requests, projects, notes…: their section's own icon and colours. */
const tintOf = (n: Notification): Pick<PopupData, 'tint'> => {
  const work = workKindOf(n);
  return work ? { tint: { ...WORK_CARD_LOOK[work], icon: iconOf(n) } } : {};
};

interface HandleOptions {
  priority?: boolean;
  fromPush?: boolean;
  actorId?: string | null;
  mediaLabel?: string | null;
}
const CHAT_SOUND_GAP_MS = 60_000;
const GAME_CARD = /^(match|challenge|party):/;
const SUPPORT_CHAT = '[data-testid=support-look]';
/** A match with others runs on this screen (games/play.tsx), or an opponent waits for the answer (match/finder.tsx). */
const inMatch = () =>
  document.body.dataset.liveMatch === 'on' || document.body.dataset.matchOffer === 'on';

/** Fired by the Notification studio's "Show a test pop-up" (detail: { category }). */
export const TEST_POPUP_EVENT = 'sc-notification-test';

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
  const { prefs, save } = useNotificationPrefs();
  const saveRef = React.useRef(save);
  saveRef.current = save;
  const { prefs: callPrefs } = useCallSounds();
  const { dnd } = useMyStatus();
  const missedCallId = useCalls().missed?.call.callId ?? null;
  const [banners, setBanners] = React.useState<Banner[]>([]);
  const connect = useConnect();
  const softPerDay = React.useRef(20);
  softPerDay.current = connect?.surveyNews?.allPerDay ?? 20;

  const blocked = useMyBlockedIds();
  const net = useNetworkOptional();
  const answerRequest = useAnswerRequest();

  // Answered in the list or on another device, or taken back: its pop-up has nothing left to ask.
  const asking = banners.some((b) => b.request);
  React.useEffect(() => {
    if (!asking || !net) return;
    const path = '/v1/network/requests';
    return net.subscribe(['requests', 'connections', 'blocks'], () => {
      void (async () => {
        await net.refresh(path);
        const row = await net.db.cache.get(path);
        const list = (row?.value as { incoming?: { requestId: string }[] } | undefined)?.incoming;
        if (!list) return;
        const open = new Set(list.map((r) => r.requestId));
        setBanners((bs) => bs.filter((b) => !b.request || open.has(b.request.requestId)));
      })();
    });
  }, [asking, net]);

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
    missedCallId,
    blocked,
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
    missedCallId,
    blocked,
  };

  const dismiss = React.useCallback(
    (id: string) => setBanners((bs) => bs.filter((b) => b.id !== id)),
    [],
  );

  // The Requests page opened: what the pop-up asked is on it.
  useOnScreenEvent('samp:requests-open', () => setBanners((bs) => bs.filter((b) => !b.request)));

  /** Missed calls use the missed-call sound from Call sounds. */
  const missedTone = React.useCallback((priority: boolean) => {
    const { prefs: p, callPrefs: cp, dnd: quiet } = live.current;
    if (quiet && !priority) return null;
    return p.sounds && cp.missed !== 'none' && p.categories.missed_calls.inApp ? cp.missed : null;
  }, []);

  /** Last pop-up per group key (Notification studio → Timing → Frequency). */
  const lastShown = React.useRef(new Map<string, number>());

  /** What came during a match, shown together after it. */
  const held = React.useRef(
    new Map<string, { keys: string[]; b: Omit<Banner, 'id'>; opts: HandleOptions }>(),
  );
  /** When a chat rang last: on the Connect side once a minute, however many messages come. */
  const rang = React.useRef(new Map<string, number>());
  const hush = (b: Omit<Banner, 'id'>, chat: string) => {
    if (live.current.space !== 'network' || !['messages', 'groups'].includes(b.category))
      return false;
    const now = Date.now();
    if (now - (rang.current.get(chat) ?? 0) < CHAT_SOUND_GAP_MS) return true;
    rang.current.set(chat, now);
    return false;
  };

  /** Adds a pop-up the way the person stacks and groups them. */
  const pushBanner = React.useCallback((b: Banner) => {
    const look = live.current.prefs.look;
    setBanners((bs) => {
      let rest = bs.filter((x) => x.id !== b.id);
      let next = b;
      if (look.grouping !== 'off' && b.groupKey) {
        const same = rest.find((x) => x.groupKey === b.groupKey);
        if (same) {
          rest = rest.filter((x) => x.groupKey !== b.groupKey);
          next = { ...b, count: (same.count ?? 1) + 1 };
        }
      }
      const max = look.stacking === 'replace' ? 1 : look.maxVisible;
      return [next, ...rest].slice(0, max);
    });
  }, []);

  const playSound = (id: string, sound: { tone: string } | { url: string } | null, vol: number) =>
    sound
      ? playTone(id, 'url' in sound ? toApiUrl(sound.url) : sound.tone, vol)
      : Promise.resolve(false);

  // Inside SampForce with its panel closed, SampConnect is not in front (lib/embed.ts).
  const visible = () =>
    !embedHidden() &&
    typeof document !== 'undefined' &&
    document.visibilityState === 'visible' &&
    document.hasFocus();

  /**
   * One notification, from whichever source got here first. Shows a pop-up when the tab is in
   * front (as set in the Notification studio: previews, hidden people, mute, quiet periods,
   * delay, frequency, grouping, priority), plays the tone, and returns what it did for the
   * service worker.
   */
  const handle = React.useCallback(
    async (
      keys: string[],
      b: Omit<Banner, 'id'>,
      opts: HandleOptions = {},
    ): Promise<'shown' | 'sound' | 'none'> => {
      const repeat = typeof b.target.repeat === 'number' ? `:r${b.target.repeat}` : '';
      const ids = keys.filter(Boolean).map((k) => k + repeat);
      const id = ids[0] ?? `${b.title}|${b.body}`;
      const L0 = live.current;
      const p = L0.prefs;
      const test = b.target.type === 'test';
      // Inside SampForce: only SampForce people notify (lib/embed.ts). The chat still updates as usual.
      if (!test && !embedAllows(opts.actorId)) {
        ids.forEach((k) => firstTime(k, 'seen'));
        return 'none';
      }
      const front = visible();
      // An opponent, a challenge or an invitation has its own card in front, and its own sound (games/match/ring.ts).
      if (front && !test && GAME_CARD.test(String(b.target.roomId ?? b.target.messageId ?? ''))) {
        ids.forEach((k) => firstTime(k, 'seen'));
        return 'shown';
      }
      // Nothing covers a running match; what came is shown when it is over.
      if (front && !test && b.category !== 'calls' && inMatch()) {
        held.current.set(id, { keys, b, opts });
        return 'shown';
      }
      // About the chat you're looking at (your move, a reaction): you can already see it.
      if (
        front &&
        L0.messagesOpen &&
        typeof b.target.conversationId === 'string' &&
        b.target.conversationId === L0.activeConversationId &&
        !test &&
        !b.otherSpace
      ) {
        ids.forEach((k) => firstTime(k, 'seen'));
        return 'shown';
      }
      // About the broadcast on screen (somebody asks to watch): its own panel shows it.
      if (front && b.target.liveId && b.target.liveId === document.body.dataset.liveOn) {
        ids.forEach((k) => firstTime(k, 'seen'));
        return 'shown';
      }
      const plan = planInAppNotification(
        p,
        {
          category: b.category,
          title: b.title,
          body: b.body,
          actorId: opts.actorId ?? null,
          groupKey: b.groupKey ?? null,
          isGroup: b.category === 'groups',
          mediaLabel: opts.mediaLabel ?? null,
        },
        { dnd: L0.dnd, test, always: L0.space === 'network' && b.category === 'security' },
      );
      if (opts.priority && plan.priority !== 'high') plan.priority = 'high';
      const sound =
        b.category === 'missed_calls'
          ? (() => {
              const t = missedTone(!!opts.priority);
              return t && plan.reason !== 'muted' && plan.reason !== 'quiet' ? { tone: t } : null;
            })()
          : hush(b, plan.groupKey)
            ? null
            : plan.sound;
      const blocked =
        plan.reason === 'hidden-person' || plan.reason === 'muted' || plan.reason === 'quiet';
      const fresh = ids.every((k) => firstTime(k, 'seen'));
      ids.forEach((k) => firstTime(k, 'seen'));
      if (opts.fromPush) ids.forEach((k) => firstTime(k, 'os'));
      const now = Date.now();
      const throttled =
        plan.throttleMs > 0 && now - (lastShown.current.get(plan.groupKey) ?? 0) < plan.throttleMs;
      const shaped = { ...b, title: plan.title, body: plan.body };
      if (front && fresh && plan.banner && !throttled) {
        lastShown.current.set(plan.groupKey, now);
        const show = () =>
          pushBanner({
            ...shaped,
            id,
            groupKey: plan.groupKey,
            durationMs:
              b.category === 'calls'
                ? 30_000
                : b.live && plan.durationMs
                  ? Math.max(plan.durationMs, 12_000)
                  : plan.durationMs,
            // Previews off, or a hidden person: the card would say what the settings hide.
            live: plan.title === b.title && plan.body === b.body ? b.live : undefined,
            priority: plan.priority,
          });
        if (plan.delayMs) setTimeout(show, plan.delayMs);
        else show();
      }
      if (front) {
        // In front: the pop-up (or at least the tone) is the notification. Answer at once.
        if (!throttled) {
          void playSound(id, sound, p.volume);
          if (plan.vibrate) vibrate(plan.vibrate);
        }
        return plan.reason === 'kind-off' ? 'none' : 'shown';
      }
      if (embedded()) {
        // Not in front: with the panel closed SampForce shows it as its own card; SampConnect plays its tone; never a
        // system notification.
        if (!blocked && fresh && plan.banner && !throttled) {
          lastShown.current.set(plan.groupKey, now);
          if (embedHidden())
            embedNotify({
              id,
              title: shaped.title,
              body: shaped.body,
              kind: b.category === 'calls' ? 'call' : 'message',
              app: otherAppOf(opts.actorId),
              target: b.target,
            });
          void playSound(id, sound, p.volume);
        }
        return 'shown';
      }
      if (blocked) return 'sound';
      const played = !throttled ? await playSound(id, sound, p.volume) : false;
      const cat = p.categories[b.category];
      if (!opts.fromPush && fresh && (cat.push || cat.inApp)) {
        // Hidden tab: if no push arrives for it (push not turned on), show it ourselves.
        setTimeout(() => {
          if (!ids.every((k) => firstTime(k, 'os'))) return;
          void showSystemNotification(shaped, id, played);
        }, 1500);
      }
      return played || !sound ? 'sound' : 'none';
    },
    [missedTone, pushBanner],
  );

  React.useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      if (inMatch() || !held.current.size) return;
      // The newest three; the others are in the bell.
      const all = [...held.current.values()].slice(-3);
      held.current.clear();
      for (const h of all) void handle(h.keys, h.b, h.opts);
    };
    // Between the opponent's yes and the board is a moment that belongs to the match too.
    const over = new MutationObserver(() => {
      clearTimeout(wait);
      if (held.current.size) wait = setTimeout(show, 2000);
    });
    over.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-live-match', 'data-match-offer'],
    });
    return () => {
      clearTimeout(wait);
      over.disconnect();
    };
  }, [handle]);

  // A SampForce card for a SampConnect notification was clicked: SampForce opened its panel, this opens the chat.
  React.useEffect(() => onEmbedOpen((t) => live.current.onOpen(t as PushTarget)), []);

  // The broadcast ended while its card was up: nothing to join anymore.
  useEngineChange(['notificationDone'], (e) => {
    if (e.type === 'notificationDone')
      setBanners((bs) => bs.filter((b) => !b.live || `live:${b.live.liveId}` !== e.messageId));
  });

  // The Notification studio's "Show a test pop-up".
  useOnScreenEvent<{ category?: NotificationCategory; title?: string; body?: string } | undefined>(
    TEST_POPUP_EVENT,
    (d) => {
      const category = d?.category ?? 'messages';
      void handle(
        [`studio-test-${Date.now()}`],
        {
          category,
          title: d?.title ?? 'Priya Sharma',
          body: d?.body ?? 'Can you send me the slides before 4? I want to go through them once.',
          avatar: null,
          groupKey: `test-${category}`,
          target: { type: 'test' },
        },
        {},
      );
    },
  );

  // In-app notifications (mentions, replies, requests, follows, likes, comments, reposts…).
  React.useEffect(
    () =>
      engine.onNotification((e) => {
        if (e.type !== 'new') return;
        const n: Notification = e.notification;
        // Only for the bell (contracts notification-rules.ts).
        if (n.quiet) return;
        // The chat with the team is on the screen: the answer shows there.
        if (n.kind === 'support_message' && visible() && document.querySelector(SUPPORT_CHAT))
          return;
        if (
          live.current.space === 'network' &&
          notificationLevelOf(n.kind, n.messageId) === 'soft' &&
          !takeSoftSound(me, softPerDay.current)
        )
          return;
        // An open app shows its own meeting reminder (with Join): the list is enough here.
        // The same for "Your Safety Matters", which opens over the workspace.
        if ((n.kind === 'meeting_reminder' || n.kind === 'safety_notice') && visible()) return;
        // On the Requests page the list itself shows it; a pop-up would only cover its buttons.
        if ((n.kind === 'request' || n.kind === 'request_cancelled') && visible()) {
          const list = document.querySelector<HTMLElement>('[data-testid=requests-view]');
          if (list?.offsetParent) return;
        }
        const category = notificationCategoryOf({ kind: n.kind });
        const actor = actorOf(n, live.current.directory);
        const conv = n.conversationId
          ? live.current.conversations.find((c) => c.conversationId === n.conversationId)
          : null;
        // Opened inside an app: a chat it doesn't have here belongs to another app.
        if (n.conversationId && !conv && viaApp()) return;
        const self = n.actorId === me;
        const verb = NOTIFICATION_KIND[n.kind] ? verbOf(n, self) : 'sent you a notification';
        const where = conv && !n.headline ? ` ${conv.name ?? ''}`.trimEnd() : '';
        const show = () =>
          handle(
            [n.callId ?? '', n.notificationId, n.conversationId ? n.messageId : ''],
            {
              category,
              // Your own calendar speaking: what it is about says it all.
              ...(n.kind === 'calendar_reminder' || n.kind === 'special_day'
                ? { title: 'My Calendar', body: n.preview }
                : n.kind === 'cpost_new'
                  ? { title: 'New Community Post', body: n.preview }
                  : n.kind === 'safety_notice'
                    ? { title: 'Your Safety Matters', body: n.preview }
                    : n.kind === 'account_status'
                      ? { title: actor.name, body: n.preview }
                      : {
                          title: self ? 'You' : withApp(actor.name, conv?.app),
                          body: n.preview ? `${verb}${where}: ${n.preview}` : `${verb}${where}`,
                        }),
              avatar: actor.avatar,
              ...(n.kind === 'request' && n.messageId
                ? { request: { requestId: n.messageId, name: actor.name } }
                : {}),
              ...tintOf(n),
              // Every field it needs to open the exact item (contracts notification-links.ts).
              target: {
                ...notificationTargetOf(n, live.current.space),
                ...(workKindOf(n) ? { type: 'work' } : {}),
              },
              live: liveAlertOf(
                notificationTargetOf(n, live.current.space),
                actor.name,
                n.preview ?? '',
              ),
              // Each thing given to you is its own pop-up; chat ones fold per chat.
              groupKey: n.liveId
                ? `live:${n.liveId}`
                : workKindOf(n)
                  ? n.notificationId
                  : (n.conversationId ?? n.actorId),
            },
            {
              priority: live.current.prefs.priorityUserIds.includes(n.actorId),
              actorId: n.actorId,
            },
          );
        if (n.kind !== 'call_missed') return void show();
        // It rang here: the "Missed call" notice with Call back (and its sound) already tells you.
        // It follows a moment later, so wait for it.
        setTimeout(() => {
          if (!n.callId || live.current.missedCallId !== n.callId) return void show();
          for (const b of ['seen', 'sound', 'os']) firstTime(n.callId, b);
        }, 900);
      }),
    [engine, handle, me],
  );

  // New messages in direct chats and groups that aren't open on screen.
  React.useEffect(
    () =>
      engine.onIncomingMessage((m) => {
        if (m.senderId === me || m.deletedAt) return;
        // Whoever you blocked can still write in a group you share: no pop-up, no sound.
        if (live.current.blocked.has(m.senderId)) return;
        if (Date.now() - Date.parse(m.createdAt) > 2 * 60_000) return;
        // Something given to you: its own notification says it better (who gave you what).
        if ((m.metadata?.work as WorkCardMetadata | undefined)?.toIds?.includes(me)) return;
        const L = live.current;
        const conv = L.conversations.find((c) => c.conversationId === m.conversationId);
        if (!conv) return;
        const level = conv.myNotifyLevel ?? 'all';
        const kind = conv.kind === 'dm' ? 'dm' : conv.kind === 'group' ? 'group' : null;
        // Channels and mention-only chats: the mention notification covers it.
        if (!kind || level !== 'all') return;
        // Looking at that chat right now: nothing to tell.
        if (visible() && L.messagesOpen && L.activeConversationId === m.conversationId) return;
        // The title names the app the chat belongs to: "Meera Shah · SampForce" (docs/app-chats.md).
        const sender = withApp(conv.business?.name ?? nameOf(m.senderId, L.directory), conv.app);
        void handle(
          [m.messageId],
          {
            category: kind === 'dm' ? 'messages' : 'groups',
            title: kind === 'dm' ? sender : `${sender} in ${conv.name ?? 'a group'}`,
            body: messagePreview(m),
            avatar: avatarOf(m.senderId, L.directory),
            target: {
              type: 'message',
              space: L.space,
              conversationId: m.conversationId,
              messageId: m.messageId,
            },
            groupKey: m.conversationId,
          },
          {
            priority: L.prefs.priorityUserIds.includes(m.senderId),
            actorId: m.senderId,
            mediaLabel: m.attachments?.length ? '📎 Media' : null,
          },
        );
      }),
    [engine, handle, me],
  );

  // Your other account (Work while you are in Network, and back): its notifications, messages
  // and calls arrive here too, labelled with the account (lib/other-space.tsx).
  React.useEffect(
    () =>
      onOtherSpaceAlert((a) => {
        // Your other account is never SampForce's circle: nothing from it inside SampForce.
        if (embedded()) return;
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
            pushBanner({
              id,
              category: 'calls' as const,
              title: a.title,
              body: `${a.body} · tap to answer`,
              avatar: a.avatar,
              target: a.target,
              otherSpace,
              durationMs: 30_000,
            });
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
          a.headline ??
          (a.target.type === 'network' || a.target.notificationId
            ? (NOTIFICATION_KIND[String(a.target.kind) as keyof typeof NOTIFICATION_KIND]?.verb ??
              'sent you a notification')
            : null);
        void handle(
          a.keys,
          {
            category: a.category,
            title: a.title,
            body: verb ? (a.body ? `${verb}: ${a.body}` : verb) : a.body,
            avatar: a.avatar,
            target: a.target,
            otherSpace,
            live: liveAlertOf(a.target, a.title, a.body),
            groupKey:
              typeof a.target.conversationId === 'string' ? a.target.conversationId : a.actorId,
          },
          {
            priority: !!a.actorId && L.prefs.priorityUserIds.includes(a.actorId),
            actorId: a.actorId ?? null,
          },
        );
      }),
    [handle, pushBanner],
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
      if (embedded() && !sameSpace) return reply('none');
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
        pushBanner({
          id: String(d.callId),
          category: 'calls' as const,
          title: p.title,
          body: `${p.body} · tap to answer`,
          avatar: null,
          target: { ...d, answer: '1' },
          otherSpace: p.space === 'network' ? 'Personal account' : 'Work account',
          durationMs: 30_000,
        });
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
          ...tintOf(d as unknown as Notification),
          target: d,
          live: liveAlertOf(
            d,
            // The push says "🔴 Asha is live"; the card has its own words for that.
            p.title.replace(/^🔴 /u, '').replace(/ (is live|invited you)$/, ''),
            p.body,
          ),
          groupKey:
            typeof d.conversationId === 'string'
              ? d.conversationId
              : typeof d.actorId === 'string'
                ? d.actorId
                : undefined,
          ...(sameSpace
            ? {}
            : { otherSpace: p.space === 'network' ? 'Personal account' : 'Work account' }),
        },
        {
          fromPush: true,
          priority: !!p.priority,
          actorId: typeof d.actorId === 'string' ? d.actorId : null,
        },
      ).then(reply, () => reply('none'));
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, [handle, pushBanner]);

  // New surveys and profiles of the dashboard around this frame, in the person's own look, with a soft sound.
  const panelNews = usePanelNews(me);
  usePanelPopup(me, dnd || !prefs.popups || !!activeMute(prefs), ({ kind, ...popup }) => {
    pushBanner({ ...popup, target: { type: 'panel-news', kind }, durationMs: 8000 });
    if (prefs.sounds) void playTone(`panel-news${Date.now()}`, PANEL_NEWS_TONE, prefs.volume);
  });

  const look = prefs.look;
  const [hoverPile, setHoverPile] = React.useState(false);
  const pile = look.stacking === 'pile' && !hoverPile;
  // On a phone the pop-up is as wide as the screen: it goes under the tabs of the section.
  const [under, setUnder] = React.useState<number | null>(null);
  React.useLayoutEffect(() => {
    if (!banners.length) return;
    const phone = window.matchMedia('(max-width: 639px)').matches && look.position === 'top';
    const tabs = phone ? document.querySelector('main [role=tablist]') : null;
    const box = tabs?.getBoundingClientRect();
    setUnder(box && box.height && box.bottom > 40 && box.bottom < 160 ? box.bottom + 8 : null);
  }, [banners.length, look.position]);
  return (
    <div
      aria-live="polite"
      className={cn(
        'pointer-events-none fixed z-[80] flex flex-col gap-2',
        popupContainerClass(look),
      )}
      style={{
        width: `min(${Math.round(3.8 * lookScale(look))}px, calc(100vw - 2rem))`,
        ...(under === null ? {} : { top: under }),
      }}
      onMouseEnter={() => setHoverPile(true)}
      onMouseLeave={() => setHoverPile(false)}
      data-testid="notification-banners"
      data-position={look.position}
      data-align={look.align}
      data-account-overlay=""
    >
      <AnimatePresence initial={false}>
        {banners.map((b, i) => (
          <LivePopup
            key={b.id}
            banner={b}
            look={look}
            extraStyle={
              pile && i > 0
                ? {
                    marginTop: look.position === 'bottom' ? 0 : -58,
                    marginBottom: look.position === 'bottom' ? -58 : 0,
                    zIndex: banners.length - i,
                    filter: `brightness(${1 - i * 0.06})`,
                  }
                : { zIndex: banners.length - i }
            }
            onAnswer={
              b.request && net
                ? (accept) => {
                    dismiss(b.id);
                    void answerRequest(b.request!, accept);
                  }
                : undefined
            }
            onClose={() => dismiss(b.id)}
            onOpen={() => {
              dismiss(b.id);
              if (b.target.type === 'panel-news')
                panelNews.open(b.target.kind === 'profile' ? 'profile' : 'survey');
              else live.current.onOpen(b.target);
            }}
            onMute={() => {
              dismiss(b.id);
              saveRef.current({ mutedUntil: new Date(Date.now() + 3_600_000).toISOString() });
            }}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}

/** A pop-up on screen: closes itself after its time (hover pauses), unless set to stay. */
function LivePopup({
  banner,
  look,
  onClose,
  onOpen,
  onMute,
  onAnswer,
  extraStyle,
}: {
  banner: Banner;
  look: NotificationPrefs['look'];
  extraStyle?: React.CSSProperties & { scale?: number };
  onClose: () => void;
  onOpen: () => void;
  onMute: () => void;
  /** Accept (true) or decline a connection request. */
  onAnswer?: (accept: boolean) => void;
}) {
  const { prefs } = useNotificationPrefs();
  const { space } = useAuth();
  const [paused, setPaused] = React.useState(false);
  // The parent hands a new onClose on every render (and it re-renders on every live update), so
  // the timer must not restart with it: that kept pop-ups up until the X was pressed. Hovering
  // pauses the countdown; leaving resumes what was left.
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  const duration = banner.durationMs === undefined ? 6500 : banner.durationMs;
  const left = React.useRef(duration ?? 0);
  React.useEffect(() => {
    if (paused || duration === null) return;
    const started = Date.now();
    const t = setTimeout(() => closeRef.current(), left.current);
    return () => {
      clearTimeout(t);
      left.current = Math.max(1500, left.current - (Date.now() - started));
    };
  }, [paused, duration]);
  if (banner.live)
    return (
      <LiveAlert
        live={banner.live}
        avatar={banner.avatar}
        look={look}
        durationMs={duration}
        paused={paused}
        mayQuiet={space === 'network'}
        onPause={(v) => prefs.timing.pauseOnHover && setPaused(v)}
        onOpen={onOpen}
        onClose={onClose}
      />
    );
  const isChat =
    banner.category === 'messages' ||
    banner.category === 'groups' ||
    banner.category === 'mentions';
  return (
    <NotificationPopup
      data={banner}
      look={look}
      extraStyle={extraStyle}
      durationMs={duration}
      paused={paused}
      onPause={(v) => prefs.timing.pauseOnHover && setPaused(v)}
      onOpen={onOpen}
      onClose={onClose}
      actions={
        banner.category === 'calls'
          ? []
          : onAnswer
            ? [
                { label: 'Accept', onClick: () => onAnswer(true), icon: Check },
                { label: 'Decline', onClick: () => onAnswer(false), icon: X },
              ]
            : [
                { label: isChat ? 'Reply' : 'Open', onClick: onOpen, icon: ExternalLink },
                { label: 'Mute 1 h', onClick: onMute, icon: BellOff },
              ]
      }
    />
  );
}

/** A system notification from the page itself (tab hidden, no push for it). */
async function showSystemNotification(b: Omit<Banner, 'id'>, tag: string, silent: boolean) {
  if (embedded()) return;
  // Desktop app: a native notification; a click opens the link inside the app.
  const desktop = desktopApp();
  if (desktop) {
    desktop.notify({
      title: b.title,
      body: b.body,
      tag,
      url: targetUrl(b.target),
      silent,
      urgent: b.category === 'calls',
    });
    return;
  }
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
