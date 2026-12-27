import { Ionicons } from '@expo/vector-icons';
import { useT } from '@sampledge/i18n/react';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { LogoMark } from '../components/AnimatedLogo';
import { Text } from '../components/Text';
import { alpha, fonts, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { PressableScale } from './PressableScale';

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * Compact header for the tab screens: the SampConnect mark and wordmark on Home, a bold title
 * elsewhere, and up to three round actions on the right. One line, 52 points tall.
 */
export function AppHeader({
  title,
  brand = false,
  right,
  left,
}: {
  title?: string;
  brand?: boolean;
  right?: ReactNode;
  left?: ReactNode;
}) {
  const { theme } = useTheme();
  return (
    <View style={styles.bar}>
      {left}
      {brand ? (
        <View style={styles.brand} accessibilityRole="header" accessibilityLabel="SampConnect">
          <LogoMark size={30} />
          <Text style={[styles.word, { color: theme.colors.text }]}>
            Samp<Text style={[styles.word, { color: theme.colors.accent }]}>Connect</Text>
          </Text>
        </View>
      ) : (
        <Text variant="title" accessibilityRole="header" style={{ flex: 1 }} numberOfLines={1}>
          {title}
        </Text>
      )}
      <View style={styles.right}>{right}</View>
    </View>
  );
}

/** Round header action with an optional count. */
export function HeaderButton({
  icon,
  label,
  onPress,
  count,
  filled,
  onDark,
  tint,
  testID,
  children,
}: {
  icon?: IconName;
  label: string;
  onPress: () => void;
  count?: number;
  filled?: boolean;
  /** On a photo or gradient: frosted white button. */
  onDark?: boolean;
  /** Draws the icon in this colour on a soft tint of it (e.g. amber while muted). */
  tint?: string;
  testID?: string;
  children?: ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <PressableScale
      onPress={onPress}
      hitSlop={6}
      scaleTo={0.88}
      accessibilityRole="button"
      accessibilityLabel={`${label}${count ? `, ${count} unread` : ''}`}
      testID={testID}
      style={[
        styles.btn,
        {
          backgroundColor: filled
            ? c.accent
            : tint
              ? alpha(tint, 0.18)
              : onDark
                ? 'rgba(255,255,255,0.2)'
                : alpha(c.text, theme.dark ? 0.08 : 0.05),
        },
      ]}
    >
      {children ?? (
        <Ionicons
          name={icon!}
          size={21}
          color={filled ? c.onAccent : (tint ?? (onDark ? '#fff' : c.text))}
        />
      )}
      {count ? (
        <View style={[styles.count, { borderColor: c.background }]}>
          <Text style={styles.countText}>{count > 99 ? '99+' : count}</Text>
        </View>
      ) : null}
    </PressableScale>
  );
}

/** On a section opened from Connect that keeps the bottom bar: always goes up to Connect. */
export function BackToConnect() {
  const t = useT();
  return (
    <HeaderButton
      icon="chevron-back"
      label={t('Back to Connect')}
      onPress={() => router.navigate('/connect')}
      testID="back-to-connect"
    />
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    gap: space.sm,
  },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  word: { fontFamily: fonts.bold, fontSize: 21, lineHeight: 26, letterSpacing: -0.6 },
  right: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  btn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  count: {
    position: 'absolute',
    top: -3,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    backgroundColor: '#F43F5E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { color: '#fff', fontSize: 10, lineHeight: 12, fontFamily: fonts.bold },
});
