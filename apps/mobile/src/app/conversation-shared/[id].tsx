import { linkHref, messageLinks } from '@sampledge/contracts';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, View } from 'react-native';
import { openAttachment, useSignedUrl } from '../../components/Attachments';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import type { LocalAttachment, LocalMessage } from '../../db/store';
import { useWorkspace } from '../../state/AppProvider';
import { usePeople } from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { openAddress } from '../../lib/openAddress';

type Tab = 'media' | 'links';

/**
 * Teams-style chat tabs on the phone (docs/messaging.md → Chat tabs): Media and Links shared in
 * one chat, from this phone's copy, and Files (the chat's full file list) one tap away.
 */
export default function ChatShared() {
  const {
    id,
    title,
    tab: start,
  } = useLocalSearchParams<{
    id: string;
    title?: string;
    tab?: Tab;
  }>();
  const { store, engine } = useWorkspace();
  const c = useTheme().theme.colors;
  const nameOf = usePeople();
  const [tab, setTab] = useState<Tab>(start === 'links' ? 'links' : 'media');
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  useEffect(() => {
    const load = () => void store.listMessages(id, 2000).then(setMessages);
    load();
    return store.events.on('messages', (e) => {
      if (!e || e.conversationId === id) load();
    });
  }, [store, id]);
  const live = messages.filter((m) => !m.deletedAt).reverse();
  const media = live.flatMap((m) =>
    m.attachments.filter(
      (a) => !a.deletedAt && (a.mimeType.startsWith('image/') || a.mimeType.startsWith('video/')),
    ),
  );
  const links = live.flatMap((m) =>
    messageLinks(m.text).map((url, i) => ({ key: `${m.clientId}:${i}`, url, m })),
  );
  const tabs: [Tab | 'files', string, keyof typeof Ionicons.glyphMap][] = [
    ['media', 'Media', 'images-outline'],
    ['links', 'Links', 'link-outline'],
    ['files', 'Files', 'folder-outline'],
  ];
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: title || 'Shared in this chat' }} />
      <View style={[styles.tabs, { borderBottomColor: c.border }]} accessibilityRole="tablist">
        {tabs.map(([key, label, icon]) => {
          const on = key === tab;
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() =>
                key === 'files'
                  ? router.push({ pathname: '/files', params: { conversationId: id, title } })
                  : setTab(key)
              }
              style={[styles.tab, on && { borderBottomColor: c.accent }]}
            >
              <Ionicons name={icon} size={16} color={on ? c.accent : c.textMuted} />
              <Text variant="label" tone={on ? undefined : 'muted'}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {tab === 'media' ? (
        <FlatList
          key="media"
          data={media}
          numColumns={3}
          keyExtractor={(a, i) => a.attachmentId ?? `${a.fileName}:${i}`}
          contentContainerStyle={{ padding: space.sm, gap: 4 }}
          columnWrapperStyle={{ gap: 4 }}
          renderItem={({ item }) => (
            <MediaTile
              a={item}
              onOpen={() => void openAttachment(item, (x) => engine.attachmentUrl(x))}
            />
          )}
          ListEmptyComponent={<Empty text="No photos or videos here yet." />}
        />
      ) : (
        <FlatList
          key="links"
          data={links}
          keyExtractor={(l) => l.key}
          contentContainerStyle={{ padding: space.md }}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="link"
              onPress={() => {
                const href = linkHref(item.url);
                if (href) void openAddress(href);
              }}
              style={[styles.link, { borderBottomColor: c.border }]}
            >
              <Text numberOfLines={1} style={{ color: c.accent }}>
                {item.url}
              </Text>
              <Text variant="meta" tone="subtle">
                {nameOf(item.m.senderId)} · {new Date(item.m.createdAt).toLocaleDateString()}
              </Text>
            </Pressable>
          )}
          ListEmptyComponent={<Empty text="No links shared here yet." />}
        />
      )}
    </Screen>
  );
}

function MediaTile({ a, onOpen }: { a: LocalAttachment; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  const { url } = useSignedUrl(a.attachmentId, !a.localUri);
  const src = a.localUri ?? url;
  const video = a.mimeType.startsWith('video/');
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="imagebutton"
      accessibilityLabel={`${video ? 'Video' : 'Photo'} ${a.fileName}`}
      style={[styles.tile, { backgroundColor: alpha(c.text, 0.08) }]}
    >
      {src && !video ? (
        <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <Ionicons
          name={video ? 'videocam-outline' : 'image-outline'}
          size={22}
          color={c.textMuted}
        />
      )}
    </Pressable>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <Text tone="muted" style={{ textAlign: 'center', padding: space.xl }}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tile: {
    flex: 1 / 3,
    aspectRatio: 1,
    borderRadius: radius.sm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: { paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
});
