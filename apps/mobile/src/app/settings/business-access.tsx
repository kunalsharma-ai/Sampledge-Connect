import {
  BUSINESS_LEVELS,
  BUSINESS_LEVEL_LABELS,
  BUSINESS_MODULES,
  businessModule,
  sectionsNotGiven,
  type BusinessAccessView,
  type BusinessLevel,
  type BusinessModuleKey,
  type BusinessPerson,
  type SetBusinessPersonRequest,
} from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, Switch, View } from 'react-native';
import { Card, Pill, PillRow, businessStyles as bs } from '../../components/BusinessBits';
import { SmallButton } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useBusinessAct, useBusinessPath } from '../../state/useBusiness';
import { space } from '../../theme/themes';

const level = (l?: BusinessLevel) => (l ? BUSINESS_LEVEL_LABELS[l] : 'No');

/**
 * Settings → Business access (owner, or a super admin with business.manage): who gets the
 * Business side and which modules, inside what SampConnect allowed this workspace.
 */
export default function BusinessAccessScreen() {
  const act = useBusinessAct();
  const v = useBusinessPath<BusinessAccessView>('/v1/business/access', ['access']);
  const [busy, setBusy] = useState<string | null>(null);
  const view = v.data;

  const set = (p: BusinessPerson, body: SetBusinessPersonRequest) => {
    setBusy(p.userId);
    act('PUT', `/v1/business/access/${p.userId}`, body)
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
              the Business switch. Your own roles are made on the web.
            </Text>
            {view.people
              .slice()
              .sort((a, b) => Number(b.owner) - Number(a.owner) || Number(b.seat) - Number(a.seat))
              .map((p) => {
                const full = view.maxSeats !== null && view.seatsUsed >= view.maxSeats;
                const lacks = sectionsNotGiven(p, view.allowed);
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
                        onValueChange={(on) =>
                          set(p, { seat: on, modules: on ? view.allowed : [] })
                        }
                        accessibilityLabel={`Business for ${p.displayName}`}
                      />
                    </View>
                    {p.seat && !p.owner ? (
                      <View style={{ marginTop: space.sm, gap: space.sm }}>
                        <PillRow label={`Role of ${p.displayName}`}>
                          <Pill
                            label="Section by section"
                            on={p.roleId === null}
                            onPress={() =>
                              busy !== p.userId &&
                              set(p, { seat: true, modules: p.modules, levels: p.levels })
                            }
                          />
                          {view.roles.map((r) => (
                            <Pill
                              key={r.id}
                              label={r.name}
                              on={p.roleId === r.id}
                              onPress={() =>
                                busy !== p.userId && set(p, { seat: true, roleId: r.id })
                              }
                            />
                          ))}
                        </PillRow>
                        {lacks.length ? (
                          <View style={{ gap: space.xs, alignItems: 'flex-start' }}>
                            <Text variant="meta" tone="muted">
                              Not in their menu:{' '}
                              {lacks.map((k) => businessModule(k).label).join(', ')}
                            </Text>
                            <SmallButton
                              title="Give all sections"
                              onPress={() =>
                                busy !== p.userId &&
                                set(p, {
                                  seat: true,
                                  modules: view.allowed,
                                  levels: Object.fromEntries(
                                    view.allowed.map((k) => [k, p.levels[k] ?? 'work']),
                                  ),
                                })
                              }
                            />
                          </View>
                        ) : null}
                        {allowed.map((m) => (
                          <View
                            key={m.key}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
                          >
                            <Text variant="meta" style={{ flex: 1 }}>
                              {m.label}
                            </Text>
                            {p.roleId === null ? (
                              <SmallButton
                                title={level(p.levels[m.key])}
                                onPress={() => {
                                  if (busy === p.userId) return;
                                  // No, look, work, manage, and round again.
                                  const next =
                                    BUSINESS_LEVELS[
                                      BUSINESS_LEVELS.indexOf(p.levels[m.key] as BusinessLevel) + 1
                                    ];
                                  const levels = { ...p.levels };
                                  if (next) levels[m.key] = next;
                                  else delete levels[m.key];
                                  set(p, {
                                    seat: true,
                                    modules: Object.keys(levels) as BusinessModuleKey[],
                                    levels,
                                  });
                                }}
                              />
                            ) : (
                              <Text variant="meta" tone="muted">
                                {level(p.levels[m.key])}
                              </Text>
                            )}
                          </View>
                        ))}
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
