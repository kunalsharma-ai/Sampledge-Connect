import {
  BROADCAST_STATUS_LABELS,
  CHANNEL_GUIDES,
  SKIP_LABELS,
  type Broadcast,
  type BroadcastEstimate,
  type BroadcastRecipient,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Button } from '../../../components/Button';
import {
  Card,
  FieldInput,
  Pill,
  PillRow,
  businessStyles as bs,
  shortWhen,
} from '../../../components/BusinessBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useBusinessAct, useBusinessPath } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';

const pct = (a: number, b: number) => (b ? ` (${Math.round((a / b) * 100)}%)` : '');

/** One broadcast: who it reaches, approve or send back, pause, resume, cancel, results. */
export default function BroadcastScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const act = useBusinessAct();
  const b = useBusinessPath<Broadcast>(`/v1/business/broadcasts/${id}`, ['broadcasts']);
  const live = b.data && ['draft', 'pending_approval', 'scheduled'].includes(b.data.status);
  const est = useBusinessPath<BroadcastEstimate>(
    live ? `/v1/business/broadcasts/${id}/estimate` : null,
    ['broadcasts', 'audiences'],
  );
  const [rf, setRf] = useState('');
  const rec = useBusinessPath<{ items: BroadcastRecipient[]; total: number }>(
    `/v1/business/broadcasts/${id}/recipients?status=${rf}`,
    ['broadcasts'],
  );
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const run = (path: string, body?: unknown, then?: (r: Broadcast) => void) => {
    setBusy(true);
    act<Broadcast>('POST', `/v1/business/broadcasts/${id}/${path}`, body)
      .then((r) => (then ? then(r) : b.reload()))
      .catch((e: Error) => Alert.alert('Couldn’t do that', e.message))
      .finally(() => setBusy(false));
  };
  const x = b.data;
  if (!x)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Broadcast' }} />
        <View style={bs.empty}>
          <Text tone={b.error ? 'danger' : 'muted'}>{b.error ?? 'Loading…'}</Text>
        </View>
      </Screen>
    );
  const s = x.stats;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Broadcast' }} />
      <ScrollView contentContainerStyle={bs.body}>
        <View style={{ gap: 4 }}>
          <Text variant="title">{x.name}</Text>
          <Text variant="meta" tone="muted">
            {[
              BROADCAST_STATUS_LABELS[x.status],
              x.content.map((c) => CHANNEL_GUIDES[c.channel].label).join(' → '),
              x.createdBy ? `by ${x.createdBy.displayName}` : null,
              x.approvedBy ? `approved by ${x.approvedBy.displayName}` : null,
              x.nextRunAt ? `sends ${shortWhen(x.nextRunAt)}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {x.rejectedNote ? <Text tone="danger">Sent back: {x.rejectedNote}</Text> : null}
          {x.problem ? <Text tone="danger">Paused: {x.problem}</Text> : null}
        </View>
        {est.data ? (
          <Card title="Who it reaches">
            <Text>
              {est.data.audience} in the audiences ·{' '}
              {Object.entries(est.data.perChannel)
                .map(([ch, n]) => `${n} on ${CHANNEL_GUIDES[ch as 'email'].label}`)
                .join(', ') || 'nobody yet'}
            </Text>
            {Object.keys(est.data.skipped).length ? (
              <Text variant="meta" tone="subtle">
                Left out:{' '}
                {Object.entries(est.data.skipped)
                  .map(([k, n]) => `${n} ${SKIP_LABELS[k as 'no_consent'].toLowerCase()}`)
                  .join(', ')}
              </Text>
            ) : null}
            {est.data.blockers.map((m) => (
              <Text key={m} variant="meta" tone="danger">
                {m}
              </Text>
            ))}
          </Card>
        ) : null}
        {s.recipients ? (
          <Card title="Results">
            <Text>
              {s.sent} sent
              {x.content.some((c) => c.channel === 'whatsapp')
                ? ` · ${s.delivered} delivered${pct(s.delivered, s.sent)} · ${s.read} read${pct(s.read, s.sent)}`
                : ''}
            </Text>
            <Text>
              {s.clicked} clicked · {s.replied} replied · {s.unsubscribed} opted out
            </Text>
            <Text variant="meta" tone="subtle">
              {s.queued} waiting · {s.failed} failed · {s.skipped} skipped
            </Text>
          </Card>
        ) : null}
        <View style={{ gap: space.sm }}>
          {x.can.edit ? (
            <Button
              icon="send"
              title="Submit"
              busy={busy}
              disabled={!!est.data?.blockers.length}
              onPress={() => run('submit')}
            />
          ) : null}
          {x.can.approve ? (
            <>
              <Button
                icon="checkmark-circle-outline"
                title="Approve"
                busy={busy}
                onPress={() => run('review', { approve: true })}
              />
              <FieldInput label="What to change" value={note} onChangeText={setNote} />
              <Button
                kind="quiet"
                title="Send back"
                disabled={!note.trim()}
                onPress={() => run('review', { approve: false, note })}
              />
            </>
          ) : null}
          {x.can.control && (x.status === 'scheduled' || x.status === 'sending') ? (
            <Button
              kind="quiet"
              icon="pause"
              title="Pause"
              busy={busy}
              onPress={() => run('pause')}
            />
          ) : null}
          {x.can.control && x.status === 'paused' ? (
            <Button
              kind="quiet"
              icon="play"
              title="Resume"
              busy={busy}
              onPress={() => run('resume')}
            />
          ) : null}
          {x.can.control ? (
            <Button
              kind="danger"
              icon="close"
              title="Cancel broadcast"
              onPress={() =>
                Alert.alert('Cancel this broadcast?', 'Messages not sent yet will not go out.', [
                  { text: 'Keep it', style: 'cancel' },
                  { text: 'Cancel it', style: 'destructive', onPress: () => run('cancel') },
                ])
              }
            />
          ) : null}
          <Button
            kind="quiet"
            icon="copy-outline"
            title="Duplicate"
            onPress={() =>
              run('duplicate', undefined, (c) => router.replace(`/business/broadcasts/${c.id}`))
            }
          />
        </View>
        {rec.data?.total || rf ? (
          <Card title={`Recipients (${rec.data?.total ?? 0})`}>
            <PillRow label="Show">
              {[
                ['', 'All'],
                ['sent', 'Sent'],
                ['clicked', 'Clicked'],
                ['replied', 'Replied'],
                ['failed', 'Failed'],
                ['skipped', 'Skipped'],
              ].map(([k, label]) => (
                <Pill key={k} label={label!} on={rf === k} onPress={() => setRf(k!)} />
              ))}
            </PillRow>
            {(rec.data?.items ?? []).map((r) => (
              <View key={r.id} style={{ paddingVertical: 6 }}>
                <Text variant="label">{r.contactName}</Text>
                <Text variant="meta" tone="muted">
                  {CHANNEL_GUIDES[r.channel].label} {r.to} ·{' '}
                  {r.status === 'skipped' && r.skipReason
                    ? SKIP_LABELS[r.skipReason]
                    : r.status.charAt(0).toUpperCase() + r.status.slice(1)}
                  {r.clickedAt ? ' · clicked' : ''}
                  {r.repliedAt ? ' · replied' : ''}
                </Text>
                {r.error ? (
                  <Text variant="meta" tone="danger">
                    {r.error}
                  </Text>
                ) : null}
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
