import { Ionicons } from '@expo/vector-icons';
import { KH_VOICE_LANGUAGES } from '@sampledge/contracts';
import { useMemo, useState } from 'react';
import { Modal, Pressable, SectionList, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { phoneKnows } from '../lib/voiceNotes';
import { weights, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/** The languages this phone can listen to, with search by English or own name. */
export function VoiceLanguageSheet({
  visible,
  value,
  known,
  onPick,
  onClose,
}: {
  visible: boolean;
  value: string;
  /** What the phone said it knows (empty: it didn't say). */
  known: string[];
  onPick: (tag: string) => void;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [q, setQ] = useState('');
  const sections = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = KH_VOICE_LANGUAGES.filter(
      (l) =>
        phoneKnows(known, l.tag) &&
        (!s || l.name.toLowerCase().includes(s) || l.native.toLowerCase().includes(s)),
    );
    return (
      [
        ['india', 'Languages of India'],
        ['world', 'World languages'],
      ] as const
    )
      .map(([g, title]) => ({ title, data: list.filter((l) => l.group === g) }))
      .filter((x) => x.data.length);
  }, [q, known]);
  const close = () => {
    setQ('');
    onClose();
  };
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: c.background }} edges={['top', 'bottom']}>
        <View style={styles.head}>
          <Text variant="title">I speak</Text>
          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={8}
          >
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        </View>
        <View style={[styles.search, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}>
          <Ionicons name="search" size={18} color={c.textSubtle} />
          <TextInput
            value={q}
            onChangeText={setQ}
            autoCorrect={false}
            placeholder="Search languages"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Search languages"
            style={{
              flex: 1,
              color: c.text,
              fontWeight: weights.regular,
              fontSize: 16,
              height: 44,
            }}
          />
        </View>
        <SectionList
          sections={sections}
          keyExtractor={(l) => l.tag}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={20}
          stickySectionHeadersEnabled={false}
          ListEmptyComponent={
            <Text tone="muted" style={{ textAlign: 'center', padding: space.xl }}>
              No language matches “{q}” on this phone.
            </Text>
          }
          renderSectionHeader={({ section }) => (
            <Text variant="overline" tone="subtle" style={styles.group}>
              {section.title}
            </Text>
          )}
          renderItem={({ item }) => {
            const on = item.tag === value;
            return (
              <Pressable
                onPress={() => {
                  onPick(item.tag);
                  close();
                }}
                accessibilityRole="button"
                accessibilityLabel={item.name}
                accessibilityState={{ selected: on }}
                style={({ pressed }) => [
                  styles.row,
                  {
                    backgroundColor: on
                      ? c.surfaceRaised
                      : pressed
                        ? c.surfaceSunken
                        : 'transparent',
                  },
                ]}
              >
                <Text variant={on ? 'bodyStrong' : 'body'} style={{ flex: 1 }} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.native !== 'English' && item.native !== item.name ? (
                  <Text variant="label" tone="muted">
                    {item.native}
                  </Text>
                ) : null}
                {on ? <Ionicons name="checkmark" size={18} color={c.accent} /> : null}
              </Pressable>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space.lg,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  group: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: space.lg,
    paddingVertical: 10,
    minHeight: 48,
  },
});
