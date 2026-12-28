import { Ionicons } from '@expo/vector-icons';
import { NOTIFICATION_SPEED_FACTOR, type NotificationLook } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import type { LocalNotification } from '../../db/store';
import { fonts, radius } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { Text } from '../Text';
import { LiveBadge } from '../live/LiveBits';

const SAYS: Record<string, string> = {
  live_started: 'is live now',
  live_invite: 'invites you to watch',
  live_guest_invite: 'wants you on screen',
  live_watch_accepted: 'let you in',
};
/** Only while there is something to join. */
export const liveToJoin = (n: Pick<LocalNotification, 'kind' | 'liveId'>): boolean =>
  !!n.liveId && n.kind in SAYS;

/** Somebody went live: their face, what it is about, and one button to be there. */
export function LiveAlert({
  n,
  name,
  look,
  progress,
  onJoin,
  onClose,
  onQuiet,
}: {
  n: LocalNotification;
  name: string;
  look: NotificationLook;
  progress: number | null;
  onJoin: () => void;
  onClose: () => void;
  /** Never tell me about this broadcaster again. */
  onQuiet: () => void;
}) {
  const { motion } = useTheme();
  const ring = useRef(new Animated.Value(0)).current;
  const ms = motion.base ? 1_400 * NOTIFICATION_SPEED_FACTOR[look.speed] : 0;
  useEffect(() => {
    if (!ms) return;
    const loop = Animated.loop(
      Animated.timing(ring, { toValue: 1, duration: ms, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [ring, ms]);
  return (
    <LinearGradient
      colors={['#3b0d63', '#8d1552', '#a83a12']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
      testID="live-alert"
    >
      <Pressable
        onPress={onJoin}
        accessibilityRole="button"
        accessibilityLabel={`${name} ${SAYS[n.kind]}${n.preview ? `: ${n.preview}` : ''}`}
        style={styles.top}
      >
        <View style={styles.face}>
          <Animated.View
            style={[
              styles.ring,
              {
                opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
                transform: [
                  { scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] }) },
                ],
              },
            ]}
          />
          <Avatar name={name} uri={n.actorAvatarUrl ?? null} size={54} />
          <View style={styles.badge}>
            <LiveBadge />
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.white} numberOfLines={2}>
            <Text style={[styles.white, { fontFamily: fonts.bold }]}>{name}</Text> {SAYS[n.kind]}
          </Text>
          {n.preview ? (
            <Text variant="label" style={styles.white} numberOfLines={2}>
              {n.preview}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <View style={styles.row}>
        <Pressable
          onPress={onJoin}
          accessibilityRole="button"
          style={styles.join}
          testID="live-alert-join"
        >
          <Ionicons name="play" size={16} color="#7a1145" />
          <Text variant="label" style={{ color: '#7a1145' }}>
            Join live
          </Text>
        </Pressable>
        <Pressable onPress={onClose} accessibilityRole="button" style={styles.quiet}>
          <Text variant="label" style={styles.white}>
            Later
          </Text>
        </Pressable>
        {n.kind === 'live_started' ? (
          <Pressable
            onPress={onQuiet}
            accessibilityRole="button"
            accessibilityLabel={`Don’t tell me when ${name} goes live`}
            style={styles.quiet}
          >
            <Ionicons name="notifications-off-outline" size={19} color="#fff" />
          </Pressable>
        ) : null}
      </View>
      {progress === null ? null : (
        <View style={[styles.time, { width: `${Math.round(progress * 100)}%` }]} />
      )}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg + 6,
    overflow: 'hidden',
    padding: 14,
    gap: 14,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  face: { width: 58, height: 62, alignItems: 'center' },
  ring: {
    position: 'absolute',
    top: -2,
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 2,
    borderColor: '#fff',
  },
  badge: { position: 'absolute', bottom: -4 },
  white: { color: '#fff' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  join: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: '#fff',
  },
  quiet: { minHeight: 44, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  time: { position: 'absolute', left: 0, bottom: 0, height: 3, backgroundColor: '#ffffffcc' },
});
