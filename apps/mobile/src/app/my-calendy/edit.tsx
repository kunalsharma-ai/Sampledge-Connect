import {
  CALENDY_COLORS,
  CALENDY_FREQUENCIES,
  CALENDY_MAX_GUESTS,
  CALENDY_MAX_REMINDERS,
  CALENDY_REMINDER_PRESETS,
  CALENDY_TYPES,
  CreateCalendyEventSchema,
  addDaysYmd,
  calendyDate,
  calendyReminderLabel,
  calendyType,
  daysBetweenYmd,
  describeCalendyRepeat,
  featureUsable,
  uuidv7,
  type CalendyEvent,
  type CalendyRepeat,
  type CalendyType,
  type CreateCalendyEvent,
} from '@sampledge/contracts';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../components/Button';
import { DatePick, Pills, Stepper, SwitchRow, TimePick } from '../../components/Calendy';
import { PeoplePicker } from '../../components/PeoplePicker';
import { useMyEntitlements } from '../../components/PlanBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useDirectory } from '../../state/hooks';
import { DEVICE_ZONE, useCalendy, type Calendy } from '../../state/useCalendy';
import { useInNetwork } from '../../state/useNetwork';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 480];
const durationLabel = (m: number) => (m < 60 ? `${m} min` : `${m / 60} h`);
const UNITS = [
  { id: 1, label: 'minutes', name: 'minute' },
  { id: 60, label: 'hours', name: 'hour' },
  { id: 1440, label: 'days', name: 'day' },
  { id: 10_080, label: 'weeks', name: 'week' },
];
const FREQ_LABEL = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };
const FREQ_UNIT = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };
const WEEK = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [0, 'Sun'],
] as const;

interface Params extends Record<string, string | undefined> {
  date?: string;
  time?: string;
  type?: string;
  /** Edit this event… */
  event?: string;
  /** …or only this day of it (the day is taken out and saved as its own event). */
  only?: string;
}

function EditCalendy() {
  const params = useLocalSearchParams() as Params;
  const calendy = useCalendy();
  const event = params.event ? calendy.events.find((e) => e.eventId === params.event) : undefined;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: event ? (params.only ? 'Change this day' : 'Edit event') : 'New event',
        }}
      />
      {calendy.loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} />
      ) : params.event && !event ? (
        <Text tone="muted" style={{ padding: space.xl, textAlign: 'center' }}>
          That event was cancelled or removed.
        </Text>
      ) : (
        <Form params={params} e={event} calendy={calendy} />
      )}
    </Screen>
  );
}

function Form({ params, e, calendy }: { params: Params; e?: CalendyEvent; calendy: Calendy }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { e: plan } = useMyEntitlements();
  const canRemind = featureUsable(plan, 'calendar.reminders');
  const canInvite = featureUsable(plan, 'calendar.invites');
  const network = useInNetwork();
  const directory = useDirectory();
  const only = params.only;
  const first = only ?? e?.date ?? params.date ?? calendyDate(new Date(), DEVICE_ZONE);
  const asked = CALENDY_TYPES.find((t) => t.id === params.type)?.id;
  const [title, setTitle] = useState(e?.title ?? '');
  const [type, setType] = useState<CalendyType>(e?.type ?? asked ?? 'personal');
  const [color, setColor] = useState<string | null>(e?.color ?? null);
  const [allDay, setAllDay] = useState(e?.allDay ?? false);
  const [date, setDate] = useState(first);
  const [until, setUntil] = useState(addDaysYmd(first, (e?.days ?? 1) - 1));
  const [time, setTime] = useState(e?.time ?? params.time ?? '09:00');
  const [duration, setDuration] = useState(e?.durationMinutes ?? 30);
  const [repeat, setRepeat] = useState<CalendyRepeat | null>(only ? null : (e?.repeat ?? null));
  const [reminders, setReminders] = useState<number[]>(
    e?.reminders ?? (canRemind ? calendy.prefs.defaultReminders : []),
  );
  const [custom, setCustom] = useState<{ n: number; unit: number } | null>(null);
  const [location, setLocation] = useState(e?.location ?? '');
  const [link, setLink] = useState(e?.link ?? '');
  const [description, setDescription] = useState(e?.description ?? '');
  const [guestIds, setGuestIds] = useState(e?.guests.map((g) => g.userId) ?? []);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const people = useMemo(() => directory.filter((u) => u.role !== 'guest'), [directory]);
  const shade = color ?? calendyType(type).color;

  const pickType = (t: CalendyType) => {
    setType(t);
    if (e) return;
    // What these usually are; still yours to change.
    const yearly = t === 'birthday' || t === 'anniversary';
    setAllDay(yearly || t === 'occasion');
    setRepeat(yearly ? { frequency: 'yearly', interval: 1 } : null);
    if (canRemind)
      setReminders(
        yearly ? [1440, 0] : t === 'deadline' ? [1440, 60] : calendy.prefs.defaultReminders,
      );
  };
  const toggleReminder = (m: number) =>
    setReminders((r) =>
      r.includes(m)
        ? r.filter((x) => x !== m)
        : r.length < CALENDY_MAX_REMINDERS
          ? [...r, m].sort((a, b) => a - b)
          : r,
    );

  const save = () => {
    const fields = {
      title,
      type,
      color: shade,
      description,
      location,
      link: link.trim() ? link.trim() : null,
      allDay,
      date,
      time: allDay ? null : time,
      durationMinutes: duration,
      days: allDay ? Math.max(1, Math.min(60, daysBetweenYmd(date, until) + 1)) : 1,
      timeZone: e && !only ? e.timeZone : DEVICE_ZONE,
      repeat,
      reminders,
      guestIds,
    };
    const eventId = e && !only ? e.eventId : uuidv7();
    const ok = CreateCalendyEventSchema.safeParse({ ...fields, eventId });
    if (!ok.success) return setError(ok.error.issues[0]?.message ?? 'Check the details');
    if (repeat?.endsOn && repeat.endsOn < date)
      return setError('It can’t stop repeating before it starts');
    if (e && !only) void calendy.actions.update(e.eventId, fields);
    else {
      if (e && only) void calendy.actions.skip(e, only);
      void calendy.actions.create({ ...fields, eventId } as CreateCalendyEvent);
    }
    router.back();
  };

  const input = [
    styles.input,
    { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
  ];
  const head = (text: string) => (
    <Text variant="overline" tone="subtle" style={{ marginTop: space.sm }}>
      {text}
    </Text>
  );
  const set = (patch: Partial<CalendyRepeat>) => setRepeat((r) => (r ? { ...r, ...patch } : r));
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const ends = repeat?.endsOn ? 'on' : repeat?.endsAfter ? 'after' : 'never';

  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}
      keyboardShouldPersistTaps="handled"
    >
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="Add a title"
        placeholderTextColor={c.textSubtle}
        accessibilityLabel="Title"
        maxLength={200}
        style={[input, { fontSize: 18 }]}
      />
      <Pills
        radio
        label="Type"
        options={CALENDY_TYPES.map((t) => ({
          id: t.id,
          label: `${t.emoji} ${t.label}`,
          color: t.color,
        }))}
        picked={[type]}
        onToggle={pickType}
      />
      {type === 'meeting' && !e && !network ? (
        <Button
          title="Schedule a video meeting instead"
          kind="quiet"
          icon="videocam-outline"
          onPress={() => router.replace('/meetings/new')}
        />
      ) : null}

      <SwitchRow title="All day" value={allDay} onChange={setAllDay} />
      <DatePick
        label={allDay ? 'From' : 'Date'}
        value={date}
        prefs={calendy.prefs}
        onChange={(d) => {
          setUntil(addDaysYmd(d, Math.max(0, daysBetweenYmd(date, until))));
          setDate(d);
        }}
      />
      {allDay ? (
        <DatePick label="To" value={until} min={date} prefs={calendy.prefs} onChange={setUntil} />
      ) : (
        <>
          <TimePick label="Starts" value={time} onChange={setTime} />
          {head('Lasts')}
          <Pills
            radio
            label="Lasts"
            options={[...new Set([...DURATIONS, duration])]
              .sort((a, b) => a - b)
              .map((m) => ({ id: m, label: durationLabel(m) }))}
            picked={[duration]}
            onToggle={setDuration}
          />
        </>
      )}
      {e && !only && !allDay && e.timeZone !== DEVICE_ZONE ? (
        <Text variant="meta" tone="muted">
          Times are in {e.timeZone.replace('_', ' ')}.
        </Text>
      ) : null}

      {only ? null : (
        <>
          {head('Repeat')}
          <Pills
            radio
            label="Repeat"
            options={[
              { id: 'none', label: 'Never' },
              ...CALENDY_FREQUENCIES.map((f) => ({ id: f as string, label: FREQ_LABEL[f] })),
            ]}
            picked={[repeat?.frequency ?? 'none']}
            onToggle={(f) =>
              setRepeat(
                f === 'none' ? null : { frequency: f as CalendyRepeat['frequency'], interval: 1 },
              )
            }
          />
          {repeat ? (
            <View style={{ gap: space.md }}>
              <View style={styles.line}>
                <Stepper
                  value={repeat.interval}
                  min={1}
                  max={99}
                  say={`Every ${repeat.interval === 1 ? '' : `${repeat.interval} `}${FREQ_UNIT[repeat.frequency]}${repeat.interval === 1 ? '' : 's'}`}
                  onChange={(interval) => set({ interval })}
                />
              </View>
              {repeat.frequency === 'weekly' ? (
                <Pills
                  label="On these days"
                  options={WEEK.map(([id, label]) => ({ id: id as number, label }))}
                  picked={repeat.weekdays ?? [weekday]}
                  onToggle={(d) => {
                    const days = repeat.weekdays ?? [weekday];
                    const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
                    if (next.length) set({ weekdays: next });
                  }}
                />
              ) : null}
              <Pills
                radio
                label="Ends"
                options={[
                  { id: 'never', label: 'No end' },
                  { id: 'on', label: 'Until a date' },
                  { id: 'after', label: 'A number of times' },
                ]}
                picked={[ends]}
                onToggle={(k) =>
                  set({
                    endsOn: k === 'on' ? addDaysYmd(date, 90) : undefined,
                    endsAfter: k === 'after' ? 10 : undefined,
                  })
                }
              />
              {repeat.endsOn ? (
                <DatePick
                  label="Until"
                  value={repeat.endsOn}
                  min={date}
                  prefs={calendy.prefs}
                  onChange={(endsOn) => set({ endsOn })}
                />
              ) : repeat.endsAfter ? (
                <View style={styles.line}>
                  <Stepper
                    value={repeat.endsAfter}
                    min={2}
                    max={999}
                    say={`${repeat.endsAfter} times`}
                    onChange={(endsAfter) => set({ endsAfter })}
                  />
                </View>
              ) : null}
              <Text variant="meta" tone="muted">
                {describeCalendyRepeat(repeat, date)}
              </Text>
            </View>
          ) : null}
        </>
      )}

      {canRemind ? (
        <>
          {head('Remind me')}
          <Pills
            label="Remind me"
            options={[...new Set([...CALENDY_REMINDER_PRESETS, ...reminders])]
              .filter((m) => !allDay || m % 1440 === 0 || reminders.includes(m))
              .sort((a, b) => a - b)
              .map((m) => ({ id: m, label: calendyReminderLabel(m, allDay) }))}
            picked={reminders}
            onToggle={toggleReminder}
          />
          {custom ? (
            <View style={{ gap: space.sm }}>
              <View style={styles.line}>
                <Stepper
                  value={custom.n}
                  min={1}
                  max={Math.min(99, Math.floor(40_320 / custom.unit))}
                  say={`${custom.n} ${UNITS.find((u) => u.id === custom.unit)!.name}${custom.n === 1 ? '' : 's'} before`}
                  onChange={(n) => setCustom({ ...custom, n })}
                />
                <Button
                  title="Add"
                  kind="quiet"
                  onPress={() => {
                    const m = custom.n * custom.unit;
                    if (!reminders.includes(m)) toggleReminder(m);
                    setCustom(null);
                  }}
                />
              </View>
              <Pills
                radio
                label="Unit"
                options={UNITS}
                picked={[custom.unit]}
                onToggle={(unit) =>
                  setCustom({ unit, n: Math.min(custom.n, Math.floor(40_320 / unit)) })
                }
              />
            </View>
          ) : (
            <Button
              title="Custom reminder"
              kind="quiet"
              icon="add"
              onPress={() => setCustom({ n: 2, unit: 60 })}
            />
          )}
        </>
      ) : null}

      {head('Details')}
      <TextInput
        value={location}
        onChangeText={setLocation}
        placeholder="Place"
        placeholderTextColor={c.textSubtle}
        accessibilityLabel="Place"
        maxLength={300}
        style={input}
      />
      <TextInput
        value={link}
        onChangeText={setLink}
        placeholder="Meeting link (https://)"
        placeholderTextColor={c.textSubtle}
        accessibilityLabel="Meeting link"
        maxLength={1000}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        style={input}
      />
      <TextInput
        value={description}
        onChangeText={setDescription}
        placeholder="Notes"
        placeholderTextColor={c.textSubtle}
        accessibilityLabel="Notes"
        maxLength={5000}
        multiline
        style={[input, { minHeight: 80, textAlignVertical: 'top' }]}
      />
      {canInvite ? (
        <Button
          title={guestIds.length ? `Invited: ${guestIds.length}` : 'Invite people'}
          kind="quiet"
          icon="person-add-outline"
          onPress={() => setPicking(true)}
        />
      ) : null}

      <View style={styles.colors} accessibilityRole="radiogroup" accessibilityLabel="Colour">
        {[...new Set([calendyType(type).color, ...CALENDY_COLORS])].map((x) => (
          <Pressable
            key={x}
            onPress={() => setColor(x)}
            accessibilityRole="radio"
            accessibilityState={{ checked: shade === x }}
            accessibilityLabel={`Colour ${x}`}
            style={[
              styles.color,
              { backgroundColor: x, borderColor: shade === x ? c.text : 'transparent' },
            ]}
          >
            {shade === x ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
          </Pressable>
        ))}
      </View>
      {error ? (
        <Text tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Button title="Save" onPress={save} />

      <Modal visible={picking} animationType="slide" onRequestClose={() => setPicking(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
          <PeoplePicker
            people={people}
            selected={guestIds}
            onChange={(ids) => setGuestIds(ids.slice(0, CALENDY_MAX_GUESTS))}
            emptyText="No one to invite yet."
          />
          <View style={{ padding: space.lg }}>
            <Button title="Done" onPress={() => setPicking(false)} />
          </View>
        </SafeAreaView>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    fontSize: 15,
  },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  color: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default withSection('my-calendy', EditCalendy);
