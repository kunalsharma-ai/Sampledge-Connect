import {
  EMPTY_NETWORK_RULES,
  NETWORK_SOURCES,
  NETWORK_SOURCE_INFO,
  type MarketingAudience,
  type NetworkAudienceRules,
  type NetworkReachOptions,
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

const flip = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);

/** An audience of people on SampConnect (docs/broadcasts.md → SampConnect). Only counts are shown. */
export default function NewNetworkAudience() {
  const act = useBusinessAct();
  const o = useBusinessPath<NetworkReachOptions>('/v1/business/broadcasts/network', ['audiences']);
  const [name, setName] = useState('');
  const [r, setR] = useState<NetworkAudienceRules>(EMPTY_NETWORK_RULES);
  const [busy, setBusy] = useState(false);
  const save = () => {
    setBusy(true);
    act<MarketingAudience>('POST', '/v1/business/broadcasts/audiences', {
      name,
      kind: 'network',
      network: r,
    })
      .then(() => router.back())
      .catch((e: Error) => Alert.alert('Couldn’t save', e.message))
      .finally(() => setBusy(false));
  };
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'People from SampConnect' }} />
      <ScrollView contentContainerStyle={bs.body}>
        <FieldInput label="Name" value={name} onChangeText={setName} placeholder="My network" />
        <Card title="People from (pick one or more)">
          {NETWORK_SOURCES.filter(
            (s) => !NETWORK_SOURCE_INFO[s].granted || o.data?.everyoneAllowed,
          ).map((s) => (
            <View key={s} style={{ gap: 2, paddingVertical: 4 }}>
              <View style={{ flexDirection: 'row' }}>
                <Pill
                  label={NETWORK_SOURCE_INFO[s].label}
                  count={o.data?.counts[s]}
                  on={r.sources.includes(s)}
                  onPress={() => setR({ ...r, sources: flip(r.sources, s) })}
                />
              </View>
              <Text variant="meta" tone="muted">
                {NETWORK_SOURCE_INFO[s].hint}
              </Text>
            </View>
          ))}
          {o.error ? <Text tone="danger">{o.error}</Text> : null}
          {o.data && !o.data.linked ? (
            <Text variant="meta" tone="danger">
              Your own SampConnect profile is not linked to this workspace yet, so connections,
              followers and communities are empty.
            </Text>
          ) : null}
        </Card>
        {r.sources.includes('communities') && o.data?.communities.length ? (
          <Card title="Which communities? None picked means all">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              {o.data.communities.map((c) => (
                <Pill
                  key={c.id}
                  label={c.name}
                  count={c.members}
                  on={r.communityIds.includes(c.id)}
                  onPress={() => setR({ ...r, communityIds: flip(r.communityIds, c.id) })}
                />
              ))}
            </View>
          </Card>
        ) : null}
        <Text variant="meta" tone="muted">
          Nobody is copied or listed. Offers reach only people who said yes to them.
        </Text>
        <Button
          icon="save-outline"
          title="Create audience"
          busy={busy}
          disabled={!name.trim() || !r.sources.length}
          onPress={save}
        />
      </ScrollView>
    </Screen>
  );
}
