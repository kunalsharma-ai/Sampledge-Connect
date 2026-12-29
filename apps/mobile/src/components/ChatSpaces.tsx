import { Ionicons } from '@expo/vector-icons';
import {
  labelsOf,
  MAX_LABEL_LENGTH,
  MAX_LABELS_PER_MESSAGE,
  reminderCardOf,
  SUGGESTED_LABELS,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LocalMessage } from '../db/store';
import { useWorkspace } from '../state/AppProvider';
import { useChatPrefs } from '../state/useChatSpaces';
import { usePeople } from '../state/hooks';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { PersonAvatar } from './Avatar';
import { Text } from './Text';
import { AnimatedLogo, useOwnBrand } from './AnimatedLogo';

/** Your own photo with a bookmark badge: My Personal Space in lists and the header. */
export function PersonalSpaceAvatar({ size = 44 }: { size?: number }) {
  const { theme } = useTheme();
  const { selfId } = useWorkspace();
  const nameOf = usePeople();
  const badge = Math.round(size * 0.42);
  return (
    <View style={{ width: size, height: size }}>
      <PersonAvatar userId={selfId} name={nameOf(selfId, { asWritten: true })} size={size} />
      <View
        style={[
          styles.badge,
          {
            width: badge,
            height: badge,
            borderRadius: badge / 2,
            backgroundColor: theme.colors.accent,
            borderColor: theme.colors.background,
          },
        ]}
      >
        <Ionicons name="bookmark" size={badge * 0.55} color={theme.colors.onAccent} />
      </View>
    </View>
  );
}

/** Small rounded label, e.g. "Personal Chat". */
export function Pill({ text, icon }: { text: string; icon?: keyof typeof Ionicons.glyphMap }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.pill, { backgroundColor: alpha(theme.colors.accent, 0.14) }]}>
      {icon ? <Ionicons name={icon} size={11} color={theme.colors.accent} /> : null}
      <Text variant="meta" tone="accent">
        {text}
      </Text>
    </View>
  );
}

/** A bottom sheet with a list of choices. */
export function OptionsSheet<K extends string>({
  visible,
  title,
  subtitle,
  options,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: { key: K; label: string; icon: keyof typeof Ionicons.glyphMap; danger?: boolean }[];
  onPick: (key: K) => void;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} title={title} subtitle={subtitle} onClose={onClose}>
      <OptionList
        options={options}
        onPick={(k) => {
          onClose();
          onPick(k);
        }}
      />
    </Sheet>
  );
}

function OptionList<K extends string>({
  options,
  onPick,
}: {
  options: { key: K; label: string; icon: keyof typeof Ionicons.glyphMap; danger?: boolean }[];
  onPick: (key: K) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { height } = useWindowDimensions();
  return (
    <ScrollView
      style={[styles.list, { flexGrow: 0, maxHeight: height * 0.6, borderColor: c.border }]}
    >
      {options.map((o, i) => (
        <Pressable
          key={o.key}
          onPress={() => onPick(o.key)}
          accessibilityRole="button"
          accessibilityLabel={o.label}
          style={({ pressed }) => [
            styles.row,
            i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
            pressed && { backgroundColor: alpha(c.accent, 0.08) },
          ]}
        >
          <Ionicons name={o.icon} size={20} color={o.danger ? c.danger : c.accent} />
          <Text variant="bodyStrong" style={o.danger ? { color: c.danger } : undefined}>
            {o.label}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function Sheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { theme, motion } = useTheme();
  const ownBrand = useOwnBrand();
  const insets = useSafeAreaInsets();
  const c = theme.colors;
  if (!visible) return null;
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <Animated.View
        entering={motion.fast ? FadeIn.duration(motion.fast) : undefined}
        style={[styles.backdrop, { backgroundColor: alpha('#000000', theme.dark ? 0.55 : 0.3) }]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View
          entering={motion.base ? SlideInDown.duration(motion.base) : undefined}
          style={{ paddingBottom: insets.bottom + space.sm, paddingHorizontal: space.md }}
        >
          <View
            style={[styles.sheet, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
            accessibilityViewIsModal
          >
            <View style={{ paddingHorizontal: space.xs, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                {ownBrand ? null : <AnimatedLogo size={28} mode="intro" tile={false} />}
                <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
                  {title}
                </Text>
              </View>
              {subtitle ? (
                <Text variant="meta" tone="muted">
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {children}
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              style={[styles.cancel, { backgroundColor: c.surfaceSunken }]}
            >
              <Text variant="bodyStrong" tone="muted">
                Done
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

/** "Keep chats archived" or restore them when a new message arrives (synced). */
export function ArchiveSettingsSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { engine } = useWorkspace();
  const prefs = useChatPrefs();
  const { theme } = useTheme();
  return (
    <Sheet
      visible={visible}
      title="Archive settings"
      subtitle="Applies on all your devices. Archiving is private: nobody is told."
      onClose={onClose}
    >
      <View style={[styles.list, { borderColor: theme.colors.border }]}>
        <View style={styles.row}>
          <Ionicons name="archive-outline" size={20} color={theme.colors.accent} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">Keep chats archived</Text>
            <Text variant="meta" tone="muted">
              {prefs.keepArchived
                ? 'Archived chats stay archived when new messages arrive.'
                : 'Chats come back to your list when a new message arrives.'}
            </Text>
          </View>
          <Switch
            value={prefs.keepArchived}
            onValueChange={(v) => void engine.setChatPrefs({ ...prefs, keepArchived: v })}
            accessibilityLabel="Keep chats archived"
            aria-checked={prefs.keepArchived}
          />
        </View>
      </View>
    </Sheet>
  );
}

/** Adds or removes labels on a message in your Personal Space. */
export function LabelsSheet({
  message,
  known,
  onClose,
}: {
  message: LocalMessage | null;
  /** Labels you already use, offered first. */
  known: string[];
  onClose: () => void;
}) {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [labels, setLabels] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setLabels(message ? labelsOf(message) : []);
    setDraft('');
    setError(null);
  }, [message?.clientId]);
  if (!message) return null;
  const choices = uniqueLabels([...labels, ...known, ...SUGGESTED_LABELS]).slice(0, 24);
  const toggle = (l: string) => {
    const on = labels.some((x) => x.toLowerCase() === l.toLowerCase());
    if (!on && labels.length >= MAX_LABELS_PER_MESSAGE)
      return setError(`Up to ${MAX_LABELS_PER_MESSAGE} labels on a message.`);
    setError(null);
    setLabels(on ? labels.filter((x) => x.toLowerCase() !== l.toLowerCase()) : [...labels, l]);
  };
  const add = () => {
    const l = draft.trim().slice(0, MAX_LABEL_LENGTH);
    if (!l) return;
    if (!labels.some((x) => x.toLowerCase() === l.toLowerCase())) toggle(l);
    setDraft('');
  };
  const save = () => {
    void engine
      .setLabels(message, labels)
      .then(onClose)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };
  return (
    <Sheet
      visible
      title="Labels"
      subtitle="Group your notes and files. Only you see labels."
      onClose={save}
    >
      <View style={styles.chips} accessibilityRole="list">
        {choices.map((l) => {
          const on = labels.some((x) => x.toLowerCase() === l.toLowerCase());
          return (
            <Pressable
              key={l}
              onPress={() => toggle(l)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              style={[
                styles.chip,
                {
                  backgroundColor: on ? c.accent : alpha(c.text, 0.06),
                  borderColor: on ? c.accent : c.border,
                },
              ]}
            >
              {on ? <Ionicons name="checkmark" size={14} color={c.onAccent} /> : null}
              <Text variant="label" style={{ color: on ? c.onAccent : c.text }}>
                {l}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.input, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}>
        <Ionicons name="pricetag-outline" size={16} color={c.textSubtle} />
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={add}
          placeholder="New label"
          placeholderTextColor={c.textSubtle}
          maxLength={MAX_LABEL_LENGTH}
          accessibilityLabel="New label"
          style={{ flex: 1, color: c.text, paddingVertical: 8 }}
        />
        <Pressable onPress={add} accessibilityRole="button" accessibilityLabel="Add label">
          <Text variant="label" tone="accent">
            Add
          </Text>
        </Pressable>
      </View>
      {error ? (
        <Text variant="meta" tone="danger">
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}

function uniqueLabels(all: string[]): string[] {
  const seen = new Set<string>();
  return all.filter((l) => {
    const k = l.trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Labels under a message bubble. */
export function MessageLabels({ message, own }: { message: LocalMessage; own: boolean }) {
  const { theme } = useTheme();
  const labels = labelsOf(message);
  if (!labels.length) return null;
  return (
    <View
      style={[styles.labels, own ? { justifyContent: 'flex-end' } : null]}
      accessibilityLabel={`Labels: ${labels.join(', ')}`}
    >
      {labels.map((l) => (
        <View key={l} style={[styles.label, { backgroundColor: alpha(theme.colors.accent, 0.12) }]}>
          <Ionicons name="pricetag" size={10} color={theme.colors.accent} />
          <Text variant="meta" tone="accent">
            {l}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The card posted in your Personal Space when a reminder goes off. */
export function ReminderCardView({ message }: { message: LocalMessage }) {
  const { theme } = useTheme();
  const { engine } = useWorkspace();
  const c = theme.colors;
  const card = reminderCardOf(message);
  const [snoozed, setSnoozed] = useState<string | null>(null);
  if (!card) return null;
  const snooze = (minutes: number, label: string) => {
    void engine
      .moveReminder(card.reminderId, new Date(Date.now() + minutes * 60_000))
      .then(() => setSnoozed(label))
      .catch((e: unknown) => setSnoozed(e instanceof Error ? e.message : String(e)));
  };
  return (
    <View style={styles.cardRow}>
      <View
        style={[
          styles.card,
          { backgroundColor: c.surfaceRaised, borderColor: alpha(c.accent, 0.4) },
        ]}
        accessibilityLabel={`Reminder: ${card.note ?? card.preview}`}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={[styles.cardIcon, { backgroundColor: alpha(c.accent, 0.16) }]}>
            <Ionicons name="alarm" size={18} color={c.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="label" tone="accent">
              Reminder
            </Text>
            <Text variant="meta" tone="muted">
              {new Date(message.createdAt).toLocaleString([], {
                weekday: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
          </View>
        </View>
        {card.note ? <Text variant="bodyStrong">{card.note}</Text> : null}
        <Text variant="body" tone="muted" numberOfLines={4}>
          {card.preview}
        </Text>
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/conversation/[id]',
                params: { id: card.conversationId, focus: card.messageId },
              })
            }
            accessibilityRole="button"
            style={[styles.cardBtn, { backgroundColor: c.accent }]}
          >
            <Text variant="label" style={{ color: c.onAccent }}>
              Open message
            </Text>
          </Pressable>
          {snoozed ? (
            <Text variant="meta" tone="muted" style={{ alignSelf: 'center' }}>
              {snoozed}
            </Text>
          ) : (
            <>
              <Pressable
                onPress={() => snooze(30, 'Snoozed for 30 minutes')}
                accessibilityRole="button"
                style={[styles.cardBtn, { backgroundColor: alpha(c.text, 0.06) }]}
              >
                <Text variant="label">Snooze 30 min</Text>
              </Pressable>
              <Pressable
                onPress={() => snooze(24 * 60, 'Snoozed until tomorrow')}
                accessibilityRole="button"
                style={[styles.cardBtn, { backgroundColor: alpha(c.text, 0.06) }]}
              >
                <Text variant="label">Tomorrow</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: radius.pill,
  },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    padding: space.md,
    gap: space.md,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  list: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  cancel: { height: 48, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  labels: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
    paddingHorizontal: space.md,
  },
  label: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  cardRow: { paddingHorizontal: space.lg, paddingVertical: space.sm, alignItems: 'center' },
  card: {
    width: '100%',
    maxWidth: 360,
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  cardIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill },
});
