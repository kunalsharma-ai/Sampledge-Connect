import { Ionicons } from '@expo/vector-icons';
import type { ReadyGroup, ReadyLang, ReadyLine, ReadyPlace } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useReadyLang, useReadyLines, useReadyPicker, useSendOnce } from '../state/useReadyLines';
import { alpha, radius, space, weights } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/**
 * Ready-made messages on the phone (docs/ready-messages.md), the same parts in every chat: the
 * strip above the box and the one-tap row of a game. The words go to the box; the arrow sends.
 */
function useColors(dark?: boolean) {
  const { theme } = useTheme();
  const c = theme.colors;
  return dark
    ? {
        text: '#fff',
        muted: '#d7dbe4',
        line: 'rgba(255,255,255,0.22)',
        box: 'rgba(0,0,0,0.55)',
        fill: 'rgba(255,255,255,0.14)',
        accent: '#fff',
        on: '#0b1220',
      }
    : {
        text: c.text,
        muted: c.textMuted,
        line: c.border,
        box: c.surfaceRaised,
        fill: alpha(c.accent, 0.1),
        accent: c.accent,
        on: c.onAccent,
      };
}

export function ReadyGroups({
  groups,
  active,
  lang,
  onPick,
  dark,
}: {
  groups: ReadyGroup[];
  active: string | undefined;
  lang: ReadyLang;
  onPick: (id: string) => void;
  dark?: boolean;
}) {
  const c = useColors(dark);
  if (groups.length < 2) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: 6 }}
    >
      {groups.map((g) => {
        const on = g.id === active;
        return (
          <Pressable
            key={g.id}
            onPress={() => onPick(g.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[
              styles.chip,
              { borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accent : undefined },
            ]}
          >
            <Text variant="label" style={{ color: on ? c.on : c.text }}>
              {g.emoji} {g[lang]}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function ReadyLangSwitch({
  lang,
  onChange,
  dark,
}: {
  lang: ReadyLang;
  onChange: (l: ReadyLang) => void;
  dark?: boolean;
}) {
  const t = useT();
  const c = useColors(dark);
  const hindi = lang === 'en';
  return (
    <Pressable
      onPress={() => onChange(hindi ? 'hi' : 'en')}
      accessibilityRole="button"
      accessibilityLabel={hindi ? t('Show in Hindi') : t('Show in English')}
      hitSlop={6}
      testID="ready-lang"
      style={{ paddingHorizontal: 8, paddingVertical: 6 }}
    >
      <Text variant="label" style={{ color: c.muted }}>
        {hindi ? 'हिंदी' : 'English'}
      </Text>
    </Pressable>
  );
}

export function ReadyStrip({
  place,
  first,
  fresh,
  onPick,
  onSend,
  onClose,
  dark,
}: {
  place: ReadyPlace;
  first?: string;
  /** Nothing was written here yet: say what the strip is for. */
  fresh?: boolean;
  onPick: (text: string, lines: readonly ReadyLine[]) => void;
  onSend: (text: string) => unknown;
  onClose: () => void;
  /** Over a live picture. */
  dark?: boolean;
}) {
  const t = useT();
  const { motion } = useTheme();
  const c = useColors(dark);
  const p = useReadyPicker(place, 4, first);
  const { busy, fire } = useSendOnce(onSend);
  if (!p.group) return null;
  const come = motion.fast ? FadeInDown.duration(motion.fast) : undefined;
  return (
    <Animated.View
      entering={come}
      testID="ready-strip"
      style={[styles.strip, { backgroundColor: c.box, borderColor: c.line }]}
    >
      <View style={styles.head}>
        <Text variant="label" numberOfLines={1} style={[styles.title, { color: c.text }]}>
          {fresh ? t('Break the ice: start a conversation') : t('Ready-made messages')}
        </Text>
        <ReadyLangSwitch lang={p.lang} onChange={p.setLang} dark={dark} />
        {p.more ? (
          <Pressable
            onPress={p.others}
            accessibilityRole="button"
            accessibilityLabel={t('Show others')}
            hitSlop={6}
            testID="ready-others"
            style={styles.tool}
          >
            <Ionicons name="refresh" size={18} color={c.muted} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('Close ready-made messages')}
          hitSlop={6}
          style={styles.tool}
        >
          <Ionicons name="close" size={18} color={c.muted} />
        </Pressable>
      </View>
      <ReadyGroups
        groups={p.groups}
        active={p.group.id}
        lang={p.lang}
        onPick={p.open}
        dark={dark}
      />
      <ScrollView
        key={`${p.group.id}:${p.shown[0]?.id}:${p.lang}`}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: 6 }}
      >
        {p.shown.map((l) => (
          <Animated.View
            key={l.id}
            entering={come}
            style={[styles.line, { backgroundColor: c.fill }]}
          >
            <Pressable
              onPress={() => onPick(l[p.lang], p.lines)}
              accessibilityRole="button"
              accessibilityHint={t('Put it in the box')}
              testID="ready-line"
              style={styles.words}
            >
              <Text variant="label" style={{ color: c.text }}>
                {l[p.lang]}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => fire(l[p.lang])}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={t('Send now: {message}', { message: l[p.lang] })}
              testID="ready-send"
              style={[styles.now, { borderColor: c.line, opacity: busy ? 0.4 : 1 }]}
            >
              <Ionicons name="send" size={16} color={c.accent} />
            </Pressable>
          </Animated.View>
        ))}
      </ScrollView>
    </Animated.View>
  );
}

/** One tap in a game: no typing in the middle of a move. */
export function ReadyQuick({
  onSend,
  disabled,
}: {
  onSend: (text: string) => unknown;
  disabled?: boolean;
}) {
  const c = useColors();
  const lines = useReadyLines();
  const [lang, setLang] = useReadyLang();
  const { busy, fire } = useSendOnce(onSend);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: 6 }}
        testID="ready-quick"
      >
        {lines
          .filter((l) => l.group === 'play')
          .map((l) => (
            <Pressable
              key={l.id}
              onPress={() => fire(l[lang])}
              disabled={disabled || busy}
              accessibilityRole="button"
              style={[styles.chip, { borderColor: c.line, backgroundColor: c.box }]}
            >
              <Text variant="label">{l[lang]}</Text>
            </Pressable>
          ))}
      </ScrollView>
      <ReadyLangSwitch lang={lang} onChange={setLang} />
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 18,
    padding: space.sm,
    gap: space.sm,
    marginBottom: 6,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  title: { flex: 1, paddingLeft: 4, fontWeight: weights.bold, fontSize: 15 },
  tool: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  line: { flexDirection: 'row', borderRadius: 16, maxWidth: 270, minHeight: 42 },
  words: {
    flexShrink: 1,
    justifyContent: 'center',
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 8,
  },
  now: {
    width: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
});
