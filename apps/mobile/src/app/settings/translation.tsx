import { Ionicons } from '@expo/vector-icons';
import {
  DEFAULT_TRANSLATION_PREFS,
  TRANSLATION_LANGUAGES,
  baseTag,
  translationLanguageName,
  type TranslationPrefs,
} from '@sampledge/contracts';
import { useI18n } from '@sampledge/i18n/react';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useTranslationPrefs } from '../../state/useTranslation';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * Settings › Translation (docs/translation.md): the language messages are translated into,
 * suggestions, manual or automatic, never-translate languages, restore defaults. Yours only,
 * saved offline and synced to all your devices.
 */
export default function TranslationSettings() {
  const { theme } = useTheme();
  const c = theme.colors;
  const appLanguage = useI18n().language;
  const { prefs, status, save } = useTranslationPrefs();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const set = (p: Partial<TranslationPrefs>) => save({ ...prefs, ...p });
  const needle = q.trim().toLowerCase();
  const list = TRANSLATION_LANGUAGES.filter(
    (l) => !needle || `${l.name} ${l.native} ${l.code}`.toLowerCase().includes(needle),
  );
  const addable = TRANSLATION_LANGUAGES.filter(
    (l) =>
      (!l.code.includes('-') || l.code.startsWith('zh')) && !prefs.never.includes(baseTag(l.code)),
  );
  const card = [styles.card, { backgroundColor: c.surface, borderColor: c.border }];

  const option = (
    key: string,
    title: string,
    sub: string,
    selected: boolean,
    onPress: () => void,
  ) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      testID={`translation-lang-${key}`}
      style={[
        styles.option,
        selected && { backgroundColor: alpha(c.accent, 0.12), borderColor: c.accent },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text variant="label">{title}</Text>
        <Text variant="meta" tone="muted" style={{ textAlign: 'left' }}>
          {sub}
        </Text>
      </View>
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={20}
        color={selected ? c.accent : c.textSubtle}
      />
    </Pressable>
  );

  return (
    <Screen edges={['bottom']}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[card, { flexDirection: 'row', gap: space.md }]}>
          <View style={[styles.icon, { backgroundColor: c.accent }]}>
            <Ionicons name="language" size={20} color={c.onAccent} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="label">Translate messages</Text>
            <Text variant="meta" tone="muted">
              Messages in other languages show “Translate”. A translation is only for you: it never
              changes the message or sends anything to anyone. Long-press any message for Translate.
            </Text>
            {status && !status.available ? (
              <Text variant="meta" tone="muted" testID="translation-unavailable">
                {status.reason}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={card}>
          <Text variant="overline" tone="subtle">
            Translate into
          </Text>
          <Text variant="meta" tone="muted">
            {prefs.language
              ? `Messages are translated into ${translationLanguageName(prefs.language)}.`
              : `Following your app language (${translationLanguageName(appLanguage)}).`}
          </Text>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search languages"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Search languages"
            style={[styles.search, { borderColor: c.border, color: c.text }]}
          />
          <View style={{ gap: 4 }}>
            {!needle
              ? option(
                  'app',
                  'Same as my app language',
                  translationLanguageName(appLanguage),
                  prefs.language === null,
                  () => set({ language: null }),
                )
              : null}
            {list.map((l) =>
              option(l.code, l.name, l.native, prefs.language === l.code, () =>
                set({ language: l.code }),
              ),
            )}
          </View>
        </View>

        <View style={card}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text variant="label">Suggest translations</Text>
              <Text variant="meta" tone="muted">
                “Hindi · Translate · Never translate Hindi” under messages in other languages. Off:
                Translate stays in the long-press menu.
              </Text>
            </View>
            <Switch
              value={prefs.suggest}
              onValueChange={(v) => set({ suggest: v })}
              accessibilityLabel="Suggest translations"
              testID="translation-suggest"
              trackColor={{ true: c.accent, false: c.border }}
            />
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text variant="label">Translate automatically</Text>
              <Text variant="meta" tone="muted">
                Messages in other languages are translated as they arrive. Off: only when you tap
                Translate.
              </Text>
            </View>
            <Switch
              value={prefs.show === 'auto'}
              disabled={!prefs.suggest}
              onValueChange={(v) => set({ show: v ? 'auto' : 'manual' })}
              accessibilityLabel="Translate automatically"
              testID="translation-auto"
              trackColor={{ true: c.accent, false: c.border }}
            />
          </View>
        </View>

        <View style={card}>
          <Text variant="overline" tone="subtle">
            Never translate
          </Text>
          <Text variant="meta" tone="muted">
            No suggestions or automatic translations for these languages, in every chat.
          </Text>
          <View style={styles.chips} testID="translation-never-list">
            {prefs.never.length ? (
              prefs.never.map((code) => (
                <Pressable
                  key={code}
                  onPress={() => set({ never: prefs.never.filter((n) => n !== code) })}
                  accessibilityRole="button"
                  accessibilityLabel={`Translate ${translationLanguageName(code)} again`}
                  style={[styles.chip, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}
                >
                  <Text variant="meta">{translationLanguageName(code)}</Text>
                  <Ionicons name="close" size={14} color={c.textSubtle} />
                </Pressable>
              ))
            ) : (
              <Text variant="meta" tone="muted">
                None yet.
              </Text>
            )}
          </View>
          <Pressable
            onPress={() => setAdding((a) => !a)}
            accessibilityRole="button"
            style={styles.addRow}
          >
            <Ionicons name={adding ? 'chevron-up' : 'add'} size={16} color={c.accent} />
            <Text variant="label" tone="accent">
              Add a language
            </Text>
          </Pressable>
          {adding ? (
            <View style={styles.chips}>
              {addable.map((l) => (
                <Pressable
                  key={l.code}
                  onPress={() => set({ never: [...new Set([...prefs.never, baseTag(l.code)])] })}
                  accessibilityRole="button"
                  style={[styles.chip, { borderColor: c.border }]}
                >
                  <Text variant="meta">{l.name}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        <Pressable
          onPress={() => save(DEFAULT_TRANSLATION_PREFS)}
          accessibilityRole="button"
          testID="translation-reset"
          style={styles.addRow}
        >
          <Ionicons name="refresh" size={16} color={c.textMuted} />
          <Text variant="label" tone="muted">
            Restore default translation settings
          </Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 8,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
});
