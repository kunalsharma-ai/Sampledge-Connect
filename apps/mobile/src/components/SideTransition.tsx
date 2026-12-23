import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useT } from '@sampledge/i18n/react';
import { Text } from './Text';
import { onSidePlay, type SidePlay } from '../state/menuSide';
import { useTheme } from '../theme/ThemeProvider';

/** How long each side's animation runs, in ms (same as the web). */
export const SIDE_PLAY_MS = { work: 560, social: 680, business: 720 } as const;
/** Reduced motion: a gentle fade (colour wash + chip), no movement. Same as the web. */
export const SIDE_PLAY_GENTLE_MS = 520;

/** Heights of the chart bars in the Business picture (share of its height). */
const BARS = [0.24, 0.38, 0.32, 0.54, 0.48, 0.7, 0.88];
const SPARKS = Array.from({ length: 12 }, (_, i) => {
  const wobble = ((i * 37) % 11) / 11;
  const angle = ((360 / 12) * i + wobble * 14) * (Math.PI / 180);
  const dist = 80 + wobble * 100;
  return { dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist, size: 12 + (i % 3) * 4 };
});

/**
 * The Work | Connect switch animation on the phone (docs/navigation.md → "Switch animation").
 * Connect: a warm burst from the tapped switch with sparkles and a "Connect" chip. Work: one
 * clean accent sweep across the screen with a "Work" chip. Business: a teal burst with a growing
 * chart and a "Business" chip. Drawn over the app with touches
 * passing through (pointerEvents none); only transform and opacity animate on the native
 * driver. It plays on EVERY tap; with reduced motion (phone setting or Appearance → Motion) a
 * gentle version plays instead: a soft colour wash and the chip fading in and out, no movement.
 *
 * The clock starts only once the picture is on screen (an effect after it renders). Starting it
 * in the tap handler raced the new tab's first render, which holds the JS thread: by the time the
 * overlay mounted the animation had often already finished, so it seemed to play only sometimes.
 */
export function SideTransition() {
  const { theme, reducedMotion } = useTheme();
  const c = theme.colors;
  const t = useT();
  const { width: w, height: h } = useWindowDimensions();
  const [play, setPlay] = useState<(SidePlay & { gentle: boolean }) | null>(null);
  const p = useRef(new Animated.Value(0)).current;
  const reduced = useRef(reducedMotion);
  reduced.current = reducedMotion;

  useEffect(
    () =>
      onSidePlay((next) => {
        p.stopAnimation();
        p.setValue(0);
        setPlay({ ...next, gentle: reduced.current });
      }),
    [p],
  );

  // Run each play from the start once it is drawn; a quick second tap gets a new id and restarts.
  useEffect(() => {
    if (!play) return;
    p.setValue(0);
    const anim = Animated.timing(p, {
      toValue: 1,
      duration: play.gentle ? SIDE_PLAY_GENTLE_MS : SIDE_PLAY_MS[play.to],
      easing: play.gentle ? Easing.inOut(Easing.quad) : Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished) setPlay((cur) => (cur?.id === play.id ? null : cur));
    });
    return () => anim.stop();
  }, [play, p]);

  if (!play) return null;

  if (play.gentle) {
    const social = play.to === 'social';
    const business = play.to === 'business';
    const wash: [string, string, ...string[]] = social
      ? ['#FB923C', '#EC4899', '#8B5CF6']
      : business
        ? ['#0F766E', '#1E3A8A']
        : [c.accent, c.accent];
    const chip: [string, string] = social
      ? ['#C2410C', '#BE185D']
      : business
        ? ['#0F766E', '#1E3A8A']
        : [c.accent, c.accent];
    const fg = social || business ? '#fff' : c.onAccent;
    return (
      <View
        key={play.id}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        testID="side-transition"
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: p.interpolate({
                inputRange: [0, 0.35, 0.6, 1],
                outputRange: [0, 0.22, 0.22, 0],
              }),
            },
          ]}
        >
          <LinearGradient
            colors={wash}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
        <Animated.View
          style={[
            styles.chip,
            {
              opacity: p.interpolate({
                inputRange: [0, 0.25, 0.7, 1],
                outputRange: [0, 1, 1, 0],
              }),
            },
          ]}
        >
          <LinearGradient
            colors={chip}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
          />
          <View style={styles.chipRow}>
            <Ionicons
              name={social ? 'sparkles' : business ? 'storefront' : 'briefcase'}
              size={20}
              color={fg}
            />
            <Text variant="title" style={{ color: fg }}>
              {social ? t('Connect') : business ? t('Business') : t('Work')}
            </Text>
          </View>
        </Animated.View>
      </View>
    );
  }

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

  if (play.to === 'business') {
    const x = play.x ?? w / 2;
    const y = play.y ?? h / 2;
    const r = Math.ceil(Math.hypot(Math.max(x, w - x), Math.max(y, h - y)));
    const barW = Math.min(56, (w - 48) / BARS.length - 10);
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
            opacity: p.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.95, 0.92, 0] }),
            transform: [
              { scale: p.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.001, 1, 1.04] }) },
            ],
          }}
        >
          <LinearGradient
            colors={['#14B8A6', '#0F766E', '#1E3A8A']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
        <View style={styles.bars}>
          {BARS.map((pct, i) => {
            const height = h * 0.6 * pct;
            const start = 0.04 + i * 0.04;
            return (
              <Animated.View
                key={i}
                style={{
                  width: barW,
                  height,
                  borderTopLeftRadius: 8,
                  borderTopRightRadius: 8,
                  overflow: 'hidden',
                  opacity: p.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
                  transform: [
                    {
                      translateY: p.interpolate({
                        inputRange: [0, start, start + 0.36, 1],
                        outputRange: [height, height, 0, 0],
                      }),
                    },
                  ],
                }}
              >
                <LinearGradient
                  colors={[
                    'rgba(248,201,90,0.85)',
                    'rgba(153,246,228,0.5)',
                    'rgba(255,255,255,0.06)',
                  ]}
                  locations={[0, 0.06, 1]}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            );
          })}
        </View>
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
            colors={['#0F766E', '#1E3A8A']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
          />
          <View style={styles.chipRow}>
            <Ionicons name="storefront" size={20} color="#fff" />
            <Text variant="title" style={{ color: '#fff' }}>
              {t('Business')}
            </Text>
          </View>
          <Text variant="meta" style={{ color: '#fff', opacity: 0.9 }}>
            {t('Customers, campaigns and sales')}
          </Text>
        </Animated.View>
      </View>
    );
  }

  const fg = c.onAccent;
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
          colors={['transparent', `${c.accent}DD`, `${c.accent}EE`, 'transparent']}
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
          colors={[c.accent, c.accent]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
        />
        <View style={styles.chipRow}>
          <Ionicons name="briefcase" size={20} color={fg} />
          <Text variant="title" style={{ color: fg }}>
            {t('Work')}
          </Text>
        </View>
        <Text variant="meta" style={{ color: fg, opacity: 0.9 }}>
          {t('Focus on what matters today')}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  bars: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 10,
  },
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
