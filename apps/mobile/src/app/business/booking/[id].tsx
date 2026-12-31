import {
  BOOKING_STEP_LABELS,
  SERVICE_PLACE_LABELS,
  howLong,
  shopMoney,
  visitWhen,
  type BookingStep,
  type Visit,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, RefreshControl, ScrollView, Share, View } from 'react-native';
import { BookingTimes } from '../../../components/BookingTimes';
import { Button } from '../../../components/Button';
import {
  Card,
  FieldInput,
  businessStyles as bs,
  shortWhen,
} from '../../../components/BusinessBits';
import { SmallButton } from '../../../components/NetworkBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useBusinessAct, useBusinessMe, useBusinessPath } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';

const STEP: Record<BookingStep, string> = {
  pending: 'To confirm',
  confirmed: 'Confirm',
  completed: 'Mark as done',
  no_show: 'Did not come',
  cancelled: 'Cancel the booking',
};
type Doing = 'confirmed' | 'cancelled' | 'move' | 'note' | null;

/** One booking on the phone (docs/bookings.md): next step, another time, the customer. */
export default function BookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/v1/business/bookings/${id}`;
  const act = useBusinessAct();
  const modules = useBusinessMe().modules;
  const l = useBusinessPath<Visit>(path, ['bookings', 'orders']);
  const b = l.data;
  const [doing, setDoing] = useState<Doing>(null);
  const [text, setText] = useState('');
  const [at, setAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = (d: Doing) => {
    setDoing(d);
    setText(d === 'note' ? (b?.teamNote ?? '') : '');
    setAt(null);
    setError(null);
  };
  const send = async (method: 'POST' | 'PATCH', to: string, body: unknown) => {
    setBusy(true);
    setError(null);
    try {
      await act(method, to, body);
      setDoing(null);
      l.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const go = () => {
    if (doing === 'move') {
      if (!at) return setError('Choose a time.');
      return void send('POST', `${path}/move`, { startsAt: at, message: text });
    }
    if (doing === 'note') return void send('PATCH', path, { teamNote: text });
    void send('PATCH', path, { status: doing, message: text });
  };
  const open = (url: string) => void Linking.openURL(url).catch(() => undefined);
  const alive = b?.status === 'pending' || b?.status === 'confirmed';
  const ahead = !!b && new Date(b.startsAt).getTime() > Date.now();
  const steps = b?.next.filter((s) => s !== 'cancelled') ?? [];
  const press = (s: BookingStep) =>
    s === 'confirmed' ? start('confirmed') : void send('PATCH', path, { status: s });
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: b ? `Booking ${b.number}` : 'Booking' }} />
      <ScrollView
        contentContainerStyle={bs.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={l.reload} />}
      >
        {l.error ? <Text tone="danger">{l.error}</Text> : null}
        {!b ? null : (
          <>
            <Card>
              <Text variant="meta" tone={b.status === 'cancelled' ? 'danger' : 'accent'}>
                {BOOKING_STEP_LABELS[b.status]}
              </Text>
              <Text variant="heading">{visitWhen(b.startsAt, b.timeZone)}</Text>
              <Text>{b.serviceName}</Text>
              <Text variant="meta" tone="muted">
                {[
                  howLong(b.minutes),
                  b.people > 1 ? `${b.people} people` : '',
                  b.staffName ? `with ${b.staffName}` : '',
                  b.price ? shopMoney(b.price, b.currency) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {!doing ? (
                <View style={{ gap: space.sm, marginTop: space.md }}>
                  {steps[0] ? (
                    <Button
                      title={STEP[steps[0]]}
                      disabled={busy}
                      onPress={() => press(steps[0]!)}
                    />
                  ) : null}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                    {steps.slice(1).map((s) => (
                      <SmallButton key={s} title={STEP[s]} onPress={() => press(s)} />
                    ))}
                    {alive && ahead ? (
                      <SmallButton title="Move" onPress={() => start('move')} />
                    ) : null}
                    {b.canOrder ? (
                      <SmallButton
                        title="Make an order"
                        onPress={() => busy || void send('POST', `${path}/order`, {})}
                      />
                    ) : null}
                    {b.orderId && modules.includes('orders') ? (
                      <SmallButton
                        title="Open the order"
                        onPress={() =>
                          router.push({
                            pathname: '/business/order/[id]',
                            params: { id: b.orderId! },
                          })
                        }
                      />
                    ) : null}
                    {b.next.includes('cancelled') ? (
                      <SmallButton title={STEP.cancelled} onPress={() => start('cancelled')} />
                    ) : null}
                  </View>
                  {error ? <Text tone="danger">{error}</Text> : null}
                </View>
              ) : (
                <View style={{ gap: space.md, marginTop: space.md }}>
                  <Text variant="label">
                    {doing === 'move'
                      ? 'Choose another time'
                      : doing === 'note'
                        ? 'Note for your team'
                        : STEP[doing]}
                  </Text>
                  {doing === 'cancelled' ? (
                    <Text variant="meta" tone="muted">
                      This can’t be undone. The time is free again.
                    </Text>
                  ) : null}
                  {doing === 'move' ? (
                    <BookingTimes
                      serviceId={b.serviceId}
                      people={b.people}
                      ignoreId={b.id}
                      timeZone={b.timeZone}
                      value={at}
                      onPick={setAt}
                    />
                  ) : null}
                  <FieldInput
                    label={
                      doing === 'note'
                        ? 'The customer never sees it'
                        : 'Message to the customer (optional)'
                    }
                    value={text}
                    onChangeText={setText}
                    maxLength={doing === 'note' ? 2000 : 600}
                    multiline
                  />
                  {doing !== 'note' && !b.signedIn && !b.customer.email ? (
                    <Text variant="meta" tone="muted">
                      They left no email, so tell them yourself.
                    </Text>
                  ) : null}
                  {error ? <Text tone="danger">{error}</Text> : null}
                  <Button
                    title={
                      busy
                        ? 'One moment…'
                        : doing === 'move'
                          ? 'Move it'
                          : doing === 'note'
                            ? 'Save'
                            : STEP[doing]
                    }
                    disabled={busy || (doing === 'move' && !at)}
                    onPress={go}
                  />
                  <SmallButton title="Not now" onPress={() => setDoing(null)} />
                </View>
              )}
            </Card>

            <Card title="Customer">
              <Text variant="label">{b.customer.name}</Text>
              {b.customer.address ? <Text tone="muted">{b.customer.address}</Text> : null}
              {b.note ? <Text tone="muted">“{b.note}”</Text> : null}
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: space.sm,
                  marginTop: space.sm,
                }}
              >
                {b.customer.phone ? (
                  <SmallButton title="Call" onPress={() => open(`tel:${b.customer.phone}`)} />
                ) : null}
                {b.customer.email ? (
                  <SmallButton title="Email" onPress={() => open(`mailto:${b.customer.email}`)} />
                ) : null}
                <SmallButton
                  title="Send their link"
                  onPress={() => void Share.share({ message: b.link }).catch(() => undefined)}
                />
                {modules.includes('crm') && b.contactId ? (
                  <SmallButton
                    title="Open in CRM"
                    onPress={() =>
                      router.push({
                        pathname: '/business/contact/[id]',
                        params: { id: b.contactId! },
                      })
                    }
                  />
                ) : null}
              </View>
              {b.contactGuess ? (
                <Text variant="meta" tone="subtle" style={{ marginTop: space.sm }}>
                  Matched by the email or phone they typed, so it may be somebody else.
                </Text>
              ) : null}
            </Card>

            <Card title="Where">
              <Text>{SERVICE_PLACE_LABELS[b.place]}</Text>
              {b.placeText ? <Text tone="muted">{b.placeText}</Text> : null}
              {/^https:\/\/\S+$/.test(b.placeText) ? (
                <View style={{ alignItems: 'flex-start', marginTop: space.sm }}>
                  <SmallButton title="Open the link" onPress={() => open(b.placeText)} />
                </View>
              ) : b.place === 'online' && alive && !b.placeText ? (
                <Text variant="meta" tone="muted">
                  No link yet. Add it on a computer before the booking starts.
                </Text>
              ) : null}
            </Card>

            <Card title="Note for your team">
              <Text tone={b.teamNote ? undefined : 'muted'}>{b.teamNote || 'Nothing yet.'}</Text>
              {!doing ? (
                <View style={{ alignItems: 'flex-start', marginTop: space.sm }}>
                  <SmallButton
                    title={b.teamNote ? 'Change' : 'Add'}
                    onPress={() => start('note')}
                  />
                </View>
              ) : null}
            </Card>
            <Card title="History">
              {[...b.history].reverse().map((h, i) => (
                <View key={i} style={{ paddingVertical: 4 }}>
                  <Text>{h.text}</Text>
                  <Text variant="meta" tone="subtle">
                    {shortWhen(h.at)}
                    {h.byName ? ` · ${h.byName}` : ''}
                  </Text>
                </View>
              ))}
            </Card>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
