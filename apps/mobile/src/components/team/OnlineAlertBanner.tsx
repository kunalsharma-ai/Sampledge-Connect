import { Ionicons } from '@expo/vector-icons';
import type { OnlineAlertEvent } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeOutUp, SlideInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { playOnce } from '../../lib/ringtone';
import { useWorkspace } from '../../state/AppProvider';
import { useConversations } from '../../state/hooks';
import { useNotificationPrefs } from '../../state/useNotificationPrefs';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { Text } from '../Text';

const SHOW_MS = 8_000;

/**
 * "X is online now" pop-up on the phone (docs/team-status.md). The server decides who gets
 * one; this shows it with the chosen tone and a Message button.
 */
export function OnlineAlertBanner() {
  const { theme, motion } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const { engine } = useWorkspace();
  const { conversations } = useConversations();
  const [prefs] = useNotificationPrefs();
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const [shown, setShown] = useState<OnlineAlertEvent | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () =>
      engine.events.on('onlineAlert', (a) => {
        const p = prefsRef.current;
        if (!p.popups || !p.categories.online.inApp) return;
        if (p.sounds && a.sound) playOnce(a.sound, p.volume);
        setShown(a);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setShown(null), SHOW_MS);
      }),
    [engine],
  );
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  if (!shown) return null;

  const message = async () => {
    setShown(null);
    const dm = conversations.find(
      (x) => x.kind === 'dm' && x.memberIds.includes(shown.userId) && x.memberIds.length === 2,
    );
    const id =
      dm?.conversationId ??
      (await engine.createConversation({ kind: 'dm', memberIds: [shown.userId] }));
    router.push({ pathname: '/conversation/[id]', params: { id } });
  };

  return (
    <Animated.View
      entering={motion.base ? SlideInUp.springify().damping(18) : undefined}
      exiting={motion.base ? FadeOutUp.duration(motion.fast || motion.base) : undefined}
      style={[styles.wrap, { top: insets.top + space.sm }]}
      pointerEvents="box-none"
      testID="online-alert"
    >
      <LinearGradient
        colors={['#34D399', '#22C55E', '#06B6D4', '#A855F7']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.border}
      >
        <View style={[styles.card, { backgroundColor: c.surfaceRaised }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={styles.glow}>
              <Avatar name={shown.displayName} size={44} uri={shown.avatarUrl} />
              <View style={[styles.badge, { borderColor: c.surfaceRaised }]} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="meta" style={{ color: '#10B981', fontWeight: '700' }}>
                ✨ ONLINE NOW
              </Text>
              <Text variant="label" numberOfLines={1} style={{ fontWeight: '700' }}>
                {shown.displayName} is online now
              </Text>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {shown.reason === 'login' ? 'Just signed in' : 'Back and available'}
                {shown.title ? ` · ${shown.title}` : ''}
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
          </View>
          <Pressable
            onPress={() => void message()}
            accessibilityRole="button"
            accessibilityLabel={`Message ${shown.displayName}`}
            style={[styles.btn, { backgroundColor: c.accent }]}
          >
            <Ionicons name="chatbubble" size={15} color={c.onAccent} />
            <Text variant="label" style={{ color: c.onAccent }}>
              Message {shown.displayName.split(' ')[0]}
            </Text>
          </Pressable>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.md, right: space.md, zIndex: 60 },
  border: {
    borderRadius: radius.xl,
    padding: 1.5,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  card: { borderRadius: radius.xl - 1, padding: space.md, gap: space.sm },
  glow: {
    borderRadius: 26,
    borderWidth: 2.5,
    borderColor: '#22C55E',
    padding: 2,
    shadowColor: '#22C55E',
    shadowOpacity: 0.7,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  badge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#22A03A',
    borderWidth: 2,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: radius.pill,
  },
});
