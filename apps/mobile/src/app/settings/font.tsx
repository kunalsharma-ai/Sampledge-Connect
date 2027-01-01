import { Ionicons } from '@expo/vector-icons';
import {
  APP_FONTS,
  APP_FONT_GROUPS,
  DEFAULT_APP_FONT,
  appFont,
  findAppFonts,
  siteOf,
  type AppFont,
  type AppFontGroup,
} from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Chips } from '../../components/Chips';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useApp } from '../../state/AppProvider';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { loadLetters, type Letters } from '../../ui/appFont';

const GROUPS: { key: AppFontGroup | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  ...APP_FONT_GROUPS.map((g) => ({ key: g.id, label: g.name })),
];

/** Settings → Appearance → Font (docs/appearance.md → The font), the same choice as on the web. */
export default function FontScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { appearance, choose } = useAppearanceChoice();
  const { session } = useApp();
  const site = session?.serverUrl ? siteOf(session.serverUrl) : null;
  const [group, setGroup] = useState<AppFontGroup | 'all'>('all');
  const [words, setWords] = useState('');
  const chosen = appFont(appearance.font);
  const pick = (id: string) => choose({ font: id === DEFAULT_APP_FONT ? null : id });
  return (
    <Screen edges={['bottom']}>
      <FlatList
        data={findAppFonts(group === 'all' ? null : group, words)}
        keyExtractor={(f) => f.id}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        windowSize={3}
        contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: 80 }}
        ListHeaderComponent={
          <View style={{ gap: space.md, marginBottom: space.sm }}>
            <Text tone="muted">
              {`${APP_FONTS.length} fonts for the whole app, on all your devices. Only the one you pick is kept.`}
            </Text>
            <TextInput
              value={words}
              onChangeText={setWords}
              placeholder="Find a font"
              accessibilityLabel="Find a font"
              placeholderTextColor={c.textSubtle}
              testID="font-search"
              style={[
                styles.search,
                { color: c.text, borderColor: c.border, backgroundColor: c.surface },
              ]}
            />
            <Chips label="Kinds of fonts" options={GROUPS} selected={[group]} onToggle={setGroup} />
            {chosen.id !== DEFAULT_APP_FONT ? (
              <Pressable
                onPress={() => pick(DEFAULT_APP_FONT)}
                accessibilityRole="button"
                testID="font-reset"
                style={styles.back}
              >
                <Ionicons name="refresh" size={18} color={c.accent} />
                <Text variant="label" tone="accent">
                  Back to the device font
                </Text>
              </Pressable>
            ) : null}
          </View>
        }
        ListEmptyComponent={<Text tone="muted">No font has that name.</Text>}
        renderItem={({ item }) => (
          <FontRow f={item} on={item.id === chosen.id} site={site} onPick={() => pick(item.id)} />
        )}
      />
    </Screen>
  );
}

/** A font in its own letters, which are fetched when its row comes into view. */
function FontRow({
  f,
  on,
  site,
  onPick,
}: {
  f: AppFont;
  on: boolean;
  site: string | null;
  onPick: () => void;
}) {
  const c = useTheme().theme.colors;
  const [l, setL] = useState<Letters | null>(null);
  useEffect(() => {
    let here = true;
    loadLetters(f.id, site)
      .then((x) => here && setL(x))
      .catch(() => undefined);
    return () => {
      here = false;
    };
  }, [f.id, site]);
  const own = (size: number) =>
    l?.regular ? { fontFamily: l.regular, fontSize: size * l.scale } : { fontSize: size };
  return (
    <Pressable
      onPress={onPick}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      aria-checked={on}
      accessibilityLabel={f.name}
      testID={`font-${f.id}`}
      style={[
        styles.row,
        { borderColor: on ? c.accent : c.border, backgroundColor: c.surface, opacity: l ? 1 : 0.6 },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text style={[{ lineHeight: 30 }, own(19)]}>{f.name}</Text>
        <Text tone="muted" style={[{ lineHeight: 24 }, own(15)]}>
          {f.hindi ? 'Hello, नमस्ते' : 'Hello, how are you?'}
        </Text>
      </View>
      {on ? <Ionicons name="checkmark-circle" size={22} color={c.accent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  search: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    fontSize: 16,
  },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: 2,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
});
