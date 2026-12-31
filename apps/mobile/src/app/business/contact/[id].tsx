import { Ionicons } from '@expo/vector-icons';
import {
  LEAD_SOURCE_LABELS,
  LIFECYCLE_LABELS,
  LIFECYCLE_STAGES,
  dealMoney,
  type CrmContactDetail,
  type LifecycleStage,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { Button } from '../../../components/Button';
import { Card, Pill, businessStyles as bs } from '../../../components/BusinessBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { Timeline } from '../../../components/BusinessTimeline';
import { useBusinessAct, useBusinessPath } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';

/** A lead, customer or company in the CRM (docs/business.md), with deals and timeline. */
export default function ContactScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { id } = useLocalSearchParams<{ id: string }>();
  const act = useBusinessAct();
  const d = useBusinessPath<CrmContactDetail>(`/v1/business/crm/contacts/${id}`, [
    'contacts',
    'deals',
    'activities',
  ]);
  const [busy, setBusy] = useState(false);
  const x = d.data;

  const setLifecycle = (lifecycle: LifecycleStage) => {
    setBusy(true);
    act('PATCH', `/v1/business/crm/contacts/${id}`, { lifecycle })
      .then(d.reload)
      .catch((e: Error) => Alert.alert('Couldn’t update', e.message))
      .finally(() => setBusy(false));
  };
  const remove = () =>
    Alert.alert('Delete this contact?', 'Their timeline goes too. Deals stay, without a contact.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          act('DELETE', `/v1/business/crm/contacts/${id}`)
            .then(() => router.back())
            .catch((e: Error) => Alert.alert('Couldn’t delete', e.message)),
      },
    ]);

  if (!x)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Contact' }} />
        <View style={bs.empty}>
          <Text tone={d.error ? 'danger' : 'muted'}>{d.error ?? 'Loading…'}</Text>
        </View>
      </Screen>
    );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: x.kind === 'company' ? 'Company' : 'Contact' }} />
      <ScrollView contentContainerStyle={bs.body}>
        <View style={{ gap: 4 }}>
          <Text variant="title">{x.name}</Text>
          <Text tone="muted">
            {[x.title, x.companyName].filter(Boolean).join(' · ') || LEAD_SOURCE_LABELS[x.source]}
          </Text>
          <Text variant="meta" tone="subtle">
            Score {x.score.value} · Owner {x.owner?.displayName ?? 'nobody yet'} · From{' '}
            {LEAD_SOURCE_LABELS[x.source]}
          </Text>
          {x.wonDeals > 1 ? (
            <Text variant="meta" tone="accent">
              Repeat customer · {x.wonDeals} deals won
            </Text>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {x.phones[0] ? (
            <Button
              kind="quiet"
              icon="call-outline"
              title="Call"
              onPress={() => void Linking.openURL(`tel:${x.phones[0]}`)}
            />
          ) : null}
          {x.emails[0] ? (
            <Button
              kind="quiet"
              icon="mail-outline"
              title="Email"
              onPress={() => void Linking.openURL(`mailto:${x.emails[0]}`)}
            />
          ) : null}
          <Button
            kind="quiet"
            icon="add-circle-outline"
            title="New deal"
            onPress={() => router.push(`/business/deal/new?contactId=${x.id}`)}
          />
        </View>

        {x.kind === 'person' ? (
          <Card title="Lifecycle">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {LIFECYCLE_STAGES.map((l) => (
                <Pill
                  key={l}
                  label={LIFECYCLE_LABELS[l]}
                  on={x.lifecycle === l}
                  onPress={() => !busy && x.lifecycle !== l && setLifecycle(l)}
                />
              ))}
            </View>
          </Card>
        ) : null}

        <Card title="Details">
          {[...x.emails, ...x.phones, x.website, [x.city, x.country].filter(Boolean).join(', ')]
            .filter(Boolean)
            .map((v) => (
              <Text key={v as string} style={{ paddingVertical: 2 }}>
                {v}
              </Text>
            ))}
          {(['birthday', 'anniversary'] as const).map((k) =>
            x[k] ? (
              <Text key={k} style={{ paddingVertical: 2 }}>
                {k === 'birthday' ? 'Birthday' : 'Anniversary'}{' '}
                {new Date(`${x[k]}T12:00:00`).toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'long',
                })}
              </Text>
            ) : null,
          )}
          {x.tags.length ? (
            <Text variant="meta" tone="muted" style={{ marginTop: 4 }}>
              Tags: {x.tags.join(', ')}
            </Text>
          ) : null}
          {x.notes ? (
            <Text tone="muted" style={{ marginTop: 4 }}>
              {x.notes}
            </Text>
          ) : null}
          {x.score.reasons.length ? (
            <Text variant="meta" tone="subtle" style={{ marginTop: space.sm }}>
              Score: {x.score.reasons.map((r) => `${r.label} +${r.points}`).join(', ')}
            </Text>
          ) : null}
        </Card>

        {x.kind === 'company' && x.people.length ? (
          <Card title={`People · ${x.people.length}`}>
            {x.people.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => router.push(`/business/contact/${p.id}`)}
                style={bs.rowItem}
                accessibilityRole="button"
              >
                <Ionicons name="person-outline" size={18} color={c.textSubtle} />
                <Text style={{ flex: 1 }}>{p.name}</Text>
                <Text variant="meta" tone="muted">
                  {p.title ?? ''}
                </Text>
              </Pressable>
            ))}
          </Card>
        ) : null}

        <Card title={`Deals · ${x.deals.length}`}>
          {x.deals.length ? (
            x.deals.map((deal) => (
              <Pressable
                key={deal.id}
                onPress={() => router.push(`/business/deal/${deal.id}`)}
                style={bs.rowItem}
                accessibilityRole="button"
              >
                <Ionicons
                  name={
                    deal.status === 'won'
                      ? 'trophy-outline'
                      : deal.status === 'lost'
                        ? 'close-circle-outline'
                        : 'albums-outline'
                  }
                  size={18}
                  color={deal.status === 'won' ? c.success : c.textSubtle}
                />
                <Text style={{ flex: 1 }} numberOfLines={1}>
                  {deal.title}
                </Text>
                <Text variant="label" tone="accent">
                  {dealMoney(deal.value, deal.currency)}
                </Text>
              </Pressable>
            ))
          ) : (
            <Text tone="muted">No deals yet.</Text>
          )}
        </Card>

        <Timeline contactId={x.id} items={x.activities} onChanged={d.reload} />

        <Button kind="danger" icon="trash-outline" title="Delete contact" onPress={remove} />
      </ScrollView>
    </Screen>
  );
}
