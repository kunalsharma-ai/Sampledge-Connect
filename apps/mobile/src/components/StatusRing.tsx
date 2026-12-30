import { Ionicons } from '@expo/vector-icons';
import {
  statusRingKind,
  statusRingSegments,
  type NetworkStatus,
  type StatusRingKind,
} from '@sampledge/contracts';
import {
  STATUS_RING_GAP,
  STATUS_RING_SEEN,
  STATUS_RING_SEGMENT_GAP_DEG,
  STATUS_RING_WIDTH,
  STATUS_FONT_FACES,
  STATUS_RINGS,
} from '@sampledge/design-tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useId, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type TextStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Stop } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/** Ionicons for each ring type (the web uses the matching lucide icons). */
export const RING_ICON: Record<StatusRingKind, keyof typeof Ionicons.glyphMap> = {
  image: 'image',
  video: 'videocam',
  text: 'text',
  audio: 'mic',
  mixed: 'layers',
  private: 'lock-closed',
};

type RingInput = Pick<NetworkStatus, 'kind' | 'private' | 'viewedByMe'>;

/**
 * The status ring around a photo, the same as on the web: one arc per status in its type's
 * gradient (grey once seen), a soft glow and slow turn while there's something new, and a type
 * badge at the bottom left so colour is never the only cue.
 */
export function StatusRing({
  statuses,
  size,
  children,
  badge = true,
}: {
  statuses: readonly RingInput[];
  /** The avatar's size inside. */
  size: number;
  children: ReactNode;
  badge?: boolean;
}) {
  const { theme, motion } = useTheme();
  const tone = statusRingKind(statuses);
  const unseen = statuses.some((s) => !s.viewedByMe);
  // Gradient ids are global in a web page: each ring needs its own.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const spin = useSharedValue(0);
  const single = statuses.length === 1;
  useEffect(() => {
    if (unseen && single && motion.base)
      spin.value = withRepeat(withTiming(360, { duration: 9000, easing: Easing.linear }), -1);
    else {
      cancelAnimation(spin);
      spin.value = 0;
    }
  }, [unseen, single, spin, motion.base]);
  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));

  if (!tone) return <>{children}</>;
  const w = STATUS_RING_WIDTH;
  const outer = size + 2 * (w + STATUS_RING_GAP);
  const r = (outer - w) / 2;
  const circ = 2 * Math.PI * r;
  const segs = statusRingSegments(statuses);
  const n = Math.max(1, segs.length);
  const gap = n > 1 ? (STATUS_RING_SEGMENT_GAP_DEG / 360) * circ : 0;
  const len = circ / n - gap;
  const badgeSize = Math.max(16, Math.round(size * 0.36));
  return (
    <View
      style={{ width: outer, height: outer, alignItems: 'center', justifyContent: 'center' }}
      accessibilityLabel={`${STATUS_RINGS[tone].label} status${unseen ? ', new' : ''}`}
    >
      {unseen ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: outer / 2,
              shadowColor: STATUS_RINGS[tone].stops[1],
              shadowOpacity: 0.7,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 0 },
              elevation: 6,
            },
          ]}
        />
      ) : null}
      <Animated.View style={[StyleSheet.absoluteFill, spinStyle]} pointerEvents="none">
        <Svg width={outer} height={outer}>
          <Defs>
            {segs.map((s, k) => {
              const stops = s.seen ? STATUS_RING_SEEN.stops : STATUS_RINGS[s.ring].stops;
              return (
                <SvgGradient key={k} id={`sr${uid}g${k}`} x1="0" y1="0" x2="1" y2="1">
                  {stops.map((c, j) => (
                    <Stop key={j} offset={j / Math.max(1, stops.length - 1)} stopColor={c} />
                  ))}
                </SvgGradient>
              );
            })}
          </Defs>
          {segs.map((_, k) => (
            <Circle
              key={k}
              cx={outer / 2}
              cy={outer / 2}
              r={r}
              stroke={`url(#sr${uid}g${k})`}
              strokeWidth={w}
              strokeLinecap={n > 1 ? 'round' : 'butt'}
              fill="none"
              strokeDasharray={n > 1 ? `${len} ${circ - len}` : undefined}
              strokeDashoffset={n > 1 ? -(k * (circ / n) + gap / 2) : undefined}
              transform={`rotate(-90 ${outer / 2} ${outer / 2})`}
            />
          ))}
        </Svg>
      </Animated.View>
      {children}
      {badge ? (
        <LinearGradient
          colors={STATUS_RINGS[tone].stops as unknown as [string, string, ...string[]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.badge,
            {
              width: badgeSize,
              height: badgeSize,
              borderRadius: badgeSize / 2,
              borderColor: theme.colors.background,
              opacity: unseen ? 1 : 0.75,
            },
          ]}
        >
          <Ionicons name={RING_ICON[tone]} size={badgeSize * 0.55} color="#fff" />
        </LinearGradient>
      ) : null}
    </View>
  );
}

/** "🔒 Private" pill in the ring's colours. */
export function RingChip({ tone }: { tone: StatusRingKind }) {
  return (
    <LinearGradient
      colors={STATUS_RINGS[tone].stops as unknown as [string, string, ...string[]]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={styles.chip}
    >
      <Ionicons name={RING_ICON[tone]} size={11} color="#fff" />
      <Text variant="meta" style={{ color: '#fff', fontSize: 11 }}>
        {STATUS_RINGS[tone].label}
      </Text>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
});

const IOS_FACE: Record<string, string> = {
  serif: 'Georgia',
  monospace: 'Menlo',
  cursive: 'Snell Roundhand',
};

/** The font of a text status on this phone (the same five looks as on the web). */
export function statusFontStyle(f: NetworkStatus['font'] | undefined): TextStyle {
  const face = STATUS_FONT_FACES[f ?? 'sans'] ?? STATUS_FONT_FACES.sans;
  const ios = IOS_FACE[face.native];
  return {
    fontFamily: Platform.OS === 'ios' ? ios : face.native,
    fontWeight: String(face.weight) as TextStyle['fontWeight'],
  };
}
