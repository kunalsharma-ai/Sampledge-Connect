import {
  BROADCAST_STATUS_LABELS,
  CAMPAIGN_KIND_LABELS,
  CAMPAIGN_PHASE_LABELS,
  WORKFLOW_STATUS_LABELS,
  campaignPhase,
  pct,
  type BroadcastStatus,
  type Campaign,
  type CampaignControlResult,
  type TrackedLink,
  type WorkflowStatus,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Button } from '../../../components/Button';
import { Card, businessStyles as bs } from '../../../components/BusinessBits';
import { GoalBar, rangeText, todayYmd } from '../../../components/CampaignBits';
import { LinkQr } from '../../../components/PersonalBookingLink';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { shareLink } from '../../../lib/shareLink';
import { useBusinessAct, useBusinessMe, useBusinessPath } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';

const C = '/v1/business/campaigns';

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 }}>
      <Text tone="muted">{k}</Text>
      <Text variant="label">{v}</Text>
    </View>
  );
}

/** One campaign on the phone: goal, results, what's in it (pause or resume all), links and QR codes. */
export default function CampaignScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const act = useBusinessAct();
  const me = useBusinessMe();
  const r = useBusinessPath<Campaign>(`${C}/${id}`, [
    'campaigns',
    'links',
    'broadcasts',
    'workflows',
  ]);
  const links = useBusinessPath<TrackedLink[]>(`${C}/links?campaignId=${id}`, ['links']);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const c = r.data;
  if (!c)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Campaign' }} />
        <Text tone={r.error ? 'danger' : 'muted'} style={{ padding: space.lg }}>
          {r.error ?? 'Loading…'}
        </Text>
      </Screen>
    );
  const res = c.results;
  const phase = campaignPhase(c, todayYmd());
  const control = async (action: 'pause' | 'resume') => {
    setBusy(true);
    try {
      const x = await act<CampaignControlResult>('POST', `${C}/${c.id}/${action}`);
      if (x.failed.length)
        Alert.alert(
          `${x.failed.length} couldn’t ${action}`,
          x.failed.map((f) => `${f.name}: ${f.error}`).join('\n'),
        );
      r.reload();
    } catch (e) {
      Alert.alert('Couldn’t do that', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const share = async (url: string, name: string) => {
    if ((await shareLink(url, name)) === 'copied') Alert.alert('Link copied');
  };
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: c.name }} />
      <ScrollView contentContainerStyle={bs.body}>
        <Card>
          <Text variant="label">{c.name}</Text>
          <Text variant="meta" tone="muted">
            {CAMPAIGN_KIND_LABELS[c.kind]} · {rangeText(c)} ·{' '}
            {c.isTemplate ? 'Template' : CAMPAIGN_PHASE_LABELS[phase]}
          </Text>
          <Text variant="meta" tone="muted">
            Owner {c.owner?.displayName ?? '—'} · utm_campaign={c.utmCampaign}
          </Text>
          {c.description ? <Text>{c.description}</Text> : null}
          <GoalBar c={c} />
        </Card>
        <Card title="Results">
          <Row k="Sent" v={String(res.sent)} />
          <Row k="Delivered" v={`${pct(res.delivered, res.sent)}%`} />
          <Row k="Read" v={`${pct(res.read, res.sent)}%`} />
          <Row k="Clicked" v={`${pct(res.clicked, res.sent)}% (${res.clicked})`} />
          <Row k="Replied" v={`${pct(res.replied, res.sent)}% (${res.replied})`} />
          <Row k="Unsubscribed" v={String(res.unsubscribed)} />
          <Row k="Link visits" v={String(res.visits)} />
          <Row k="QR scans" v={String(res.scans)} />
          {res.failed || res.skipped ? (
            <Text variant="meta" tone="subtle">
              {res.failed} failed · {res.skipped} not sent (not opted in, unsubscribed or messaged
              too often)
            </Text>
          ) : null}
        </Card>
        <Card title="Broadcasts and workflows">
          {c.items.length ? (
            c.items.map((i) => {
              const can =
                i.kind === 'broadcast'
                  ? me.modules.includes('broadcasts')
                  : me.modules.includes('automation');
              return (
                <Pressable
                  key={`${i.kind}:${i.id}`}
                  accessibilityRole="button"
                  disabled={!can}
                  onPress={() =>
                    router.push(
                      i.kind === 'broadcast'
                        ? `/business/broadcasts/${i.id}`
                        : `/business/automation/${i.id}`,
                    )
                  }
                  style={{ paddingVertical: 6 }}
                >
                  <Text variant="label">{i.name}</Text>
                  <Text variant="meta" tone="muted">
                    {i.kind === 'broadcast' ? 'Broadcast' : 'Workflow'} ·{' '}
                    {i.kind === 'broadcast'
                      ? (BROADCAST_STATUS_LABELS[i.status as BroadcastStatus] ?? i.status)
                      : (WORKFLOW_STATUS_LABELS[i.status as WorkflowStatus] ?? i.status)}
                    {i.channels.length ? ` · ${i.channels.join(', ')}` : ''}
                  </Text>
                </Pressable>
              );
            })
          ) : (
            <Text tone="muted">Nothing in it yet. Add broadcasts and workflows on a computer.</Text>
          )}
          {c.can.edit ? (
            <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
              {c.items.some((i) => ['scheduled', 'sending', 'active'].includes(i.status)) ? (
                <Button
                  title="Pause all"
                  kind="quiet"
                  icon="pause"
                  busy={busy}
                  onPress={() => void control('pause')}
                />
              ) : null}
              {c.items.some((i) => i.status === 'paused') ? (
                <Button
                  title="Resume all"
                  kind="quiet"
                  icon="play"
                  busy={busy}
                  onPress={() => void control('resume')}
                />
              ) : null}
            </View>
          ) : null}
        </Card>
        <Card title="Tracked links and QR codes">
          {(links.data ?? []).map((l) => (
            <View key={l.id} style={{ gap: 4, paddingVertical: 6 }}>
              <Text variant="label">{l.name}</Text>
              <Text variant="meta" tone="accent" numberOfLines={1}>
                {l.shortUrl}
              </Text>
              <Text variant="meta" tone="muted">
                {l.visits} visits · {l.scans} QR scans
                {l.utm.source ? ` · ${l.utm.source}` : ''}
              </Text>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button
                  title="Share"
                  kind="quiet"
                  icon="share-outline"
                  onPress={() => void share(l.shortUrl, l.name)}
                />
                <Button
                  title={qr === l.id ? 'Hide QR' : 'QR code'}
                  kind="quiet"
                  icon="qr-code-outline"
                  onPress={() => setQr(qr === l.id ? null : l.id)}
                />
              </View>
              {qr === l.id ? (
                <View style={{ alignItems: 'center', paddingVertical: space.sm }}>
                  <LinkQr url={l.qrUrl} size={200} />
                  <Text variant="meta" tone="subtle">
                    Scans count apart from visits
                  </Text>
                </View>
              ) : null}
            </View>
          ))}
          {links.data && !links.data.length ? (
            <Text tone="muted">
              No tracked links. Make them on a computer: Campaigns → Tracked links.
            </Text>
          ) : null}
        </Card>
      </ScrollView>
    </Screen>
  );
}
