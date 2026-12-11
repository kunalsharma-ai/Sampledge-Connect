import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LocalNotification } from '../db/store';
import { notificationCategoryOf, toneFor } from '@sampledge/contracts';
import { playOnce } from '../lib/ringtone';
import { useWorkspace } from '../state/AppProvider';
import { useNotificationPrefs } from '../state/useNotificationPrefs';
import { openCelebrationNotification } from '../lib/celebrations';
import { conversationTitle, usePeople } from '../state/hooks';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { PersonAvatar } from './Avatar';
import { Text } from './Text';

const SHOW_MS = 5_000;

/**
 * In-app alert for a mention or reply that arrives live while you are elsewhere in the app.
 * It is not shown for the conversation you are already reading.
 */
export function NotificationBanner() {
  const { theme, motion } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const { engine, store, selfId } = useWorkspace();
  const nameOf = usePeople();
  const pathname = usePathname();
  const path = useRef(pathname);
  path.current = pathname;
  const [shown, setShown] = useState<{ n: LocalNotification; where: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [prefs] = useNotificationPrefs();
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  useEffect(
    () =>
      engine.events.on('notification', (n) => {
        if (n.conversationId && path.current === `/conversation/${n.conversationId}`) return;
        // Notification settings: this kind's in-app switch, banners, and its tone.
        const p = prefsRef.current;
        const category = notificationCategoryOf({ kind: n.kind });
        if (!p.categories[category].inApp) return;
        const tone = toneFor(p, category);
        if (tone) playOnce(tone, p.volume);
        if (!p.popups) return;
        void (
          n.conversationId ? store.getConversation(n.conversationId) : Promise.resolve(null)
        ).then((conv) => {
          setShown({ n, where: conv ? conversationTitle(conv, nameOf, selfId) : '' });
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setShown(null), SHOW_MS);
        });
      }),
    [engine, store, nameOf, selfId],
  );
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  // Opening the conversation by other means hides the banner for it.
  useEffect(() => {
    if (shown && pathname === `/conversation/${shown.n.conversationId}`) setShown(null);
  }, [pathname, shown]);

  if (!shown) return null;
  const { n, where } = shown;
  const verb =
    {
      mention: 'mentioned you',
      request: 'wants to connect with you',
      connected: 'accepted your connection request',
      follow: 'started following you',
      message: 'sent you a message',
      status: 'posted a new status',
      status_like: 'reacted to your status',
      status_comment: 'commented on a status',
      birthday_today: 'has a birthday today 🎉',
      birthday_tomorrow: 'has a birthday tomorrow 🎂',
      birthday_wish: 'sent you birthday wishes 🎈',
      achievement: 'unlocked an achievement 🏆',
    }[n.kind as string] ?? 'replied to you';
  const who = n.actorName ?? nameOf(n.actorId);
  return (
    <Animated.View
      entering={motion.base ? FadeInUp.duration(motion.base) : undefined}
      exiting={motion.base ? FadeOutUp.duration(motion.fast || motion.base) : undefined}
      style={[styles.wrap, { top: insets.top + space.sm }]}
      pointerEvents="box-none"
    >
      <Pressable
        onPress={() => {
          setShown(null);
          void engine.markNotificationsRead({ notificationIds: [n.notificationId] });
          if (n.conversationId)
            router.push({ pathname: '/conversation/[id]', params: { id: n.conversationId } });
          else if (n.kind === 'status' || n.kind === 'status_like' || n.kind === 'status_comment')
            router.push({
              pathname: '/network/status/[userId]',
              params: { userId: n.kind === 'status' ? n.actorId : 'me' },
            });
          else if (!openCelebrationNotification(n, selfId)) router.push('/activity');
        }}
        accessibilityRole="button"
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${who} ${verb}${where ? ` in ${where}` : ''}${n.preview ? `: ${n.preview}` : ''}`}
        style={[
          styles.card,
          { backgroundColor: c.surfaceRaised, borderColor: c.border, shadowColor: '#000' },
        ]}
      >
        <PersonAvatar userId={n.actorId} name={who} size={36} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text variant="label" numberOfLines={1}>
            {who}
            <Text variant="label" tone="muted">
              {' '}
              {verb}
              {where ? ` in ${where}` : ''}
            </Text>
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={2}>
            {n.preview}
          </Text>
        </View>
        <Pressable
          onPress={() => setShown(null)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        >
          <Ionicons name="close" size={18} color={c.textSubtle} />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.md, right: space.md, zIndex: 50 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
    maxWidth: 560,
    alignSelf: 'center',
    width: '100%',
  },
});
