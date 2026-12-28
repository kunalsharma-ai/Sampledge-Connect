import { Ionicons } from '@expo/vector-icons';
import {
  HUB_LIBRARY_KINDS,
  type HubHome,
  type HubLibraryItem,
  type HubLibraryKind,
} from '@sampledge/contracts';
import { router, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { confirmThen } from '../../lib/confirm';
import { shortAgo } from '../../lib/posts';
import { useHubActions, useHubLibrary } from '../../state/useCommunityHub';
import { alpha, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { formatBytes } from '../Attachments';
import { Button } from '../Button';
import { Text } from '../Text';
import { PillButton, PillTabs, tryTo, useSheet, type IconName } from './HubBits';

export const LIBRARY_ICON: Record<HubLibraryKind, IconName> = {
  document: 'document-text-outline',
  policy: 'reader-outline',
  presentation: 'easel-outline',
  video: 'film-outline',
  recording: 'mic-outline',
  link: 'link-outline',
  other: 'document-outline',
};

/** What is worth finding again: of one channel, or of every channel you can open. */
export function HubLibrary({
  home,
  channelId,
  header,
}: {
  home: HubHome | null;
  channelId?: string;
  header?: ReactNode;
}) {
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const { show, sheet } = useSheet();
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<HubLibraryKind | 'all'>('all');
  const [tag, setTag] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 250);
    return () => clearTimeout(t);
  }, [typed]);
  const list = useHubLibrary({ channelId, q, kind: kind === 'all' ? null : kind, tag });
  const canAdd = home?.channels.some(
    (x) => x.can.post && (!channelId || x.channelId === channelId),
  );
  const all = Object.values(list.kinds).reduce((n, x) => n + (x ?? 0), 0);
  const more = (x: HubLibraryItem) =>
    show(x.title, [
      x.can.pin && {
        label: x.pinned ? 'Unpin' : 'Pin to the top',
        icon: 'pin-outline',
        run: () =>
          void tryTo(
            act.updateLibrary(x.itemId, { pinned: !x.pinned }).then(list.reload),
            'Couldn’t pin it',
          ),
      },
      x.can.edit && {
        label: 'Edit',
        icon: 'create-outline',
        run: () =>
          router.push({
            pathname: '/channels/library-add',
            params: { item: JSON.stringify(x) },
          } as Href),
      },
      x.can.edit && {
        label: 'Remove',
        icon: 'trash-outline',
        run: () =>
          confirmThen(
            `Remove “${x.title}”?`,
            x.source.type === 'file' && !x.source.postId
              ? 'It leaves the library and its file is deleted.'
              : 'It leaves the library. The original stays where it is.',
            'Remove',
            () => void tryTo(act.removeLibrary(x.itemId).then(list.reload), 'Couldn’t remove it'),
          ),
      },
    ]);
  return (
    <>
      <FlatList
        testID="hub-library"
        data={list.items ?? []}
        keyExtractor={(x) => x.itemId}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 110 }}
        onEndReached={() => void list.loadMore()}
        ListHeaderComponent={
          <View style={{ gap: space.sm, paddingBottom: space.sm }}>
            {header}
            <TextInput
              value={typed}
              onChangeText={setTyped}
              placeholder="Search the library"
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Search the library"
              style={[
                typeScale.body,
                styles.search,
                { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
              ]}
            />
            {canAdd ? (
              <View style={{ paddingHorizontal: space.lg }}>
                <Button
                  title="Add to the library"
                  icon="add"
                  kind="quiet"
                  onPress={() =>
                    router.push({
                      pathname: '/channels/library-add',
                      params: channelId ? { channel: channelId } : {},
                    } as Href)
                  }
                />
              </View>
            ) : null}
            {all ? (
              <PillTabs
                label="Kind"
                value={kind}
                onChange={setKind}
                tabs={[
                  { key: 'all' as HubLibraryKind | 'all', label: `All ${all}` },
                  ...HUB_LIBRARY_KINDS.filter((k) => list.kinds[k.id]).map((k) => ({
                    key: k.id,
                    label: `${k.label} ${list.kinds[k.id]}`,
                  })),
                ]}
              />
            ) : null}
            {tag ? (
              <View style={{ flexDirection: 'row', paddingHorizontal: space.lg }}>
                <PillButton
                  icon="close"
                  title={`#${tag}`}
                  label={`Stop showing only #${tag}`}
                  onPress={() => setTag(null)}
                />
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <LibraryRow
            item={item}
            placed={!channelId}
            onTag={setTag}
            onMore={item.can.edit || item.can.pin ? () => more(item) : undefined}
          />
        )}
        ListEmptyComponent={
          !list.items ? (
            list.missing ? (
              <EmptyState icon="cloud-offline" title="Couldn’t open the library" />
            ) : (
              <ActivityIndicator color={c.accent} />
            )
          ) : q || kind !== 'all' || tag ? (
            <EmptyState
              icon="search"
              title="Nothing found"
              body="Try other words or another kind."
            />
          ) : (
            <EmptyState
              icon="library"
              title="The library is empty"
              body="Keep documents, policies, videos, recordings and links here, so nobody has to search the feed."
            />
          )
        }
      />
      {sheet}
    </>
  );
}

/** One thing in the library; also what search shows. */
export function LibraryRow({
  item: x,
  placed,
  onTag,
  onMore,
}: {
  item: HubLibraryItem;
  placed?: boolean;
  onTag?: (tag: string) => void;
  onMore?: () => void;
}) {
  const c = useTheme().theme.colors;
  const s = x.source;
  const url = s.type === 'link' ? s.url : s.type === 'file' ? s.file.url : null;
  const open =
    s.type === 'recording'
      ? s.open
        ? () => router.push({ pathname: '/call-records/[id]', params: { id: s.recordId } })
        : undefined
      : url
        ? () => void tryTo(Linking.openURL(url), 'Couldn’t open it')
        : undefined;
  return (
    <View style={[styles.item, { borderBottomColor: c.border }]}>
      <Pressable
        disabled={!open}
        onPress={open}
        accessibilityRole={open ? 'button' : undefined}
        accessibilityLabel={`${x.title}${x.pinned ? ', pinned' : ''}`}
        style={styles.main}
      >
        <View style={[styles.icon, { backgroundColor: alpha(c.accent, 0.12) }]}>
          <Ionicons name={LIBRARY_ICON[x.kind]} size={20} color={c.accent} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {x.pinned ? '📌 ' : ''}
            {x.title}
          </Text>
          {x.note ? (
            <Text variant="label" tone="muted" numberOfLines={2}>
              {x.note}
            </Text>
          ) : null}
          <Text variant="meta" tone="muted">
            {HUB_LIBRARY_KINDS.find((k) => k.id === x.kind)!.one}
            {s.type === 'file'
              ? ` · ${s.file.url ? formatBytes(s.file.sizeBytes) : 'file is gone'}`
              : ''}
            {' · '}
            {x.addedBy.name}, {shortAgo(x.at)}
            {placed ? ` · ${x.channel.name}` : ''}
          </Text>
          {s.type === 'recording' && !s.open ? (
            <Text variant="meta" tone="muted">
              Only people who may open this recording in Calls can play it
            </Text>
          ) : null}
        </View>
      </Pressable>
      {onMore ? (
        <Pressable
          onPress={onMore}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`More about ${x.title}`}
          style={{ padding: space.sm }}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={c.textMuted} />
        </Pressable>
      ) : null}
      {x.tags.length && onTag ? (
        <View style={styles.tags}>
          {x.tags.map((t) => (
            <PillButton key={t} title={`#${t}`} onPress={() => onTag(t)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    marginHorizontal: space.lg,
    marginTop: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  item: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  main: { flex: 1, minWidth: 200, flexDirection: 'row', gap: space.md },
  icon: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tags: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    paddingLeft: 52,
    paddingTop: space.sm,
  },
});
