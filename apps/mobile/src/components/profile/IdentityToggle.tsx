import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { PROFILE_MODES, PROFILE_MODE_INFO, type ProfileMode } from '@sampledge/contracts';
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
}: {
  mode: ProfileMode;
  onChange: (m: ProfileMode) => void;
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
                    colors={MODE_LOOK[m].colors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={[StyleSheet.absoluteFill, { borderRadius: radius.lg }]}
                  />
                </Animated.View>
              ) : null}
              <Ionicons
                name={MODE_LOOK[m].icon}
                size={16}
                color={on ? MODE_LOOK[m].accent : c.textMuted}
              />
              <Text variant="bodyStrong" style={{ color: on ? '#fff' : c.textMuted }}>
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
