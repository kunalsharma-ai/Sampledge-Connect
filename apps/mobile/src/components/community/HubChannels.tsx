import { Ionicons } from '@expo/vector-icons';
import {
  HUB_CHANNEL_CATEGORIES,
  HUB_CHANNEL_SORTS,
  HUB_CHANNEL_TYPE_INFO,
  findHubChannels,
  type HubChannel,
  type HubChannelSort,
  type HubChannelType,
} from '@sampledge/contracts';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { weights, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Text } from '../Text';
import {
  ChannelIcon,
  Cover,
  FollowButton,
  HubCard,
  PillButton,
  TypeBadge,
  count,
  openChannel,
  useSheet,
} from './HubBits';

const SORT: Record<HubChannelSort, string> = {
  recommended: 'Recommended',
  active: 'Newest activity',
  followed: 'Most followed',
  name: 'Name',
};

export function ChannelCard({ channel: ch }: { channel: HubChannel }) {
  const c = useTheme().theme.colors;
  return (
    <HubCard style={{ padding: 0, overflow: 'hidden' }}>
      <Pressable
        onPress={() => openChannel(ch.channelId)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${ch.name}`}
        testID="hub-channel-card"
      >
        <Cover channel={ch} height={64} />
        <View style={{ paddingHorizontal: space.md }}>
          <View style={{ marginTop: -24 }}>
            <ChannelIcon channel={ch} size={46} ring={c.surface} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
            <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
              {ch.name}
            </Text>
            {ch.featured ? <Ionicons name="star" size={14} color={c.warning} /> : null}
            {ch.me.unseen && ch.me.following && ch.me.level !== 'muted' ? (
              <View style={[styles.unseen, { backgroundColor: c.danger }]}>
                <Text variant="meta" style={{ color: '#fff', fontWeight: weights.bold }}>
                  {ch.me.unseen > 99 ? '99+' : ch.me.unseen}
                </Text>
              </View>
            ) : null}
          </View>
          <Text variant="label" tone="muted" numberOfLines={2} style={{ marginVertical: 4 }}>
            {ch.about || HUB_CHANNEL_TYPE_INFO[ch.type].hint}
          </Text>
        </View>
      </Pressable>
      <View style={styles.foot}>
        <View style={{ flex: 1, gap: 4 }}>
          <TypeBadge type={ch.type} />
          <Text variant="meta" tone="subtle">
            {count(ch.followers, 'follower')} · {count(ch.posts, 'post')}
            {ch.archived ? ' · archived' : ''}
          </Text>
        </View>
        <FollowButton channel={ch} />
      </View>
    </HubCard>
  );
}

/** Discover, My channels and the channels of one kind: the same list, narrowed. */
export function HubChannels({
  channels,
  type,
  mine,
  text,
}: {
  channels: HubChannel[];
  type?: HubChannelType;
  mine?: boolean;
  text: string;
}) {
  const c = useTheme().theme.colors;
  const { show, sheet } = useSheet();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [sort, setSort] = useState<HubChannelSort>(mine ? 'active' : 'recommended');
  const [archived, setArchived] = useState(false);
  const all = channels.filter((x) => !mine || x.me.role || x.me.following);
  const found = findHubChannels(
    all.filter((x) => x.archived === archived),
    { q, category, type, sort },
  );
  const categoryName = HUB_CHANNEL_CATEGORIES.find((x) => x.id === category)?.label;
  return (
    <>
      <FlatList
        data={found}
        keyExtractor={(x) => x.channelId}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 110 }}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            <Text tone="muted">{text}</Text>
            <View
              style={[styles.search, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}
            >
              <Ionicons name="search" size={16} color={c.textSubtle} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="Search by name, topic or tag"
                placeholderTextColor={c.textSubtle}
                autoCapitalize="none"
                accessibilityLabel="Search channels"
                style={[typeScale.body, { flex: 1, color: c.text, paddingVertical: 10 }]}
              />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <PillButton
                icon="pricetag-outline"
                title={categoryName ?? 'All categories'}
                onPress={() =>
                  show('Category', [
                    {
                      label: 'All categories',
                      icon: 'apps-outline',
                      run: () => setCategory(null),
                    },
                    ...HUB_CHANNEL_CATEGORIES.map((x) => ({
                      label: x.label,
                      icon: 'pricetag-outline' as const,
                      run: () => setCategory(x.id),
                    })),
                  ])
                }
              />
              <PillButton
                icon="swap-vertical"
                title={SORT[sort]}
                onPress={() =>
                  show(
                    'Sort',
                    HUB_CHANNEL_SORTS.map((s) => ({
                      label: SORT[s],
                      icon: sort === s ? 'checkmark-circle' : 'ellipse-outline',
                      run: () => setSort(s),
                    })),
                  )
                }
              />
              {archived || all.some((x) => x.archived && (!type || x.type === type)) ? (
                <PillButton
                  icon="archive-outline"
                  title={archived ? 'Hide archived' : 'Archived'}
                  onPress={() => setArchived(!archived)}
                />
              ) : null}
            </View>
          </View>
        }
        renderItem={({ item }) => <ChannelCard channel={item} />}
        ListEmptyComponent={
          <EmptyState
            icon="chatbubbles"
            title={q || category ? 'Nothing found' : 'No channels here yet'}
            body={
              q || category
                ? 'Try another word or category.'
                : 'Channels you can see show here as soon as there are some.'
            }
          />
        }
      />
      {sheet}
    </>
  );
}

const styles = StyleSheet.create({
  foot: { flexDirection: 'row', alignItems: 'center', padding: space.md, paddingTop: 2 },
  unseen: { minWidth: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
});
