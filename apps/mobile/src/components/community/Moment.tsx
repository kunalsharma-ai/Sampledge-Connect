import { addDaysYmd, calendyDate, calendyInstant } from '@sampledge/contracts';
import { Switch, View } from 'react-native';
import { calendarFormat, todayYmd, useCalendy } from '../../state/useCalendy';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { DatePick, TimePick } from '../Calendy';
import { Text } from '../Text';
/** A day and a time, in the calendar's time zone. */
export function MomentPick({
  day,
  value,
  onChange,
}: {
  day: string;
  value: string;
  onChange: (iso: string) => void;
}) {
  const { prefs } = useCalendy();
  const zone = calendarFormat.zone;
  const at = new Date(value);
  const date = calendyDate(at, zone);
  const time = at.toLocaleTimeString('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
  });
  const set = (d: string, t: string) => onChange(calendyInstant(d, t, zone).toISOString());
  return (
    <>
      <DatePick
        label={day}
        value={date}
        min={todayYmd(new Date())}
        onChange={(d) => set(d, time)}
        prefs={prefs}
      />
      <TimePick label="Time" value={time} onChange={(t) => set(date, t)} />
    </>
  );
}

/** A switch that opens a day and a time, in the calendar's own time zone. */
export function Moment({
  label,
  day,
  value,
  days,
  onChange,
}: {
  label: string;
  day: string;
  value: string | null;
  /** How far ahead it starts. */
  days: number;
  onChange: (iso: string | null) => void;
}) {
  const zone = calendarFormat.zone;
  const today = todayYmd(new Date());
  const start = () => calendyInstant(addDaysYmd(today, days), '09:00', zone).toISOString();
  return (
    <View style={{ gap: space.sm }}>
      <Row label={label} value={!!value} onChange={(on) => onChange(on ? start() : null)} />
      {value ? <MomentPick day={day} value={value} onChange={onChange} /> : null}
    </View>
  );
}

export function Row({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Text style={{ flex: 1 }}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: c.accent }}
        accessibilityLabel={label}
      />
    </View>
  );
}
