import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text as RNText, View } from 'react-native';
import {
  CODE_LANGUAGES,
  chatDisplayOf,
  codeLanguageLabel,
  highlightCode,
  type CodeTokenKind,
} from '@sampledge/contracts';
import { useAppearanceChoice } from '../state/useAppearanceChoice';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/** Code snippets on the phone (docs/chat-display.md): same look and settings as the web. */

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const TOKEN_COLOR: Record<CodeTokenKind, string> = {
  plain: '#e6e9f2',
  keyword: '#c792ea',
  string: '#c3e88d',
  comment: '#8a96b0',
  number: '#f78c6c',
  tag: '#f07178',
  attr: '#ffcb6b',
};

/** Your chat display settings as applied on this phone. */
export function useChatDisplay() {
  const { prefs } = useTheme();
  return chatDisplayOf(prefs.chat);
}

/**
 * The bar above the message box while writing a snippet: language (tap for the list, "auto"
 * when detected), Wrap text and Auto-detect language (synced settings), and close.
 */
export function CodeSnippetBar({
  language,
  auto,
  onPick,
  onClose,
}: {
  language: string;
  auto: boolean;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const display = useChatDisplay();
  const { choose } = useAppearanceChoice();
  const [open, setOpen] = useState(false);
  const set = (patch: Partial<typeof display>) => choose({ chat: { ...display, ...patch } });
  return (
    <View testID="code-composer" style={[styles.bar, { borderColor: c.border }]}>
      <View style={styles.barRow}>
        <Pressable
          onPress={() => setOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityLabel={`Snippet language: ${codeLanguageLabel(language)}`}
          accessibilityState={{ expanded: open }}
          testID="code-language"
          style={[styles.chip, { backgroundColor: alpha(c.accent, 0.12) }]}
        >
          <Ionicons name="code-slash" size={14} color={c.accent} />
          <Text variant="label" style={{ color: c.accent }}>
            {codeLanguageLabel(language)}
            {auto && language !== 'text' ? ' · auto' : ''}
          </Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={13} color={c.accent} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable
          onPress={() => set({ wrapText: !display.wrapText })}
          accessibilityRole="switch"
          accessibilityLabel="Wrap text"
          accessibilityState={{ checked: display.wrapText }}
          hitSlop={6}
          style={[styles.icon, display.wrapText && { backgroundColor: alpha(c.accent, 0.14) }]}
        >
          <Ionicons
            name="return-down-back"
            size={17}
            color={display.wrapText ? c.accent : c.textMuted}
          />
        </Pressable>
        <Pressable
          onPress={() => set({ autoDetectCode: !display.autoDetectCode })}
          accessibilityRole="switch"
          accessibilityLabel="Auto-detect language"
          accessibilityState={{ checked: display.autoDetectCode }}
          hitSlop={6}
          style={[
            styles.icon,
            display.autoDetectCode && { backgroundColor: alpha(c.accent, 0.14) },
          ]}
        >
          <Ionicons
            name="sparkles-outline"
            size={16}
            color={display.autoDetectCode ? c.accent : c.textMuted}
          />
        </Pressable>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close code snippet"
          hitSlop={6}
          style={styles.icon}
        >
          <Ionicons name="close" size={18} color={c.textMuted} />
        </Pressable>
      </View>
      {open ? (
        <ScrollView
          style={[styles.list, { borderColor: c.border, backgroundColor: c.surface }]}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          {CODE_LANGUAGES.map((l) => (
            <Pressable
              key={l.id}
              onPress={() => {
                onPick(l.id);
                setOpen(false);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: l.id === language }}
              style={[
                styles.option,
                l.id === language && { backgroundColor: alpha(c.accent, 0.12) },
              ]}
            >
              <Text variant="body">{l.label}</Text>
              {l.id === language ? <Ionicons name="checkmark" size={16} color={c.accent} /> : null}
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

/** A snippet in a message: language, Copy, coloured code; long lines wrap or scroll sideways. */
export function CodeBlockView({ code, language }: { code: string; language: string }) {
  const { wrapText } = useChatDisplay();
  const [copied, setCopied] = useState(false);
  const tokens = useMemo(() => highlightCode(code, language), [code, language]);
  const body = (
    <RNText selectable style={styles.code}>
      {tokens.map((t, i) => (
        <RNText
          key={i}
          style={{
            color: TOKEN_COLOR[t.kind],
            fontStyle: t.kind === 'comment' ? 'italic' : 'normal',
          }}
        >
          {t.text}
        </RNText>
      ))}
    </RNText>
  );
  return (
    <View testID="code-block" style={styles.block}>
      <View style={styles.blockHead}>
        <Ionicons name="code-slash" size={13} color="#aab4cf" />
        <RNText style={styles.blockLabel}>{codeLanguageLabel(language)}</RNText>
        <View style={{ flex: 1 }} />
        <Pressable
          onPress={() => {
            void Clipboard.setStringAsync(code).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
          accessibilityRole="button"
          accessibilityLabel="Copy code"
          hitSlop={8}
          style={styles.copy}
        >
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={13} color="#aab4cf" />
          <RNText style={styles.blockLabel}>{copied ? 'Copied' : 'Copy'}</RNText>
        </Pressable>
      </View>
      {wrapText ? (
        <View style={styles.codeWrap}>{body}</View>
      ) : (
        <ScrollView horizontal nestedScrollEnabled contentContainerStyle={styles.codeWrap}>
          {body}
        </ScrollView>
      )}
    </View>
  );
}

export const CODE_INPUT_FONT = MONO;

const styles = StyleSheet.create({
  bar: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 4, marginBottom: 2 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    maxHeight: 220,
    marginTop: 6,
    marginHorizontal: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
  },
  option: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingVertical: 9,
  },
  block: {
    marginVertical: 4,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#141826',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    alignSelf: 'stretch',
  },
  blockHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  blockLabel: { color: '#aab4cf', fontSize: 12, fontWeight: '600' },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  codeWrap: { paddingHorizontal: 10, paddingVertical: 8 },
  code: { fontFamily: MONO, fontSize: 13, lineHeight: 19, color: '#e6e9f2' },
});
