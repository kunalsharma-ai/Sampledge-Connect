import { Ionicons } from '@expo/vector-icons';
import { APP_BRAND } from '@sampledge/design-tokens';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { Text } from '../components/Text';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { AnimatedLogo, useOwnBrand } from '../components/AnimatedLogo';

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * Friendly empty state: a small 3D-style scene (glossy orb, floating tile, soft floor shadow)
 * drawn in SVG so it stays sharp and light, with a gentle float unless motion is reduced.
 */
export function EmptyState({
  icon,
  title,
  body,
  children,
}: {
  icon: IconName;
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  const { theme, reducedMotion } = useTheme();
  const ownBrand = useOwnBrand();
  const f = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    f.value = withRepeat(
      withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [reducedMotion, f]);
  const float = useAnimatedStyle(() => ({ transform: [{ translateY: -6 * f.value }] }));
  return (
    <View style={styles.wrap}>
      <View style={styles.scene}>
        <Svg width={160} height={130} viewBox="0 0 160 130" style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="orb" cx="35%" cy="30%" r="75%">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.9} />
              <Stop offset="0.35" stopColor={APP_BRAND.sky} stopOpacity={0.55} />
              <Stop offset="1" stopColor={APP_BRAND.royal} stopOpacity={0.15} />
            </RadialGradient>
            <RadialGradient id="floor" cx="50%" cy="50%" r="50%">
              <Stop
                offset="0"
                stopColor={APP_BRAND.royalDeep}
                stopOpacity={theme.dark ? 0.55 : 0.25}
              />
              <Stop offset="1" stopColor={APP_BRAND.royalDeep} stopOpacity={0} />
            </RadialGradient>
            <LinearGradient id="spark" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={APP_BRAND.spark} />
              <Stop offset="1" stopColor="#F97316" />
            </LinearGradient>
          </Defs>
          <Ellipse cx="80" cy="118" rx="48" ry="8" fill="url(#floor)" />
          <Circle cx="80" cy="62" r="52" fill="url(#orb)" />
          <Circle cx="132" cy="26" r="6" fill="url(#spark)" />
          <Circle cx="24" cy="40" r="3.5" fill={APP_BRAND.violet} opacity={0.7} />
          <Rect
            x="118"
            y="88"
            width="9"
            height="9"
            rx="2.5"
            fill={APP_BRAND.sky}
            opacity={0.7}
            transform="rotate(20 122 92)"
          />
        </Svg>
        <Animated.View style={[styles.tile, float]}>
          <Svg width={64} height={64} viewBox="0 0 64 64" style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={APP_BRAND.sky} />
                <Stop offset="0.55" stopColor={APP_BRAND.royal} />
                <Stop offset="1" stopColor={APP_BRAND.violet} />
              </LinearGradient>
              <LinearGradient id="gloss" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#fff" stopOpacity={0.5} />
                <Stop offset="0.5" stopColor="#fff" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width="64" height="64" rx="20" fill="url(#tile)" />
            <Rect width="64" height="64" rx="20" fill="url(#gloss)" />
          </Svg>
          <Ionicons name={icon} size={30} color="#fff" />
        </Animated.View>
        {ownBrand ? null : <AnimatedLogo size={36} mode="intro" style={styles.logo} />}
      </View>
      <Text variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {body ? (
        <Text tone="muted" style={{ textAlign: 'center', maxWidth: 300 }}>
          {body}
        </Text>
      ) : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.xl,
    paddingHorizontal: space.lg,
  },
  scene: {
    width: 160,
    height: 130,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  tile: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -8,
    shadowColor: APP_BRAND.royal,
    shadowOpacity: 0.4,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  logo: { position: 'absolute', left: 98, top: 72 },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.sm,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
});
