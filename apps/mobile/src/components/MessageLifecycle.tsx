import { Ionicons } from '@expo/vector-icons';
import {
  DISAPPEARING_MAX_SECONDS,
  DISAPPEARING_MIN_SECONDS,
  DISAPPEARING_PRESETS,
  disappearingLabel,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LocalMessage } from '../db/store';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/**
 * Phone pieces for Delete for me / for everyone, Undo, Delete chat, disappearing messages and
 * search in a chat (docs/messaging.md).
 */

export interface SheetOption {
  key: string;
  label: string;
  detail?: string;
  icon: keyof typeof Ionicons.glyphMap;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  testID?: string;
  onPress: () => void;
}

/** A bottom sheet with a title and a list of choices. */
export function OptionSheet({
  visible,
  title,
  detail,
  options,
  onClose,
  footer,
}: {
  visible: boolean;
  title: string;
  detail?: string;
  options: SheetOption[];
  onClose: () => void;
  footer?: React.ReactNode;
}) {
  const t = useT();
  const { theme, motion } = useTheme();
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
          <View style={[styles.sheet, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
            <View style={{ paddingHorizontal: space.xs, gap: 2 }}>
              <Text variant="heading">{title}</Text>
              {detail ? (
                <Text variant="meta" tone="muted">
                  {detail}
                </Text>
              ) : null}
            </View>
            <ScrollView style={{ maxHeight: 460 }} bounces={false}>
              <View style={[styles.list, { borderColor: c.border }]}>
                {options.map((o, i) => (
                  <Pressable
                    key={o.key}
                    testID={o.testID}
                    disabled={o.disabled}
                    onPress={o.onPress}
                    accessibilityRole={o.checked != null ? 'radio' : 'button'}
                    accessibilityState={{ disabled: o.disabled, checked: o.checked }}
                    accessibilityLabel={o.label}
                    style={({ pressed }) => [
                      styles.row,
                      i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                      (pressed || o.checked) && { backgroundColor: alpha(c.accent, 0.08) },
                      o.disabled && { opacity: 0.5 },
                    ]}
                  >
                    <Ionicons name={o.icon} size={20} color={o.danger ? c.danger : c.accent} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="bodyStrong" tone={o.danger ? 'danger' : 'default'}>
                        {o.label}
                      </Text>
                      {o.detail ? (
                        <Text variant="meta" tone="muted">
                          {o.detail}
                        </Text>
                      ) : null}
                    </View>
                    {o.checked ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
                  </Pressable>
                ))}
              </View>
              {footer}
            </ScrollView>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              style={[styles.cancel, { backgroundColor: c.surfaceSunken }]}
            >
              <Text variant="bodyStrong" tone="muted">
                {t('Cancel')}
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

export interface UndoToast {
  id: number;
  title: string;
  detail?: string;
  seconds: number;
  /** Returns why it couldn't be undone, or null when it was. */
  onUndo?: () => Promise<string | null>;
}

/** A bar above the composer: "Message deleted · Undo", for the organization's Undo seconds. */
export function UndoBar({ toast, onDone }: { toast: UndoToast | null; onDone: () => void }) {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    setResult(null);
    setBusy(false);
    if (!toast) return;
    const end = Date.now() + toast.seconds * 1000;
    setLeft(toast.seconds);
    timer.current = setInterval(() => {
      const s = Math.ceil((end - Date.now()) / 1000);
      setLeft(s);
      if (s <= 0) onDone();
    }, 250);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [toast?.id]);
  if (!toast) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(160)}
      exiting={FadeOut.duration(160)}
      testID="undo-bar"
      style={[styles.undo, { backgroundColor: theme.dark ? c.surfaceRaised : '#1F2937' }]}
    >
      <Ionicons
        name={result ? 'alert-circle' : 'checkmark-circle'}
        size={20}
        color={result ? c.danger : '#34D399'}
      />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" style={{ color: '#F9FAFB' }} numberOfLines={1}>
          {result ? t('Too late to undo') : toast.title}
        </Text>
        {result || toast.detail ? (
          <Text variant="meta" style={{ color: '#D1D5DB' }} numberOfLines={2}>
            {result ?? toast.detail}
          </Text>
        ) : null}
      </View>
      {toast.onUndo && !result ? (
        <Pressable
          disabled={busy}
          testID="undo-button"
          onPress={async () => {
            setBusy(true);
            const why = await toast.onUndo!();
            setBusy(false);
            if (why) setResult(why);
            else onDone();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('Undo')}
          style={styles.undoButton}
        >
          <Text variant="bodyStrong" style={{ color: '#93C5FD' }}>
            {busy ? '…' : t('Undo')}
          </Text>
          <Text variant="meta" style={{ color: '#9CA3AF' }}>
            {Math.max(0, left)}s
          </Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const UNITS = [
  { key: 'minutes', seconds: 60 },
  { key: 'hours', seconds: 3600 },
  { key: 'days', seconds: 86_400 },
] as const;

/** Off, 24 hours, 3/7/13/14/17/30 days, or a custom time. */
export function DisappearingSheet({
  visible,
  current,
  isDm,
  onPick,
  onClose,
}: {
  visible: boolean;
  current: number | null;
  isDm: boolean;
  onPick: (seconds: number | null) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  const preset = DISAPPEARING_PRESETS.some((p) => p.seconds === current);
  const [custom, setCustom] = useState(!preset);
  const [amount, setAmount] = useState('2');
  const [unit, setUnit] = useState<(typeof UNITS)[number]['key']>('days');
  useEffect(() => {
    if (!visible) return;
    setCustom(!preset);
    if (!preset && current) {
      const u = [...UNITS].reverse().find((x) => current % x.seconds === 0) ?? UNITS[0];
      setUnit(u.key);
      setAmount(String(current / u.seconds));
    }
  }, [visible]);
  const seconds = Number(amount) * UNITS.find((u) => u.key === unit)!.seconds;
  const valid =
    Number.isFinite(seconds) &&
    seconds >= DISAPPEARING_MIN_SECONDS &&
    seconds <= DISAPPEARING_MAX_SECONDS;
  const options: SheetOption[] = [
    ...DISAPPEARING_PRESETS.map((p) => ({
      key: String(p.seconds),
      label: t(p.label),
      icon: (p.seconds
        ? 'timer-outline'
        : 'close-circle-outline') as keyof typeof Ionicons.glyphMap,
      checked: !custom && current === p.seconds,
      testID: `disappearing-${p.seconds ?? 'off'}`,
      onPress: () => {
        onClose();
        if (p.seconds !== current) onPick(p.seconds);
      },
    })),
    {
      key: 'custom',
      label: t('Custom'),
      icon: 'options-outline',
      checked: custom,
      onPress: () => setCustom(true),
    },
  ];
  return (
    <OptionSheet
      visible={visible}
      title={t('Disappearing messages')}
      detail={t(
        'New messages and files vanish for everyone after this time. The server removes them, even from phones that are offline. {who}',
        {
          who: isDm
            ? t('Either of you can change this.')
            : t('In groups, only admins can change this.'),
        },
      )}
      options={options}
      onClose={onClose}
      footer={
        custom ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.sm,
              marginTop: space.md,
            }}
          >
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="number-pad"
              accessibilityLabel={t('Amount')}
              style={[
                styles.input,
                { color: c.text, borderColor: c.border, backgroundColor: c.surface },
              ]}
            />
            {UNITS.map((u) => (
              <Pressable
                key={u.key}
                onPress={() => setUnit(u.key)}
                accessibilityRole="radio"
                accessibilityState={{ checked: unit === u.key }}
                style={[
                  styles.chip,
                  { borderColor: unit === u.key ? c.accent : c.border },
                  unit === u.key && { backgroundColor: alpha(c.accent, 0.12) },
                ]}
              >
                <Text variant="label" tone={unit === u.key ? 'accent' : 'muted'}>
                  {t(u.key)}
                </Text>
              </Pressable>
            ))}
            <Pressable
              disabled={!valid}
              onPress={() => {
                onClose();
                onPick(seconds);
              }}
              accessibilityRole="button"
              style={[styles.chip, { backgroundColor: c.accent, opacity: valid ? 1 : 0.4 }]}
            >
              <Text variant="label" tone="onAccent">
                {t('Set')}
              </Text>
            </Pressable>
          </View>
        ) : null
      }
    />
  );
}

/** "7d" next to the chat name while disappearing messages are on. */
export function DisappearingChip({
  seconds,
  onPress,
}: {
  seconds: number | null | undefined;
  onPress?: () => void;
}) {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  if (!seconds) return null;
  const short =
    seconds % 86_400 === 0
      ? `${seconds / 86_400}d`
      : seconds % 3600 === 0
        ? `${seconds / 3600}h`
        : `${Math.round(seconds / 60)}m`;
  return (
    <Pressable
      onPress={onPress}
      testID="disappearing-chip"
      accessibilityRole="button"
      accessibilityLabel={t('Disappearing messages: {d}', { d: t(disappearingLabel(seconds)) })}
      style={[styles.timerChip, { backgroundColor: alpha(c.accent, 0.14) }]}
    >
      <Ionicons name="timer-outline" size={12} color={c.accent} />
      <Text variant="label" tone="accent">
        {short}
      </Text>
    </Pressable>
  );
}

/** Search inside one chat (messages on this phone), with up/down to step through matches. */
export function ChatSearchBar({
  messages,
  nameOf,
  onJump,
  onClose,
}: {
  messages: readonly LocalMessage[];
  nameOf: (id: string) => string;
  onJump: (messageId: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return messages
      .filter(
        (m) =>
          !!m.messageId &&
          !m.deletedAt &&
          (m.text.toLowerCase().includes(s) ||
            m.attachments.some((a) => a.fileName.toLowerCase().includes(s)) ||
            nameOf(m.senderId).toLowerCase().includes(s)),
      )
      .reverse(); // newest first
  }, [q, messages]);
  useEffect(() => {
    setAt(0);
    if (hits[0]?.messageId) onJump(hits[0].messageId);
  }, [hits.length, q]);
  const go = (d: number) => {
    if (!hits.length) return;
    const next = (at + d + hits.length) % hits.length;
    setAt(next);
    onJump(hits[next]!.messageId!);
  };
  return (
    <View
      testID="chat-search"
      style={[styles.search, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      <Ionicons name="search" size={18} color={c.textMuted} />
      <TextInput
        autoFocus
        value={q}
        onChangeText={setQ}
        placeholder={t('Search in this chat')}
        placeholderTextColor={c.textSubtle}
        accessibilityLabel={t('Search in this chat')}
        returnKeyType="search"
        onSubmitEditing={() => go(1)}
        style={[styles.searchInput, { color: c.text }]}
      />
      <Text variant="meta" tone="muted">
        {q.trim().length < 2 ? '' : hits.length ? `${at + 1}/${hits.length}` : t('No matches')}
      </Text>
      <Pressable onPress={() => go(1)} hitSlop={8} accessibilityLabel={t('Older match')}>
        <Ionicons name="chevron-up" size={20} color={hits.length ? c.accent : c.textSubtle} />
      </Pressable>
      <Pressable onPress={() => go(-1)} hitSlop={8} accessibilityLabel={t('Newer match')}>
        <Ionicons name="chevron-down" size={20} color={hits.length ? c.accent : c.textSubtle} />
      </Pressable>
      <Pressable onPress={onClose} hitSlop={8} accessibilityLabel={t('Close search')}>
        <Ionicons name="close" size={20} color={c.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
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
  undo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginHorizontal: space.md,
    marginBottom: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
  },
  undoButton: { alignItems: 'center', paddingHorizontal: space.sm },
  input: {
    width: 64,
    height: 40,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.sm,
    fontSize: 15.5,
  },
  chip: {
    height: 36,
    paddingHorizontal: space.md,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.md,
    marginBottom: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 15.5,
    paddingVertical: 8,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
});
