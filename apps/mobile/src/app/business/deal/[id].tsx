import {
  LOST_REASONS,
  dealMoney,
  type CrmActivity,
  type CrmDeal,
  type PipelineView,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Button } from '../../../components/Button';
import { Card, Pill, businessStyles as bs, shortWhen } from '../../../components/BusinessBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { Timeline } from '../../../components/BusinessTimeline';
import { useBusinessAct, useBusinessPath } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';

/** One deal: move it through the pipeline, mark won or lost, and its timeline. */
export default function DealScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const act = useBusinessAct();
  const d = useBusinessPath<CrmDeal & { activities: CrmActivity[] }>(
    `/v1/business/crm/deals/${id}`,
    ['deals', 'activities', 'pipeline'],
  );
  const p = useBusinessPath<PipelineView>('/v1/business/crm/pipeline', ['pipeline']);
  const [busy, setBusy] = useState(false);
  const [losing, setLosing] = useState<string | null>(null);
  const deal = d.data;
  const stages = p.data?.stages ?? [];

  const move = (stageId: string, lostReason?: string) => {
    if (!lostReason && stages.find((s) => s.id === stageId)?.kind === 'lost')
      return setLosing(stageId);
    setLosing(null);
    setBusy(true);
    act('PATCH', `/v1/business/crm/deals/${id}`, {
      stageId,
      ...(lostReason ? { lostReason } : {}),
    })
      .then(d.reload)
      .catch((e: Error) => Alert.alert('Couldn’t move the deal', e.message))
      .finally(() => setBusy(false));
  };
  const remove = () =>
    Alert.alert('Delete this deal?', 'Its timeline goes too.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          act('DELETE', `/v1/business/crm/deals/${id}`)
            .then(() => router.back())
            .catch((e: Error) => Alert.alert('Couldn’t delete', e.message)),
      },
    ]);

  if (!deal)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Deal' }} />
        <View style={bs.empty}>
          <Text tone={d.error ? 'danger' : 'muted'}>{d.error ?? 'Loading…'}</Text>
        </View>
      </Screen>
    );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Deal' }} />
      <ScrollView contentContainerStyle={bs.body}>
        <View style={{ gap: 4 }}>
          <Text variant="title">{deal.title}</Text>
          <Text variant="heading" tone="accent">
            {dealMoney(deal.value, deal.currency)}
          </Text>
          <Text variant="meta" tone="muted">
            {[
              deal.status === 'won' ? 'Won' : deal.status === 'lost' ? 'Lost' : 'Open',
              deal.owner?.displayName,
              deal.expectedCloseAt
                ? `Expected ${new Date(deal.expectedCloseAt).toLocaleDateString()}`
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {deal.lostReason ? (
            <Text variant="meta" tone="danger">
              Lost: {deal.lostReason}
            </Text>
          ) : null}
        </View>
        {deal.contactId ? (
          <Button
            kind="quiet"
            icon="person-outline"
            title={deal.contactName ?? 'Open contact'}
            onPress={() => router.push(`/business/contact/${deal.contactId}`)}
          />
        ) : null}
        <Card title="Stage">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            {stages.map((s) => (
              <Pill
                key={s.id}
                label={s.name}
                color={s.color}
                on={s.id === deal.stageId}
                onPress={() => !busy && s.id !== deal.stageId && move(s.id)}
              />
            ))}
          </View>
          {losing ? (
            <View style={{ gap: space.xs, marginTop: space.sm }}>
              <Text variant="label">Why was it lost?</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                {LOST_REASONS.map((r) => (
                  <Pill key={r} label={r} on={false} onPress={() => move(losing, r)} />
                ))}
                <Pill label="Cancel" on={false} onPress={() => setLosing(null)} />
              </View>
            </View>
          ) : null}
          {deal.nextFollowUpAt ? (
            <Text variant="meta" tone="muted" style={{ marginTop: space.sm }}>
              Next follow-up {shortWhen(deal.nextFollowUpAt)}
            </Text>
          ) : null}
        </Card>
        <Timeline
          dealId={deal.id}
          contactId={deal.contactId ?? undefined}
          items={deal.activities}
          onChanged={d.reload}
        />
        <Button kind="danger" icon="trash-outline" title="Delete deal" onPress={remove} />
      </ScrollView>
    </Screen>
  );
}
