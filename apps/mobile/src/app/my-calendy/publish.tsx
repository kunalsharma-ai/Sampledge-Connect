import { Ionicons } from '@expo/vector-icons';
import {
  CreateWorldEventSchema,
  DEFAULT_WORLD_OPTIONS,
  EVENT_COVERS,
  OPEN_REGISTRATION,
  WORLD_CATEGORIES,
  WORLD_MAX_INVITED,
  addDaysYmd,
  calendyConflicts,
  calendyInstant,
  calendyItems,
  canonicalTimeZone,
  daysBetweenYmd,
  eventCover,
  nextFullHour,
  timeZoneName,
  uuidv7,
  worldCategory,
  type CalendyFile,
  type CalendyRepeat,
  type CreateWorldEvent,
  type EventCoverId,
  type UpdateWorldEvent,
  type WorldAudience,
  type WorldCategory,
  type WorldEvent,
  type WorldOptions,
} from '@sampledge/contracts';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useMemo, useRef, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../components/Button';
import { DatePick, Pills, SwitchRow, TimePick } from '../../components/Calendy';
import { Cover, whenText } from '../../components/calendar/EventBits';
import {
  ColorFields,
  CountriesField,
  FieldHead,
  FilesField,
  FormInput,
  ReminderFields,
  RepeatFields,
} from '../../components/calendar/Fields';
import { ConnectivityBanner } from '../../components/Connectivity';
import { PeoplePicker } from '../../components/PeoplePicker';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { TimeZoneSheet } from '../../components/TimeZoneSheet';
import { prepareEventPicture } from '../../lib/bannerImage';
import { useDirectory } from '../../state/hooks';
import {
  calendarFormat,
  timeText,
  todayYmd,
  useCalendy,
  type Calendy,
} from '../../state/useCalendy';
import { useWorldActions, useWorldEvent, useWorldOptions } from '../../state/useWorld';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const STEPS = ['What', 'When, where', 'Who sees it', 'Options'] as const;
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 480, 720];
const durationText = (m: number) => (m < 60 ? `${m} min` : `${m / 60} h`);
const AUDIENCES: {
  id: WorldAudience;
  label: string;
  hint: string;
  icon: ComponentProps<typeof Ionicons>['name'];
}[] = [
  { id: 'public', label: 'Everyone', hint: 'All of SampConnect, worldwide', icon: 'earth' },
  {
    id: 'organization',
    label: 'My organization',
    hint: 'Everyone who works here',
    icon: 'business',
  },
  {
    id: 'departments',
    label: 'Departments',
    hint: 'Everyone in the ones you pick',
    icon: 'git-network',
  },
  { id: 'groups', label: 'Teams', hint: 'Members of the teams you pick', icon: 'people' },
  { id: 'people', label: 'Chosen people', hint: 'Only the people you invite', icon: 'lock-closed' },
];

/** Publish an event to others, or change one (docs/global-calendar.md → Publishing). */
function Publish() {
  const params = useLocalSearchParams<{
    event?: string;
    copy?: string;
    date?: string;
    title?: string;
  }>();
  const calendy = useCalendy();
  const options = useWorldOptions();
  const { event, error } = useWorldEvent(params.event ?? null);
  const { theme } = useTheme();
  // What it was when the form opened: someone else's change must not reset what is typed.
  const start = useRef<WorldEvent | undefined>(undefined);
  start.current ??= event;
  const bad = options.error ?? error;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{ title: params.event && !params.copy ? 'Edit event' : 'Publish an event' }}
      />
      {options.data && (!params.event || start.current) ? (
        <Form
          e={start.current}
          copy={!!params.copy}
          date={params.date}
          title={params.title}
          options={options.data}
          calendy={calendy}
          online={options.online}
        />
      ) : bad || !options.online ? (
        <View style={{ padding: 40, gap: space.sm, alignItems: 'center' }}>
          <Ionicons name="cloud-offline-outline" size={34} color={theme.colors.textMuted} />
          <Text variant="bodyStrong">Publishing needs a connection</Text>
          <Text tone="muted" style={{ textAlign: 'center' }}>
            {bad ?? 'Your own events can still be added offline.'}
          </Text>
        </View>
      ) : (
        <ActivityIndicator style={{ marginTop: 60 }} color={theme.colors.accent} />
      )}
    </Screen>
  );
}

function Form({
  e,
  copy,
  date: startDate,
  title: startTitle,
  options,
  calendy,
  online,
}: {
  e?: WorldEvent;
  copy: boolean;
  date?: string;
  title?: string;
  options: WorldOptions;
  calendy: Calendy;
  online: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const actions = useWorldActions();
  const directory = useDirectory();
  const people = useMemo(() => directory.filter((u) => u.role !== 'guest'), [directory]);
  const editing = !!e && !copy;
  const first = e?.date ?? startDate ?? todayYmd(new Date());
  const allowed: Record<WorldAudience, boolean> = {
    public: options.public !== 'off',
    organization: options.organization,
    departments: options.departments.length > 0,
    groups: options.groups.length > 0,
    people: true,
  };
  const scroll = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void }>(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [picture, setPicture] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState(e?.title ?? startTitle ?? '');
  const [description, setDescription] = useState(e?.description ?? '');
  const [category, setCategory] = useState<WorldCategory>(e?.category ?? 'announcement');
  const [cover, setCover] = useState<EventCoverId>(e?.cover ?? 'aurora');
  const [coverUrl, setCoverUrl] = useState<string | null>(e?.coverUrl ?? null);
  const [color, setColor] = useState<string | null>(e?.color ?? null);
  const [allDay, setAllDay] = useState(e?.allDay ?? false);
  const [date, setDate] = useState(first);
  const [until, setUntil] = useState(addDaysYmd(first, (e?.days ?? 1) - 1));
  const [time, setTime] = useState(e?.time ?? nextFullHour(first, new Date(), calendarFormat.zone));
  const [duration, setDuration] = useState(e?.durationMinutes ?? 60);
  const [zone, setZone] = useState(e?.timeZone ?? canonicalTimeZone(calendarFormat.zone));
  const [zones, setZones] = useState(false);
  const [repeat, setRepeat] = useState<CalendyRepeat | null>(e?.repeat ?? null);
  const [location, setLocation] = useState(e?.location ?? '');
  const [city, setCity] = useState(e?.city ?? '');
  const [countries, setCountries] = useState<string[]>(e?.countries ?? []);
  const [link, setLink] = useState(copy && e?.meetingId ? '' : (e?.link ?? ''));
  const [videoCall, setVideoCall] = useState(false);
  const [kind, setKind] = useState<WorldAudience>(
    e?.audience.kind ??
      (['organization', 'groups', 'public', 'people'] as const).find((k) => allowed[k])!,
  );
  const [groupIds, setGroupIds] = useState<string[]>(e?.audience.groupIds ?? []);
  const [departments, setDepartments] = useState<string[]>(e?.audience.departments ?? []);
  const [userIds, setUserIds] = useState<string[]>(e?.audience.userIds ?? []);
  const [picking, setPicking] = useState(false);
  const [announce, setAnnounce] = useState(true);
  const [reminders, setReminders] = useState(e?.reminders ?? calendy.prefs.defaultReminders);
  const [files, setFiles] = useState<CalendyFile[]>(editing ? e.files : []);
  const [reg, setReg] = useState(e?.registration ?? OPEN_REGISTRATION);
  const [opts, setOpts] = useState(e?.options ?? DEFAULT_WORLD_OPTIONS);
  // The same id on every retry, so a slow connection never publishes it twice.
  const eventId = useRef(editing ? e.eventId : uuidv7()).current;
  const cat = worldCategory(category);

  const fields = {
    title,
    description,
    category,
    color: color ?? cat.color,
    cover,
    // Pictures are shown with the server's full address and saved with only their path.
    coverUrl: coverUrl ? coverUrl.replace(/^.*?(?=\/v1\/)/, '') : null,
    allDay,
    date,
    time: allDay ? null : time,
    durationMinutes: duration,
    days: allDay ? Math.max(1, daysBetweenYmd(date, until) + 1) : 1,
    timeZone: zone,
    repeat,
    location,
    city,
    countries,
    link: !videoCall && link.trim() ? link.trim() : null,
    reminders,
    fileIds: files.map((f) => f.fileId),
    registration: reg,
    options: opts,
    audience: {
      kind,
      groupIds: kind === 'groups' ? groupIds : [],
      departments: kind === 'departments' ? departments : [],
      userIds: kind === 'people' ? userIds : [],
    },
  };
  const starts = allDay ? null : calendyInstant(date, time, zone);
  const clashes = starts
    ? calendyConflicts(
        calendyItems({
          events: calendy.events,
          prefs: calendy.prefs,
          me: calendy.me,
          from: addDaysYmd(date, -1),
          to: addDaysYmd(date, 1),
          zone: calendarFormat.zone,
          specialDays: false,
        }),
        starts,
        new Date(starts.getTime() + duration * 60_000),
      )
    : [];
  const pickCategory = (x: WorldCategory) => {
    setCategory(x);
    if (e) return;
    setAllDay(x === 'birthday' || x === 'important_day' || x === 'festival');
    setRepeat(x === 'birthday' ? { frequency: 'yearly', interval: 1 } : null);
    if (!coverUrl)
      setCover(
        (
          {
            festival: 'marigold',
            birthday: 'rose',
            conference: 'midnight',
            launch: 'launchpad',
            social: 'fiesta',
            training: 'lagoon',
            meeting: 'summit',
          } as Partial<Record<WorldCategory, EventCoverId>>
        )[x] ?? 'aurora',
      );
  };
  const pickPicture = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    setPicture(true);
    setError(null);
    try {
      const { url } = await actions.image(await prepareEventPicture(a.uri, a.width, a.height));
      setCoverUrl(url);
    } catch (x) {
      setError((x as Error).message || 'That picture could not be used');
    } finally {
      setPicture(false);
    }
  };
  /** What still has to be filled in, and on which page. */
  const problem = (): [number, string] | null => {
    if (!title.trim()) return [0, 'Give it a title'];
    if (repeat?.endsOn && repeat.endsOn < date)
      return [1, 'It can’t stop repeating before it starts'];
    if (kind === 'groups' && !groupIds.length) return [2, 'Pick at least one team'];
    if (kind === 'departments' && !departments.length) return [2, 'Pick at least one department'];
    if (kind === 'people' && !userIds.length) return [2, 'Pick at least one person'];
    const ok = CreateWorldEventSchema.safeParse({ ...fields, eventId, videoCall, announce });
    if (ok.success) return null;
    const i = ok.error.issues[0]!;
    const at = String(i.path[0] ?? '');
    return [
      ['link', 'time', 'location', 'city', 'date'].includes(at) ? 1 : at === 'audience' ? 2 : 0,
      at === 'link' ? 'The link must start with https://' : i.message,
    ];
  };
  const go = (n: number) => {
    setStep(n);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const publish = async () => {
    const bad = problem();
    if (bad) {
      go(bad[0]);
      return setError(bad[1]);
    }
    if (!online) return setError('You’re offline. Publish it when you’re back online.');
    setBusy(true);
    setError(null);
    try {
      const saved = editing
        ? await actions.update(eventId, changed(e, fields) as UpdateWorldEvent)
        : await actions.create({ ...fields, eventId, announce, videoCall } as CreateWorldEvent);
      if (editing) router.back();
      else router.replace({ pathname: '/my-calendy/event', params: { id: saved.eventId } } as Href);
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const last = step === STEPS.length - 1;
  const canCall = options.videoCall && !allDay && !repeat && !editing;
  const forward = () => {
    if (!step && !title.trim()) return setError('Give it a title');
    setError(null);
    go(step + 1);
  };
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <View style={styles.steps} accessibilityRole="tablist">
        {STEPS.map((s, i) => (
          <Pressable
            key={s}
            onPress={() => go(i)}
            accessibilityRole="tab"
            accessibilityState={{ selected: i === step }}
            testID={`publish-step-${i}`}
            style={{ flex: 1, gap: 4 }}
          >
            <View
              style={{
                height: 5,
                borderRadius: 3,
                backgroundColor: i <= step ? c.accent : c.border,
              }}
            />
            <Text
              variant="meta"
              tone={i === step ? 'default' : 'muted'}
              numberOfLines={1}
              style={i === step ? { fontWeight: '700' } : undefined}
            >
              {s}
            </Text>
          </Pressable>
        ))}
      </View>
      <ScrollView
        ref={scroll as never}
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        testID="publish"
      >
        <ConnectivityBanner />
        {step === 0 ? (
          <>
            <Cover cover={cover} coverUrl={coverUrl} style={styles.preview}>
              <Text style={{ fontSize: 24, lineHeight: 30 }}>{cat.emoji}</Text>
              <Text variant="heading" style={{ color: '#fff' }} numberOfLines={2}>
                {title || 'Your event'}
              </Text>
              <Text variant="meta" style={{ color: '#fff' }}>
                {whenText({ ...fields, skipped: [], nextDate: date })}
              </Text>
            </Cover>
            <FormInput
              label="Title"
              placeholder="What is happening?"
              value={title}
              onChangeText={setTitle}
              maxLength={200}
              testID="publish-title"
              style={{ fontSize: 18 }}
            />
            <Pills
              radio
              label="Category"
              options={WORLD_CATEGORIES.map((x) => ({
                id: x.id,
                label: `${x.emoji} ${x.label}`,
                color: x.color,
              }))}
              picked={[category]}
              onToggle={pickCategory}
            />
            <FormInput
              label="About it"
              placeholder="What to expect, who it is for, what to bring"
              value={description}
              onChangeText={setDescription}
              maxLength={5000}
              multiline
            />
            <FieldHead>Banner</FieldHead>
            <View style={styles.covers} accessibilityRole="radiogroup" accessibilityLabel="Banner">
              {EVENT_COVERS.map((x) => {
                const on = !coverUrl && cover === x.id;
                return (
                  <Pressable
                    key={x.id}
                    onPress={() => {
                      setCover(x.id);
                      setCoverUrl(null);
                    }}
                    accessibilityRole="radio"
                    accessibilityLabel={x.label}
                    accessibilityState={{ checked: on }}
                    style={[styles.swatch, { borderColor: on ? c.text : 'transparent' }]}
                  >
                    <LinearGradient
                      colors={eventCover(x.id).colors}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={{ flex: 1, borderRadius: 9 }}
                    />
                  </Pressable>
                );
              })}
            </View>
            <Button
              title={coverUrl ? 'Change the picture' : 'Use your own picture'}
              kind="quiet"
              icon="image-outline"
              busy={picture}
              onPress={() => void pickPicture()}
            />
          </>
        ) : step === 1 ? (
          <>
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
              <>
                <DatePick
                  label="To"
                  value={until}
                  min={date}
                  prefs={calendy.prefs}
                  onChange={setUntil}
                />
                <Text variant="meta" tone="muted">
                  All-day events fall on this date for everyone, in their own country.
                </Text>
              </>
            ) : (
              <>
                <TimePick label="Starts" value={time} onChange={setTime} />
                <FieldHead>Lasts</FieldHead>
                <Pills
                  radio
                  label="Lasts"
                  options={[...new Set([...DURATIONS, duration])]
                    .sort((a, b) => a - b)
                    .map((m) => ({ id: m, label: durationText(m) }))}
                  picked={[duration]}
                  onToggle={setDuration}
                />
                <Button
                  title={`In the time of ${timeZoneName(zone)}`}
                  kind="quiet"
                  icon="earth-outline"
                  onPress={() => setZones(true)}
                />
                {starts && zone !== canonicalTimeZone(calendarFormat.zone) ? (
                  <Text variant="meta" tone="muted">
                    {timeText(starts)} for you in {timeZoneName(calendarFormat.zone)}. Everyone sees
                    their own time.
                  </Text>
                ) : null}
              </>
            )}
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
            <RepeatFields date={date} value={repeat} onChange={setRepeat} prefs={calendy.prefs} />
            <FieldHead>Where</FieldHead>
            <FormInput
              label="Venue or address"
              value={location}
              onChangeText={setLocation}
              maxLength={300}
            />
            <FormInput label="City" value={city} onChangeText={setCity} maxLength={100} />
            {canCall ? (
              <SwitchRow
                title="Make a SampConnect video meeting"
                hint="Everyone joins from the event"
                value={videoCall}
                onChange={setVideoCall}
              />
            ) : null}
            {videoCall && canCall ? null : (
              <FormInput
                label="Online link (https://)"
                value={link}
                onChangeText={setLink}
                maxLength={1000}
                editable={!(editing && e.meetingId)}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
            )}
            <CountriesField
              label="Countries (none = worldwide)"
              value={countries}
              onChange={setCountries}
            />
          </>
        ) : step === 2 ? (
          <>
            {AUDIENCES.filter((a) => allowed[a.id] || a.id === kind).map((a) => {
              const on = kind === a.id;
              return (
                <Pressable
                  key={a.id}
                  onPress={() => setKind(a.id)}
                  disabled={!allowed[a.id]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on, disabled: !allowed[a.id] }}
                  testID={`publish-to-${a.id}`}
                  style={[
                    styles.audience,
                    {
                      borderColor: on ? c.accent : c.border,
                      backgroundColor: on ? alpha(c.accent, 0.12) : c.surface,
                      opacity: allowed[a.id] ? 1 : 0.5,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.audienceIcon,
                      { backgroundColor: on ? c.accent : c.surfaceSunken },
                    ]}
                  >
                    <Ionicons name={a.icon} size={20} color={on ? c.onAccent : c.text} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">
                      {a.id === 'organization' && options.organizationName
                        ? options.organizationName
                        : a.label}
                    </Text>
                    <Text variant="meta" tone="muted">
                      {a.hint}
                    </Text>
                  </View>
                  {on ? <Ionicons name="checkmark-circle" size={22} color={c.accent} /> : null}
                </Pressable>
              );
            })}
            {kind === 'public' ? (
              <Text variant="meta" tone="muted">
                {options.public === 'review'
                  ? 'SampConnect looks at public events before everyone can see them.'
                  : 'It appears on everyone’s Global calendar as soon as you publish it.'}{' '}
                Don’t put anything private in it.
              </Text>
            ) : null}
            {kind === 'groups' ? (
              <Pills
                label="Teams"
                options={options.groups.map((g) => ({
                  id: g.groupId,
                  label: `${g.name} (${g.members})`,
                }))}
                picked={groupIds}
                onToggle={(x) => setGroupIds(flip(groupIds, x))}
              />
            ) : null}
            {kind === 'departments' ? (
              <Pills
                label="Departments"
                options={options.departments.map((d) => ({ id: d, label: d }))}
                picked={departments}
                onToggle={(x) => setDepartments(flip(departments, x))}
              />
            ) : null}
            {kind === 'people' ? (
              <Button
                title={
                  userIds.length
                    ? `${userIds.length} ${userIds.length === 1 ? 'person' : 'people'} chosen`
                    : 'Choose people'
                }
                kind="quiet"
                icon="person-add-outline"
                onPress={() => setPicking(true)}
              />
            ) : null}
            {!editing && kind !== 'people' ? (
              <SwitchRow
                title={
                  kind === 'public'
                    ? 'Notify the people who follow me'
                    : 'Notify everyone it is for'
                }
                value={announce}
                onChange={setAnnounce}
              />
            ) : null}
          </>
        ) : (
          <>
            <ReminderFields
              label="Suggested reminders"
              value={reminders}
              onChange={setReminders}
              allDay={allDay}
            />
            {(
              [
                ['comments', 'Comments'],
                ['reactions', 'Reactions'],
                ['participants', 'Show who is going'],
                ['sharing', 'Others may invite and share'],
              ] as const
            ).map(([k, label]) => (
              <SwitchRow
                key={k}
                title={label}
                value={opts[k]}
                onChange={(on) => setOpts({ ...opts, [k]: on })}
              />
            ))}
            <SwitchRow
              title="People must register"
              value={reg.required}
              onChange={(required) => setReg(required ? { ...reg, required } : OPEN_REGISTRATION)}
            />
            {reg.required ? (
              <>
                <FormInput
                  label="Places (empty = no limit)"
                  value={reg.capacity ? String(reg.capacity) : ''}
                  keyboardType="number-pad"
                  maxLength={7}
                  onChangeText={(x) =>
                    setReg({
                      ...reg,
                      capacity: Math.min(1_000_000, Number(x.replace(/\D/g, ''))) || null,
                    })
                  }
                />
                <SwitchRow
                  title="Registration closes on a day"
                  value={!!reg.closesOn}
                  onChange={(on) => setReg({ ...reg, closesOn: on ? date : null })}
                />
                {reg.closesOn ? (
                  <DatePick
                    label="Last day to register"
                    value={reg.closesOn}
                    prefs={calendy.prefs}
                    onChange={(closesOn) =>
                      setReg({ ...reg, closesOn: closesOn > date ? date : closesOn })
                    }
                  />
                ) : null}
              </>
            ) : null}
            <FilesField value={files} onChange={setFiles} />
            <FieldHead>Colour on the calendar</FieldHead>
            <ColorFields value={color ?? cat.color} first={cat.color} onChange={setColor} />
          </>
        )}
      </ScrollView>
      <View style={[styles.footer, { borderColor: c.border, backgroundColor: c.surface }]}>
        {error ? (
          <Text tone="danger" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {step ? (
            <Button title="Back" kind="quiet" style={{ flex: 1 }} onPress={() => go(step - 1)} />
          ) : null}
          {editing && !last ? (
            <Button title="Next" kind="quiet" style={{ flex: 1 }} onPress={forward} />
          ) : null}
          <Button
            title={
              editing
                ? 'Save changes'
                : !last
                  ? 'Next'
                  : kind === 'public' && options.public === 'review'
                    ? 'Send for approval'
                    : 'Publish'
            }
            icon={last && !editing ? 'send' : undefined}
            busy={busy}
            style={{ flex: 2 }}
            onPress={() => (last || editing ? void publish() : forward())}
          />
        </View>
      </View>
      <TimeZoneSheet
        visible={zones}
        value={zone}
        onClose={() => setZones(false)}
        onPick={(z) => {
          setZone(z);
          setZones(false);
        }}
      />
      <Modal visible={picking} animationType="slide" onRequestClose={() => setPicking(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
          <PeoplePicker
            people={people}
            selected={userIds}
            onChange={(ids) => setUserIds(ids.slice(0, WORLD_MAX_INVITED))}
            emptyText="No one to invite yet."
          />
          <View style={{ padding: space.lg }}>
            <Button title="Done" onPress={() => setPicking(false)} />
          </View>
        </SafeAreaView>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const flip = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);

/** Only what differs is sent, so an edit never overwrites what wasn't touched. */
function changed<T extends Record<string, unknown>>(e: WorldEvent, next: T): Partial<T> {
  const was: Record<string, unknown> = {
    ...e,
    coverUrl: e.coverUrl ? e.coverUrl.replace(/^.*?(?=\/v1\/)/, '') : null,
    fileIds: e.files.map((f) => f.fileId),
    audience: {
      kind: e.audience.kind,
      groupIds: e.audience.groupIds ?? [],
      departments: e.audience.departments ?? [],
      userIds: e.audience.kind === 'people' ? (e.audience.userIds ?? []) : [],
    },
  };
  return Object.fromEntries(
    Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(was[k])),
  ) as Partial<T>;
}

const styles = StyleSheet.create({
  steps: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  preview: {
    height: 150,
    borderRadius: radius.xl,
    padding: space.lg,
    justifyContent: 'flex-end',
    gap: 2,
  },
  covers: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  swatch: { width: 66, height: 44, borderRadius: 13, borderWidth: 2, padding: 2 },
  audience: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.md,
  },
  audienceIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { padding: space.lg, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
});

export default withSection('my-calendy', Publish);
