import { Ionicons } from '@expo/vector-icons';
import {
  KH_MAX_PAGE_DEPTH,
  KH_ROLE_LABEL,
  khRoleAtLeast,
  type KhDoc,
  type KhItem,
  type KhItemSummary,
  type KhTree,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { KhRender, khParagraphs, toggleKhTask } from '../../components/KhRender';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { KhRefusedCard } from '../../components/KhRefusedCard';
import { useFeatureShown } from '../../lib/features';
import {
  KH_KIND_LABEL,
  useKh,
  useKhActions,
  useKhDraft,
  useKhPending,
} from '../../state/useKnowledge';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { useSectionLook, withSection } from '../../ui/section';

/**
 * One Knowledge Hub item on the phone: a notebook (its sections), a section (its pages and
 * subpages) or a page / note to read, tick checklists in, rename and add text to. Every change
 * is queued, so it works offline and lands on your other devices.
 */
function KnowledgeItem() {
  const { theme } = useTheme();
  const c = theme.colors;
  const look = useSectionLook('knowledge');
  const { engine } = useWorkspace();
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/v1/knowledge/items/${id}`;
  const item = useKh<KhItem>(path, id);
  const pending = useKhPending();
  const container = item.data?.kind === 'notebook' || item.data?.kind === 'section';
  const tree = useKh<KhTree>(container ? '/v1/knowledge/tree' : null);
  const act = useKhActions();
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useKhDraft(id);
  const [queuedDoc, setQueuedDoc] = useState<{ title: string; content: KhDoc | null } | null>(null);

  // Made on this phone and not on the server yet: show what was written.
  // Once this phone's create has reached the server, open the server's copy.
  const reload = item.reload;
  const waitingHere = pending.ids.has(id);
  useEffect(() => {
    if (!item.data && !waitingHere) void reload();
  }, [item.data, waitingHere, reload]);

  useEffect(() => {
    if (item.data) return setQueuedDoc(null);
    void engine.khPending().then((list) => {
      const create = list.find((a) => a.itemId === id && a.method === 'PUT');
      const b = create?.body as { title?: string; content?: KhDoc } | undefined;
      if (b) setQueuedDoc({ title: b.title ?? 'Untitled', content: b.content ?? null });
    });
  }, [engine, id, item.data, pending.ids]);

  const it = item.data;
  const waiting = pending.ids.has(id);
  const role = it?.role ?? 'owner';
  const isOwner = role === 'owner';
  const canShare = useFeatureShown('knowledge.sharing');
  const editable = !!it && khRoleAtLeast(role, 'editor') && !it.locked && !it.deletedAt;

  const children = useMemo(() => {
    if (!it || !tree.data) return [] as KhItemSummary[];
    const extra = pending.created;
    if (it.kind === 'notebook')
      return [...tree.data.sections, ...extra.filter((p) => p.kind === 'section')]
        .filter((s) => s.notebookId === it.itemId)
        .filter((s, i, a) => a.findIndex((x) => x.itemId === s.itemId) === i)
        .sort((a, b) => a.order - b.order);
    return [...tree.data.pages, ...extra.filter((p) => p.kind === 'page')]
      .filter((p) => p.sectionId === it.itemId)
      .filter((s, i, a) => a.findIndex((x) => x.itemId === s.itemId) === i);
  }, [it, tree.data, pending.created]);

  // Pages in tree order: each page followed by its subpages, indented.
  const pageRows = useMemo(() => {
    if (it?.kind !== 'section') return [];
    const out: { page: KhItemSummary; depth: number }[] = [];
    const add = (parent: string | null, depth: number) => {
      for (const p of children
        .filter((x) => (x.parentId ?? null) === parent)
        .sort((a, b) => a.order - b.order)) {
        out.push({ page: p, depth });
        add(p.itemId, depth + 1);
      }
    };
    add(null, 0);
    return out;
  }, [it?.kind, children]);

  const saveContent = async (content: KhDoc, label: string) => {
    if (!it) return;
    // `base` is what this change was made to: the server merges it with what others wrote since.
    const base = it.content ?? undefined;
    await engine.khSetCached(path, { ...it, content });
    item.setData({ ...it, content });
    await act.save(it.itemId, it.kind, { content, base, baseRev: it.rev }, label);
  };

  const rename = async () => {
    if (!it) return;
    const next = title.trim();
    setRenaming(false);
    if (!next || next === it.title) return;
    await engine.khSetCached(path, { ...it, title: next });
    item.setData({ ...it, title: next });
    await act.save(it.itemId, it.kind, { title: next }, 'Rename');
  };

  const toggle = async (key: 'pinned' | 'favorite') => {
    if (!it) return;
    const next = { ...it, [key]: !it[key] };
    await engine.khSetCached(path, next);
    item.setData(next);
    await act.mark(it.itemId, { [key]: next[key] });
  };

  const remove = () =>
    Alert.alert(
      `Delete this ${KH_KIND_LABEL[it!.kind].toLowerCase()}?`,
      it!.kind === 'notebook' || it!.kind === 'section'
        ? 'It goes to Recently deleted with everything in it. You can restore it from there.'
        : 'It goes to Recently deleted. You can restore it from there.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void act.remove(it!.itemId);
            router.back();
          },
        },
      ],
    );

  const leave = () =>
    Alert.alert('Remove from your list?', `${it!.ownerName} can share it with you again.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          void engine.khSend('DELETE', `${path}/shares/me`).then(
            () => {
              void engine.refreshKnowledge(null);
              router.back();
            },
            (e: Error) => Alert.alert('That didn’t work', e.message),
          ),
      },
    ]);
  const open = (screen: 'share' | 'comments') =>
    router.push({
      pathname: `/knowledge/${screen}`,
      params: { id, title: it?.title ?? '', role },
    } as Href);

  const newChild = (kind: 'section' | 'page', parentId?: string) =>
    router.push({
      pathname: '/knowledge/new',
      params: {
        kind,
        notebookId: it?.notebookId ?? it?.itemId ?? '',
        ...(kind === 'page' ? { sectionId: it?.itemId ?? '' } : {}),
        ...(parentId ? { parentId } : {}),
      },
    });

  if (!it) {
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: queuedDoc?.title ?? '' }} />
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          {queuedDoc ? (
            <>
              <Text variant="title">{queuedDoc.title}</Text>
              <Text variant="meta" tone="subtle">
                Saved on this phone. It reaches your other devices when you are online.
              </Text>
              <KhRender doc={queuedDoc.content} files={[]} />
            </>
          ) : (
            <Text variant="meta" tone="subtle">
              {item.loading ? 'Opening…' : 'This isn’t on this phone yet. Connect to open it.'}
            </Text>
          )}
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: KH_KIND_LABEL[it.kind] }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: space.lg, paddingBottom: 120, gap: space.md }}
          refreshControl={
            <RefreshControl
              refreshing={item.loading}
              onRefresh={() => {
                void item.reload();
                void tree.reload();
              }}
            />
          }
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.head}>
            {it.icon ? <Text style={{ fontSize: 28 }}>{it.icon}</Text> : null}
            {renaming ? (
              <TextInput
                value={title}
                onChangeText={setTitle}
                onSubmitEditing={() => void rename()}
                onBlur={() => void rename()}
                autoFocus
                maxLength={200}
                accessibilityLabel="Name"
                style={[styles.titleInput, { color: c.text, borderColor: c.accent }]}
              />
            ) : (
              <Pressable
                style={{ flex: 1 }}
                disabled={!editable}
                onPress={() => {
                  setTitle(it.title);
                  setRenaming(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${it.title}. Rename`}
              >
                <Text variant="title">{it.title || 'Untitled'}</Text>
              </Pressable>
            )}
          </View>
          <Text variant="meta" tone="subtle">
            {waiting
              ? 'Waiting to sync'
              : `Edited ${new Date(it.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`}
            {it.kind === 'page' || it.kind === 'note' ? ` · ${it.words} words` : ''}
            {isOwner
              ? it.shared
                ? ' · Shared'
                : ' · Private to you'
              : ` · ${it.ownerName} · ${KH_ROLE_LABEL[role].can}`}
            {it.updatedByName && it.shared ? ` · Last changed by ${it.updatedByName}` : ''}
          </Text>
          <KhRefusedCard itemId={id} />

          <View style={styles.bar}>
            {it.kind !== 'section' ? (
              <Tool
                icon={it.pinned ? 'pin' : 'pin-outline'}
                label={it.pinned ? 'Unpin' : 'Pin'}
                on={it.pinned}
                onPress={() => void toggle('pinned')}
              />
            ) : null}
            <Tool
              icon={it.favorite ? 'star' : 'star-outline'}
              label={it.favorite ? 'Unfavourite' : 'Favourite'}
              on={it.favorite}
              onPress={() => void toggle('favorite')}
            />
            {it.kind !== 'section' && (canShare || it.shared || !isOwner) ? (
              <Tool
                icon="people-outline"
                label={isOwner ? 'Share' : 'Who has access'}
                on={it.shared}
                onPress={() => open('share')}
              />
            ) : null}
            {it.kind === 'note' || it.kind === 'page' ? (
              <Tool
                icon="chatbubble-ellipses-outline"
                label={it.commentCount ? `Comments (${it.commentCount})` : 'Comments'}
                onPress={() => open('comments')}
              />
            ) : null}
            {!isOwner ? (
              <Tool icon="exit-outline" label="Remove from my list" danger onPress={leave} />
            ) : null}
            {isOwner ? (
              <Tool
                icon={it.archivedAt ? 'archive' : 'archive-outline'}
                label={it.archivedAt ? 'Unarchive' : 'Archive'}
                onPress={() => {
                  void act.archive(it.itemId, !it.archivedAt);
                  if (!it.archivedAt) router.back();
                }}
              />
            ) : null}
            {isOwner ? <Tool icon="trash-outline" label="Delete" danger onPress={remove} /> : null}
          </View>

          {it.locked ? (
            <View style={[styles.note, { backgroundColor: alpha(c.warning, 0.12) }]}>
              <Ionicons name="lock-closed" size={16} color={c.warning} />
              <Text variant="meta" style={{ flex: 1 }}>
                Locked. Unlock it on the web to change it.
              </Text>
            </View>
          ) : null}

          {it.kind === 'notebook' ? (
            <>
              <Glass>
                {children.length ? (
                  children.map((s) => (
                    <ChildRow
                      key={s.itemId}
                      item={s}
                      color={s.color ?? look.ink}
                      icon="folder-open-outline"
                      waiting={pending.ids.has(s.itemId)}
                    />
                  ))
                ) : (
                  <Text variant="meta" tone="subtle" style={{ padding: space.md }}>
                    No sections yet. Sections hold your pages.
                  </Text>
                )}
              </Glass>
              {editable ? (
                <Button
                  title="New section"
                  icon="add"
                  kind="quiet"
                  onPress={() => newChild('section')}
                />
              ) : null}
            </>
          ) : it.kind === 'section' ? (
            <>
              <Glass>
                {pageRows.length ? (
                  pageRows.map(({ page, depth }) => (
                    <ChildRow
                      key={page.itemId}
                      item={page}
                      depth={depth}
                      color={look.ink}
                      icon="document-text-outline"
                      waiting={pending.ids.has(page.itemId)}
                      onAdd={
                        editable && depth + 1 < KH_MAX_PAGE_DEPTH
                          ? () => newChild('page', page.itemId)
                          : undefined
                      }
                    />
                  ))
                ) : (
                  <Text variant="meta" tone="subtle" style={{ padding: space.md }}>
                    No pages yet.
                  </Text>
                )}
              </Glass>
              {editable ? (
                <>
                  <Button
                    title="New page"
                    icon="add"
                    kind="quiet"
                    onPress={() => newChild('page')}
                  />
                  <Button
                    title="Voice page"
                    icon="mic-outline"
                    kind="quiet"
                    onPress={() =>
                      router.push({
                        pathname: '/knowledge/voice',
                        params: { notebookId: it.notebookId ?? '', sectionId: it.itemId },
                      } as Href)
                    }
                  />
                </>
              ) : null}
            </>
          ) : (
            <>
              <View
                style={[styles.paper, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
              >
                <KhRender
                  doc={it.content}
                  files={it.files}
                  onToggleTask={
                    editable && it.content
                      ? (p) => void saveContent(toggleKhTask(it.content!, p), 'Checklist')
                      : undefined
                  }
                />
              </View>
              {editable ? (
                <View style={{ gap: space.sm }}>
                  <TextInput
                    value={adding}
                    onChangeText={setAdding}
                    placeholder="Add to this page…"
                    placeholderTextColor={c.textSubtle}
                    multiline
                    textAlignVertical="top"
                    accessibilityLabel="Add text to the end of this page"
                    style={[
                      styles.add,
                      { color: c.text, borderColor: c.border, backgroundColor: c.surfaceRaised },
                    ]}
                  />
                  <Button
                    title="Add text"
                    icon="add"
                    disabled={!adding.trim()}
                    onPress={() => {
                      const content: KhDoc = {
                        type: 'doc',
                        content: [...(it.content?.content ?? []), ...khParagraphs(adding.trim())],
                      };
                      setAdding('');
                      void saveContent(content, 'Add text');
                    }}
                  />
                  <Button
                    title="Speak instead"
                    icon="mic-outline"
                    kind="quiet"
                    onPress={() =>
                      router.push({ pathname: '/knowledge/voice', params: { into: id } } as Href)
                    }
                  />
                  <Text variant="meta" tone="subtle">
                    Formatting, tables, pictures and version history are in the web editor.
                  </Text>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Tool({
  icon,
  label,
  onPress,
  on,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  on?: boolean;
  danger?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const tint = danger ? c.danger : on ? c.accent : c.textMuted;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.tool,
        { borderColor: c.border, backgroundColor: pressed ? c.surfaceSunken : c.surfaceRaised },
      ]}
    >
      <Ionicons name={icon} size={18} color={tint} />
      <Text variant="meta" style={{ color: tint }}>
        {label}
      </Text>
    </Pressable>
  );
}

function ChildRow({
  item,
  depth = 0,
  color,
  icon,
  waiting,
  onAdd,
}: {
  item: KhItemSummary;
  depth?: number;
  color: string;
  icon: keyof typeof Ionicons.glyphMap;
  waiting: boolean;
  onAdd?: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/knowledge/[id]', params: { id: item.itemId } })}
      accessibilityRole="button"
      accessibilityLabel={item.title}
      style={({ pressed }) => [
        styles.child,
        {
          paddingLeft: space.md + depth * 20,
          borderColor: c.border,
          backgroundColor: pressed ? c.surfaceSunken : 'transparent',
        },
      ]}
    >
      <Ionicons name={icon} size={18} color={color} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" numberOfLines={1}>
          {item.title || 'Untitled'}
        </Text>
        {waiting || item.excerpt ? (
          <Text variant="meta" tone="subtle" numberOfLines={1}>
            {waiting ? 'Waiting to sync' : item.excerpt}
          </Text>
        ) : null}
      </View>
      {onAdd ? (
        <Pressable
          onPress={onAdd}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Add a subpage to ${item.title}`}
        >
          <Ionicons name="add-circle-outline" size={20} color={c.textSubtle} />
        </Pressable>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  titleInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
    borderBottomWidth: 2,
    paddingVertical: 4,
  },
  bar: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
  },
  paper: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
  },
  add: {
    minHeight: 96,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    fontSize: 16,
  },
  child: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingRight: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});

export default withSection('knowledge', KnowledgeItem);
