import { Ionicons } from '@expo/vector-icons';
import {
  canRestore,
  restoreText,
  type StreakCelebration,
  type StreakMoments,
  type StreakView,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, usePathname, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useStreakMoments, useStreaksApi } from '../../lib/streaks';
import { useWelcome } from '../../lib/welcome';
import { useAppLock } from '../../ui/AppLock';
import { Text } from '../Text';
import { Emblem } from '../ranks/Emblem';
import { Flame, useStill } from './Flame';

type Kind = StreakCelebration['kind'];
/** Moments worth a full screen; the rest is a small card that leaves by itself. */
const BIG: readonly Kind[] = [
  'broken',
  'restored',
  'rank_games',
  'rank_brain',
  'rank',
  'milestone',
];
const ORDER: readonly Kind[] = [
  'broken',
  'restored',
  'rank_games',
  'rank_brain',
  'rank',
  'milestone',
  'achievement',
  'frozen',
  'challenge',
  'level',
  'friend',
  'badge',
  'daily',
];
const EYEBROW: Record<Kind, string> = {
  milestone: 'Milestone',
  level: 'Level up',
  badge: 'Badge unlocked',
  restored: 'Welcome back',
  friend: 'Friend streak',
  daily: 'Streak kept',
  broken: 'Streak ended',
  frozen: 'Freeze used',
  rank: 'New streak title',
  rank_games: 'New Games rank',
  rank_brain: 'New Brain Arena rank',
  achievement: 'Achievement',
  challenge: 'Challenge complete',
};

/** The emblem family of each rank moment. */
const RANK_ART: Partial<Record<Kind, 'games' | 'brain' | 'streak'>> = {
  rank: 'streak',
  rank_games: 'games',
  rank_brain: 'brain',
};

function Art({ item, size }: { item: StreakCelebration; size: number }) {
  const still = useStill();
  const pop = useRef(new Animated.Value(still ? 1 : 0.3)).current;
  useEffect(() => {
    if (!still) Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: true }).start();
  }, [pop, still]);
  const days = item.value;
  if (item.kind === 'broken') return <Flame days={days} size={size} mood="ending" />;
  if (item.kind === 'restored') return <Flame days={days} size={size} mood="rising" from={0} />;
  if (item.kind === 'frozen') return <Flame days={days} size={size} mood="frozen" />;
  return (
    <Animated.View style={{ transform: [{ scale: pop }] }}>
      {item.kind === 'daily' || item.kind === 'milestone' || item.kind === 'friend' ? (
        <Flame days={days} size={size} from={Math.max(0, days - 1)} />
      ) : item.art && RANK_ART[item.kind] ? (
        <Emblem system={RANK_ART[item.kind]!} art={item.art} size={size * 1.15} />
      ) : (
        <Text style={{ fontSize: size * 0.62, lineHeight: size * 0.8 }}>{item.emoji}</Text>
      )}
    </Animated.View>
  );
}

function Big({
  item,
  lost,
  recovery,
  onDone,
}: {
  item: StreakCelebration;
  lost: StreakView | null;
  recovery: StreakMoments['recovery'];
  onDone: () => void;
}) {
  const api = useStreaksApi();
  const { motion } = useStillTheme();
  const [busy, setBusy] = useState(false);
  const ended = item.kind === 'broken';
  const close = () => {
    void api.seen([item.id]).catch(() => undefined);
    onDone();
  };
  const restorable = ended && !!lost?.restore?.available;
  const restore = async () => {
    setBusy(true);
    try {
      await api.restore(lost!.kind);
      close();
    } catch (e) {
      Alert.alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal transparent visible animationType={motion} onRequestClose={close}>
      <View style={styles.backdrop}>
        <LinearGradient
          colors={ended ? ['#334155', '#0f172a'] : [item.color as `#${string}`, '#7c3aed']}
          style={styles.big}
          testID={ended ? 'streak-broken' : 'streak-celebration'}
        >
          <Art item={item} size={120} />
          <Text variant="overline" style={[styles.white, { marginTop: 8 }]}>
            {EYEBROW[item.kind]}
          </Text>
          <Text variant="display" style={styles.white}>
            {item.title}
          </Text>
          <Text style={styles.white}>{item.body}</Text>
          {ended ? (
            <Text style={[styles.white, restorable ? styles.way : { marginTop: 8 }]}>
              {restorable
                ? restoreText(recovery, lost!)
                : 'Every long streak began with day 1. Yours can start again today.'}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            {restorable && canRestore(recovery.method, lost!) ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void restore()}
                style={[styles.btn, { backgroundColor: '#f97316', opacity: busy ? 0.6 : 1 }]}
              >
                <Text variant="label" style={styles.white}>
                  {recovery.method === 'approval' ? 'Ask to restore' : 'Restore my streak'}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                close();
                if (ended) router.navigate('/streaks' as Href);
              }}
              style={[styles.btn, { backgroundColor: '#fff' }]}
            >
              <Text variant="label" style={{ color: ended ? '#0f172a' : '#7c3aed' }}>
                {ended
                  ? 'Start again'
                  : item.kind === 'rank_games' || item.kind === 'rank_brain'
                    ? 'Great'
                    : 'Keep it going 🔥'}
              </Text>
            </Pressable>
          </View>
        </LinearGradient>
      </View>
    </Modal>
  );
}

const useStillTheme = () => ({ motion: useStill() ? ('none' as const) : ('fade' as const) });

/** A small card for everyday moments: it leaves by itself and never blocks the screen. */
function Small({
  item,
  more,
  onDone,
}: {
  item: StreakCelebration;
  more: number;
  onDone: () => void;
}) {
  const still = useStill();
  const v = useRef(new Animated.Value(still ? 1 : 0)).current;
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!still) Animated.spring(v, { toValue: 1, friction: 7, useNativeDriver: true }).start();
    const t = setTimeout(() => done.current(), 7000);
    return () => clearTimeout(t);
  }, [item.id, v, still]);
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      testID="streak-moment"
      style={[
        styles.small,
        {
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }],
        },
      ]}
    >
      <LinearGradient
        colors={[item.color as `#${string}`, '#7c3aed']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.smallIn}
      >
        <Art item={item} size={52} />
        <Pressable
          style={{ flex: 1 }}
          accessibilityRole="button"
          onPress={() => {
            onDone();
            router.navigate('/streaks' as Href);
          }}
        >
          <Text variant="overline" style={{ color: '#fff' }}>
            {EYEBROW[item.kind]}
          </Text>
          <Text variant="label" style={{ color: '#fff' }} numberOfLines={2}>
            {item.title}
          </Text>
          <Text variant="meta" style={{ color: '#fff' }} numberOfLines={2}>
            {item.body}
            {item.kind === 'achievement' && item.value ? ` +${item.value} SC.` : ''}
            {more ? ` And ${more} more.` : ''}
          </Text>
        </Pressable>
        <Pressable accessibilityLabel="Close" hitSlop={10} onPress={onDone}>
          <Ionicons name="close" size={20} color="#fff" />
        </Pressable>
      </LinearGradient>
    </Animated.View>
  );
}

/** Streak moments on every screen (docs/streaks.md → Moments); never during a call or a lock. */
export function StreakMomentsHost() {
  const api = useStreaksApi();
  const path = usePathname();
  const { locked } = useAppLock();
  // After the welcome animation, not under it.
  const welcome = useWelcome();
  const { data, reload } = useStreakMoments();
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const list = (data?.celebrations ?? [])
    .filter((c) => !hidden.has(c.id))
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const item = list[0];
  if (!data || !item || locked || welcome || path.startsWith('/call/')) return null;
  const hide = (ids: string[]) => setHidden((h) => new Set([...h, ...ids]));
  if (BIG.includes(item.kind))
    return (
      <Big
        key={item.id}
        item={item}
        lost={data.lost.find((s) => s.kind === item.streak) ?? null}
        recovery={data.recovery}
        onDone={() => {
          hide([item.id]);
          void reload();
        }}
      />
    );
  // One card for all the small ones, so they never come one after another.
  const small = list.map((c) => c.id);
  return (
    <Small
      key={item.id}
      item={item}
      more={small.length - 1}
      onDone={() => {
        hide(small);
        void api.seen(small).catch(() => undefined);
      }}
    />
  );
}

const styles = StyleSheet.create({
  white: { color: '#fff', textAlign: 'center' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  big: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 28,
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
  way: {
    marginTop: 10,
    padding: 12,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,.12)',
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
  },
  btn: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11 },
  small: { position: 'absolute', left: 16, right: 16, bottom: 96, zIndex: 50 },
  smallIn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    padding: 12,
  },
});
