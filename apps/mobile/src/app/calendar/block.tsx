import { Ionicons } from '@expo/vector-icons';
import type { CalendarBlock, CalendarFeed } from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { feedPath } from '../../lib/calendar';
import { addDays, dayKey, dayLabel, startOfDay, timeRange } from '../../lib/time';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const fmt = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * Block time: mark yourself busy (lunch, travel, focus). Booking links and "find a time" skip it.
 * Blocks made in SampForce show here too and are changed there.
 */
function BlockTime() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const today = startOfDay(new Date());
  const days = useMemo(() => Array.from({ length: 21 }, (_, i) => addDays(today, i)), [today]);
  const [day, setDay] = useState(today);
  const [start, setStart] = useState(13 * 60);
  const [end, setEnd] = useState(14 * 60);
  const [allDay, setAllDay] = useState(false);
  const [title, setTitle] = useState('Busy');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<CalendarBlock[]>([]);

  const path = feedPath(today, addDays(today, 60));
  const load = () =>
    engine
      .scheduleLoad<CalendarFeed>(path)
      .then((f) => setBlocks(f?.blocks ?? []))
      .catch(() => undefined);
  useEffect(() => {
    void engine.scheduleCached<CalendarFeed>(path).then((f) => f && setBlocks(f.blocks));
    void load();
    return engine.events.on('calendar', () => void load());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, path]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const s = new Date(day);
      const e = new Date(day);
      if (allDay) e.setDate(e.getDate() + 1);
      else {
        s.setMinutes(start);
        e.setMinutes(end);
      }
      await engine.scheduleAct('POST', '/v1/schedule/blocks', {
        startsAt: s.toISOString(),
        endsAt: e.toISOString(),
        allDay,
        title: title.trim() || 'Busy',
      });
      router.back();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const remove = (id: string) =>
    void engine
      .scheduleAct('DELETE', `/v1/schedule/blocks/${id}`)
      .then(load)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));

  const stepper = (label: string, v: number, set: (n: number) => void) => (
    <View style={[styles.stepper, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}>
      <Text variant="meta" tone="muted">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Pressable onPress={() => set(Math.max(0, v - 15))} accessibilityLabel={`${label} earlier`}>
          <Ionicons name="remove-circle-outline" size={26} color={c.accent} />
        </Pressable>
        <Text variant="title">{fmt(v)}</Text>
        <Pressable
          onPress={() => set(Math.min(24 * 60 - 15, v + 15))}
          accessibilityLabel={`${label} later`}
        >
          <Ionicons name="add-circle-outline" size={26} color={c.accent} />
        </Pressable>
      </View>
    </View>
  );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Block time' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.sm }}
        >
          {days.map((d) => {
            const on = dayKey(d) === dayKey(day);
            return (
              <Pressable
                key={dayKey(d)}
                onPress={() => setDay(d)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[
                  styles.day,
                  {
                    backgroundColor: on ? c.accent : c.surfaceRaised,
                    borderColor: on ? c.accent : c.border,
                  },
                ]}
              >
                <Text variant="meta" tone={on ? 'onAccent' : 'muted'}>
                  {d.toLocaleDateString([], { weekday: 'short' })}
                </Text>
                <Text variant="heading" tone={on ? 'onAccent' : 'default'}>
                  {d.getDate()}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={styles.line}>
          <Text variant="bodyStrong">All day</Text>
          <Switch value={allDay} onValueChange={setAllDay} accessibilityLabel="All day" />
        </View>
        {!allDay ? (
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {stepper('From', start, (n) => {
              setStart(n);
              if (end <= n) setEnd(n + 30);
            })}
            {stepper('Until', end, (n) => setEnd(Math.max(n, start + 15)))}
          </View>
        ) : null}
        <TextInput
          value={title}
          onChangeText={setTitle}
          maxLength={120}
          placeholder="What is it? (only you see this)"
          placeholderTextColor={c.textSubtle}
          accessibilityLabel="Title"
          style={[
            styles.input,
            { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
          ]}
        />
        {error ? <Text tone="danger">{error}</Text> : null}
        <Button
          title="Block this time"
          icon="remove-circle-outline"
          onPress={() => void save()}
          busy={busy}
        />

        <Text variant="overline" tone="subtle" style={{ marginTop: space.md }}>
          Blocked time
        </Text>
        {blocks.length === 0 ? (
          <Text tone="muted">Nothing blocked in the next 60 days.</Text>
        ) : (
          blocks.map((b) => (
            <View
              key={b.blockId}
              style={[
                styles.block,
                { borderColor: c.border, backgroundColor: alpha(c.textSubtle, 0.08) },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{b.title || 'Busy'}</Text>
                <Text variant="meta" tone="muted">
                  {dayLabel(new Date(b.startsAt))} ·{' '}
                  {b.allDay ? 'All day' : timeRange(b.startsAt, b.endsAt)}
                  {b.source === 'sampforce'
                    ? ' · from SampForce'
                    : b.source === 'business'
                      ? ' · a customer’s booking'
                      : b.userId
                        ? ''
                        : ' · company-wide'}
                </Text>
              </View>
              {b.source === 'manual' && b.userId ? (
                <Pressable
                  onPress={() => remove(b.blockId)}
                  accessibilityLabel={`Remove ${b.title}`}
                  hitSlop={8}
                >
                  <Ionicons name="trash-outline" size={20} color={c.danger} />
                </Pressable>
              ) : null}
            </View>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  day: {
    width: 52,
    alignItems: 'center',
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepper: {
    flex: 1,
    alignItems: 'center',
    gap: space.xs,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    fontSize: 15,
  },
  block: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});

export default withSection('meetings', BlockTime);
