import { Ionicons } from '@expo/vector-icons';
import {
  forwardedOf,
  labelsOf,
  reminderCardOf,
  PERSONAL_FILTER_LABEL,
  PERSONAL_FILTERS,
  URL_RE,
  type Message,
  type PersonalFilter,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { formatBytes } from '../components/Attachments';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { useApp, useWorkspace } from '../state/AppProvider';
import type { PersonalItemsPage } from '../state/engine';
import { formatRemindAt, useReminders } from '../state/useChatSpaces';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { LogoLoader } from '../components/AnimatedLogo';

const ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  image: 'image-outline',
  video: 'videocam-outline',
  audio: 'musical-notes-outline',
  voice: 'mic-outline',
  file: 'document-text-outline',
  link: 'link-outline',
  note: 'create-outline',
  reminder: 'alarm-outline',
};

function kindOf(m: Message): string {
  if (reminderCardOf(m)) return 'reminder';
  const a = m.attachments[0];
  if (a) {
    if (a.mimeType.startsWith('image/')) return 'image';
    if (a.mimeType.startsWith('video/')) return 'video';
    if (a.recording === 'voice' || a.fileName.startsWith('voice-')) return 'voice';
    if (a.mimeType.startsWith('audio/')) return 'audio';
    return 'file';
  }
  return new RegExp(URL_RE.source, 'i').test(m.content.text) ? 'link' : 'note';
}

/**
 * Saved items in My Personal Space: notes, photos, documents, links, voice notes, pinned
 * items and reminders, with labels, search and sort (docs/chat-spaces.md). Cached for offline.
 */
export default function PersonalItems() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, store } = useWorkspace();
  const { engineState } = useApp();
  const { reminders } = useReminders();
  const [filter, setFilter] = useState<PersonalFilter>('all');
  const [label, setLabel] = useState<string | null>(null);
  const [order, setOrder] = useState<'newest' | 'oldest'>('newest');
  const [q, setQ] = useState('');
  const [page, setPage] = useState<PersonalItemsPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const spaceId = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = await engine.personalItems({ filter, q, label: label ?? undefined, order });
      spaceId.current = p.conversationId;
      setPage(p);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [engine, filter, q, label, order]);

  useEffect(() => {
    const t = setTimeout(() => void load(), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, engineState?.networkUp]);

  // New notes, edits and labels (here or on your other devices) refresh the list.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const again = (id?: string) => {
      if (id && spaceId.current && id !== spaceId.current) return;
      if (t) clearTimeout(t);
      t = setTimeout(() => void load(), 600);
    };
    const offs = [
      store.events.on('messages', (e) => again(e?.conversationId)),
      engine.events.on('chatSpaces', () => again()),
    ];
    return () => {
      if (t) clearTimeout(t);
      offs.forEach((o) => o());
    };
  }, [store, engine, load]);

  const upcoming = reminders.filter((r) => r.status === 'scheduled');
  const chip = (on: boolean) => [
    styles.chip,
    {
      backgroundColor: on ? alpha(c.accent, 0.16) : c.surfaceRaised,
      borderColor: on ? alpha(c.accent, 0.5) : c.border,
    },
  ];

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Saved items' }} />
      <View style={{ gap: space.sm, paddingTop: space.md }}>
        <View
          style={[
            styles.search,
            { backgroundColor: c.surfaceRaised, borderColor: c.border, marginHorizontal: space.lg },
          ]}
        >
          <Ionicons name="search" size={16} color={c.textSubtle} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search your notes, files and links"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Search saved items"
            autoCapitalize="none"
            style={{ flex: 1, color: c.text, paddingVertical: 8 }}
          />
          <Pressable
            onPress={() => setOrder(order === 'newest' ? 'oldest' : 'newest')}
            accessibilityRole="button"
            accessibilityLabel={`Sort: ${order} first`}
            hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
          >
            <Ionicons
              name={order === 'newest' ? 'arrow-down' : 'arrow-up'}
              size={14}
              color={c.accent}
            />
            <Text variant="meta" tone="accent">
              {order === 'newest' ? 'Newest' : 'Oldest'}
            </Text>
          </Pressable>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={styles.row}
          accessibilityRole="tablist"
          accessibilityLabel="Show"
        >
          {PERSONAL_FILTERS.map((f) => (
            <Pressable
              key={f}
              onPress={() => setFilter(f)}
              accessibilityRole="tab"
              accessibilityState={{ selected: f === filter }}
              aria-selected={f === filter}
              style={chip(f === filter)}
            >
              <Text variant="label" tone={f === filter ? 'accent' : 'muted'}>
                {PERSONAL_FILTER_LABEL[f]}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        {page?.labels.length ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0 }}
            contentContainerStyle={styles.row}
            accessibilityLabel="Labels"
          >
            {page.labels.map((l) => {
              const on = label === l.label;
              return (
                <Pressable
                  key={l.label}
                  onPress={() => setLabel(on ? null : l.label)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  style={[styles.label, { backgroundColor: on ? c.accent : alpha(c.accent, 0.1) }]}
                >
                  <Ionicons name="pricetag" size={11} color={on ? c.onAccent : c.accent} />
                  <Text variant="meta" style={{ color: on ? c.onAccent : c.accent }}>
                    {l.label} · {l.count}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>
      <FlatList
        data={page?.items ?? []}
        keyExtractor={(m) => m.messageId}
        contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: 80 }}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={c.accent} />
        }
        ListHeaderComponent={
          upcoming.length && filter === 'all' && !q && !label ? (
            <View
              style={[
                styles.card,
                { backgroundColor: alpha(c.accent, 0.08), borderColor: c.border },
              ]}
            >
              <Text variant="label" tone="accent">
                Upcoming reminders
              </Text>
              {upcoming.slice(0, 5).map((r) => (
                <Pressable
                  key={r.reminderId}
                  onPress={() =>
                    router.push({
                      pathname: '/conversation/[id]',
                      params: { id: r.conversationId, focus: r.messageId },
                    })
                  }
                  accessibilityRole="button"
                  style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
                >
                  <Ionicons name="alarm-outline" size={16} color={c.accent} />
                  <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
                    {r.note ?? r.preview}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {formatRemindAt(r.remindAt)}
                  </Text>
                  <Pressable
                    onPress={() => void engine.cancelReminder(r.reminderId)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Cancel reminder: ${r.note ?? r.preview}`}
                  >
                    <Ionicons name="close" size={16} color={c.textSubtle} />
                  </Pressable>
                </Pressable>
              ))}
            </View>
          ) : undefined
        }
        renderItem={({ item: m }) => {
          const kind = kindOf(m);
          const a = m.attachments[0];
          const labels = labelsOf(m);
          const card = reminderCardOf(m);
          const fwd = forwardedOf(m);
          const text = card
            ? `Reminder: ${card.note ?? card.preview}`
            : m.content.text ||
              (fwd ? `Forwarded${fwd.from ? ` from ${fwd.from}` : ''}: ${fwd.text}` : '');
          return (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/conversation/[id]',
                  params: { id: m.conversationId, focus: m.messageId },
                })
              }
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.card,
                {
                  backgroundColor: pressed ? c.surfaceSunken : c.surfaceRaised,
                  borderColor: c.border,
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                },
              ]}
            >
              <View style={[styles.icon, { backgroundColor: alpha(c.accent, 0.12) }]}>
                <Ionicons name={ICON[kind] ?? 'document-outline'} size={18} color={c.accent} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                {a ? (
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {a.fileName}
                  </Text>
                ) : null}
                {text ? (
                  <Text
                    variant={a ? 'meta' : 'body'}
                    tone={a ? 'muted' : undefined}
                    numberOfLines={3}
                  >
                    {text}
                  </Text>
                ) : null}
                <View
                  style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}
                >
                  <Text variant="meta" tone="subtle">
                    {new Date(m.createdAt).toLocaleString([], {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {a ? ` · ${formatBytes(a.sizeBytes)}` : ''}
                    {m.attachments.length > 1 ? ` · +${m.attachments.length - 1} more` : ''}
                  </Text>
                  {m.pinned ? <Ionicons name="pin" size={12} color={c.textSubtle} /> : null}
                  {labels.map((l) => (
                    <Text key={l} variant="meta" tone="accent">
                      #{l}
                    </Text>
                  ))}
                </View>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          loading && !page ? (
            <LogoLoader color={c.accent} style={{ padding: space.xl }} />
          ) : (
            <Text tone="muted" style={{ textAlign: 'center', padding: space.xl }}>
              {error ??
                (q || label || filter !== 'all'
                  ? 'Nothing matches.'
                  : 'Nothing saved yet. Write a note, or forward a message here.')}
            </Text>
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  label: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  card: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
