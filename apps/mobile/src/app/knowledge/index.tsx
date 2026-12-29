import { Ionicons } from '@expo/vector-icons';
import type { KhItemSummary, KhOverview, KhSearchHit, KhTree } from '@sampledge/contracts';
import { router, Stack, type Href } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Chips } from '../../components/Chips';
import { KhRefusedCard } from '../../components/KhRefusedCard';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useProfile } from '../../state/hooks';
import { KH_KIND_LABEL, useKh, useKhActions, useKhPending } from '../../state/useKnowledge';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { useSectionLook, withSection } from '../../ui/section';

type Tab =
  'overview' | 'notebooks' | 'notes' | 'shared' | 'pinned' | 'favorites' | 'archived' | 'trash';
const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'notebooks', label: 'Notebooks' },
  { key: 'notes', label: 'Notes' },
  { key: 'shared', label: 'Shared' },
  { key: 'pinned', label: 'Pinned' },
  { key: 'favorites', label: 'Favourites' },
  { key: 'archived', label: 'Archive' },
  { key: 'trash', label: 'Recently deleted' },
];

const EMPTY: Record<'shared' | 'pinned' | 'favorites' | 'archived', string> = {
  shared: 'Notes and notebooks people share with you show here.',
  pinned: 'Pin pages and notes to keep them here.',
  favorites: 'Star pages and notes to find them here.',
  archived: 'Archived items rest here, out of the way.',
};

const ago = (iso: string) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

const openItem = (it: Pick<KhItemSummary, 'itemId'>) =>
  router.push({ pathname: '/knowledge/[id]', params: { id: it.itemId } });

/**
 * Knowledge Hub on the phone (docs/knowledge-hub.md → "Phone"): overview, notebooks, notes,
 * favourites, archive and recently deleted, with search. Pages read the same as on the web;
 * quick notes, checklists, renaming and adding text work here, offline too. The full editor
 * (formatting, tables, pictures, versions) is on the web.
 */
function KnowledgeHub() {
  const { theme } = useTheme();
  const c = theme.colors;
  const look = useSectionLook('knowledge');
  const { engine, selfId } = useWorkspace();
  const { engineState } = useApp();
  const me = useProfile(selfId);
  const [tab, setTab] = useState<Tab>('overview');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<KhSearchHit[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const overview = useKh<KhOverview>('/v1/knowledge/overview');
  const tree = useKh<KhTree>(tab === 'notebooks' ? '/v1/knowledge/tree' : null);
  const listPath =
    tab === 'notes'
      ? '/v1/knowledge/items?view=all&kind=note'
      : tab === 'overview' || tab === 'notebooks'
        ? null
        : `/v1/knowledge/items?view=${tab}`;
  const list = useKh<KhItemSummary[]>(listPath);
  const pending = useKhPending();
  const act = useKhActions();
  const offline = engineState?.connectivity === 'offline';
  const policy = overview.data?.policy;

  useEffect(() => {
    if (q.trim().length < 2) {
      setHits(null);
      return;
    }
    const t = setTimeout(() => {
      engine.khServer<KhSearchHit[]>(`/v1/knowledge/search?q=${encodeURIComponent(q.trim())}`).then(
        (h) => {
          setHits(h);
          setSearchError(null);
        },
        (e: Error) => setSearchError(e.message),
      );
    }, 300);
    return () => clearTimeout(t);
  }, [engine, q]);

  const refresh = () => {
    void overview.reload();
    void tree.reload();
    void list.reload();
  };

  const newVoice = () => router.push('/knowledge/voice' as Href);
  const newNote = () => router.push({ pathname: '/knowledge/new', params: { kind: 'note' } });
  const newNotebook = () =>
    router.push({ pathname: '/knowledge/new', params: { kind: 'notebook' } });

  const notes = useMemo(() => {
    const base = list.data ?? [];
    if (tab !== 'notes') return base;
    const extra = pending.created.filter(
      (p) => p.kind === 'note' && !base.some((b) => b.itemId === p.itemId),
    );
    return [...extra, ...base];
  }, [list.data, pending.created, tab]);
  const notebooks = useMemo(() => {
    const base = tree.data?.notebooks ?? overview.data?.notebooks ?? [];
    const extra = pending.created.filter(
      (p) => p.kind === 'notebook' && !base.some((b) => b.itemId === p.itemId),
    );
    return [...base, ...extra];
  }, [tree.data, overview.data, pending.created]);

  const row = (it: KhItemSummary, extra?: ReactNode, sub?: string) => (
    <Pressable
      key={it.itemId}
      onPress={() => (tab === 'trash' ? undefined : openItem(it))}
      accessibilityRole="button"
      accessibilityLabel={`${KH_KIND_LABEL[it.kind]}: ${it.title || 'Untitled'}`}
      style={({ pressed }) => [
        styles.row,
        { borderColor: c.border, backgroundColor: pressed ? c.surfaceSunken : 'transparent' },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: alpha(it.color ?? look.ink, 0.16) }]}>
        {it.icon ? (
          <Text style={{ fontSize: 18 }}>{it.icon}</Text>
        ) : (
          <Ionicons
            name={it.kind === 'notebook' ? 'library-outline' : 'document-text-outline'}
            size={18}
            color={it.color ?? look.ink}
          />
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" numberOfLines={1}>
          {it.title || 'Untitled'}
        </Text>
        <Text variant="meta" tone="subtle" numberOfLines={1}>
          {sub ??
            `${it.role && it.role !== 'owner' ? it.ownerName : KH_KIND_LABEL[it.kind]} · ${pending.ids.has(it.itemId) ? 'waiting to sync' : ago(it.updatedAt)}${it.excerpt ? ` · ${it.excerpt}` : ''}`}
        </Text>
      </View>
      {it.shared || (it.role && it.role !== 'owner') ? (
        <Ionicons name="people" size={14} color={c.accent} />
      ) : null}
      {it.pinned ? <Ionicons name="pin" size={14} color={c.textSubtle} /> : null}
      {it.favorite ? <Ionicons name="star" size={14} color={c.warning} /> : null}
      {extra}
    </Pressable>
  );

  const section = (title: string, items: KhItemSummary[], empty: string) => (
    <View style={{ gap: space.sm }}>
      <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
        {title}
      </Text>
      <Glass>
        {items.length ? (
          items.map((it) => row(it))
        ) : (
          <Text variant="meta" tone="subtle" style={{ padding: space.md }}>
            {empty}
          </Text>
        )}
      </Glass>
    </View>
  );

  const counts = overview.data?.counts;
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Knowledge Hub' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: 120, gap: space.lg }}
        refreshControl={<RefreshControl refreshing={overview.loading} onRefresh={refresh} />}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.search, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
          <Ionicons name="search" size={16} color={c.textSubtle} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search notes, pages and notebooks"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Search the Knowledge Hub"
            style={{ flex: 1, color: c.text, paddingVertical: 8 }}
            returnKeyType="search"
          />
          {q ? (
            <Pressable onPress={() => setQ('')} accessibilityLabel="Clear search" hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={c.textSubtle} />
            </Pressable>
          ) : null}
        </View>

        {hits || searchError ? (
          <View style={{ gap: space.sm }}>
            <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
              Results
            </Text>
            <Glass>
              {searchError ? (
                <Text variant="meta" tone="danger" style={{ padding: space.md }}>
                  {offline ? 'Search needs a connection.' : searchError}
                </Text>
              ) : hits?.length ? (
                hits.map((h) => row(h, null, [h.path, h.snippet].filter(Boolean).join(' · ')))
              ) : (
                <Text variant="meta" tone="subtle" style={{ padding: space.md }}>
                  Nothing matches “{q.trim()}”.
                </Text>
              )}
            </Glass>
          </View>
        ) : (
          <>
            <Chips options={TABS} selected={[tab]} onToggle={setTab} label="Knowledge Hub views" />

            {overview.error && !overview.data ? (
              <Text variant="meta" tone="danger">
                {overview.error}
              </Text>
            ) : null}
            {policy && !policy.enabled ? (
              <Text variant="meta" tone="muted">
                Your workspace turned the Knowledge Hub off. You can still read, download and delete
                what you wrote.
              </Text>
            ) : null}

            <KhRefusedCard />

            {tab === 'overview' ? (
              <>
                <View
                  style={[
                    styles.hero,
                    { backgroundColor: alpha(look.ink, 0.12), borderColor: alpha(look.ink, 0.3) },
                  ]}
                >
                  <Text variant="heading">
                    {hello}
                    {me?.displayName ? `, ${me.displayName.split(' ')[0]}` : ''}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {new Date().toLocaleDateString(undefined, {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                    })}
                  </Text>
                  <View style={styles.stats}>
                    {(
                      [
                        ['Notebooks', counts?.notebooks],
                        ['Pages', counts?.pages],
                        ['Notes', counts?.notes],
                        ['Shared', counts?.shared],
                      ] as const
                    ).map(([label, n]) => (
                      <View key={label} style={[styles.stat, { backgroundColor: c.surfaceRaised }]}>
                        <Text variant="heading">{n ?? '–'}</Text>
                        <Text variant="meta" tone="subtle">
                          {label}
                        </Text>
                      </View>
                    ))}
                  </View>
                  <View style={styles.actions}>
                    <QuickAction icon="create-outline" label="New note" onPress={newNote} />
                    <QuickAction
                      icon="mic-outline"
                      label="Voice note"
                      onPress={newVoice}
                      disabled={policy ? !policy.enabled : false}
                    />
                    <QuickAction
                      icon="library-outline"
                      label="New notebook"
                      onPress={newNotebook}
                      disabled={policy ? !policy.notebooks || !policy.enabled : false}
                    />
                  </View>
                </View>
                {section(
                  'Pinned',
                  overview.data?.pinned ?? [],
                  'Pin pages and notes to keep them here.',
                )}
                {section(
                  'Recently edited',
                  [
                    ...pending.created.filter(
                      (p) =>
                        p.kind !== 'notebook' &&
                        p.kind !== 'section' &&
                        !(overview.data?.recentlyEdited ?? []).some((r) => r.itemId === p.itemId),
                    ),
                    ...(overview.data?.recentlyEdited ?? []),
                  ].slice(0, 8),
                  overview.data ? 'Nothing yet. Start with a note.' : 'Loading…',
                )}
                {overview.data?.shared?.length
                  ? section('Shared with me', overview.data.shared, '')
                  : null}
                {section('Notebooks', notebooks.slice(0, 8), 'No notebooks yet.')}
                {section(
                  'Recently viewed',
                  overview.data?.recentlyViewed ?? [],
                  'Nothing opened yet.',
                )}
              </>
            ) : tab === 'notebooks' ? (
              <>
                {section('My notebooks', notebooks, 'No notebooks yet.')}
                <QuickAction icon="add" label="New notebook" onPress={newNotebook} />
              </>
            ) : tab === 'notes' ? (
              <>
                {section('My notes', notes, list.data ? 'No notes yet.' : 'Loading…')}
                <View style={styles.actions}>
                  <QuickAction icon="add" label="New note" onPress={newNote} />
                  <QuickAction icon="mic-outline" label="Voice note" onPress={newVoice} />
                </View>
              </>
            ) : tab === 'trash' ? (
              <View style={{ gap: space.sm }}>
                <Text variant="meta" tone="muted">
                  Deleted items stay here for {policy?.trashDays ?? 30} days, then they are erased.
                </Text>
                <Glass>
                  {(list.data ?? []).length ? (
                    (list.data ?? []).map((it) =>
                      row(
                        it,
                        <View style={{ flexDirection: 'row', gap: space.xs }}>
                          <SmallBtn
                            icon="arrow-undo-outline"
                            label={`Restore ${it.title}`}
                            onPress={() => void act.restore(it.itemId)}
                          />
                          <SmallBtn
                            icon="trash-outline"
                            label={`Delete ${it.title} for good`}
                            danger
                            onPress={() =>
                              Alert.alert(
                                'Delete for good?',
                                `“${it.title || 'Untitled'}” and everything in it can’t be restored after this.`,
                                [
                                  { text: 'Cancel', style: 'cancel' },
                                  {
                                    text: 'Delete',
                                    style: 'destructive',
                                    onPress: () => void act.erase(it.itemId),
                                  },
                                ],
                              )
                            }
                          />
                        </View>,
                      ),
                    )
                  ) : (
                    <Text variant="meta" tone="subtle" style={{ padding: space.md }}>
                      Nothing in Recently deleted.
                    </Text>
                  )}
                </Glass>
              </View>
            ) : (
              section(
                TABS.find((t) => t.key === tab)!.label,
                list.data ?? [],
                list.loading && !list.data ? 'Loading…' : EMPTY[tab],
              )
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function QuickAction({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.quick,
        {
          backgroundColor: pressed ? alpha(c.accent, 0.2) : c.surfaceRaised,
          borderColor: c.border,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={18} color={c.accent} />
      <Text variant="label">{label}</Text>
    </Pressable>
  );
}

function SmallBtn({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}>
      <Ionicons name={icon} size={20} color={danger ? theme.colors.danger : theme.colors.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hero: { borderRadius: radius.lg, borderWidth: 1, padding: space.lg, gap: space.sm },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  stat: {
    flexGrow: 1,
    flexBasis: '22%',
    minWidth: 70,
    borderRadius: radius.md,
    paddingVertical: space.sm,
    alignItems: 'center',
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  quick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default withSection('knowledge', KnowledgeHub);
