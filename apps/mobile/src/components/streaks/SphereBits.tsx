import type { AchievementPerson, StreakStatus } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { alpha } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { Text } from '../Text';
import { useStill } from './Flame';

/** Small shared pieces of StreakSphere on the phone: photo rings, podium and pills. */

export const openAchiever = (id: string) =>
  router.push({ pathname: '/streaks/person', params: { id } } as unknown as Href);

function ringColors(status: StreakStatus, days: number): [string, string, ...string[]] {
  if (status === 'frozen') return ['#fdc943', '#068456', '#feda86'];
  if (status === 'paused' || status === 'protected') return ['#82cba7', '#61aa87'];
  if (days >= 100) return ['#fde047', '#ec4899', '#c4693d'];
  if (days >= 30) return ['#f97316', '#ec4899', '#bd6236'];
  return ['#fbbf24', '#f97316', '#f43f5e'];
}

/** A person's photo in their streak ring, with the days on it. Opens their achievements. */
export function RingPhoto({
  person,
  days = 0,
  status = 'done',
  size = 46,
  press = true,
}: {
  person: AchievementPerson;
  days?: number;
  status?: StreakStatus;
  size?: number;
  press?: boolean;
}) {
  const c = useTheme().theme.colors;
  const outer = size + 10;
  const body = (
    <View style={{ width: outer, height: outer }}>
      <LinearGradient
        colors={days > 0 ? ringColors(status, days) : [c.border, c.border]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: outer / 2 }]}
      />
      <View
        style={{
          margin: 3,
          padding: 2,
          borderRadius: outer / 2,
          backgroundColor: c.surface,
        }}
      >
        <Avatar name={person.name} uri={person.avatarUrl} size={size} />
      </View>
      {days > 0 ? (
        <View style={styles.days}>
          <Text style={styles.daysText}>🔥{days}</Text>
        </View>
      ) : null}
    </View>
  );
  if (!press) return body;
  return (
    <Pressable
      onPress={() => openAchiever(person.userId)}
      accessibilityRole="button"
      accessibilityLabel={`${person.name}, open achievements`}
      hitSlop={4}
    >
      {body}
    </Pressable>
  );
}

const STATUS: Record<StreakStatus, [string, string]> = {
  done: ['Kept today', '#10b981'],
  at_risk: ['Today to go', '#f59e0b'],
  frozen: ['Frozen', '#fdc943'],
  paused: ['On a break', '#8fa99b'],
  protected: ['Protected day', '#61aa87'],
  lost: ['Starting again', '#8fa99b'],
  none: ['Not started', '#8fa99b'],
};
export function StatusDot({ status }: { status: StreakStatus }) {
  const [label, color] = STATUS[status];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
      <Text variant="meta" tone="muted">
        {label}
      </Text>
    </View>
  );
}

/** "3 min", "2 h", "4 d", then the date. */
export function ago(iso: string): string {
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return 'now';
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h`;
  if (min < 7 * 1440) return `${Math.floor(min / 1440)} d`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** Pills in one row that scrolls sideways. */
export function PillRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (v: T) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 6 }}
      accessibilityLabel={label}
    >
      {options.map(([id, text]) => (
        <Pressable
          key={id}
          onPress={() => onChange(id)}
          accessibilityRole="button"
          accessibilityState={{ selected: value === id }}
          style={[styles.pill, { backgroundColor: value === id ? c.accent : alpha(c.text, 0.07) }]}
        >
          <Text variant="label" style={{ color: value === id ? c.onAccent : c.text }}>
            {text}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** A card in the section's surface. */
export function Panel({ children, testID }: { children: ReactNode; testID?: string }) {
  const c = useTheme().theme.colors;
  return (
    <View
      testID={testID}
      style={[styles.panel, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      {children}
    </View>
  );
}

/** Up and down slowly (a crown); still with reduced motion. */
function Bob({ children }: { children: ReactNode }) {
  const still = useStill();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) return;
    const step = (toValue: number) =>
      Animated.timing(v, {
        toValue,
        duration: 1100,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      });
    const a = Animated.loop(Animated.sequence([step(1), step(0)]));
    a.start();
    return () => a.stop();
  }, [v, still]);
  return (
    <Animated.View
      style={{
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) },
          { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-5deg', '5deg'] }) },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

const PLACE = [
  { from: '#fde68a', to: '#f59e0b', h: 86, cup: '🏆' },
  { from: '#ddece4', to: '#8fa99b', h: 62, cup: '🥈' },
  { from: '#fed7aa', to: '#c2703d', h: 46, cup: '🥉' },
];

/** The top three on a stage. */
export function Podium({
  people,
}: {
  people: {
    person: AchievementPerson;
    streak: number;
    status: StreakStatus;
    score: string;
    line: string;
  }[];
}) {
  if (people.length < 3) return null;
  return (
    <LinearGradient colors={['#1d4737', '#6b2800', '#831843']} style={styles.stage} testID="podium">
      {[1, 0, 2].map((i) => {
        const p = people[i]!;
        const look = PLACE[i]!;
        return (
          <View key={p.person.userId} style={styles.place}>
            {i === 0 ? (
              <Bob>
                <Text style={{ fontSize: 30, lineHeight: 38 }}>👑</Text>
              </Bob>
            ) : null}
            <RingPhoto
              person={p.person}
              days={p.streak}
              status={p.status}
              size={i === 0 ? 62 : 46}
            />
            <Text variant="label" style={styles.white} numberOfLines={1}>
              {p.person.me ? 'You' : p.person.name}
            </Text>
            <Text variant="meta" style={styles.white} numberOfLines={1}>
              {p.line}
            </Text>
            <Text variant="label" style={[styles.white, { fontWeight: '800' }]}>
              {p.score}
            </Text>
            <LinearGradient colors={[look.from, look.to]} style={[styles.step, { height: look.h }]}>
              <Text style={{ fontSize: 24, lineHeight: 32 }}>{look.cup}</Text>
            </LinearGradient>
          </View>
        );
      })}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  days: {
    position: 'absolute',
    bottom: -5,
    alignSelf: 'center',
    borderRadius: 999,
    paddingHorizontal: 6,
    backgroundColor: '#c2410c',
  },
  daysText: { color: '#fff', fontSize: 10, lineHeight: 15, fontWeight: '800' },
  pill: { borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 },
  panel: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
  stage: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    borderRadius: 24,
    paddingTop: 16,
    paddingHorizontal: 12,
    overflow: 'hidden',
  },
  place: { flex: 1, alignItems: 'center', gap: 3, minWidth: 0 },
  white: { color: '#fff', textAlign: 'center' },
  step: {
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingTop: 6,
    marginTop: 6,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
});
