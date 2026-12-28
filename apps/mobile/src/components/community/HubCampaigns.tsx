import { hubCampaignKind, type HubCampaign } from '@sampledge/contracts';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { useHubCampaigns } from '../../state/useCommunityHub';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { Text } from '../Text';
import { Cover, HubCard, PillTabs, count, openCampaign } from './HubBits';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const campaignWhen = (c: Pick<HubCampaign, 'state' | 'startsAt' | 'endsAt'>) =>
  c.state === 'upcoming'
    ? `Starts ${day(c.startsAt)}`
    : c.state === 'over'
      ? `Ended ${day(c.endsAt!)}`
      : c.endsAt
        ? `Until ${day(c.endsAt)}`
        : 'Running, no end date';

export function HubCampaigns() {
  const c = useTheme().theme.colors;
  const [state, setState] = useState<'current' | 'over'>('current');
  const list = useHubCampaigns(state);
  return (
    <View style={{ flex: 1 }} testID="hub-campaigns">
      <View style={{ flexShrink: 0 }}>
        <PillTabs
          label="Campaigns"
          value={state}
          onChange={setState}
          tabs={[
            { key: 'current', label: 'Now and next' },
            { key: 'over', label: 'Past' },
          ]}
        />
      </View>
      <FlatList
        data={list.items ?? []}
        keyExtractor={(x) => x.campaignId}
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 110 }}
        onEndReached={() => void list.loadMore()}
        ListHeaderComponent={
          list.canCreate ? (
            <Button
              title="New campaign"
              icon="add"
              kind="quiet"
              onPress={() => router.push('/channels/campaign-edit' as Href)}
            />
          ) : undefined
        }
        renderItem={({ item: x }) => (
          <HubCard style={{ padding: 0, overflow: 'hidden' }}>
            <Pressable
              onPress={() => openCampaign(x.campaignId)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${x.title}`}
            >
              <Cover channel={{ cover: x.cover, coverUrl: null }} height={56} />
              <View style={{ padding: space.md, gap: 4 }}>
                <Text variant="meta" tone="muted">
                  {hubCampaignKind(x.kind).emoji} {hubCampaignKind(x.kind).label}
                </Text>
                <Text variant="heading">{x.title}</Text>
                {x.goal ? (
                  <Text tone="muted" numberOfLines={2}>
                    {x.goal}
                  </Text>
                ) : null}
                <Text variant="meta" tone="muted">
                  {campaignWhen(x)} · {count(x.counts.people, 'person', 'people')} ·{' '}
                  {x.ideas ? count(x.counts.ideas, 'idea') : count(x.counts.posts, 'post')}
                </Text>
              </View>
            </Pressable>
          </HubCard>
        )}
        ListEmptyComponent={
          list.items ? (
            <EmptyState
              icon="megaphone"
              title={state === 'over' ? 'No past campaigns' : 'No campaigns right now'}
              body="A campaign collects ideas, votes and posts around one goal, in one or more channels."
            />
          ) : list.missing ? (
            <EmptyState icon="cloud-offline" title="Couldn’t load the campaigns" />
          ) : (
            <ActivityIndicator color={c.accent} />
          )
        }
      />
    </View>
  );
}
