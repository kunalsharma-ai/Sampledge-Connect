import type { HubPost } from '@sampledge/contracts';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { useHubFeed, useSeenPosts } from '../../state/useCommunityHub';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { Text } from '../Text';
import { HubPostCard } from './HubPostCard';
import type { IconName } from './HubBits';
import { LogoLoader } from '../AnimatedLogo';

/** Posts one under the other, read again when you come back from writing. */
export function HubFeed({
  query,
  header,
  inChannel,
  empty,
}: {
  query: Record<string, string>;
  header?: ReactElement;
  inChannel?: boolean;
  empty: { icon: IconName; title: string; body: string };
}) {
  const c = useTheme().theme.colors;
  const list = useHubFeed(new URLSearchParams(query).toString());
  const seen = useSeenPosts();
  const [pulling, setPulling] = useState(false);
  const { items, next, missing, reload } = list;
  const put = useRef(list.put);
  put.current = list.put;
  const onChange = useCallback((id: string, p: HubPost | null) => put.current(id, p), []);
  const again = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (again.current) void reload();
      again.current = true;
    }, [reload]),
  );
  // FlatList wants the same function for its whole life.
  const onView = useRef(({ viewableItems }: { viewableItems: { item: HubPost }[] }) =>
    viewableItems.forEach(({ item }) => {
      if (!item.me.mine && item.status === 'published') seen(item.postId);
    }),
  );
  return (
    <FlatList
      data={items ?? []}
      keyExtractor={(p) => p.postId}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: 110, gap: space.md }}
      viewabilityConfig={{ itemVisiblePercentThreshold: 50, minimumViewTime: 400 }}
      onViewableItemsChanged={onView.current}
      onEndReached={() => void list.loadMore()}
      onEndReachedThreshold={0.6}
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          tintColor={c.accent}
          onRefresh={() => {
            setPulling(true);
            void reload().finally(() => setPulling(false));
          }}
        />
      }
      ListHeaderComponent={header}
      renderItem={({ item }) => (
        <View style={{ paddingHorizontal: space.lg }}>
          <HubPostCard post={item} onChange={onChange} inChannel={inChannel} />
        </View>
      )}
      ListEmptyComponent={
        items ? (
          <EmptyState icon={empty.icon} title={empty.title} body={empty.body} />
        ) : missing ? (
          <EmptyState
            icon="cloud-offline"
            title="Couldn’t load the posts"
            body="Check your connection and try again."
          >
            <Button title="Try again" onPress={() => void reload()} />
          </EmptyState>
        ) : (
          <LogoLoader color={c.accent} style={{ marginTop: space.xxl }} />
        )
      }
      ListFooterComponent={
        items?.length ? (
          next ? (
            <ActivityIndicator color={c.accent} />
          ) : (
            <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
              You’re all caught up.
            </Text>
          )
        ) : undefined
      }
    />
  );
}
