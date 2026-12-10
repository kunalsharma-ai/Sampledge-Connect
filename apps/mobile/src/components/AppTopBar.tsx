import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { createContext, useContext, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Appearance } from '@sampledge/contracts';
import { useNotifications } from '../state/hooks';
import {
  alpha,
  customTheme,
  PALETTE_IDS,
  PALETTES,
  paletteThemeId,
  radius,
  space,
  THEMES,
  type Theme,
} from '../theme/themes';
import { useAppearanceChoice } from '../state/useAppearanceChoice';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';
import { LanguagePicker } from './LanguagePicker';
import { useT } from '@sampledge/i18n/react';

/** True inside the tabs, where the app bar already covers the top safe area. */
export const TopInsetHandled = createContext(false);
export const useTopInsetHandled = () => useContext(TopInsetHandled);

const MODES: { id: Appearance['mode']; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'light', label: 'Light', icon: 'sunny-outline' },
  { id: 'dark', label: 'Dark', icon: 'moon-outline' },
  { id: 'system', label: 'System', icon: 'phone-portrait-outline' },
];

/** Picks a palette and mode here, then saves it to the account (synced to every device). */
function useChoose() {
  const { choose } = useAppearanceChoice();
  // Picking a mode here turns off a light/dark schedule; other settings are kept.
  return (a: Pick<Appearance, 'palette' | 'mode'>) =>
    choose({ ...a, schedule: null, custom: null });
}

function Swatch({
  t,
  active,
  label,
  onPress,
  disabled,
}: {
  t: Theme;
  active: boolean;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const c = t.colors;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: active, disabled }}
      accessibilityLabel={label}
      aria-checked={active}
      style={[
        styles.swatch,
        {
          borderColor: active ? theme.colors.accent : theme.colors.border,
          borderWidth: active ? 2 : StyleSheet.hairlineWidth,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <View style={[styles.swatchArt, { backgroundColor: c.background }]}>
        <View style={[styles.swatchCard, { backgroundColor: c.surface }]}>
          <View style={[styles.bar, { backgroundColor: c.bubbleOther, width: '70%' }]} />
          <View
            style={[styles.bar, { backgroundColor: c.accent, width: '50%', alignSelf: 'flex-end' }]}
          />
          <View style={[styles.bar, { backgroundColor: c.accentSecondary, width: '35%' }]} />
        </View>
        {active ? (
          <View style={[styles.check, { backgroundColor: c.accent }]}>
            <Ionicons name="checkmark" size={11} color={c.onAccent} />
          </View>
        ) : null}
      </View>
      <Text variant="meta" numberOfLines={1} style={{ textAlign: 'center' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The appearance sheet: light/dark/system and the colour palettes. */
export function AppearanceSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { theme, appearance, org } = useTheme();
  const t = useT();
  const choose = useChoose();
  const insets = useSafeAreaInsets();
  const c = theme.colors;
  const locked = !!org?.enforceTheme;
  const shown = theme.dark ? 'dark' : 'light';
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={styles.scrim}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t('Close')}
      />
      <Animated.View
        entering={FadeIn.duration(160)}
        style={[
          styles.sheet,
          { backgroundColor: c.surfaceRaised, paddingBottom: insets.bottom + space.lg },
        ]}
        accessibilityViewIsModal
      >
        <View style={[styles.grabber, { backgroundColor: c.border }]} />
        <Text variant="heading">{t('Appearance')}</Text>
        <Text variant="meta" tone="muted">
          {locked
            ? org?.organizationName
              ? t('{name} sets the theme for everyone.', { name: org.organizationName })
              : t('Your organization sets the theme for everyone.')
            : t('Saved to your account and synced to all your devices.')}
        </Text>
        <View
          accessibilityRole="radiogroup"
          style={[styles.modes, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}
        >
          {MODES.map((m) => {
            const on = appearance.mode === m.id && appearance.palette !== 'brand';
            return (
              <Pressable
                key={m.id}
                disabled={locked || appearance.palette === 'brand'}
                onPress={() => choose({ ...appearance, mode: m.id })}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                aria-checked={on}
                accessibilityLabel={t(m.label)}
                style={[styles.mode, on && { backgroundColor: c.accent }]}
              >
                <Ionicons name={m.icon} size={15} color={on ? c.onAccent : c.textMuted} />
                <Text variant="label" style={{ color: on ? c.onAccent : c.textMuted }}>
                  {t(m.label)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text variant="overline" tone="subtle">
          {t('Colour palette')}
        </Text>
        <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={styles.grid}>
          {PALETTE_IDS.map((p) => (
            <Swatch
              key={p}
              t={THEMES[paletteThemeId(p, shown)]}
              label={t(PALETTES[p].name)}
              active={appearance.palette === p}
              disabled={locked}
              onPress={() =>
                choose({
                  palette: p,
                  mode: appearance.palette === 'brand' ? shown : appearance.mode,
                })
              }
            />
          ))}
          {org ? (
            <Swatch
              t={customTheme({ primary: org.primary, secondary: org.secondary, dark: org.dark })}
              label={org.organizationName}
              active={appearance.palette === 'brand'}
              disabled={locked}
              onPress={() => choose({ palette: 'brand', mode: org.dark ? 'dark' : 'light' })}
            />
          ) : null}
        </ScrollView>
        <Pressable
          onPress={() => {
            onClose();
            router.push('/settings/appearance');
          }}
          accessibilityRole="link"
          testID="more-appearance"
          style={styles.more}
        >
          <Ionicons name="color-wand-outline" size={18} color={c.accent} />
          <Text variant="label" tone="accent" style={{ flex: 1 }}>
            More appearance settings
          </Text>
          <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
        </Pressable>
      </Animated.View>
    </Modal>
  );
}

function IconButton({
  icon,
  label,
  onPress,
  badge,
  testID,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  badge?: number;
  testID?: string;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={6}
      style={({ pressed }) => [
        styles.icon,
        { backgroundColor: pressed ? alpha(theme.colors.text, 0.08) : 'transparent' },
        disabled && { opacity: 0.5 },
      ]}
    >
      <Ionicons name={icon} size={21} color={theme.colors.text} />
      {badge ? (
        <Animated.View
          key={badge}
          entering={ZoomIn.springify()}
          style={[
            styles.badge,
            { backgroundColor: theme.colors.danger, borderColor: theme.colors.background },
          ]}
        >
          <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

/**
 * The app bar on every tab: SampConnect (or the organization's) name and logo, the section,
 * one-tap light/dark, colour palettes and the notification bell.
 */
export function AppTopBar({ title }: { title: string }) {
  const { theme, appearance, org } = useTheme();
  const t = useT();
  const { unread } = useNotifications();
  const insets = useSafeAreaInsets();
  const choose = useChoose();
  const [sheet, setSheet] = useState(false);
  const c = theme.colors;
  const locked = !!org?.enforceTheme;
  const dark = theme.dark;
  const name = org?.displayName ?? 'SampConnect';
  return (
    <View
      style={[
        styles.bar_,
        {
          paddingTop: insets.top + 6,
          backgroundColor: alpha(c.background, 0.92),
          borderBottomColor: c.border,
        },
      ]}
    >
      {org?.logo ? (
        <Image source={{ uri: org.logo }} style={styles.logo} resizeMode="contain" />
      ) : (
        <View style={[styles.logo, { backgroundColor: c.accent }]}>
          <Ionicons name="chatbubble-ellipses" size={16} color={c.onAccent} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" numberOfLines={1} style={{ fontSize: 15 }}>
          {name}
        </Text>
        <Text variant="meta" tone="subtle" numberOfLines={1}>
          {t(title)}
        </Text>
      </View>
      {appearance.palette !== 'brand' ? (
        <IconButton
          icon={dark ? 'moon-outline' : 'sunny-outline'}
          label={dark ? t('Switch to light mode') : t('Switch to dark mode')}
          testID="mode-toggle"
          disabled={locked}
          onPress={() => choose({ ...appearance, mode: dark ? 'light' : 'dark' })}
        />
      ) : null}
      <IconButton
        icon="color-palette-outline"
        label={t('Theme and colours')}
        testID="theme-switcher"
        onPress={() => setSheet(true)}
      />
      <LanguagePicker />
      <IconButton
        icon="notifications-outline"
        label={
          unread > 0 ? t('Notifications, {count} unread', { count: unread }) : t('Notifications')
        }
        testID="notification-bell"
        badge={unread}
        onPress={() => router.navigate('/(tabs)/activity')}
      />
      <AppearanceSheet visible={sheet} onClose={() => setSheet(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  more: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  bar_: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  logo: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space.xs,
  },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 2,
    right: 1,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, lineHeight: 12, fontWeight: '700' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.lg,
    gap: space.md,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2 },
  modes: {
    flexDirection: 'row',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
    gap: 3,
  },
  mode: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  swatch: { width: '23.5%', borderRadius: radius.md, padding: 6, gap: 6 },
  swatchArt: { height: 46, borderRadius: radius.sm, padding: 6, justifyContent: 'flex-end' },
  swatchCard: { borderRadius: 6, padding: 5, gap: 3 },
  bar: { height: 5, borderRadius: 3 },
  check: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
