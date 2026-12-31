import {
  TeamBookingSchema,
  bookingPrice,
  howLong,
  shopMoney,
  uuidv7,
  visitWhen,
  type BookingsHome,
  type Visit,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { BookingTimes } from '../../../components/BookingTimes';
import { Button } from '../../../components/Button';
import {
  Card,
  FieldInput,
  Pill,
  PillRow,
  businessStyles as bs,
} from '../../../components/BusinessBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useBusinessAct, useBusinessPath } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';

const B = '/v1/business/bookings';

/** A booking written down on the phone (docs/bookings.md): from a call or at the counter. */
export default function NewBookingScreen() {
  const act = useBusinessAct();
  const l = useBusinessPath<BookingsHome>(`${B}/home`, ['bookings']);
  const home = l.data;
  const [serviceId, setServiceId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [people, setPeople] = useState('1');
  const [at, setAt] = useState<string | null>(null);
  const [who, setWho] = useState({ name: '', phone: '', email: '', address: '' });
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const s = home?.services.find((x) => x.id === serviceId) ?? home?.services[0];
  const count = Math.min(s?.seats ?? 1, Math.max(1, Math.floor(Number(people)) || 1));
  const staff = home?.staff.filter((x) => s?.staffIds.includes(x.userId)) ?? [];
  // One key for this choice: pressing twice is one booking.
  const key = useRef('');
  useEffect(() => {
    key.current = uuidv7();
  }, [at, s?.id, count, staffId]);
  const save = async () => {
    if (!s) return;
    if (!at) return setError('Choose a time.');
    const ok = TeamBookingSchema.safeParse({
      key: key.current,
      serviceId: s.id,
      startsAt: at,
      people: count,
      staffId: staffId || null,
      customer: who,
      note,
    });
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setBusy(true);
    setError(null);
    try {
      const b = await act<Visit>('POST', B, ok.data);
      router.replace({ pathname: '/business/booking/[id]', params: { id: b.id } });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const price = s ? bookingPrice(s.price, count) : null;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'New booking' }} />
      <ScrollView contentContainerStyle={bs.body} keyboardShouldPersistTaps="handled">
        {l.error ? <Text tone="danger">{l.error}</Text> : null}
        {!home || !s ? (
          <Text tone="muted">{l.loading ? 'One moment…' : 'There is no service to book yet.'}</Text>
        ) : (
          <>
            <Card title="What">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {home.services.map((x) => (
                  <Pill
                    key={x.id}
                    label={x.name}
                    on={x.id === s.id}
                    onPress={() => {
                      setServiceId(x.id);
                      setStaffId('');
                      setPeople('1');
                      setAt(null);
                    }}
                  />
                ))}
              </View>
              <Text variant="meta" tone="muted" style={{ marginTop: space.sm }}>
                {howLong(s.minutes)}
                {price ? ` · ${shopMoney(price, home.settings.currency)}` : ''}
              </Text>
              {s.seats > 1 ? (
                <FieldInput
                  label={`People (at most ${s.seats})`}
                  value={people}
                  onChangeText={(v) => {
                    setPeople(v.replace(/\D/g, ''));
                    setAt(null);
                  }}
                  keyboardType="number-pad"
                />
              ) : null}
              {staff.length > 1 ? (
                <PillRow label="With whom">
                  {[{ userId: '', name: 'Whoever is free' }, ...staff].map((x) => (
                    <Pill
                      key={x.userId}
                      label={x.name}
                      on={x.userId === staffId}
                      onPress={() => {
                        setStaffId(x.userId);
                        setAt(null);
                      }}
                    />
                  ))}
                </PillRow>
              ) : null}
            </Card>
            <Card title="When">
              <BookingTimes
                key={s.id}
                serviceId={s.id}
                people={count}
                staffId={staffId}
                timeZone={home.settings.timeZone}
                value={at}
                onPick={setAt}
              />
            </Card>
            <Card title="Who">
              <View style={{ gap: space.md }}>
                <FieldInput
                  label="Name"
                  value={who.name}
                  onChangeText={(name) => setWho({ ...who, name })}
                  maxLength={120}
                />
                <FieldInput
                  label="Phone"
                  value={who.phone}
                  onChangeText={(phone) => setWho({ ...who, phone })}
                  keyboardType="phone-pad"
                  maxLength={32}
                />
                <FieldInput
                  label="Email (then they are told and reminded)"
                  value={who.email}
                  onChangeText={(email) => setWho({ ...who, email: email.trim() })}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
                {s.place === 'customer' ? (
                  <FieldInput
                    label="Address"
                    value={who.address}
                    onChangeText={(address) => setWho({ ...who, address })}
                    maxLength={500}
                    multiline
                  />
                ) : null}
                <FieldInput
                  label="Note (the customer sees it)"
                  value={note}
                  onChangeText={setNote}
                  maxLength={1000}
                />
              </View>
            </Card>
            {error ? <Text tone="danger">{error}</Text> : null}
            <Button
              title={
                busy
                  ? 'One moment…'
                  : at
                    ? `Book ${visitWhen(at, home.settings.timeZone).split(' (')[0]}`
                    : 'Choose a time'
              }
              disabled={busy || !at}
              onPress={() => void save()}
            />
            <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
              A time outside your opening times is booked on a computer.
            </Text>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
