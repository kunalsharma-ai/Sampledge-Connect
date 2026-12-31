import type { FormAnswerList, IntegrationsHome } from '@sampledge/contracts';
import { Stack, router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, Share, View } from 'react-native';
import {
  Card,
  Pill,
  PillRow,
  businessStyles as bs,
  shortWhen,
} from '../../components/BusinessBits';
import { SmallButton } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useBusinessAct, useBusinessMe, useBusinessPath } from '../../state/useBusiness';
import { space } from '../../theme/themes';

const I = '/v1/business/integrations';
type Tab = 'enquiries' | 'links' | 'events';
const fail = (e: Error) => Alert.alert('That didn’t work', e.message);
const row = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm } as const; // prettier-ignore

/**
 * Business → Integrations on the phone (docs/business-integrations.md): answer enquiries and share
 * links. Forms, keys and addresses are set up on the web.
 */
export default function IntegrationsScreen() {
  const { answer } = useLocalSearchParams<{ answer?: string }>();
  const [tab, setTab] = useState<Tab>(answer === 'events' ? 'events' : 'enquiries');
  const [open, setOpen] = useState(!answer);
  const home = useBusinessPath<IntegrationsHome>(`${I}/home`, ['integrations']);
  const list = useBusinessPath<FormAnswerList>(`${I}/enquiries${open ? '?open=1' : ''}`, [
    'integrations',
  ]);
  const act = useBusinessAct();
  const crm = !!useBusinessMe().modules.includes('crm');
  const h = home.data;
  const l = list.data;
  const reload = () => {
    home.reload();
    list.reload();
  };
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Integrations' }} />
      <ScrollView
        contentContainerStyle={bs.body}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} />}
      >
        <PillRow label="Integrations">
          <Pill
            label="Enquiries"
            on={tab === 'enquiries'}
            count={h?.open || undefined}
            onPress={() => setTab('enquiries')}
          />
          <Pill label="Links" on={tab === 'links'} onPress={() => setTab('links')} />
          {h?.canManage ? (
            <Pill label="Events" on={tab === 'events'} onPress={() => setTab('events')} />
          ) : null}
        </PillRow>
        {tab === 'enquiries' ? (
          <>
            <PillRow label="Which enquiries">
              <Pill label="To answer" on={open} onPress={() => setOpen(true)} />
              <Pill label="All" on={!open} onPress={() => setOpen(false)} />
            </PillRow>
            {!l ? (
              <Text tone={list.error ? 'danger' : 'muted'}>{list.error ?? 'Loading…'}</Text>
            ) : l.answers.length ? (
              l.answers.map((a) => (
                <Card key={a.id} title={a.name}>
                  <Text variant="meta" tone={a.id === answer ? 'accent' : 'subtle'}>
                    {a.formName}, {shortWhen(a.at)}
                    {a.offers ? ', wants offers' : ''}
                  </Text>
                  {a.answers.map((x, i) => (
                    <View key={i} style={{ marginTop: space.sm }}>
                      <Text variant="meta" tone="subtle">
                        {x.label}
                      </Text>
                      <Text>{x.value}</Text>
                    </View>
                  ))}
                  {a.guess ? (
                    <Text variant="meta" tone="subtle" style={{ marginTop: space.sm }}>
                      You know this email or phone already. Nobody checked that it is really them.
                    </Text>
                  ) : null}
                  <View style={{ ...row, marginTop: space.sm }}>
                    <SmallButton
                      kind={a.done ? undefined : 'primary'}
                      title={a.done ? 'Open again' : 'Mark as answered'}
                      onPress={() =>
                        void act('POST', `${I}/enquiries/${a.id}/done`, { done: !a.done }).then(
                          reload,
                          fail,
                        )
                      }
                    />
                    {a.phone ? (
                      <SmallButton
                        title="Call"
                        onPress={() =>
                          void Linking.openURL(`tel:${a.phone.replace(/[^+\d]/g, '')}`).catch(fail)
                        }
                      />
                    ) : null}
                    {a.email ? (
                      <SmallButton
                        title="Email"
                        onPress={() => void Linking.openURL(`mailto:${a.email}`).catch(fail)}
                      />
                    ) : null}
                    {crm && a.contactId ? (
                      <SmallButton
                        title="Open in the CRM"
                        onPress={() => router.push(`/business/contact/${a.contactId}` as Href)}
                      />
                    ) : null}
                  </View>
                  {a.done ? (
                    <Text variant="meta" tone="subtle" style={{ marginTop: space.xs }}>
                      Answered by {a.done.byName}, {shortWhen(a.done.at)}
                    </Text>
                  ) : null}
                </Card>
              ))
            ) : (
              <Text tone="muted">
                {open
                  ? 'Nothing to answer.'
                  : 'What people send with your forms appears here. Forms are made on the web.'}
              </Text>
            )}
          </>
        ) : !h ? (
          <Text tone={home.error ? 'danger' : 'muted'}>{home.error ?? 'Loading…'}</Text>
        ) : tab === 'links' ? (
          <Card title="Share what is open now">
            {(h.page.on
              ? [{ label: 'One page with all of them', url: h.page.url }, ...h.links]
              : h.links
            ).map((x) => (
              <View key={x.url} style={{ ...row, flexWrap: 'nowrap', paddingVertical: space.xs }}>
                <View style={{ flex: 1 }}>
                  <Text variant="label">{x.label}</Text>
                  <Text variant="meta" tone="subtle" numberOfLines={1}>
                    {x.url.replace(/^https?:\/\//, '')}
                  </Text>
                </View>
                <SmallButton
                  title="Share"
                  onPress={() => void Share.share({ message: x.url }).catch(fail)}
                />
              </View>
            ))}
            {!h.links.length ? (
              <Text tone="muted">
                Nothing yet. Your shop, bookings, chat, points and forms appear here once they are
                on.
              </Text>
            ) : null}
          </Card>
        ) : (
          <Card title="Events to your other systems">
            {h.hooks.map((x) => (
              <View key={x.id} style={{ paddingVertical: space.xs }}>
                <Text variant="label">{x.name}</Text>
                <Text variant="meta" tone={x.problem || x.stopped ? 'danger' : 'subtle'}>
                  {x.stopped
                    ? 'Switched off, nothing arrived for days'
                    : !x.on
                      ? 'Off'
                      : x.problem
                        ? `Last try: ${x.problem}`
                        : x.lastOkAt
                          ? `Arrived last ${shortWhen(x.lastOkAt)}`
                          : 'On, nothing sent yet'}
                </Text>
              </View>
            ))}
            <Text tone="muted" variant="meta" style={{ marginTop: space.sm }}>
              Addresses and API keys are set up on the web.
            </Text>
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}
