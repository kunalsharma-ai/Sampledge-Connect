import { SAMP_APP_BRANDS, partnerApp, sampAppKey, type SampAppKey } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { usePartnerApps } from '../state/usePartnerApps';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/**
 * The official Sampledge app logos (Kunal's files, as crisp PNGs: phones can't run the CSS
 * animation inside the SVGs, so the app animates them). `dark` = made for dark backgrounds.
 */
const FILES: Record<SampAppKey, { icon: number; dark: number; light: number }> = {
  sampforce: {
    icon: require('../../assets/apps/sampforce/icon.png'),
    dark: require('../../assets/apps/sampforce/logo-dark.png'),
    light: require('../../assets/apps/sampforce/logo-light.png'),
  },
  sampcrew: {
    icon: require('../../assets/apps/sampcrew/icon.png'),
    dark: require('../../assets/apps/sampcrew/logo-dark.png'),
    light: require('../../assets/apps/sampcrew/logo-light.png'),
  },
  sampcode: {
    icon: require('../../assets/apps/sampcode/icon.png'),
    dark: require('../../assets/apps/sampcode/logo-dark.png'),
    light: require('../../assets/apps/sampcode/logo-light.png'),
  },
  sampbidx: {
    icon: require('../../assets/apps/sampbidx/icon.png'),
    dark: require('../../assets/apps/sampbidx/logo-dark.png'),
    light: require('../../assets/apps/sampbidx/logo-light.png'),
  },
  samptrek: {
    icon: require('../../assets/apps/samptrek/icon.png'),
    dark: require('../../assets/apps/samptrek/logo-dark.png'),
    light: require('../../assets/apps/samptrek/logo-light.png'),
  },
  talk2tax: {
    icon: require('../../assets/apps/talk2tax/icon.png'),
    dark: require('../../assets/apps/talk2tax/logo-dark.png'),
    light: require('../../assets/apps/talk2tax/logo-light.png'),
  },
};

/**
 * The official, animated logo of a Sampledge app (SampForce, SampCrew, SampCode, SampBidx,
 * SampTrek, Talk2Tax): pops in when shown, then floats gently with a soft glow in the app's own
 * colour. Still when the phone or Appearance asks for less motion. Fixed size, so nothing shifts
 * while it loads. Unknown apps render nothing: check with `sampAppKey` when a fallback is needed.
 */
export function SampAppLogo({
  app,
  variant = 'icon',
  size = 40,
  tile = false,
  entrance = true,
  float = true,
  delay = 0,
  decorative = false,
  initial = false,
  style,
}: {
  /** A key, name or provider id: `sampforce`, `SampBidX`, `sampledge.samptrek`... */
  app: string;
  /** `icon` = the mark; `logo` = mark + name + tagline. */
  variant?: 'icon' | 'logo';
  /** Height in points (an icon is square). */
  size?: number;
  /** Icon on a soft tile, for cards and lists. */
  tile?: boolean;
  entrance?: boolean;
  float?: boolean;
  delay?: number;
  decorative?: boolean;
  /** An app with no logo shows its first letter on its colour (otherwise nothing). */
  initial?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme, reducedMotion } = useTheme();
  const listed = usePartnerApps();
  const official = sampAppKey(app);
  const own = listed.find((a) => a.key === app) ?? listed.find((a) => a.key === official);
  // An app added in the Console whose name only resembles an official one never borrows its logo.
  const key = own && own.key !== official ? null : official;
  const uploaded = variant === 'icon' ? (own?.logo ?? null) : null;
  /** The uploaded logo that couldn't load (offline the first time). */
  const [failed, setFailed] = useState<string | null>(null);
  const shown = useSharedValue(entrance && !reducedMotion ? 0 : 1);
  const bob = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      shown.value = 1;
      bob.value = 0;
      return;
    }
    if (entrance) shown.value = withDelay(delay, withSpring(1, { damping: 11, stiffness: 140 }));
    if (float)
      bob.value = withDelay(
        delay + 600,
        withRepeat(
          withSequence(
            withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
        ),
      );
    return () => {
      cancelAnimation(shown);
      cancelAnimation(bob);
    };
  }, [reducedMotion, entrance, float, delay, shown, bob]);

  const motion = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [
      { translateY: (1 - shown.value) * 6 - bob.value * (variant === 'logo' ? 1.5 : 2) },
      { scale: 0.82 + shown.value * 0.18 },
    ],
  }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: 0.05 + bob.value * 0.1 }));

  const label = decorative ? undefined : `${(own ?? partnerApp(app)).name} logo`;
  if (uploaded && failed !== uploaded)
    return (
      <Image
        source={{ uri: uploaded }}
        style={{ width: size, height: size, borderRadius: size * 0.22 }}
        resizeMode="contain"
        fadeDuration={0}
        onError={() => setFailed(uploaded)}
        accessible={!decorative}
        accessibilityLabel={label}
      />
    );
  if (!key) {
    if (!initial && !own) return null;
    const it = own ?? partnerApp(app);
    return (
      <LinearGradient
        colors={[...it.colors]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        accessible={!decorative}
        accessibilityLabel={label}
        style={[
          {
            width: size,
            height: size,
            borderRadius: size * 0.24,
            alignItems: 'center',
            justifyContent: 'center',
          },
          style,
        ]}
      >
        <Text style={{ color: '#fff', fontSize: size * 0.56, lineHeight: size, fontWeight: '800' }}>
          {it.name
            .replace(/^samp(?=.)/i, '')
            .charAt(0)
            .toUpperCase()}
        </Text>
      </LinearGradient>
    );
  }
  const b = SAMP_APP_BRANDS[key];
  const files = FILES[key];
  const logo = variant === 'logo';
  const width = logo ? Math.round(size * b.logoAspect) : size;
  const dark = theme.dark;
  const inner = tile ? Math.round(size * 0.9) : size;

  return (
    <View
      style={[{ width, height: size }, style]}
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : 'image'}
      accessibilityLabel={
        decorative ? undefined : logo ? `${b.name} by Sampledge` : `${b.name} logo`
      }
      importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
    >
      <Animated.View style={[styles.fill, motion]}>
        {!logo ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.glow,
              { backgroundColor: b.glow, borderRadius: size, margin: size * 0.18 },
              glowStyle,
            ]}
          />
        ) : null}
        <View
          style={[
            styles.fill,
            tile && {
              borderRadius: size * 0.28,
              backgroundColor: dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.04)',
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: dark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)',
            },
          ]}
        >
          <Image
            source={logo ? (dark ? files.dark : files.light) : files.icon}
            style={{ width: logo ? width : inner, height: logo ? size : inner }}
            resizeMode="contain"
            fadeDuration={0}
          />
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  glow: { ...StyleSheet.absoluteFill },
});
