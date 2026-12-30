import { sideName } from '../lib/appChats';
import { router, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Vibration, View } from 'react-native';
import Animated, {
  BounceInDown,
  BounceInUp,
  FadeIn,
  FadeOut,
  FlipInXUp,
  SlideInDown,
  SlideInRight,
  SlideInUp,
  SlideOutDown,
  SlideOutRight,
  SlideOutUp,
  ZoomIn,
  ZoomOut,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LocalNotification } from '../db/store';
import {
  NOTIFICATION_SPEED_FACTOR,
  notificationCategoryOf,
  planInAppNotification,
  WORK_CARD_LOOK,
  workKindOf,
  type NotificationCategory,
  type NotificationLook,
} from '@sampledge/contracts';
import { playOnce } from '../lib/ringtone';
import { studioEvents } from '../lib/notificationStudio';
import { useApp, useWorkspace } from '../state/AppProvider';
import { networkCall } from '../state/useOtherAccount';
import { useOtherLive } from '../state/useOtherLive';
import { useNotificationPrefs } from '../state/useNotificationPrefs';
import { openInAccount } from '../lib/accountSwitch';
import { liveToJoin } from '../lib/liveAlerts';
import { notificationHref } from '../lib/notification-routes';
import { notificationSays } from '../lib/notification-text';
import { conversationTitle, useCalls, usePeople } from '../state/hooks';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { LiveAlert } from './notifications/LiveAlert';
import { PopupCard, type PopupCardData } from './notifications/PopupCard';
import { WORK_KIND_ICON } from './WorkRows';

interface Shown {
  id: string;
  n: LocalNotification | null;
  category: NotificationCategory;
  title: string;
  body: string;
  actorId: string | null;
  groupKey: string;
  count: number;
  durationMs: number | null;
  tint?: PopupCardData['tint'];
  /** It belongs to your Connect account while work is on screen: your id there. */
  otherMe?: string;
}

/** Entry and exit animations for the look (reduced motion: none). */
function animations(look: NotificationLook, base: number) {
  if (!base) return { entering: undefined, exiting: undefined };
  const d = Math.round(320 * NOTIFICATION_SPEED_FACTOR[look.speed]);
  const top = look.position !== 'bottom';
  const mid = look.position === 'middle';
  const entering =
    look.enter === 'none'
      ? undefined
      : look.enter === 'fade'
        ? FadeIn.duration(d)
        : look.enter === 'pop'
          ? ZoomIn.duration(d)
          : look.enter === 'bounce'
            ? (top ? BounceInUp : BounceInDown).duration(d * 2)
            : look.enter === 'flip'
              ? FlipInXUp.duration(d * 1.4)
              : look.enter === 'drop'
                ? (top ? SlideInUp : SlideInDown).springify().damping(12)
                : mid
                  ? SlideInRight.duration(d)
                  : (top ? SlideInUp : SlideInDown).duration(d);
  const exiting =
    look.exit === 'none'
      ? undefined
      : look.exit === 'fade'
        ? FadeOut.duration(d * 0.7)
        : look.exit === 'shrink'
          ? ZoomOut.duration(d * 0.7)
          : mid
            ? SlideOutRight.duration(d * 0.7)
            : (top ? SlideOutUp : SlideOutDown).duration(d * 0.7);
  return { entering, exiting };
}

/**
 * In-app pop-ups (docs/notifications.md → Notification studio): mentions, replies, follows,
 * likes, streaks and the rest that arrive live while you're elsewhere in the app. Drawn and
 * timed as set in the studio (position, size, style, colours, animation, duration, stacking,
 * grouping, previews, hidden people, mute, quiet periods, priority, tone, vibration).
 * Not shown for the conversation you are already reading.
 */
export function NotificationBanner() {
  const { motion } = useTheme();
  const insets = useSafeAreaInsets();
  const { engine, store, selfId } = useWorkspace();
  const { sessions } = useApp();
  const nameOf = usePeople();
  const pathname = usePathname();
  const path = useRef(pathname);
  path.current = pathname;
  const missed = useCalls().missed?.call.callId ?? null;
  const missedRef = useRef(missed);
  missedRef.current = missed;
  const [items, setItems] = useState<Shown[]>([]);
  const [prefs, save] = useNotificationPrefs();
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const lastShown = useRef(new Map<string, number>());

  const show = (
    input: Omit<Shown, 'id' | 'count' | 'durationMs' | 'groupKey'> & { groupKey?: string | null },
    test = false,
  ) => {
    const p = prefsRef.current;
    const plan = planInAppNotification(
      p,
      {
        category: input.category,
        title: input.title,
        body: input.body,
        actorId: input.actorId,
        groupKey: input.groupKey ?? null,
        isGroup: input.category === 'groups',
      },
      { test },
    );
    const now = Date.now();
    if (plan.throttleMs && now - (lastShown.current.get(plan.groupKey) ?? 0) < plan.throttleMs)
      return;
    if (plan.sound)
      playOnce('url' in plan.sound ? engine.serverUrl(plan.sound.url) : plan.sound.tone, p.volume);
    if (plan.vibrate?.length && Platform.OS !== 'web') Vibration.vibrate(plan.vibrate);
    if (!plan.banner) return;
    lastShown.current.set(plan.groupKey, now);
    const add = () =>
      setItems((list) => {
        const look = prefsRef.current.look;
        let rest = list;
        let count = 1;
        if (look.grouping !== 'off') {
          const same = list.find((x) => x.groupKey === plan.groupKey);
          if (same) {
            count = same.count + 1;
            rest = list.filter((x) => x.groupKey !== plan.groupKey);
          }
        }
        const next: Shown = {
          ...input,
          title: plan.title,
          body: plan.body,
          id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
          groupKey: plan.groupKey,
          count,
          // Joining takes a moment to decide.
          durationMs:
            input.n && liveToJoin(input.n) && plan.durationMs
              ? Math.max(plan.durationMs, 12_000)
              : plan.durationMs,
        };
        return [next, ...rest].slice(0, look.stacking === 'replace' ? 1 : look.maxVisible);
      });
    if (plan.delayMs) setTimeout(add, plan.delayMs);
    else add();
  };
  const showRef = useRef(show);
  showRef.current = show;

  useEffect(
    () =>
      engine.events.on('notification', (n) => {
        // Only for the bell (contracts notification-rules.ts).
        if (n.quiet) return;
        // An opponent, a challenge or an invitation has its own card, with its own sound.
        if (/^(match|challenge|party):/.test(n.messageId)) return;
        if (n.conversationId && path.current === `/conversation/${n.conversationId}`) return;
        // You are in it already; the broadcast itself asks, with its own buttons.
        if (liveToJoin(n) && path.current === `/live/${n.liveId}`) return;
        // On air: requests are counted on the buttons, and nothing covers your picture.
        if (n.liveId && path.current === '/live/new') return;
        // The meeting reminder has its own banner with Join.
        if (n.kind === 'meeting_reminder') return;
        // "Your Safety Matters" opens by itself over the app.
        if (n.kind === 'safety_notice') return;
        const category = notificationCategoryOf({ kind: n.kind });
        const pop = () =>
          void (
            n.conversationId ? store.getConversation(n.conversationId) : Promise.resolve(null)
          ).then((conv) => {
            const where =
              conv?.kind === 'dm'
                ? conv.group?.app
                  ? sideName(conv.group.app)
                  : ''
                : conv
                  ? conversationTitle(conv, nameOf, selfId)
                  : '';
            const self = n.actorId === selfId;
            const who = self ? 'You' : (n.actorName ?? nameOf(n.actorId));
            const verb = notificationSays(n, self);
            const work = workKindOf(n);
            showRef.current({
              n,
              category,
              title: who,
              body:
                n.kind === 'account_status' && n.preview
                  ? n.preview
                  : `${verb}${where && !n.headline ? ` in ${where}` : ''}${n.preview ? `: ${n.preview}` : ''}`,
              actorId: n.actorId,
              ...(work ? { tint: { ...WORK_CARD_LOOK[work], icon: WORK_KIND_ICON[work] } } : {}),
              // Each thing given to you is its own pop-up; chat ones fold per chat.
              groupKey: work
                ? n.notificationId
                : n.liveId
                  ? `live:${n.liveId}`
                  : (n.conversationId ?? n.actorId),
            });
          });
        // It rang here: the "Missed call" notice with Call back follows a moment later instead.
        if (n.kind !== 'call_missed') pop();
        else setTimeout(() => missedRef.current !== n.callId && pop(), 900);
      }),
    [engine, store, nameOf, selfId],
  );
  useOtherLive((n, me) =>
    showRef.current({
      n,
      category: notificationCategoryOf({ kind: n.kind }),
      title: n.actorName ?? 'Someone',
      body: `${notificationSays(n, false).replace(/^· /, '')}${n.preview ? `: ${n.preview}` : ''}`,
      actorId: n.actorId,
      groupKey: `live:${n.liveId}`,
      otherMe: me,
    }),
  );
  useEffect(
    () =>
      studioEvents.on('test', (t) =>
        showRef.current(
          {
            n: null,
            category: t.category,
            title: t.title,
            body: t.body,
            actorId: null,
            groupKey: `test-${t.category}`,
          },
          true,
        ),
      ),
    [],
  );
  // Opening the conversation by other means hides its pop-ups.
  useEffect(() => {
    setItems((list) =>
      list.filter(
        (x) =>
          (!x.n?.conversationId || pathname !== `/conversation/${x.n.conversationId}`) &&
          (!x.n?.liveId || pathname !== `/live/${x.n.liveId}`),
      ),
    );
  }, [pathname]);

  const dismiss = (id: string) => setItems((list) => list.filter((x) => x.id !== id));
  const open = (x: Shown) => {
    dismiss(x.id);
    const n = x.n;
    if (!n) return;
    if (x.otherMe !== undefined) {
      void networkCall(sessions, 'POST', '/v1/notifications/read', {
        notificationIds: [n.notificationId],
      }).catch(() => undefined);
      return void openInAccount(sessions, 'network', notificationHref(n, x.otherMe)).catch(
        () => undefined,
      );
    }
    void engine.markNotificationsRead({ notificationIds: [n.notificationId] });
    // The exact screen it is about (lib/notification-routes.ts), same as Activity and pushes.
    router.push(notificationHref(n, selfId));
  };

  const look = prefs.look;
  const anim = animations(look, motion.base);
  if (!items.length) return null;
  const posStyle =
    look.position === 'top'
      ? { top: insets.top + space.sm }
      : look.position === 'bottom'
        ? { bottom: insets.bottom + 72 }
        : { top: '38%' as const };
  return (
    <View
      style={[
        styles.wrap,
        posStyle,
        look.position === 'bottom' && { flexDirection: 'column-reverse' },
      ]}
      pointerEvents="box-none"
      testID="notification-banners"
    >
      {items.map((x) => (
        <Animated.View key={x.id} entering={anim.entering} exiting={anim.exiting}>
          <TimedPopup
            item={x}
            look={look}
            onOpen={() => open(x)}
            onClose={() => dismiss(x.id)}
            onMute={() => {
              dismiss(x.id);
              save({ mutedUntil: new Date(Date.now() + 3_600_000).toISOString() });
            }}
            onQuiet={() => {
              dismiss(x.id);
              void networkCall(sessions, 'PUT', `/v1/network/live/creators/${x.n!.actorId}/bell`, {
                bell: 'off',
              }).catch(() => undefined);
            }}
          />
        </Animated.View>
      ))}
    </View>
  );
}

/** A pop-up that closes itself after its time, with the time bar running down. */
function TimedPopup({
  item,
  look,
  onOpen,
  onClose,
  onMute,
  onQuiet,
}: {
  item: Shown;
  look: NotificationLook;
  onOpen: () => void;
  onClose: () => void;
  onMute: () => void;
  onQuiet: () => void;
}) {
  const [left, setLeft] = useState(1);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (item.durationMs == null) return;
    const total = item.durationMs;
    const started = Date.now();
    const t = setInterval(() => {
      const f = 1 - (Date.now() - started) / total;
      if (f <= 0) {
        clearInterval(t);
        closeRef.current();
      } else setLeft(f);
    }, 200);
    return () => clearInterval(t);
  }, [item.durationMs]);
  const progress = item.durationMs == null ? null : left;
  if (item.n && liveToJoin(item.n))
    return (
      <LiveAlert
        n={item.n}
        name={item.title}
        look={look}
        progress={progress}
        onJoin={onOpen}
        onClose={onClose}
        onQuiet={onQuiet}
      />
    );
  const chat =
    item.category === 'messages' || item.category === 'groups' || item.category === 'mentions';
  return (
    <PopupCard
      data={item}
      look={look}
      progress={progress}
      onPress={onOpen}
      onClose={onClose}
      actions={[
        { label: chat ? 'Reply' : 'Open', icon: 'open-outline', onPress: onOpen },
        { label: 'Mute 1 h', icon: 'notifications-off-outline', onPress: onMute },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.md, right: space.md, zIndex: 50, gap: space.sm },
});
