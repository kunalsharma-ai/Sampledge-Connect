import { KH_COLORS, KH_NOTEBOOK_ICONS, type KhKind } from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import { KhParagraphsDoc } from '../../components/KhRender';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { KH_KIND_LABEL, useKhActions, useKhDraft } from '../../state/useKnowledge';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const KINDS: KhKind[] = ['notebook', 'section', 'page', 'note'];

/**
 * Quick capture on the phone (docs/knowledge-hub.md → "Phone"): a note, notebook, section or
 * page with plain text. It is saved on this phone first and sends when there is a connection.
 */
function NewKnowledgeItem() {
  const { theme } = useTheme();
  const c = theme.colors;
  const p = useLocalSearchParams<{
    kind?: string;
    notebookId?: string;
    sectionId?: string;
    parentId?: string;
  }>();
  const kind: KhKind = KINDS.includes(p.kind as KhKind) ? (p.kind as KhKind) : 'note';
  const act = useKhActions();
  const [title, setTitle] = useState('');
  // A new note's text is kept until it is saved.
  const [text, setText] = useKhDraft(`new|${kind}|${p.sectionId ?? ''}|${p.parentId ?? ''}`);
  const [icon, setIcon] = useState<string>(KH_NOTEBOOK_ICONS[0]!);
  const [color, setColor] = useState<string>(KH_COLORS[0]);
  const [busy, setBusy] = useState(false);
  const withText = kind === 'note' || kind === 'page';

  const save = async () => {
    setBusy(true);
    try {
      const fields: Record<string, unknown> & { title: string } = {
        title: title.trim() || (kind === 'note' ? 'Untitled note' : `New ${kind}`),
      };
      if (kind === 'notebook') Object.assign(fields, { icon, color });
      if (kind === 'section') Object.assign(fields, { notebookId: p.notebookId, color });
      if (kind === 'page')
        Object.assign(fields, {
          notebookId: p.notebookId,
          sectionId: p.sectionId,
          parentId: p.parentId || null,
        });
      if (withText && text.trim()) fields['content'] = KhParagraphsDoc(text);
      const id = await act.create(kind, fields);
      setText('');
      router.replace({ pathname: '/knowledge/[id]', params: { id } });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{ title: p.parentId ? 'New subpage' : `New ${KH_KIND_LABEL[kind].toLowerCase()}` }}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: space.lg, gap: space.md }}
          keyboardShouldPersistTaps="handled"
        >
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={kind === 'note' ? 'Title (optional)' : 'Name'}
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Title"
            maxLength={200}
            autoFocus={!withText}
            style={[styles.title, { color: c.text, borderColor: c.border }]}
          />
          {kind === 'notebook' ? (
            <View style={{ gap: space.sm }}>
              <Text variant="overline" tone="subtle">
                Icon
              </Text>
              <View style={styles.wrap}>
                {KH_NOTEBOOK_ICONS.map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => setIcon(e)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: icon === e }}
                    accessibilityLabel={`Icon ${e}`}
                    style={[
                      styles.swatch,
                      {
                        borderColor: icon === e ? c.accent : c.border,
                        borderWidth: icon === e ? 2 : 1,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 20 }}>{e}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
          {kind === 'notebook' || kind === 'section' ? (
            <View style={{ gap: space.sm }}>
              <Text variant="overline" tone="subtle">
                Colour
              </Text>
              <View style={styles.wrap}>
                {KH_COLORS.map((hex, i) => (
                  <Pressable
                    key={hex}
                    onPress={() => setColor(hex)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: color === hex }}
                    accessibilityLabel={`Colour ${i + 1}`}
                    style={[
                      styles.dot,
                      {
                        backgroundColor: hex,
                        borderColor: color === hex ? c.text : 'transparent',
                      },
                    ]}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {withText ? (
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Write here…"
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Text"
              multiline
              autoFocus
              textAlignVertical="top"
              style={[
                styles.body,
                { color: c.text, borderColor: c.border, backgroundColor: c.surfaceRaised },
              ]}
            />
          ) : null}
          <Text variant="meta" tone="subtle">
            Private to you. Saved on this phone first, then on every device you use.
            {withText ? ' Formatting, tables and pictures can be added on the web.' : ''}
          </Text>
          <Button title="Save" icon="checkmark" onPress={() => void save()} busy={busy} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 22,
    fontWeight: '700',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: space.sm,
  },
  body: {
    minHeight: 220,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    fontSize: 16,
    lineHeight: 23,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  swatch: {
    width: 42,
    height: 42,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 3 },
});

export default withSection('knowledge', NewKnowledgeItem);
