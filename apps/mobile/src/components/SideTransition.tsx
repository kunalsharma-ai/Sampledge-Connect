import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useT } from '@sampledge/i18n/react';
import { Text } from './Text';
import { onSidePlay, type SidePlay } from '../state/menuSide';
import { useTheme } from '../theme/ThemeProvider';

/** How long each side's animation runs, in ms (same as the web). */
export const SIDE_PLAY_MS = { work: 560, social: 680, business: 600 } as const;

const SPARKS = Array.from({ length: 12 }, (_, i) => {
  const wobble = ((i * 37) % 11) / 11;
  const angle = ((360 / 12) * i + wobble * 14) * (Math.PI / 180);
  const dist = 80 + wobble * 100;
  return { dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist, size: 12 + (i % 3) * 4 };
});

/**
 * The Work | Connect switch animation on the phone (docs/navigation.md → "Switch animation").
 * Connect: a warm burst from the tapped switch with sparkles and a "Connect" chip. Work: one
 * clean accent sweep across the screen with a "Work" chip. Drawn over the app with touches
 * passing through (pointerEvents none); only transform and opacity animate on the native
 * driver. Skipped with reduced motion (phone setting or Appearance → Motion).
 */
export function SideTransition() {
  const { theme, reducedMotion } = useTheme();
  const c = theme.colors;
  const t = useT();
  const { width: w, height: h } = useWindowDimensions();
  const [play, setPlay] = useState<SidePlay | null>(null);
  const p = useRef(new Animated.Value(0)).current;
  const reduced = useRef(reducedMotion);
  reduced.current = reducedMotion;

  useEffect(
    () =>
      onSidePlay((next) => {
        if (reduced.current) return;
        p.stopAnimation();
        p.setValue(0);
        setPlay(next);
        Animated.timing(p, {
          toValue: 1,
          duration: SIDE_PLAY_MS[next.to],
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) setPlay((cur) => (cur?.id === next.id ? null : cur));
        });
      }),
    [p],
  );

  if (!play) return null;

  const chipOpacity = p.interpolate({ inputRange: [0, 0.28, 0.7, 1], outputRange: [0, 1, 1, 0] });

  if (play.to === 'social') {
    const x = play.x ?? w / 2;
    const y = play.y ?? h / 2;
    const r = Math.ceil(Math.hypot(Math.max(x, w - x), Math.max(y, h - y)));
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="side-transition">
        <Animated.View
          style={{
            position: 'absolute',
            left: x - r,
            top: y - r,
            width: r * 2,
            height: r * 2,
            borderRadius: r,
            overflow: 'hidden',
            opacity: p.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0.95, 0.9, 0] }),
            transform: [
              { scale: p.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0.001, 1, 1.04] }) },
            ],
          }}
        >
          <LinearGradient
            colors={['#FB923C', '#EC4899', '#8B5CF6']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
        {SPARKS.map((s, i) => (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              left: x - s.size / 2,
              top: y - s.size / 2,
              opacity: p.interpolate({ inputRange: [0, 0.55, 0.85], outputRange: [1, 1, 0] }),
              transform: [
                { translateX: p.interpolate({ inputRange: [0, 0.85], outputRange: [0, s.dx] }) },
                { translateY: p.interpolate({ inputRange: [0, 0.85], outputRange: [0, s.dy] }) },
                {
                  scale: p.interpolate({
                    inputRange: [0, 0.5, 0.85],
                    outputRange: [0.001, 1.25, 0.001],
                  }),
                },
                {
                  rotate: p.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '200deg'] }),
                },
              ],
            }}
          >
            <Ionicons name="sparkles" size={s.size} color="#FEF3C7" />
          </Animated.View>
        ))}
        <Animated.View
          style={[
            styles.chip,
            {
              opacity: chipOpacity,
              transform: [
                {
                  scale: p.interpolate({
                    inputRange: [0, 0.28, 0.7, 1],
                    outputRange: [0.8, 1.04, 1, 0.96],
                  }),
                },
              ],
            },
          ]}
        >
          <LinearGradient
            colors={['#C2410C', '#BE185D']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
          />
          <View style={styles.chipRow}>
            <Ionicons name="sparkles" size={20} color="#fff" />
            <Text variant="title" style={{ color: '#fff' }}>
              {t('Connect')}
            </Text>
          </View>
          <Text variant="meta" style={{ color: '#fff', opacity: 0.9 }}>
            {t('Your People. Your Moments. Your World.')}
          </Text>
        </Animated.View>
      </View>
    );
  }

  const business = play.to === 'business';
  const colors: [string, string] = business ? ['#0F766E', '#1E3A8A'] : [c.accent, c.accent];
  const fg = business ? '#fff' : c.onAccent;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="side-transition">
      <Animated.View
        style={{
          position: 'absolute',
          top: -h * 0.1,
          height: h * 1.2,
          left: 0,
          width: w * 1.3,
          transform: [
            {
              translateX: p.interpolate({ inputRange: [0, 1], outputRange: [-w * 1.4, w * 1.1] }),
            },
            { skewX: '-12deg' },
          ],
        }}
      >
        <LinearGradient
          colors={['transparent', `${colors[0]}DD`, `${colors[1]}EE`, 'transparent']}
          locations={[0, 0.22, 0.6, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View
        style={[
          styles.chip,
          {
            opacity: chipOpacity,
            transform: [
              {
                translateY: p.interpolate({
                  inputRange: [0, 0.3, 0.7, 1],
                  outputRange: [18, 0, 0, -12],
                }),
              },
            ],
          },
        ]}
      >
        <LinearGradient
          colors={colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
        />
        <View style={styles.chipRow}>
          <Ionicons name={business ? 'storefront' : 'briefcase'} size={20} color={fg} />
          <Text variant="title" style={{ color: fg }}>
            {business ? t('Business') : t('Work')}
          </Text>
        </View>
        <Text variant="meta" style={{ color: fg, opacity: 0.9 }}>
          {business ? t('Customers, campaigns and sales') : t('Focus on what matters today')}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    position: 'absolute',
    alignSelf: 'center',
    top: '44%',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 20,
    maxWidth: '86%',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
