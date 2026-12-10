import { Ionicons } from '@expo/vector-icons';
import {
  APPEARANCE_PRESETS,
  APPEARANCE_UNSYNCED_KEY,
  SIGN_IN_PRESET_IDS,
  type Appearance,
} from '@sampledge/contracts';
import Storage from 'expo-sqlite/kv-store';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { alpha, customTheme, paletteThemeId, radius, space, THEMES } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { AppMock, ThemeTile } from './AppearanceTile';
import { ColorRow } from './ChatThemeBits';
import { Text } from './Text';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';

const PRESETS = SIGN_IN_PRESET_IDS.map((id) => APPEARANCE_PRESETS.find((p) => p.id === id)!);
const MODES = [
  { id: 'light', label: msg('Light'), icon: 'sunny-outline' },
  { id: 'dark', label: msg('Dark'), icon: 'moon-outline' },
  { id: 'system', label: msg('System'), icon: 'phone-portrait-outline' },
] as const;

/**
 * Colour theme picker for the sign-in and sign-up screens: Light / Dark / System, the seven
 * named themes with previews, and your own primary and secondary colours. Applies at once and
 * stays on this phone; AppearanceSync saves it to the account at sign-in.
 */
export function SignInThemeButton() {
  const t = useT();
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t('Colour theme')}
        testID="sign-in-theme"
        style={[
          styles.button,
          { borderColor: theme.colors.border, backgroundColor: alpha(theme.colors.surface, 0.8) },
        ]}
      >
        <Ionicons name="color-palette-outline" size={18} color={theme.colors.accent} />
        <Text variant="label">{t('Theme')}</Text>
      </Pressable>
      <SignInThemeSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function SignInThemeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const { theme, motion, appearance, setAppearance } = useTheme();
  const insets = useSafeAreaInsets();
  const c = theme.colors;
  const [custom, setCustom] = useState(
    appearance.custom ?? { primary: '#2563EB', secondary: '#0D9488' },
  );
  if (!visible) return null;
  const set = (patch: Partial<Appearance>) => {
    setAppearance({ ...appearance, schedule: null, ...patch } as Appearance);
    Storage.setItemSync(APPEARANCE_UNSYNCED_KEY, '1');
  };
  const mode = appearance.schedule ? 'system' : appearance.mode;
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <Animated.View
        entering={motion.fast ? FadeIn.duration(motion.fast) : undefined}
        style={[styles.backdrop, { backgroundColor: alpha('#000000', theme.dark ? 0.55 : 0.3) }]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={t('Close')}
        />
        <Animated.View
          entering={motion.base ? SlideInDown.duration(motion.base) : undefined}
          style={{
            paddingBottom: insets.bottom + space.sm,
            paddingHorizontal: space.md,
            maxHeight: '88%',
          }}
        >
          <View style={[styles.sheet, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
            <ScrollView contentContainerStyle={{ gap: space.md }}>
              <View style={{ gap: 2 }}>
                <Text variant="heading">{t('Colour theme')}</Text>
                <Text variant="meta" tone="muted">
                  {t('Applies now. Saved to your account when you sign in.')}
                </Text>
              </View>
              <View
                style={[styles.modes, { backgroundColor: c.surfaceSunken ?? c.surface }]}
                accessibilityRole="radiogroup"
              >
                {MODES.map((m) => {
                  const on = mode === m.id;
                  return (
                    <Pressable
                      key={m.id}
                      onPress={() => set({ mode: m.id })}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      aria-checked={on}
                      testID={`sign-in-mode-${m.id}`}
                      style={[styles.mode, on && { backgroundColor: c.accent }]}
                    >
                      <Ionicons name={m.icon} size={16} color={on ? c.onAccent : c.textMuted} />
                      <Text variant="label" style={{ color: on ? c.onAccent : c.textMuted }}>
                        {t(m.label)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.grid}>
                {PRESETS.map((p) => (
                  <ThemeTile
                    key={p.id}
                    t={THEMES[paletteThemeId(p.palette, p.mode)]}
                    label={t(p.name)}
                    detail={p.mode === 'dark' ? t('Dark') : t('Light')}
                    active={appearance.presetId === p.id && appearance.palette === p.palette}
                    onPress={() =>
                      set({
                        palette: p.palette,
                        mode: p.mode,
                        bubbleStyle: p.bubbleStyle,
                        presetId: p.id,
                        custom: null,
                      })
                    }
                    testID={`sign-in-preset-${p.id}`}
                  />
                ))}
              </View>
              <View style={{ gap: space.sm }}>
                <Text variant="label">{t('Your own colours')}</Text>
                <AppMock t={customTheme({ ...custom, dark: mode === 'dark' })} />
                <ColorRow
                  label={t('Primary')}
                  value={custom.primary}
                  swatches={['#2563EB', '#7C3AED', '#0F6B4F', '#E11D48', '#EA580C', '#0891B2']}
                  onChange={(v) => setCustom((x) => ({ ...x, primary: v }))}
                  testID="sign-in-primary"
                />
                <ColorRow
                  label={t('Secondary')}
                  value={custom.secondary}
                  swatches={['#0D9488', '#F5B83D', '#EC4899', '#8B5CF6', '#22C55E', '#64748B']}
                  onChange={(v) => setCustom((x) => ({ ...x, secondary: v }))}
                />
                <Pressable
                  onPress={() => set({ palette: 'custom', custom, presetId: null })}
                  accessibilityRole="button"
                  testID="sign-in-apply-custom"
                  style={[styles.apply, { backgroundColor: c.accent }]}
                >
                  <Text variant="label" style={{ color: c.onAccent }}>
                    {t('Use my colours')}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, padding: space.md },
  modes: { flexDirection: 'row', borderRadius: radius.lg, padding: 4, gap: 4 },
  mode: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  apply: { borderRadius: radius.pill, paddingVertical: 12, alignItems: 'center' },
});
