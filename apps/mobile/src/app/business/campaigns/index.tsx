import {
  CAMPAIGN_COLOR_HEX,
  CAMPAIGN_KIND_LABELS,
  CAMPAIGN_PHASE_LABELS,
  campaignPhase,
  pct,
  type Campaign,
  type CampaignPhase,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Card, Pill, PillRow, businessStyles as bs } from '../../../components/BusinessBits';
import { GoalBar, rangeText, todayYmd } from '../../../components/CampaignBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useBusinessPath } from '../../../state/useBusiness';
import { radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';

const FILTERS: [CampaignPhase | '' | 'archived', string][] = [
  ['', 'All'],
  ['running', 'Running'],
  ['upcoming', 'Upcoming'],
  ['ended', 'Ended'],
  ['archived', 'Archived'],
];

/** Business → Campaigns on the phone (docs/campaigns.md): results, goal and links. */
export default function CampaignsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('');
  const archived = filter === 'archived';
  const l = useBusinessPath<Campaign[]>(
    `/v1/business/campaigns${archived ? '?view=archived' : ''}`,
    ['campaigns', 'links', 'broadcasts', 'workflows'],
  );
  const today = todayYmd();
  const all = l.data ?? [];
  const shown = all.filter((x) => archived || !filter || campaignPhase(x, today) === filter);
  const sum = all.reduce(
    (a, x) => ({
      sent: a.sent + x.results.sent,
      clicked: a.clicked + x.results.clicked,
      visits: a.visits + x.results.visits + x.results.scans,
    }),
    { sent: 0, clicked: 0, visits: 0 },
  );
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Campaigns' }} />
      <ScrollView
        contentContainerStyle={bs.body}
        refreshControl={<RefreshControl refreshing={false} onRefresh={l.reload} />}
      >
        {!archived && all.length ? (
          <Card title="All campaigns">
            <Text>
              {sum.sent} sent · {sum.clicked} clicks · {sum.visits} link visits and scans
            </Text>
          </Card>
        ) : null}
        <PillRow label="Show">
          {FILTERS.map(([id, label]) => (
            <Pill key={id} label={label} on={filter === id} onPress={() => setFilter(id)} />
          ))}
        </PillRow>
        {l.error ? <Text tone="danger">{l.error}</Text> : null}
        {shown.map((x) => {
          const phase = campaignPhase(x, today);
          return (
            <Pressable
              key={x.id}
              accessibilityRole="button"
              onPress={() => router.push(`/business/campaigns/${x.id}`)}
              style={{
                borderWidth: 1,
                borderColor: c.border,
                borderLeftWidth: 4,
                borderLeftColor: CAMPAIGN_COLOR_HEX[x.color],
                backgroundColor: c.surface,
                borderRadius: radius.lg,
                padding: space.md,
                gap: 6,
              }}
            >
              <View
                style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}
              >
                <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
                  {x.name}
                </Text>
                <Text variant="meta" tone={phase === 'running' ? 'accent' : 'muted'}>
                  {CAMPAIGN_PHASE_LABELS[phase]}
                </Text>
              </View>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {CAMPAIGN_KIND_LABELS[x.kind]} · {rangeText(x)}
              </Text>
              <GoalBar c={x} />
              <Text variant="meta" tone="subtle">
                {x.results.sent} sent · {pct(x.results.clicked, x.results.sent)}% clicked ·{' '}
                {x.results.replied} replies · {x.results.visits + x.results.scans} visits
              </Text>
            </Pressable>
          );
        })}
        {l.data && !shown.length ? (
          <Text tone="muted" style={{ textAlign: 'center' }}>
            {filter
              ? 'Nothing here.'
              : 'No campaigns yet. Plan them on a computer: Business → Campaigns.'}
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
