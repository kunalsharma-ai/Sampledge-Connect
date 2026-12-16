import {
  BUSINESS_MODULES,
  type BusinessAccessView,
  type BusinessModuleKey,
  type BusinessPerson,
} from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, Switch, View } from 'react-native';
import { Card, Pill, businessStyles as bs } from '../../components/BusinessBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useBusinessAct, useBusinessPath } from '../../state/useBusiness';
import { space } from '../../theme/themes';

/**
 * Settings → Business access (owner, or a super admin with business.manage): who gets the
 * Business side and which modules, inside what SampConnect allowed this workspace.
 */
export default function BusinessAccessScreen() {
  const act = useBusinessAct();
  const v = useBusinessPath<BusinessAccessView>('/v1/business/access', ['access']);
  const [busy, setBusy] = useState<string | null>(null);
  const view = v.data;

  const set = (p: BusinessPerson, seat: boolean, modules: BusinessModuleKey[]) => {
    setBusy(p.userId);
    act('PUT', `/v1/business/access/${p.userId}`, { seat, modules })
      .then(v.reload)
      .catch((e: Error) => Alert.alert('Couldn’t change Business access', e.message))
      .finally(() => setBusy(null));
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Business access' }} />
      <ScrollView contentContainerStyle={bs.body}>
        {!view ? (
          <Text tone={v.error ? 'danger' : 'muted'}>{v.error ?? 'Loading…'}</Text>
        ) : !view.enabled ? (
          <Text tone="muted">
            Business isn’t on for this workspace. SampConnect turns it on; ask your SampConnect
            contact if you want it.
          </Text>
        ) : (
          <>
            <Text tone="muted">
              {view.seatsUsed} of {view.maxSeats ?? 'unlimited'} people have Business. Only they see
              the Business switch.
            </Text>
            {view.people
              .slice()
              .sort((a, b) => Number(b.owner) - Number(a.owner) || Number(b.seat) - Number(a.seat))
              .map((p) => {
                const full = view.maxSeats !== null && view.seatsUsed >= view.maxSeats;
                const allowed = BUSINESS_MODULES.filter((m) => view.allowed.includes(m.key));
                return (
                  <Card key={p.userId}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyStrong">
                          {p.displayName}
                          {p.owner ? ' · Owner' : ''}
                        </Text>
                        <Text variant="meta" tone="muted">
                          {p.title ?? p.email}
                        </Text>
                      </View>
                      <Switch
                        value={p.seat}
                        disabled={busy === p.userId || p.owner || (!p.seat && full)}
                        onValueChange={(on) => set(p, on, on ? view.allowed : [])}
                        accessibilityLabel={`Business for ${p.displayName}`}
                      />
                    </View>
                    {p.seat ? (
                      <View
                        style={{
                          flexDirection: 'row',
                          flexWrap: 'wrap',
                          gap: space.xs,
                          marginTop: space.sm,
                        }}
                      >
                        {allowed.map((m) => {
                          const on = p.modules.includes(m.key);
                          return (
                            <Pill
                              key={m.key}
                              label={m.label}
                              on={on}
                              onPress={() =>
                                busy !== p.userId &&
                                !p.owner &&
                                set(
                                  p,
                                  true,
                                  on ? p.modules.filter((x) => x !== m.key) : [...p.modules, m.key],
                                )
                              }
                            />
                          );
                        })}
                      </View>
                    ) : null}
                  </Card>
                );
              })}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
