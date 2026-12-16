import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, Rect } from 'react-native-svg';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import {
  PROFILE_MODES,
  PROFILE_MODE_INFO,
  modeColors,
  type ModeLook,
  type ProfileMode,
} from '@sampledge/contracts';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

/** The look of each mode (matches the web identity-toggle.tsx). */
export const MODE_LOOK: Record<
  ProfileMode,
  { colors: [string, string, string]; icon: keyof typeof Ionicons.glyphMap; accent: string }
> = {
  career: { colors: ['#0f172a', '#312e81', '#075985'], icon: 'briefcase', accent: '#F5B83D' },
  social: { colors: ['#d946ef', '#ec4899', '#f59e0b'], icon: 'sparkles', accent: '#ffffff' },
};

/** CareerSpace | SocialSphere switch under the profile header. */
export function IdentityToggle({
  mode,
  onChange,
  looks,
}: {
  mode: ProfileMode;
  onChange: (m: ProfileMode) => void;
  /** The owner's look per side (colours the active segment). */
  looks?: Record<ProfileMode, ModeLook>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Animated.View entering={FadeInDown.delay(40).duration(350)} style={{ gap: 6 }}>
      <View
        accessibilityRole="tablist"
        testID="identity-toggle"
        style={[styles.track, { backgroundColor: c.surface, borderColor: c.border }]}
      >
        {PROFILE_MODES.map((m) => {
          const on = m === mode;
          const info = PROFILE_MODE_INFO[m];
          const ink = looks ? modeColors(looks[m]).ink : '#fff';
          return (
            <Pressable
              key={m}
              onPress={() => onChange(m)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${info.name}: ${info.tagline}`}
              testID={`identity-${m}`}
              style={styles.seg}
            >
              {on ? (
                <Animated.View entering={FadeIn.duration(250)} style={StyleSheet.absoluteFill}>
                  <LinearGradient
                    colors={looks ? modeColors(looks[m]).colors : MODE_LOOK[m].colors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={[StyleSheet.absoluteFill, { borderRadius: radius.lg }]}
                  />
                </Animated.View>
              ) : null}
              <Ionicons
                name={MODE_LOOK[m].icon}
                size={16}
                color={on ? (looks ? ink : MODE_LOOK[m].accent) : c.textMuted}
              />
              <Text variant="bodyStrong" style={{ color: on ? ink : c.textMuted }}>
                {info.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
        {PROFILE_MODE_INFO[mode].tagline}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  seg: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: space.sm + 2,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
});

/** A side's background pattern (dots, grid, waves, sparkle) drawn faintly behind its content. */
export function LookPattern({ look }: { look: ModeLook }) {
  if (look.pattern === 'none') return null;
  const [a, b, c] = modeColors(look).colors;
  const id = `lp-${look.pattern}`;
  const size =
    look.pattern === 'grid'
      ? 28
      : look.pattern === 'waves'
        ? 40
        : look.pattern === 'sparkle'
          ? 80
          : 18;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: 0.35 }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
            {look.pattern === 'dots' ? <Circle cx={9} cy={9} r={1.6} fill={b} /> : null}
            {look.pattern === 'grid' ? (
              <Path d={`M ${size} 0 L 0 0 0 ${size}`} stroke={b} strokeWidth={1} fill="none" />
            ) : null}
            {look.pattern === 'waves' ? (
              <Path d="M0 20 Q 10 10 20 20 T 40 20" stroke={c} strokeWidth={1.5} fill="none" />
            ) : null}
            {look.pattern === 'sparkle' ? (
              <>
                <Circle cx={16} cy={24} r={2} fill={c} />
                <Circle cx={56} cy={48} r={1.5} fill={a} />
                <Circle cx={36} cy={70} r={2.5} fill={b} />
              </>
            ) : null}
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
