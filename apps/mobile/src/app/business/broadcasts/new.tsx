import {
  CHANNEL_GUIDES,
  MAX_REMINDERS,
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

const CHANNELS: BroadcastChannel[] = ['sampconnect', 'whatsapp', 'email', 'sms'];
const BATCHES = [
  [null, 'All at once'],
  [{ size: 100, everyMinutes: 10 }, '100 every 10 min'],
  [{ size: 500, everyMinutes: 30 }, '500 every 30 min'],
  [{ size: 1000, everyMinutes: 60 }, '1000 every hour'],
] as const;
const REMIND_DAYS = [1, 3, 5, 7];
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
  const [batch, setBatch] = useState<number>(0);
  const [remind, setRemind] = useState<number[]>([]);
  const [askFirst, setAskFirst] = useState(false);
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
      batch: BATCHES[batch]![0],
      reminders: [...remind]
        .sort((x, y) => x - y)
        .map((d) => ({ afterHours: d * 24, who: 'no_answer' })),
      askFirst: askFirst && !!tpl.sampconnect,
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
          <Button
            kind="quiet"
            icon="people-outline"
            title="New audience from SampConnect"
            onPress={() => router.push('/business/broadcasts/audience')}
          />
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
          Each person gets one message, on the first of these channels they can be reached on.
        </Text>
        <Card title="When">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            {WHEN.map(([k, label]) => (
              <Pill key={k} label={label} on={when === k} onPress={() => setWhen(k)} />
            ))}
          </View>
        </Card>
        {tpl.sampconnect ? (
          <Card title="Offers">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              <Pill label="Only who said yes" on={!askFirst} onPress={() => setAskFirst(false)} />
              <Pill label="Ask the others first" on={askFirst} onPress={() => setAskFirst(true)} />
            </View>
          </Card>
        ) : null}
        <Card title="Batches">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            {BATCHES.map(([, label], i) => (
              <Pill key={label} label={label} on={batch === i} onPress={() => setBatch(i)} />
            ))}
          </View>
        </Card>
        <Card title="Remind who did not answer (up to 3)">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            {REMIND_DAYS.map((d) => (
              <Pill
                key={d}
                label={`Day ${d}`}
                on={remind.includes(d)}
                onPress={() =>
                  setRemind(
                    remind.includes(d)
                      ? remind.filter((x) => x !== d)
                      : remind.length < MAX_REMINDERS
                        ? [...remind, d]
                        : remind,
                  )
                }
              />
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
