import { addDays, dayName, wallClock, type BookingSlots } from '@sampledge/contracts';
import { useState } from 'react';
import { View } from 'react-native';
import { useBusinessPath } from '../state/useBusiness';
import { space } from '../theme/themes';
import { Pill } from './BusinessBits';
import { SmallButton } from './NetworkBits';
import { Text } from './Text';

/** Free times of a service, a week at a time, in the time zone of the business (docs/bookings.md). */
export function BookingTimes({
  serviceId,
  people,
  staffId,
  ignoreId,
  timeZone,
  value,
  onPick,
}: {
  serviceId: string;
  people: number;
  staffId?: string;
  /** The booking that is moved: its own time counts as free. */
  ignoreId?: string;
  timeZone: string;
  value: string | null;
  onPick: (at: string | null) => void;
}) {
  const [today] = useState(() => wallClock(new Date(), timeZone).date);
  const [from, setFrom] = useState(today);
  const [day, setDay] = useState<string | null>(null);
  const q = new URLSearchParams({
    serviceId,
    from,
    days: '7',
    people: String(people),
    ...(staffId ? { staffId } : {}),
    ...(ignoreId ? { ignoreId } : {}),
  });
  const l = useBusinessPath<BookingSlots>(`/v1/business/bookings/slots?${q.toString()}`, [
    'bookings',
  ]);
  const days = l.data?.days.filter((d) => d.slots.length) ?? [];
  const shown = days.find((d) => d.date === day) ?? days[0];
  const go = (n: number) => {
    setFrom(addDays(from, n));
    setDay(null);
    onPick(null);
  };
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        {from > today ? <SmallButton title="Earlier" onPress={() => go(-7)} /> : null}
        <Text variant="label" style={{ flex: 1, textAlign: 'center' }}>
          {dayName(from, { day: 'numeric', month: 'short' })} to{' '}
          {dayName(addDays(from, 6), { day: 'numeric', month: 'short' })}
        </Text>
        <SmallButton title="Later" onPress={() => go(7)} />
      </View>
      {l.error && !l.data ? (
        <Text tone="danger">{l.error}</Text>
      ) : l.loading ? (
        <Text tone="muted">Looking for free times…</Text>
      ) : !shown ? (
        <Text tone="muted">Nothing is free in this week.</Text>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {days.map((d) => (
              <Pill
                key={d.date}
                label={dayName(d.date, { weekday: 'short', day: 'numeric' })}
                on={d === shown}
                onPress={() => {
                  setDay(d.date);
                  onPick(null);
                }}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {shown.slots.map((s) => (
              <Pill
                key={s.at}
                label={wallClock(s.at, timeZone).time}
                on={s.at === value}
                onPress={() => onPick(s.at)}
              />
            ))}
          </View>
        </>
      )}
      <Text variant="meta" tone="subtle">
        Times are in {timeZone.replace(/_/g, ' ')}.
      </Text>
    </View>
  );
}
