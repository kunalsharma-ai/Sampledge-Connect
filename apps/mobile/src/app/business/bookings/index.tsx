import {
  BOOKING_STEP_LABELS,
  VISIT_FILTERS,
  VISIT_FILTER_LABELS,
  dayName,
  wallClock,
  type BookingsHome,
  type VisitFilter,
  type VisitList,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Share, View } from 'react-native';
import { EmptyIcon } from '../../../components/AnimatedLogo';
import { Button } from '../../../components/Button';
import {
  Card,
  FieldInput,
  Pill,
  PillRow,
  businessStyles as bs,
} from '../../../components/BusinessBits';
import { SmallButton } from '../../../components/NetworkBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useBusinessPath } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';

const B = '/v1/business/bookings';

/** Business → Bookings on the phone (docs/bookings.md): who comes when. */
export default function BookingsScreen() {
  const [filter, setFilter] = useState<VisitFilter>('coming');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const path = useMemo(() => {
    const s = new URLSearchParams({ filter });
    if (query.trim()) s.set('q', query.trim());
    return `${B}?${s.toString()}`;
  }, [filter, query]);
  const list = useBusinessPath<VisitList>(path, ['bookings']);
  const home = useBusinessPath<BookingsHome>(`${B}/home`, ['bookings']).data;
  const tz = list.data?.timeZone ?? 'UTC';
  const today = wallClock(new Date(), tz).date;
  let last = '';
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Bookings' }} />
      <PillRow label="Which bookings">
        {VISIT_FILTERS.map((f) => (
          <Pill
            key={f}
            label={VISIT_FILTER_LABELS[f]}
            count={list.data?.counts[f]}
            on={f === filter}
            onPress={() => setFilter(f)}
          />
        ))}
      </PillRow>
      <ScrollView
        contentContainerStyle={[bs.body, { paddingTop: 0 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={list.reload} />}
      >
        {home && filter === 'coming' && !query ? (
          <Card>
            <Text variant="label">
              {home.settings.open ? 'Your booking page is open' : 'Your booking page is closed'}
            </Text>
            <Text variant="meta" tone="muted">
              {home.settings.open
                ? home.url
                : 'Only your team can book. A manager opens the page on a computer.'}
            </Text>
            <View style={{ gap: space.sm, marginTop: space.sm }}>
              {home.services.length ? (
                <Button title="New booking" onPress={() => router.push('/business/booking/new')} />
              ) : null}
              {home.settings.open ? (
                <View style={{ alignItems: 'flex-start' }}>
                  <SmallButton
                    title="Share the page"
                    onPress={() => void Share.share({ message: home.url }).catch(() => undefined)}
                  />
                </View>
              ) : null}
            </View>
          </Card>
        ) : null}
        <FieldInput
          label="Search"
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => setQuery(q)}
          onBlur={() => setQuery(q)}
          returnKeyType="search"
          placeholder="Number, name, phone or service"
        />
        {list.error && !list.data ? (
          <Text tone="danger">{list.error}</Text>
        ) : list.loading ? (
          <Text tone="muted">Loading bookings…</Text>
        ) : !list.data?.bookings.length ? (
          <View style={bs.empty}>
            <EmptyIcon icon="calendar-outline" size={32} />
            <Text tone="muted" style={{ textAlign: 'center' }}>
              {query || list.data?.counts.all
                ? 'No booking fits this list.'
                : 'No bookings yet. Services and opening times are set on a computer: Business → Bookings.'}
            </Text>
          </View>
        ) : (
          list.data.bookings.map((b) => {
            const at = wallClock(b.startsAt, tz);
            const head = at.date !== last;
            last = at.date;
            return (
              <View key={b.id} style={{ gap: space.sm }}>
                {head ? (
                  <Text variant="overline" tone="subtle">
                    {at.date === today
                      ? 'Today'
                      : dayName(at.date, {
                          weekday: 'long',
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        })}
                  </Text>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Booking ${b.number}, ${b.customerName}, ${at.time}, ${BOOKING_STEP_LABELS[b.status]}`}
                  onPress={() =>
                    router.push({ pathname: '/business/booking/[id]', params: { id: b.id } })
                  }
                >
                  <Card>
                    <View style={{ flexDirection: 'row', gap: space.sm }}>
                      <Text variant="label">{at.time}</Text>
                      <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                        {b.customerName}
                        {b.people > 1 ? ` (${b.people})` : ''}
                      </Text>
                      <Text
                        variant="meta"
                        tone={
                          b.status === 'cancelled' || b.status === 'no_show' ? 'danger' : 'accent'
                        }
                      >
                        {BOOKING_STEP_LABELS[b.status]}
                      </Text>
                    </View>
                    <Text variant="meta" tone="muted" numberOfLines={1}>
                      {b.serviceName}
                      {b.staffName ? ` with ${b.staffName}` : ''}
                    </Text>
                  </Card>
                </Pressable>
              </View>
            );
          })
        )}
        {list.data?.next ? (
          <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
            The first {list.data.bookings.length} are shown. Search finds the others.
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
