import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LANGUAGES, languageInfo, type LanguageCode, type AppLanguage } from '@sampledge/i18n';
import { useI18n, useT } from '@sampledge/i18n/react';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/** Short mark for the header button: EN, हि, ع, 中 … */
const MARKS: Partial<Record<string, string>> = { ar: 'ع', ur: 'اُر', fa: 'فا', he: 'עב' };
function shortMark(l: AppLanguage): string {
  const mark = MARKS[l.code];
  if (mark) return mark;
  if (/^[A-Za-zÀ-ž ]+$/.test(l.native)) return l.code.slice(0, 2).toUpperCase();
  return [...l.native][0] ?? l.code;
}

type Row =
  { kind: 'device' } | { kind: 'header'; title: string } | { kind: 'lang'; info: AppLanguage };

/** Every language with search; picking one applies it at once and syncs to the account. */
export function LanguageList({ onPicked, style }: { onPicked?: () => void; style?: ViewStyle }) {
  const t = useT();
  const { theme } = useTheme();
  const { choice, language, deviceLanguage, setLanguage } = useI18n();
  const [q, setQ] = useState('');
  const c = theme.colors;
  const s = q.trim().toLowerCase();
  const match = (l: AppLanguage) =>
    !s ||
    l.name.toLowerCase().includes(s) ||
    l.native.toLowerCase().includes(s) ||
    l.code.toLowerCase().startsWith(s);
  const india = LANGUAGES.filter((l) => l.region === 'india' && match(l));
  const world = LANGUAGES.filter((l) => l.region === 'world' && match(l));
  const rows: Row[] = [
    ...(s ? [] : [{ kind: 'device' } as const]),
    ...(india.length ? [{ kind: 'header', title: t('Indian languages') } as const] : []),
    ...india.map((info) => ({ kind: 'lang', info }) as const),
    ...(world.length ? [{ kind: 'header', title: t('World languages') } as const] : []),
    ...world.map((info) => ({ kind: 'lang', info }) as const),
  ];
  const pick = (code: LanguageCode | null) => {
    setLanguage(code);
    onPicked?.();
  };
  const device = languageInfo(deviceLanguage);

  return (
    <View style={[{ flex: 1, gap: space.sm }, style]}>
      <View style={[styles.search, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}>
        <Ionicons name="search" size={16} color={c.textSubtle} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={t('Search languages')}
          placeholderTextColor={c.textSubtle}
          accessibilityLabel={t('Search languages')}
          testID="language-search"
          autoCorrect={false}
          style={[styles.searchInput, { color: c.text }]}
        />
      </View>
      <FlatList
        data={rows}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(r, i) => (r.kind === 'lang' ? r.info.code : `${r.kind}-${i}`)}
        ListEmptyComponent={
          <Text variant="meta" tone="subtle" style={{ textAlign: 'center', padding: space.lg }}>
            {t('No language matches “{query}”', { query: q.trim() })}
          </Text>
        }
        renderItem={({ item }) => {
          if (item.kind === 'header')
            return (
              <Text variant="overline" tone="subtle" style={styles.header}>
                {item.title}
              </Text>
            );
          const isDevice = item.kind === 'device';
          const on = isDevice ? choice === null : choice === item.info.code;
          const current = !isDevice && language === item.info.code;
          return (
            <Pressable
              onPress={() => pick(isDevice ? null : item.info.code)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              testID={isDevice ? 'language-device' : `language-${item.info.code}`}
              style={({ pressed }) => [
                styles.row,
                on && { backgroundColor: alpha(c.accent, 0.12) },
                pressed && { backgroundColor: alpha(c.text, 0.06) },
              ]}
            >
              {isDevice ? (
                <View style={[styles.deviceIcon, { backgroundColor: c.surfaceSunken }]}>
                  <Ionicons name="phone-portrait-outline" size={16} color={c.textMuted} />
                </View>
              ) : null}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="label" numberOfLines={1}>
                  {isDevice ? t('Device language') : item.info.native}
                </Text>
                <Text variant="meta" tone="subtle" numberOfLines={1}>
                  {isDevice ? `${device.native} · ${t('follows this device')}` : item.info.name}
                </Text>
              </View>
              {!isDevice && item.info.dir === 'rtl' ? (
                <Text
                  variant="meta"
                  tone="subtle"
                  style={[styles.badge, { borderColor: c.border }]}
                >
                  {t('Right to left')}
                </Text>
              ) : null}
              {on || current ? (
                <Ionicons name="checkmark" size={18} color={on ? c.accent : c.textSubtle} />
              ) : (
                <View style={{ width: 18 }} />
              )}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

/** Bottom sheet with the language list. */
export function LanguageSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const c = theme.colors;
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
        testID="language-panel"
      >
        <View style={[styles.grabber, { backgroundColor: c.border }]} />
        <Text variant="heading">{t('Language')}</Text>
        <Text variant="meta" tone="muted">
          {t('Saved to your account and synced to all your devices.')}
        </Text>
        <LanguageList onPicked={onClose} />
      </Animated.View>
    </Modal>
  );
}

/**
 * The header's language button (next to light/dark and the palettes), also on the sign-in
 * screen. `variant="pill"` shows the language's own name.
 */
export function LanguagePicker({ variant = 'icon' }: { variant?: 'icon' | 'pill' }) {
  const t = useT();
  const { theme } = useTheme();
  const { language } = useI18n();
  const [open, setOpen] = useState(false);
  const info = languageInfo(language);
  const c = theme.colors;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t('Language: {language}', { language: info.native })}
        testID="language-picker"
        hitSlop={6}
        style={({ pressed }) => [
          variant === 'icon' ? styles.icon : [styles.pill, { borderColor: c.border }],
          { backgroundColor: pressed ? alpha(c.text, 0.08) : 'transparent' },
        ]}
      >
        <Ionicons name="language-outline" size={variant === 'icon' ? 19 : 17} color={c.text} />
        <Text
          variant="meta"
          style={
            variant === 'icon'
              ? { fontSize: 10, lineHeight: 12, fontWeight: '700', color: c.text }
              : { color: c.text }
          }
        >
          {variant === 'icon' ? shortMark(info) : info.native}
        </Text>
      </Pressable>
      <LanguageSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  icon: {
    minWidth: 38,
    height: 38,
    borderRadius: 19,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  pill: {
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '85%',
    height: '85%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.lg,
    gap: space.sm,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.sm,
    height: 40,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  header: { paddingHorizontal: space.xs, paddingTop: space.md, paddingBottom: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.sm,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  deviceIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: 6,
    fontSize: 10,
  },
});
