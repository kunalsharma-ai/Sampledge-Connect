import {
  CALENDY_MAX_GUESTS,
  CALENDY_TYPES,
  CreateCalendyEventSchema,
  addDaysYmd,
  calendyConflicts,
  calendyDate,
  calendyInstant,
  calendyItems,
  calendyType,
  canonicalTimeZone,
  daysBetweenYmd,
  featureUsable,
  nextFullHour,
  uuidv7,
  type CalendyEvent,
  type CalendyFile,
  type CalendyRepeat,
  type CalendyType,
  type CreateCalendyEvent,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../components/Button';
import { DatePick, Pills, SwitchRow, TimePick } from '../../components/Calendy';
import {
  ColorFields,
  FilesField,
  ReminderFields,
  RepeatFields,
} from '../../components/calendar/Fields';
import { PeoplePicker } from '../../components/PeoplePicker';
import { useMyEntitlements } from '../../components/PlanBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useDirectory } from '../../state/hooks';
import { calendarFormat, useCalendy, type Calendy } from '../../state/useCalendy';
import { useInNetwork } from '../../state/useNetwork';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 480];
const durationLabel = (m: number) => (m < 60 ? `${m} min` : `${m / 60} h`);
interface Params extends Record<string, string | undefined> {
  date?: string;
  time?: string;
  type?: string;
  /** Edit this event… */
  event?: string;
  /** …or only this day of it (the day is taken out and saved as its own event). */
  only?: string;
  /** Start a new event from it. */
  copy?: string;
  title?: string;
  allDay?: string;
}

function EditCalendy() {
  const params = useLocalSearchParams() as Params;
  const calendy = useCalendy();
  const event = params.event ? calendy.events.find((e) => e.eventId === params.event) : undefined;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title:
            event && !params.copy ? (params.only ? 'Change this day' : 'Edit event') : 'New event',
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
  const copy = !!params.copy;
  const editing = !!e && !only && !copy;
  const first = only ?? e?.date ?? params.date ?? calendyDate(new Date(), calendarFormat.zone);
  const asked = CALENDY_TYPES.find((t) => t.id === params.type)?.id;
  const [title, setTitle] = useState(e?.title ?? params.title ?? '');
  const [type, setType] = useState<CalendyType>(e?.type ?? asked ?? 'personal');
  const [color, setColor] = useState<string | null>(e?.color ?? null);
  const [allDay, setAllDay] = useState(e?.allDay ?? !!params.allDay);
  const [date, setDate] = useState(first);
  const [until, setUntil] = useState(addDaysYmd(first, (e?.days ?? 1) - 1));
  const [time, setTime] = useState(
    e?.time ?? params.time ?? nextFullHour(first, new Date(), calendarFormat.zone, '09:00'),
  );
  const [duration, setDuration] = useState(e?.durationMinutes ?? 30);
  const [repeat, setRepeat] = useState<CalendyRepeat | null>(only ? null : (e?.repeat ?? null));
  const [reminders, setReminders] = useState<number[]>(
    e?.reminders ?? (canRemind ? calendy.prefs.defaultReminders : []),
  );
  const [files, setFiles] = useState<CalendyFile[]>(copy ? [] : (e?.files ?? []));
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
  const zone = editing ? e.timeZone : calendarFormat.zone;
  const starts = allDay ? null : calendyInstant(date, time, zone);
  const clashes = starts
    ? calendyConflicts(
        calendyItems({
          events: calendy.events,
          prefs: calendy.prefs,
          me: calendy.me,
          from: addDaysYmd(date, -1),
          to: addDaysYmd(date, 1),
          zone,
          specialDays: false,
        }),
        starts,
        new Date(starts.getTime() + duration * 60_000),
        e?.eventId,
      )
    : [];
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
      timeZone: zone,
      repeat,
      reminders,
      guestIds,
      fileIds: files.map((f) => f.fileId),
    };
    const eventId = editing ? e.eventId : uuidv7();
    const ok = CreateCalendyEventSchema.safeParse({ ...fields, eventId });
    if (!ok.success) return setError(ok.error.issues[0]?.message ?? 'Check the details');
    if (repeat?.endsOn && repeat.endsOn < date)
      return setError('It can’t stop repeating before it starts');
    if (editing) void calendy.actions.update(e.eventId, fields);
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
      {editing &&
      !allDay &&
      canonicalTimeZone(e.timeZone) !== canonicalTimeZone(calendarFormat.zone) ? (
        <Text variant="meta" tone="muted">
          Times are in {e.timeZone.replace('_', ' ')}.
        </Text>
      ) : null}

      {clashes.length ? (
        <Text variant="meta" tone="muted">
          You already have{' '}
          {clashes
            .slice(0, 3)
            .map((i) => i.title)
            .join(', ')}{' '}
          at that time.
        </Text>
      ) : null}

      {only ? null : (
        <RepeatFields date={date} value={repeat} onChange={setRepeat} prefs={calendy.prefs} />
      )}
      {canRemind ? (
        <ReminderFields value={reminders} onChange={setReminders} allDay={allDay} />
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

      <FilesField value={files} onChange={setFiles} />
      <ColorFields value={shade} first={calendyType(type).color} onChange={setColor} />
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
});

export default withSection('my-calendy', EditCalendy);
