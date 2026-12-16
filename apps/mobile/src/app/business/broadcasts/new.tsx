import {
  CHANNEL_GUIDES,
  type Broadcast,
  type BroadcastChannel,
  type MarketingAudience,
  type MarketingTemplate,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Button } from '../../../components/Button';
import { Card, FieldInput, Pill, businessStyles as bs } from '../../../components/BusinessBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useBusinessAct, useBusinessPath } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';

const CHANNELS: BroadcastChannel[] = ['whatsapp', 'email', 'sms'];
const WHEN = [
  ['now', 'When approved'],
  ['1h', 'In 1 hour'],
  ['tomorrow', 'Tomorrow 10 AM'],
] as const;

/** A new broadcast as a draft: audiences, a template per channel (in order), when. */
export default function NewBroadcast() {
  const act = useBusinessAct();
  const a = useBusinessPath<MarketingAudience[]>('/v1/business/broadcasts/audiences', [
    'audiences',
  ]);
  const t = useBusinessPath<MarketingTemplate[]>('/v1/business/broadcasts/templates', [
    'templates',
  ]);
  const [name, setName] = useState('');
  const [aud, setAud] = useState<string[]>([]);
  const [tpl, setTpl] = useState<Partial<Record<BroadcastChannel, string>>>({});
  const [when, setWhen] = useState<(typeof WHEN)[number][0]>('now');
  const [busy, setBusy] = useState(false);
  const save = () => {
    const at =
      when === '1h'
        ? new Date(Date.now() + 3_600_000)
        : when === 'tomorrow'
          ? (() => {
              const d = new Date();
              d.setDate(d.getDate() + 1);
              d.setHours(10, 0, 0, 0);
              return d;
            })()
          : null;
    setBusy(true);
    act<Broadcast>('POST', '/v1/business/broadcasts', {
      name,
      audienceIds: aud,
      content: CHANNELS.filter((c) => tpl[c]).map((c) => ({ channel: c, templateId: tpl[c] })),
      schedule: at ? { kind: 'at', at: at.toISOString() } : { kind: 'now' },
    })
      .then((b) => router.replace(`/business/broadcasts/${b.id}`))
      .catch((e: Error) => Alert.alert('Couldn’t save', e.message))
      .finally(() => setBusy(false));
  };
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'New broadcast' }} />
      <ScrollView contentContainerStyle={bs.body}>
        <FieldInput label="Name" value={name} onChangeText={setName} placeholder="Diwali offer" />
        <Card title="Send to">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            {(a.data ?? []).map((x) => (
              <Pill
                key={x.id}
                label={x.name}
                count={x.size}
                on={aud.includes(x.id)}
                onPress={() =>
                  setAud(aud.includes(x.id) ? aud.filter((y) => y !== x.id) : [...aud, x.id])
                }
              />
            ))}
          </View>
          {a.data && !a.data.length ? (
            <Text tone="muted">
              Make an audience on the web first (Business → Broadcasts → Audiences).
            </Text>
          ) : null}
        </Card>
        {CHANNELS.map((ch) => {
          const list = (t.data ?? []).filter((x) => x.channel === ch && x.usable);
          return (
            <Card key={ch} title={CHANNEL_GUIDES[ch].label}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                <Pill
                  label="Don’t use"
                  on={!tpl[ch]}
                  onPress={() => setTpl({ ...tpl, [ch]: undefined })}
                />
                {list.map((x) => (
                  <Pill
                    key={x.id}
                    label={x.name}
                    on={tpl[ch] === x.id}
                    onPress={() => setTpl({ ...tpl, [ch]: x.id })}
                  />
                ))}
              </View>
            </Card>
          );
        })}
        <Text variant="meta" tone="muted">
          Each person gets WhatsApp first, then email, then SMS: the first they opted in to.
        </Text>
        <Card title="When">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            {WHEN.map(([k, label]) => (
              <Pill key={k} label={label} on={when === k} onPress={() => setWhen(k)} />
            ))}
          </View>
        </Card>
        <Button
          icon="save-outline"
          title="Save draft"
          busy={busy}
          disabled={!name.trim()}
          onPress={save}
        />
      </ScrollView>
    </Screen>
  );
}
