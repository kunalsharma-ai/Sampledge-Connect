import { Ionicons } from '@expo/vector-icons';
import {
  CALENDY_MAX_CITIES,
  dayThere,
  isSummerTime,
  timeZoneName,
  timeZoneOffset,
  timeZoneOption,
  zoneClock,
  zoneDifference,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNow } from '../../state/hooks';
import { calendarFormat, dayText, hoursShown, type Calendy } from '../../state/useCalendy';
import { weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Slider } from '../Slider';
import { Text } from '../Text';
import { TimeZoneSheet } from '../TimeZoneSheet';
import { AnalogFace, skyOf } from './Clock';

const WHITE = { color: '#fff' } as const;

/** The time in the cities a person follows, with a slider to look ahead. */
export function WorldClock({ calendy }: { calendy: Calendy }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { cities } = calendy.prefs;
  const [shift, setShift] = useState(0);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const now = new Date(useNow(1000) + shift * 60_000);
  const { zone } = calendarFormat;
  const hours = hoursShown();
  const home = zoneClock(now, zone, hours);
  const save = (next: typeof cities) => void calendy.actions.prefs({ cities: next });
  const move = (i: number, by: number) => {
    const next = [...cities];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x!);
    save(next);
  };
  const shiftText = shift
    ? `${shift > 0 ? '+' : '−'}${Math.floor(Math.abs(shift) / 60)} h ${Math.abs(shift) % 60 ? '30 min' : ''}`
    : 'Now';
  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, paddingBottom: 120, gap: space.md }}
      testID="world-clock"
    >
      <LinearGradient
        colors={skyOf(home.part, calendy.prefs.look.theme)}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.card, { gap: space.md }]}
      >
        <View style={styles.row}>
          <AnalogFace clock={home} size={104} numerals />
          <View style={{ flex: 1 }}>
            <Text variant="label" style={WHITE}>
              {timeZoneName(zone)}, your time
            </Text>
            <Text style={styles.big} maxFontSizeMultiplier={1}>
              {home.hour}:{home.minute}
              <Text style={[styles.sec, { fontSize: 22 }]}>:{home.second}</Text>
            </Text>
            <Text variant="label" style={WHITE}>
              {home.period ? `${home.period} · ` : ''}
              {dayText(home.date, { weekday: 'long', day: 'numeric', month: 'long' })}
            </Text>
          </View>
        </View>
        <View style={{ borderRadius: radius.md, backgroundColor: c.surface, padding: space.sm }}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <Text variant="label">What time will it be?</Text>
            <Pressable onPress={() => setShift(0)} accessibilityRole="button" disabled={!shift}>
              <Text variant="label" tone={shift ? 'accent' : 'muted'}>
                {shift ? `${shiftText} · Back to now` : shiftText}
              </Text>
            </Pressable>
          </View>
          <Slider
            value={shift}
            min={-720}
            max={720}
            step={30}
            centered
            onChange={setShift}
            label="Look ahead"
            valueText={shiftText}
          />
        </View>
      </LinearGradient>
      <View style={styles.row}>
        <Text variant="heading" style={{ flex: 1 }}>
          Your cities
        </Text>
        {cities.length ? (
          <Button
            title={editing ? 'Done' : 'Edit'}
            kind="quiet"
            onPress={() => setEditing(!editing)}
          />
        ) : null}
        <Button
          title="Add"
          icon="add"
          accessibilityLabel="Add a city"
          disabled={cities.length >= CALENDY_MAX_CITIES}
          onPress={() => setAdding(true)}
        />
      </View>
      {cities.length ? null : <Text tone="muted">Add a city to see its time next to yours.</Text>}
      {cities.map((x, i) => {
        const t = zoneClock(now, x.zone, hours);
        const day = dayThere(now, x.zone, zone);
        return (
          <LinearGradient
            key={`${x.zone}${i}`}
            colors={skyOf(t.part)}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.card, styles.row]}
            testID="world-city"
          >
            <View style={{ flex: 1 }}>
              <Text variant="heading" style={WHITE} numberOfLines={1}>
                {x.name}
              </Text>
              <Text variant="meta" style={WHITE}>
                {zoneDifference(now, x.zone, zone)}
                {day ? `, ${day}` : ''}
                {isSummerTime(now, x.zone) ? ' · Summer time' : ''}
              </Text>
              <Text
                style={[styles.big, { fontSize: 30, lineHeight: 38 }]}
                maxFontSizeMultiplier={1}
              >
                {t.hour}:{t.minute}
                <Text style={[styles.sec, { fontSize: 20 }]}>:{t.second}</Text>
                {t.period ? <Text style={[WHITE, { fontSize: 15 }]}> {t.period}</Text> : null}
              </Text>
              <Text variant="meta" style={WHITE}>
                {dayText(t.date, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
                {timeZoneOffset(x.zone, now)}
              </Text>
            </View>
            {editing ? (
              <View style={{ gap: 6 }}>
                {(
                  [
                    ['chevron-up', `Move ${x.name} up`, i > 0, () => move(i, -1)],
                    [
                      'chevron-down',
                      `Move ${x.name} down`,
                      i < cities.length - 1,
                      () => move(i, 1),
                    ],
                    ['close', `Remove ${x.name}`, true, () => save(cities.filter((y) => y !== x))],
                  ] as const
                ).map(([icon, label, can, go]) => (
                  <Pressable
                    key={icon}
                    onPress={go}
                    disabled={!can}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    style={[styles.edit, { opacity: can ? 1 : 0.35 }]}
                  >
                    <Ionicons name={icon} size={17} color="#fff" />
                  </Pressable>
                ))}
              </View>
            ) : (
              <AnalogFace clock={t} size={74} />
            )}
          </LinearGradient>
        );
      })}
      <TimeZoneSheet
        visible={adding}
        value={zone}
        onClose={() => setAdding(false)}
        onPick={(z) => {
          save([...cities, { zone: z, name: timeZoneOption(z).city }]);
          setAdding(false);
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, padding: space.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  big: {
    color: '#fff',
    fontWeight: weights.bold,
    fontSize: 38,
    lineHeight: 46,
    fontVariant: ['tabular-nums'],
  },
  sec: { color: '#FDE68A', fontWeight: weights.bold },
  edit: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
});
