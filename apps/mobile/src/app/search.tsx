import { Ionicons } from '@expo/vector-icons';
import {
  SEARCH_OPERATORS,
  matchRanges,
  messageSnippet,
  searchSuggestions,
  type AchievementHit,
  type ConversationHit,
  type EventHit,
  type FileHit,
  type GameHit,
  type MeetingHit,
  type MessageHit,
  type NoteHit,
  type PersonHit,
  type SearchResponse,
  type SearchType,
  type SuggestionKind,
  type TaskHit,
  type VaultHit,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { formatBytes } from '../components/Attachments';
import { PersonAvatar } from '../components/Avatar';
import { relativeTime } from '../components/ConversationRow';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import type { LocalMessage } from '../db/store';
import { buildSearch, dropOperator, highlightParts, type SearchPlace } from '../lib/search';
import { dayLabel, timeRange } from '../lib/time';
import { useApp, useWorkspace } from '../state/AppProvider';
import {
  conversationTitle,
  useConversations,
  useDirectory,
  usePeople,
  useRecentSearches,
  useSearchSaving,
} from '../state/hooks';
import { alpha, fonts, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { withSection } from '../ui/section';

type Tab = 'all' | SearchType;
const TABS: { key: Tab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'messages', label: 'Messages' },
  { key: 'people', label: 'People' },
  { key: 'conversations', label: 'Channels & chats' },
  { key: 'files', label: 'Files' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'meetings', label: 'Meetings' },
  { key: 'notes', label: 'Notes' },
  { key: 'events', label: 'Calendar' },
  { key: 'vault', label: 'Vault' },
  { key: 'games', label: 'Games' },
  { key: 'achievements', label: 'Achievements' },
  { key: 'announcements', label: 'Announcements' },
];
/** What "All" shows, in order. Announcements are messages too, so they only have their own tab. */
const IN_ALL: SearchType[] = [
  'people',
  'conversations',
  'notes',
  'messages',
  'files',
  'tasks',
  'meetings',
  'events',
  'vault',
  'games',
  'achievements',
];
const SUGGESTION_ICON: Record<SuggestionKind, keyof typeof Ionicons.glyphMap> = {
  recent: 'time-outline',
  person: 'person-outline',
  place: 'chatbubbles-outline',
  type: 'document-outline',
  has: 'attach',
  date: 'calendar-outline',
};
const GROUP_TITLE: Record<SearchType, string> = {
  messages: 'Messages',
  people: 'People',
  conversations: 'Channels & chats',
  files: 'Files',
  tasks: 'Tasks',
  meetings: 'Meetings',
  notes: 'Notes',
  events: 'Calendar',
  vault: 'Vault',
  games: 'Games',
  achievements: 'Achievements',
  announcements: 'Announcements',
};
const PAGE = 20;

/**
 * Find: messages, people, chats, files, tasks, meetings, notes, calendar, Vault, games and
 * achievements you may open. Offline it searches the messages saved on this phone, including unsent ones.
 */
function Search() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { q: initial } = useLocalSearchParams<{ q?: string }>();
  const { engine, selfId } = useWorkspace();
  const { engineState, session } = useApp();
  const nameOf = usePeople();
  const directory = useDirectory();
  const { conversations } = useConversations();
  const recent = useRecentSearches();
  const saving = useSearchSaving();
  const t = useT();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [raw, setRaw] = useState(initial ?? '');
  const [tab, setTab] = useState<Tab>('all');
  const [server, setServer] = useState<SearchResponse | null>(null);
  const [extra, setExtra] = useState<SearchResponse | null>(null);
  const [local, setLocal] = useState<LocalMessage[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);

  const people = useMemo(
    () => [
      ...directory,
      ...(session
        ? [{ userId: selfId, displayName: session.user.displayName, email: session.user.email }]
        : []),
    ],
    [directory, selfId, session],
  );
  const placeTitle = (p: SearchPlace) =>
    conversationTitle(
      conversations.find((x) => x.conversationId === p.conversationId) ??
        ({ ...p, name: p.name } as never),
      nameOf,
      selfId,
    );
  const built = useMemo(
    () =>
      buildSearch(raw, {
        people,
        places: conversations,
        selfId,
        placeTitle,
        type: tab === 'all' ? null : tab,
      }),
    // placeTitle only reads conversations and names, both deps here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [raw, people, conversations, selfId, tab, nameOf],
  );
  const suggestions = useMemo(
    () =>
      searchSuggestions(raw, {
        recent,
        people: people.map((p) => p.displayName),
        places: conversations.map((x) => conversationTitle(x, nameOf, selfId)),
      }),
    [raw, recent, people, conversations, nameOf, selfId],
  );
  /** Puts a filter or a suggestion in the box and keeps typing. */
  const fill = (text: string) => {
    setRaw(text);
    input.current?.focus();
  };
  const offline = !!engine.serverActionBlocker() || engineState?.connectivity === 'noServer';

  useEffect(() => {
    const id = ++run.current;
    setExtra(null);
    if (built.empty || built.problem) {
      setServer(null);
      setLocal(null);
      setError(null);
      return;
    }
    const timer = setTimeout(() => {
      // The phone answers at once; the server's answer replaces it when it comes.
      if (tab === 'all' || tab === 'messages')
        void engine.searchOnPhone({ ...built.local, limit: 30 }).then((r) => {
          if (run.current === id) setLocal(r);
        });
      else setLocal(null);
      if (offline) {
        setServer(null);
        return;
      }
      setLoading(true);
      engine
        .search({ ...built.params, limit: tab === 'all' ? 5 : PAGE })
        .then((r) => {
          if (run.current !== id) return;
          setServer(r);
          setError(null);
        })
        .catch((e: unknown) => {
          if (run.current !== id) return;
          setServer(null);
          setError(e instanceof Error ? e.message : String(e));
        })
        .finally(() => run.current === id && setLoading(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [built, engine, offline, tab]);

  const remember = () => {
    if (!built.empty && !built.problem) void engine.rememberSearch(raw);
  };
  const openThen = (go: () => void) => {
    remember();
    go();
  };
  const more = async (type: SearchType) => {
    const base = extra ?? server;
    if (!base) return;
    const r = await engine.search({
      ...built.params,
      types: [type],
      limit: PAGE,
      offset: base[type]?.items.length ?? 0,
    });
    setExtra({
      ...base,
      [type]: { items: [...base[type].items, ...r[type].items], more: r[type].more },
    } as SearchResponse);
  };

  const shown = extra ?? server;
  const terms = shown?.terms ?? built.local.terms;
  // A server that is not updated yet leaves the newer groups out.
  const counts = (type: SearchType) => shown?.[type]?.items.length ?? 0;

  const hl = (text: string, ranges: readonly (readonly [number, number])[]) =>
    highlightParts(text, ranges).map((p, i) =>
      p.hit ? (
        <Text
          key={i}
          style={{
            backgroundColor: alpha(c.accent, 0.22),
            color: c.text,
            fontFamily: fonts.semibold,
          }}
        >
          {p.text}
        </Text>
      ) : (
        <Text key={i}>{p.text}</Text>
      ),
    );
  const where = (conversationId: string) => {
    const conv = conversations.find((x) => x.conversationId === conversationId);
    return conv ? conversationTitle(conv, nameOf, selfId) : 'a conversation';
  };

  const row = (key: string, onPress: () => void, label: string, children: React.ReactNode) => (
    <Pressable
      key={key}
      onPress={() => openThen(onPress)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: c.border },
        pressed && { backgroundColor: c.surfaceSunken },
      ]}
    >
      {children}
    </Pressable>
  );

  const messageRow = (m: MessageHit) =>
    row(
      `m:${m.messageId}`,
      () =>
        router.push({
          pathname: '/conversation/[id]',
          params: { id: m.conversationId, focus: m.messageId },
        }),
      `Message from ${nameOf(m.senderId)} in ${where(m.conversationId)}`,
      <>
        <View style={styles.line}>
          <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
            {nameOf(m.senderId)} ·{' '}
            <Text variant="label" tone="muted">
              {where(m.conversationId)}
            </Text>
          </Text>
          <Text variant="meta" tone="subtle">
            {relativeTime(m.createdAt)}
          </Text>
        </View>
        {m.snippet ? (
          <Text tone="muted" numberOfLines={3}>
            {hl(m.snippet, m.matches)}
          </Text>
        ) : null}
        {m.fileNames.length ? (
          <View style={styles.files}>
            <Ionicons name="attach" size={14} color={c.textSubtle} />
            <Text variant="meta" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
              {hl(m.fileNames.join(', '), matchRanges(m.fileNames.join(', '), terms))}
            </Text>
          </View>
        ) : null}
      </>,
    );

  const localRow = (m: LocalMessage) => {
    const { snippet, matches } = messageSnippet(m.text, terms);
    const names = m.attachments.map((f) => f.fileName).join(', ');
    return row(
      `l:${m.clientId}`,
      () =>
        router.push({
          pathname: '/conversation/[id]',
          params: { id: m.conversationId, ...(m.messageId ? { focus: m.messageId } : {}) },
        }),
      `Message from ${nameOf(m.senderId)} in ${where(m.conversationId)}`,
      <>
        <View style={styles.line}>
          <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
            {nameOf(m.senderId)} ·{' '}
            <Text variant="label" tone="muted">
              {where(m.conversationId)}
            </Text>
          </Text>
          <Text variant="meta" tone="subtle">
            {m.messageId ? relativeTime(m.createdAt) : 'Not sent yet'}
          </Text>
        </View>
        {snippet ? (
          <Text tone="muted" numberOfLines={3}>
            {hl(snippet, matches)}
          </Text>
        ) : null}
        {names ? (
          <View style={styles.files}>
            <Ionicons name="attach" size={14} color={c.textSubtle} />
            <Text variant="meta" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
              {hl(names, matchRanges(names, terms))}
            </Text>
          </View>
        ) : null}
      </>,
    );
  };

  const personRow = (p: PersonHit) =>
    row(
      `p:${p.userId}`,
      () => router.push({ pathname: '/person/[id]', params: { id: p.userId } }),
      p.displayName,
      <View style={styles.inline}>
        <PersonAvatar userId={p.userId} name={p.displayName} size={36} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{hl(p.displayName, p.matches)}</Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {[p.title, p.email].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>,
    );

  const conversationRow = (h: ConversationHit) => {
    const title = h.name
      ? h.kind.startsWith('channel')
        ? `# ${h.name}`
        : h.name
      : h.memberIds
          .filter((m) => m !== selfId)
          .map((m) => nameOf(m))
          .join(', ');
    return row(
      `c:${h.conversationId}`,
      () => router.push({ pathname: '/conversation/[id]', params: { id: h.conversationId } }),
      title,
      <View style={styles.inline}>
        <View style={[styles.icon, { backgroundColor: alpha(c.accent, 0.14) }]}>
          <Ionicons
            name={h.kind.startsWith('channel') ? 'chatbubbles-outline' : 'person-outline'}
            size={18}
            color={c.accent}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{hl(title, matchRanges(title, terms))}</Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {[
              h.topic,
              `${h.memberIds.length} member${h.memberIds.length === 1 ? '' : 's'}`,
              h.isMember ? null : 'You can join',
              h.archived ? 'Archived' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      </View>,
    );
  };

  const fileRow = (f: FileHit) =>
    row(
      `f:${f.attachmentId}`,
      () =>
        router.push({
          pathname: '/conversation/[id]',
          params: { id: f.conversationId, ...(f.messageId ? { focus: f.messageId } : {}) },
        }),
      `${f.fileName}, from ${nameOf(f.uploaderId)}`,
      <View style={styles.inline}>
        <View style={[styles.icon, { backgroundColor: alpha(c.accentSecondary, 0.14) }]}>
          <Ionicons
            name={f.mimeType.startsWith('image/') ? 'image-outline' : 'document-text-outline'}
            size={18}
            color={c.accentSecondary}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {hl(f.fileName, f.matches)}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {formatBytes(f.sizeBytes)} · {nameOf(f.uploaderId)} · {where(f.conversationId)} ·{' '}
            {relativeTime(f.createdAt)}
          </Text>
        </View>
      </View>,
    );

  const taskRow = (t: TaskHit) =>
    row(
      `t:${t.taskId}`,
      () => router.push({ pathname: '/task/[id]', params: { id: t.taskId } }),
      t.title,
      <View style={styles.inline}>
        <View style={[styles.icon, { backgroundColor: alpha(c.success, 0.14) }]}>
          <Ionicons
            name={t.status === 'done' ? 'checkmark-done-outline' : 'checkbox-outline'}
            size={18}
            color={c.success}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {hl(t.title, t.matches)}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {[
              t.status.replace(/_/g, ' '),
              t.dueAt ? `due ${dayLabel(new Date(t.dueAt))}` : null,
              t.assigneeIds.length ? t.assigneeIds.map((a) => nameOf(a)).join(', ') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      </View>,
    );

  const meetingRow = (m: MeetingHit) =>
    row(
      `mt:${m.meetingId}`,
      () => router.push({ pathname: '/meeting/[id]', params: { id: m.meetingId } }),
      m.title,
      <View style={styles.inline}>
        <View style={[styles.icon, { backgroundColor: alpha(c.accent, 0.14) }]}>
          <Ionicons name="calendar-outline" size={18} color={c.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text
            variant="bodyStrong"
            numberOfLines={1}
            style={m.status === 'cancelled' ? { textDecorationLine: 'line-through' } : undefined}
          >
            {hl(m.title, m.matches)}
          </Text>
          <Text variant="meta" tone="muted">
            {dayLabel(new Date(m.startsAt))} · {timeRange(m.startsAt, m.endsAt)}
            {m.status === 'cancelled' ? ' · Cancelled' : ''}
          </Text>
        </View>
      </View>,
    );

  /** A result with a picture or icon, a title and a line under it. */
  const plainRow = (r: {
    key: string;
    open: () => void;
    icon: React.ReactNode;
    title: string;
    matches: [number, number][];
    snippet?: { text: string; matches: [number, number][] };
    line: string;
  }) =>
    row(
      r.key,
      r.open,
      `${r.title}, ${r.line}`,
      <View style={styles.inline}>
        <View style={[styles.icon, { backgroundColor: alpha(c.accent, 0.14) }]}>{r.icon}</View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {hl(r.title, r.matches)}
          </Text>
          {r.snippet?.text ? (
            <Text tone="muted" numberOfLines={2}>
              {hl(r.snippet.text, r.snippet.matches)}
            </Text>
          ) : null}
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {r.line}
          </Text>
        </View>
      </View>,
    );
  const glyph = (name: keyof typeof Ionicons.glyphMap) => (
    <Ionicons name={name} size={18} color={c.accent} />
  );
  const emoji = (e: string) => <Text style={{ fontSize: 18 }}>{e}</Text>;

  const noteRow = (n: NoteHit) =>
    plainRow({
      key: `n:${n.itemId}`,
      open: () => router.push({ pathname: '/knowledge/[id]', params: { id: n.itemId } }),
      icon: n.icon ? emoji(n.icon) : glyph('reader-outline'),
      title: n.title || t('Untitled'),
      matches: n.titleMatches,
      snippet: { text: n.snippet, matches: n.matches },
      line: [
        n.ownerId === selfId ? t('Your note') : t('Shared by {name}', { name: nameOf(n.ownerId) }),
        relativeTime(n.updatedAt),
      ].join(' · '),
    });
  const eventRow = (e: EventHit) => {
    const day = new Date(`${e.date}T${e.time ?? '00:00'}:00`);
    return plainRow({
      key: `e:${e.eventId}`,
      open: () =>
        router.push({ pathname: '/my-calendy', params: { event: e.eventId, date: e.date } }),
      icon: <Ionicons name="calendar-outline" size={18} color={e.color} />,
      title: e.title,
      matches: e.matches,
      line: [
        day.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
        e.time
          ? day.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
          : t('All day'),
        e.repeats ? t('Repeats') : '',
        e.location,
        e.ownerId === selfId ? '' : t('From {name}', { name: nameOf(e.ownerId) }),
      ]
        .filter(Boolean)
        .join(' · '),
    });
  };
  const vaultRow = (f: VaultHit) =>
    plainRow({
      key: `v:${f.attachmentId}`,
      open: () => router.push({ pathname: '/vault', params: { file: f.attachmentId } }),
      icon: glyph('lock-closed-outline'),
      title: f.fileName,
      matches: f.matches,
      line: [formatBytes(f.sizeBytes), t('In your Vault'), relativeTime(f.createdAt)].join(' · '),
    });
  const gameRow = (g: GameHit) =>
    plainRow({
      key: `g:${g.gameId}`,
      open: () => router.push({ pathname: '/games/game/[id]', params: { id: g.gameId } }),
      icon: emoji(g.emoji),
      title: g.title,
      matches: g.matches,
      line: g.blurb,
    });
  const achievementRow = (a: AchievementHit) =>
    plainRow({
      key: `a:${a.achievementId}`,
      open: () => router.push({ pathname: '/celebrations', params: { tab: 'achievements' } }),
      icon: emoji(a.emoji),
      title: a.title,
      matches: a.matches,
      line: a.description || a.date,
    });

  const ROWS: { [T in SearchType]: (items: SearchResponse[T]['items']) => React.ReactNode[] } = {
    messages: (x) => x.map(messageRow),
    announcements: (x) => x.map(messageRow),
    people: (x) => x.map(personRow),
    conversations: (x) => x.map(conversationRow),
    files: (x) => x.map(fileRow),
    tasks: (x) => x.map(taskRow),
    meetings: (x) => x.map(meetingRow),
    notes: (x) => x.map(noteRow),
    events: (x) => x.map(eventRow),
    vault: (x) => x.map(vaultRow),
    games: (x) => x.map(gameRow),
    achievements: (x) => x.map(achievementRow),
  };

  const renderGroup = (type: SearchType) => {
    const g = shown?.[type];
    if (!g?.items.length) return null;
    const items = (ROWS[type] as (x: unknown[]) => React.ReactNode[])(g.items);
    return (
      <View key={type} style={{ gap: space.xs }}>
        <View style={styles.groupHead}>
          <Text variant="overline" tone="subtle">
            {t(GROUP_TITLE[type])}
          </Text>
          {g.more ? (
            <Pressable
              onPress={() => (tab === 'all' ? setTab(type) : void more(type))}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text variant="label" tone="accent">
                {tab === 'all' ? 'See all' : 'Show more'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <View style={[styles.group, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
          {items}
        </View>
      </View>
    );
  };

  const types: SearchType[] = tab === 'all' ? IN_ALL : [tab];
  const nothing = !!shown && types.every((type) => !counts(type)) && !loading && !error;

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: t('Find') }} />
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm }}>
        <View style={[styles.box, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
          <Ionicons name="search" size={18} color={c.textSubtle} />
          <TextInput
            ref={input}
            autoFocus
            value={raw}
            onChangeText={setRaw}
            onSubmitEditing={remember}
            placeholder="Search messages, people, files…"
            placeholderTextColor={c.textSubtle}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search everything"
            style={[styles.input, { color: c.text }]}
          />
          {raw ? (
            <Pressable
              onPress={() => setRaw('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={8}
            >
              <Ionicons name="close-circle" size={18} color={c.textSubtle} />
            </Pressable>
          ) : null}
        </View>
        {suggestions.length ? (
          <ScrollView
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.sm }}
            accessibilityLabel={t('Suggestions')}
          >
            {suggestions.map((s) => (
              <Pressable
                key={s.value}
                onPress={() => fill(s.value)}
                accessibilityRole="button"
                style={[
                  styles.tab,
                  styles.suggestion,
                  { backgroundColor: c.surfaceSunken, borderColor: c.border },
                ]}
              >
                <Ionicons name={SUGGESTION_ICON[s.kind]} size={14} color={c.textSubtle} />
                <Text variant="label" numberOfLines={1} style={{ maxWidth: 220 }}>
                  {s.kind === 'type' || s.kind === 'has' || s.kind === 'date'
                    ? t(s.label)
                    : s.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {built.filters.length ? (
          <View style={styles.chips}>
            {built.filters.map((f) => (
              <Pressable
                key={f.key}
                onPress={() => setRaw((r) => dropOperator(r, f.key))}
                accessibilityRole="button"
                accessibilityLabel={`Remove filter ${f.label}`}
                style={[
                  styles.chip,
                  { backgroundColor: alpha(c.accent, 0.14), borderColor: alpha(c.accent, 0.4) },
                ]}
              >
                <Text variant="label" tone="accent">
                  {f.label}
                </Text>
                <Ionicons name="close" size={13} color={c.accent} />
              </Pressable>
            ))}
          </View>
        ) : null}
        {!built.empty ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.sm }}
            accessibilityRole="tablist"
          >
            {TABS.map((x) => {
              const on = tab === x.key;
              const n = x.key === 'all' || !server || tab !== 'all' ? null : counts(x.key);
              return (
                <Pressable
                  key={x.key}
                  onPress={() => setTab(x.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  aria-selected={on}
                  style={[
                    styles.tab,
                    {
                      backgroundColor: on ? c.accent : c.surfaceRaised,
                      borderColor: on ? c.accent : c.border,
                    },
                  ]}
                >
                  <Text variant="label" tone={on ? 'onAccent' : 'default'}>
                    {t(x.label)}
                    {n ? ` ${n}${server?.[x.key as SearchType].more ? '+' : ''}` : ''}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
      >
        {built.problem ? (
          <Text tone="danger" accessibilityLiveRegion="polite">
            {built.problem}
          </Text>
        ) : built.empty ? (
          <View style={{ gap: space.md }}>
            {recent.length ? (
              <View style={{ gap: space.xs }}>
                <View style={styles.groupHead}>
                  <Text variant="overline" tone="subtle">
                    Recent searches
                  </Text>
                  <Pressable
                    onPress={() => void engine.clearRecentSearches()}
                    accessibilityRole="button"
                    hitSlop={8}
                  >
                    <Text variant="label" tone="accent">
                      Clear all
                    </Text>
                  </Pressable>
                </View>
                <View
                  style={[
                    styles.group,
                    { backgroundColor: c.surfaceRaised, borderColor: c.border },
                  ]}
                >
                  {recent.map((r) => (
                    <View key={r} style={[styles.recent, { borderBottomColor: c.border }]}>
                      <Pressable
                        onPress={() => setRaw(r)}
                        accessibilityRole="button"
                        accessibilityLabel={`Search again for ${r}`}
                        style={styles.inline}
                      >
                        <Ionicons name="time-outline" size={16} color={c.textSubtle} />
                        <Text numberOfLines={1} style={{ flex: 1 }}>
                          {r}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void engine.forgetSearch(r)}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${r} from recent searches`}
                        hitSlop={8}
                      >
                        <Ionicons name="close" size={16} color={c.textSubtle} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            <View style={[styles.saving, { borderColor: c.border }]}>
              <View style={{ flex: 1 }}>
                <Text variant="label">{t('Remember my searches')}</Text>
                <Text variant="meta" tone="muted">
                  {saving
                    ? t('Recent searches follow you to your other devices.')
                    : t('New searches are not remembered.')}
                </Text>
              </View>
              <Switch
                value={saving}
                onValueChange={(on) => void engine.setSearchSaving(on)}
                accessibilityLabel={t('Remember my searches')}
                trackColor={{ true: c.accent, false: c.border }}
              />
            </View>
            <View style={[styles.tips, { backgroundColor: c.surfaceSunken }]}>
              <Text variant="label">{t('Narrow it down')}</Text>
              <View style={styles.chips}>
                {SEARCH_OPERATORS.map((o) => (
                  <Pressable
                    key={o.op}
                    onPress={() => fill(o.op)}
                    accessibilityRole="button"
                    style={[
                      styles.tab,
                      { backgroundColor: c.surfaceRaised, borderColor: c.border },
                    ]}
                  >
                    <Text variant="label">{t(o.label)}</Text>
                  </Pressable>
                ))}
              </View>
              <Text variant="meta" tone="muted">
                {t(
                  'You can also type from:, in:, type: or has:, or put an exact phrase in quotes.',
                )}
              </Text>
            </View>
          </View>
        ) : (
          <>
            {offline ? (
              <View style={[styles.note, { backgroundColor: alpha(c.warning, 0.12) }]}>
                <Ionicons name="cloud-offline-outline" size={16} color={c.warning} />
                <Text variant="meta" style={{ color: c.warning, flex: 1 }}>
                  You’re offline, so only messages saved on this phone are searched.
                </Text>
              </View>
            ) : null}
            {error && !offline ? (
              <Text variant="meta" tone="danger">
                {error}
              </Text>
            ) : null}
            {!shown && local && local.length ? (
              <View style={{ gap: space.xs }}>
                <Text variant="overline" tone="subtle">
                  Messages on this phone
                </Text>
                <View
                  style={[
                    styles.group,
                    { backgroundColor: c.surfaceRaised, borderColor: c.border },
                  ]}
                >
                  {local.map(localRow)}
                </View>
              </View>
            ) : null}
            {!shown && local && local.length === 0 && (offline || !loading) ? (
              <Text tone="muted" style={{ textAlign: 'center', padding: space.xl }}>
                No messages on this phone match.
              </Text>
            ) : null}
            {shown?.partial ? (
              <Text variant="meta" tone="muted" accessibilityLiveRegion="polite">
                {t(
                  'This is a very large search, so some results may be missing. Add a word or a filter to narrow it down.',
                )}
              </Text>
            ) : null}
            {types.map(renderGroup)}
            {nothing ? (
              <Text tone="muted" style={{ textAlign: 'center', padding: space.xl }}>
                Nothing you can open matches “{raw.trim()}”.
              </Text>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 16, paddingVertical: 11 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  groupHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: space.xs,
  },
  row: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1 },
  files: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  recent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  saving: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tips: { padding: space.md, borderRadius: radius.md, gap: space.sm },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
  },
});

export default withSection('search', Search);
