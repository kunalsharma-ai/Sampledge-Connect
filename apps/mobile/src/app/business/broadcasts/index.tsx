import {
  BROADCAST_STATUS_LABELS,
  CHANNEL_GUIDES,
  type Broadcast,
  type MarketingOverview,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Button } from '../../../components/Button';
import {
  Card,
  Pill,
  PillRow,
  businessStyles as bs,
  shortWhen,
} from '../../../components/BusinessBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useBusinessPath } from '../../../state/useBusiness';
import { radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';

const FILTERS = [
  ['', 'All'],
  ['active', 'Waiting & sending'],
  ['drafts', 'Drafts'],
  ['done', 'Finished'],
] as const;

/** Business → Broadcasts on the phone (docs/broadcasts.md): results, approvals and control. */
export default function BroadcastsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [filter, setFilter] = useState('');
  const o = useBusinessPath<MarketingOverview>('/v1/business/broadcasts/overview', [
    'broadcasts',
    'marketing',
  ]);
  const l = useBusinessPath<Broadcast[]>(`/v1/business/broadcasts?status=${filter}`, [
    'broadcasts',
  ]);
  const last = o.data?.last30;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Broadcasts' }} />
      <ScrollView
        contentContainerStyle={bs.body}
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={() => (o.reload(), l.reload())} />
        }
      >
        {o.data?.waitingForYou ? (
          <Text tone="accent" variant="label">
            {o.data.waitingForYou} waiting for your approval
          </Text>
        ) : null}
        {last ? (
          <Card title="Last 30 days">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
              {(
                [
                  ['Sent', last.sent],
                  ['Delivered', last.delivered],
                  ['Read', last.read],
                  ['Clicked', last.clicked],
                  ['Replied', last.replied],
                  ['Opted out', last.unsubscribed],
                ] as const
              ).map(([k, v]) => (
                <View key={k} style={{ minWidth: 84 }}>
                  <Text variant="heading">{v}</Text>
                  <Text variant="meta" tone="subtle">
                    {k}
                  </Text>
                </View>
              ))}
            </View>
          </Card>
        ) : null}
        {o.data ? (
          <Card title="Channels">
            {o.data.channels.map((ch) => (
              <View key={ch.channel} style={{ paddingVertical: 4 }}>
                <Text variant="label">
                  {CHANNEL_GUIDES[ch.channel].label}: {ch.connected ? 'ready' : 'not set up'} ·{' '}
                  {o.data!.optedIn[ch.channel]}{' '}
                  {ch.channel === 'sampconnect' ? 'said yes to offers' : 'opted in'}
                </Text>
                {ch.problem ? (
                  <Text variant="meta" tone="muted">
                    {ch.problem}
                  </Text>
                ) : null}
              </View>
            ))}
          </Card>
        ) : null}
        <Button
          icon="add"
          title="New broadcast"
          onPress={() => router.push('/business/broadcasts/new')}
        />
        <PillRow label="Show">
          {FILTERS.map(([id, label]) => (
            <Pill key={id} label={label} on={filter === id} onPress={() => setFilter(id)} />
          ))}
        </PillRow>
        {l.error ? <Text tone="danger">{l.error}</Text> : null}
        {(l.data ?? []).map((b) => (
          <Pressable
            key={b.id}
            accessibilityRole="button"
            onPress={() => router.push(`/business/broadcasts/${b.id}`)}
            style={{
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.surface,
              borderRadius: radius.lg,
              padding: space.md,
              gap: 4,
            }}
          >
            <Text variant="label" numberOfLines={1}>
              {b.name}
            </Text>
            <Text variant="meta" tone="muted">
              {BROADCAST_STATUS_LABELS[b.status]} ·{' '}
              {b.content.map((x) => CHANNEL_GUIDES[x.channel].label).join(' → ') ||
                'No channel yet'}
            </Text>
            <Text variant="meta" tone="subtle">
              {b.stats.recipients
                ? `${b.stats.sent} sent · ${b.stats.read} read · ${b.stats.clicked} clicked · ${b.stats.failed} failed`
                : b.nextRunAt
                  ? `Sends ${shortWhen(b.nextRunAt)}`
                  : `By ${b.createdBy?.displayName ?? ''}`}
            </Text>
          </Pressable>
        ))}
        {l.data && !l.data.length ? (
          <Text tone="muted" style={{ textAlign: 'center' }}>
            Nothing here yet.
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
