import { Ionicons } from '@expo/vector-icons';
import {
  addDaysYmd,
  addMonthsYmd,
  calendyByDay,
  calendyConflicts,
  calendyInstant,
  calendyItems,
  calendyMonthDays,
  calendyWeekDays,
  daysBetweenYmd,
  featureUsable,
  journeyForCalendar,
  type CalendyEvent,
  type CalendyItem,
  type CalendyLayer,
  type UpcomingBirthdays,
  type WorldEvent,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { withVoiceShortcut } from '../../components/voice/VoiceShortcut';
import {
  CalendyDay,
  CalendyItemSheet,
  CalendyMonth,
  CalendyRow,
  KindLegend,
  moveEvent,
} from '../../components/Calendy';
import { ClockDashboard } from '../../components/calendar/Clock';
import { Discover, NO_FILTERS, type DiscoverFilters } from '../../components/calendar/Discover';
import { ChoiceButton, FormInput, NoteBar, type Note } from '../../components/calendar/Fields';
import {
  Backdrop,
  GanttView,
  ListView,
  ScheduleView,
  YearView,
  ganttDays,
} from '../../components/calendar/Views';
import { WorldClock } from '../../components/calendar/WorldClock';
import { ConnectivityBanner } from '../../components/Connectivity';
import { useMyEntitlements } from '../../components/PlanBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { exportEvents } from '../../lib/calendarFiles';
import { confirmThen } from '../../lib/confirm';
import { useFeatureShown } from '../../lib/features';
import { useWorkspace } from '../../state/AppProvider';
import { useNow, usePeople } from '../../state/hooks';
import {
  calendarFormat,
  clockText,
  dayText,
  todayYmd,
  useCalendy,
  useCalendyMeetings,
} from '../../state/useCalendy';
import { useCelebrations } from '../../state/useCelebrations';
import { useJourney } from '../../state/useJourney';
import { useInNetwork } from '../../state/useNetwork';
import { useWorldActions, useWorldFeed } from '../../state/useWorld';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const VIEWS = [
  ['day', 'Day'],
  ['week', 'Week'],
  ['month', 'Month'],
  ['year', 'Year'],
  ['agenda', 'Agenda'],
  ['timeline', 'Timeline'],
  ['schedule', 'Schedule'],
  ['list', 'List'],
] as const;
type View_ = (typeof VIEWS)[number][0];
type Tab = 'calendar' | 'world' | 'clock';
const VIEW_KEY = 'calendar-view';
const CLOCK_KEY = 'calendar-clock';
/** How far ahead the agenda and "Next" look. */
const AHEAD = 60;
const FILTERS = [
  { id: 'all', label: 'Everything' },
  { id: 'asked', label: 'Waiting for my answer' },
  { id: 'going', label: 'I’m going' },
  { id: 'reminders', label: 'With a reminder' },
  { id: 'clashes', label: 'Clashes' },
];
/** "My Calendar" is everything that is about you, whichever list it comes from. */
const MINE: CalendyLayer[] = ['personal', 'meetings', 'birthdays', 'journey', 'special'];
const FOCUS = [
  { id: 'all', label: 'All' },
  { id: 'personal', label: 'My Calendar' },
  { id: 'global', label: 'Global' },
  { id: 'organization', label: 'Organization' },
  { id: 'team', label: 'Team' },
  { id: 'shared', label: 'Shared' },
] as const;
type Focus = (typeof FOCUS)[number]['id'];

/** My Calendar (docs/my-calendy.md): your own events, and what others share with you. */
function MyCalendy() {
  const { theme, reducedMotion } = useTheme();
  const c = theme.colors;
  const { store } = useWorkspace();
  const params = useLocalSearchParams<{
    event?: string;
    date?: string;
    /** Everything one organizer published. */
    by?: string;
    byName?: string;
  }>();
  const calendy = useCalendy();
  const { prefs, events, me } = calendy;
  const { zone } = calendarFormat;
  const { e: mine } = useMyEntitlements();
  const can = (key: string) => featureUsable(mine, key);
  const specialDays = can('calendar.special_days');
  const canAdd = can('calendar.personal');
  const worldOn = can('calendar.world');
  const canPublish = worldOn && can('calendar.publish');
  const network = useInNetwork();
  const nameOf = usePeople();
  const world = useWorldActions();
  const minute = Math.floor(useNow() / 60_000) * 60_000;
  const today = todayYmd(new Date(minute));
  const [tab, setTab] = useState<Tab>('calendar');
  const [view, setViewState] = useState<View_>('month');
  const [date, setDate] = useState(params.date ?? today);
  const [dir, setDir] = useState(0);
  const [clockSmall, setClockSmall] = useState(false);
  const [focused, setFocused] = useState<Focus>('all');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [discover, setDiscover] = useState<DiscoverFilters>(NO_FILTERS);
  const [open, setOpen] = useState<CalendyItem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState<Note | null>(null);

  useEffect(() => {
    void store.getSetting(VIEW_KEY).then((v) => {
      if (VIEWS.some(([id]) => id === v)) setViewState(v as View_);
    });
    void store.getSetting(CLOCK_KEY).then((v) => setClockSmall(v === 'small'));
  }, [store]);
  const setView = (v: View_) => {
    setDir(0);
    setViewState(v);
    void store.setSetting(VIEW_KEY, v);
  };

  const shown = useMemo(() => {
    const run = (from: string, n: number) =>
      Array.from({ length: n }, (_, i) => addDaysYmd(from, i));
    const y = `${date.slice(0, 4)}-01-01`;
    return view === 'month'
      ? calendyMonthDays(date, prefs.weekStart)
      : view === 'week' || view === 'schedule'
        ? calendyWeekDays(date, prefs.weekStart)
        : view === 'year'
          ? run(y, daysBetweenYmd(y, addMonthsYmd(y, 12)))
          : view === 'timeline'
            ? ganttDays(date, prefs.weekStart)
            : view === 'agenda'
              ? run(date, AHEAD)
              : view === 'list'
                ? run(addDaysYmd(today, -90), 270)
                : [date];
  }, [view, date, today, prefs.weekStart]);
  const first = shown[0]!;
  const last = shown[shown.length - 1]!;
  const ahead = addDaysYmd(today, AHEAD);
  // Today's card is always there; years away, the two stretches are worked out apart.
  const from = first < today ? first : today;
  const to = last > ahead ? last : ahead;
  const far = daysBetweenYmd(from, to) > 390;
  const readFrom = far ? first : from;
  const readTo = far ? last : to;
  const meetings = useCalendyMeetings(
    prefs.layers.meetings && !network,
    calendyInstant(readFrom, null, zone),
    calendyInstant(addDaysYmd(readTo, 1), null, zone),
  );
  const shared = useWorldFeed(worldOn, readFrom, readTo);
  const bdays = useCelebrations<UpcomingBirthdays>('/v1/celebrations/birthdays', ['birthdays']);
  const journeyOn = useFeatureShown('journey.goals') && prefs.layers.journey;
  const { s: journey } = useJourney(journeyOn);
  const base = useMemo(() => {
    const b = bdays.data;
    return {
      events,
      prefs,
      me,
      zone,
      specialDays,
      meetings,
      world: shared,
      birthdays: b ? [...b.today, ...b.tomorrow, ...b.soon, ...b.later] : [],
      journey:
        journeyOn && journey
          ? journeyForCalendar(
              journey,
              far && first < today ? first : from,
              far && last > ahead ? last : to,
            )
          : [],
    };
  }, [
    events,
    prefs,
    me,
    zone,
    specialDays,
    meetings,
    shared,
    bdays.data,
    journeyOn,
    journey,
    far,
    first,
    last,
    today,
    ahead,
    from,
    to,
  ]);
  const everything = useMemo(
    () =>
      far
        ? [
            ...calendyItems({ ...base, from: first, to: last }),
            ...calendyItems({ ...base, from: today, to: ahead }),
          ]
        : calendyItems({ ...base, from, to }),
    [base, far, first, last, today, ahead, from, to],
  );
  const clashing = useMemo(() => {
    const out = new Set<string>();
    for (const i of everything) {
      if (i.allDay || i.end.getTime() <= minute || i.date < first || i.date > last) continue;
      const others = calendyConflicts(everything, i.start, i.end).filter((x) => x.key !== i.key);
      // Only things that would themselves count as busy can clash.
      if (others.length && calendyConflicts([i], i.start, i.end).length) out.add(i.key);
    }
    return out;
  }, [everything, minute, first, last]);
  const items = useMemo(() => {
    const words = query.trim().toLowerCase();
    return everything.filter((i) => {
      if (
        focused === 'personal' ? !MINE.includes(i.layer) : focused !== 'all' && i.layer !== focused
      )
        return false;
      if (filter === 'asked' && !i.asked) return false;
      if (
        filter === 'going' &&
        i.world?.mine.answer !== 'going' &&
        i.event?.guests.find((g) => g.userId === me)?.response !== 'accepted'
      )
        return false;
      if (filter === 'reminders' && !(i.event?.reminders ?? i.world?.mine.reminders)?.length)
        return false;
      if (filter === 'clashes' && !clashing.has(i.key)) return false;
      return (
        !words ||
        [
          i.title,
          i.event?.location,
          i.event?.description,
          i.world?.location,
          i.world?.description,
          i.world?.organizer.name,
        ]
          .join(' ')
          .toLowerCase()
          .includes(words)
      );
    });
  }, [everything, query, focused, filter, clashing, me]);
  const byDay = useMemo(() => calendyByDay(items), [items]);
  const specials = useMemo(
    () => calendyItems({ ...base, from: today, to: today }).filter((i) => i.special),
    [base, today],
  );
  const next =
    everything.find(
      (i) =>
        !i.allDay &&
        i.end.getTime() > minute &&
        !i.declined &&
        !i.done &&
        !i.cancelled &&
        // Public events you never answered aren't "next" for you.
        (i.layer !== 'global' || !!i.world!.mine.answer || i.world!.mine.saved),
    ) ?? null;

  const openWorld = (e: WorldEvent) =>
    router.push({ pathname: '/my-calendy/event', params: { id: e.eventId } } as Href);
  const show = (i: CalendyItem) => (i.world ? openWorld(i.world) : setOpen(i));

  // Opened from a notification or a shared link: its day, then the event once it is here.
  const [focus, setFocus] = useState<{ event?: string; date?: string } | null>(null);
  const asked = useRef<string | null>(null);
  const known = useRef(events);
  known.current = events;
  useEffect(() => {
    if (!params.event && !params.date) return;
    setTab('calendar');
    if (params.date) setDate(params.date);
    asked.current = null;
    setFocus({ event: params.event, date: params.date });
  }, [params.event, params.date]);
  useEffect(() => {
    if (!params.by) return;
    setTab('world');
    setDiscover({
      ...NO_FILTERS,
      organizer: { userId: params.by, name: params.byName ?? 'this organizer' },
    });
  }, [params.by, params.byName]);
  useEffect(() => {
    if (!focus || calendy.loading || (focus.date && focus.date !== date)) return;
    const own = focus.event ? everything.filter((i) => i.event?.eventId === focus.event) : [];
    const hit = focus.event
      ? (own.find((i) => i.occurrence === focus.date) ?? own[0])
      : everything.find((i) => i.special?.major && i.date === focus.date);
    if (hit) setOpen(hit);
    else if (focus.event && everything.some((i) => i.world?.eventId === focus.event))
      router.push({ pathname: '/my-calendy/event', params: { id: focus.event } } as Href);
    else if (focus.event && !events.some((x) => x.eventId === focus.event)) {
      // An invitation can arrive before the calendar's own copy: ask once more. What still isn't
      // one of mine is a shared event, whose page says so itself when it is gone.
      if (asked.current === focus.event) return;
      const id = (asked.current = focus.event);
      void calendy.reload().finally(() =>
        setTimeout(() => {
          if (asked.current !== id || known.current.some((x) => x.eventId === id)) return;
          setFocus(null);
          if (worldOn) router.push({ pathname: '/my-calendy/event', params: { id } } as Href);
          else setNote({ text: 'That event was cancelled or removed.' });
        }, 600),
      );
      return;
    }
    asked.current = null;
    setFocus(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, date, everything, events, calendy.loading]);

  const step = (n: number) => {
    setDir(n);
    setDate(
      view === 'month'
        ? addMonthsYmd(date, n)
        : view === 'year'
          ? addMonthsYmd(date, n * 12)
          : addDaysYmd(
              date,
              n *
                (view === 'week' || view === 'schedule'
                  ? 7
                  : view === 'timeline'
                    ? 14
                    : view === 'agenda'
                      ? 30
                      : 1),
            ),
    );
  };
  const add = (extra: Record<string, string> = {}) =>
    router.push({
      pathname: '/my-calendy/edit',
      params: {
        date: view === 'list' || view === 'year' || view === 'timeline' ? today : date,
        ...extra,
      },
    } as Href);
  const publish = () =>
    router.push({
      pathname: '/my-calendy/publish',
      params: { date: date > today ? date : today },
    } as Href);
  const short = { day: 'numeric', month: 'short' } as const;
  const title =
    view === 'month'
      ? dayText(date, { month: 'long', year: 'numeric' })
      : view === 'year'
        ? date.slice(0, 4)
        : view === 'day'
          ? dayText(date, { weekday: 'short', day: 'numeric', month: 'long' })
          : view === 'agenda'
            ? date === today
              ? 'Coming up'
              : `From ${dayText(date, short)}`
            : `${dayText(first, short)} – ${dayText(last, short)}`;
  const enter = reducedMotion
    ? undefined
    : dir > 0
      ? FadeInRight.duration(220)
      : dir < 0
        ? FadeInLeft.duration(220)
        : undefined;

  /** One of my events at another time of the same day, dropped there. */
  const mover = (i: CalendyItem) => {
    const e = i.event;
    if (!e || e.ownerId !== me) return undefined;
    return (time: string) => {
      const go = () => {
        moveEvent(calendy, i, calendyInstant(i.date, time, zone));
        const back = { date: e.date, time: e.time };
        setNote({
          text: e.repeat
            ? `Only this day moved to ${clockText(time)}`
            : `Moved to ${clockText(time)}`,
          action: e.repeat
            ? undefined
            : { label: 'Undo', go: () => void calendy.actions.update(e.eventId, back) },
        });
      };
      if (e.guests.length)
        confirmThen(
          'Move this event?',
          `Everyone invited is told it is now at ${clockText(time)}.`,
          'Move it',
          go,
        );
      else go();
    };
  };

  const row = (i: CalendyItem) => (
    <CalendyRow
      key={i.key}
      item={i}
      clash={clashing.has(i.key)}
      compact={prefs.look.compact}
      onOpen={() => show(i)}
    />
  );
  const dayList = (d: string, empty?: string) => {
    const list = byDay.get(d) ?? [];
    return list.length ? list.map(row) : empty ? <Text tone="muted">{empty}</Text> : null;
  };
  const heading = (d: string) => (
    <Text variant="label" tone={d === today ? 'accent' : 'default'}>
      {d === today ? 'Today, ' : d === addDaysYmd(today, 1) ? 'Tomorrow, ' : ''}
      {dayText(d, { weekday: 'long', day: 'numeric', month: 'long' })}
    </Text>
  );
  const gap = prefs.look.compact ? space.sm : space.md;
  const layers = FOCUS.filter(
    (f) => f.id === 'all' || (prefs.layers[f.id] && (f.id === 'personal' || worldOn)),
  );
  const chip = (id: string, label: string, on: boolean, go: () => void) => (
    <Pressable
      key={id}
      onPress={go}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      testID={`calendy-focus-${id}`}
      style={[
        styles.chip,
        {
          borderColor: on ? c.accent : c.border,
          backgroundColor: on ? alpha(c.accent, 0.16) : c.surface,
        },
      ]}
    >
      <Text variant="label">{label}</Text>
    </Pressable>
  );
  // These fill the screen and scroll by themselves.
  const fills = view === 'day' || view === 'schedule' || view === 'list';
  const bar = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={{ gap: 6, paddingHorizontal: fills ? space.lg : 0 }}
    >
      {layers.length > 2
        ? layers.map((f) => chip(f.id, f.label, focused === f.id, () => setFocused(f.id)))
        : null}
      <ChoiceButton
        title="Show"
        options={FILTERS}
        value={filter}
        active={filter !== 'all'}
        onPick={setFilter}
      />
      {clashing.size && filter !== 'clashes'
        ? chip('clashes', `⚠️ ${clashing.size} at the same time`, false, () => setFilter('clashes'))
        : null}
    </ScrollView>
  );
  /** From the list: the entry of that day, which has everything you can do with it. */
  const openListed = (e: CalendyEvent, d: string) => {
    const hit = calendyItems({
      ...base,
      events: [{ ...e, archived: false }],
      prefs: { ...prefs, layers: { ...prefs.layers, personal: true } },
      specialDays: false,
      meetings: [],
      birthdays: [],
      world: [],
      from: addDaysYmd(d, -1),
      to: addDaysYmd(d, 1),
    })[0];
    if (hit) setOpen(hit);
  };
  // Kept the same between draws, so the twelve small months aren't drawn again every minute.
  const openMonth = useCallback((d: string) => {
    setDate(d);
    setViewState('month');
  }, []);
  const openDay = useCallback((d: string) => {
    setDate(d);
    setViewState('day');
  }, []);

  const iconButton = (
    icon: ComponentProps<typeof Ionicons>['name'],
    label: string,
    go: () => void,
  ) => (
    <Pressable onPress={go} hitSlop={8} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={23} color={c.accent} />
    </Pressable>
  );
  const choices: [ComponentProps<typeof Ionicons>['name'], string, () => void, string][] = [
    ...(canPublish
      ? [['megaphone-outline', 'Publish an event', publish, 'calendy-publish'] as const]
      : []),
    ...(canAdd && can('calendar.reminders')
      ? [
          [
            'alarm-outline',
            'New reminder',
            () => add({ type: 'reminder' }),
            'calendy-new-reminder',
          ] as const,
        ]
      : []),
    ...(canAdd
      ? [['calendar-outline', 'New event', () => add(), 'calendy-new-event'] as const]
      : []),
  ].map((x) => [...x]);
  const agendaDays = [...byDay.keys()].filter((d) => d >= first && d <= last).sort();

  return (
    <Screen edges={['bottom']}>
      <Backdrop kind={prefs.look.backdrop} />
      <Stack.Screen
        options={{
          title: 'My Calendar',
          headerRight: withVoiceShortcut(() => (
            <Pressable
              onPress={() => router.push('/my-calendy/settings' as Href)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="My Calendar settings"
              style={{ paddingHorizontal: 8 }}
            >
              <Ionicons name="options-outline" size={23} color={c.accent} />
            </Pressable>
          )),
        }}
      />
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm }}>
        <ConnectivityBanner />
        <View
          style={[styles.seg, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}
          accessibilityRole="tablist"
        >
          {(
            [
              ['calendar', 'Calendar'],
              ...(worldOn ? [['world', 'Worldwide'] as const] : []),
              ['clock', 'World clock'],
            ] as const
          ).map(([id, label]) => (
            <Pressable
              key={id}
              onPress={() => setTab(id)}
              testID={`calendy-tab-${id}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === id }}
              aria-selected={tab === id}
              style={[styles.segItem, tab === id && { backgroundColor: c.accent }]}
            >
              <Text variant="label" tone={tab === id ? 'onAccent' : 'muted'}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
        {tab === 'calendar' ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ gap: 4 }}
              accessibilityRole="tablist"
            >
              {VIEWS.map(([id, label]) => (
                <Pressable
                  key={id}
                  onPress={() => setView(id)}
                  testID={`calendy-view-${id}`}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: view === id }}
                  aria-selected={view === id}
                  style={[styles.view, { borderColor: view === id ? c.accent : 'transparent' }]}
                >
                  <Text variant="label" tone={view === id ? 'accent' : 'muted'}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.nav}>
              {view === 'list' ? (
                <Text variant="heading" style={{ flex: 1 }}>
                  All events
                </Text>
              ) : (
                <>
                  {iconButton('chevron-back', 'Back', () => step(-1))}
                  <Text
                    variant="heading"
                    style={{ flex: 1, textAlign: 'center' }}
                    numberOfLines={1}
                  >
                    {title}
                  </Text>
                  {iconButton('chevron-forward', 'Forward', () => step(1))}
                  <Pressable
                    onPress={() => {
                      setDir(date > today ? -1 : 1);
                      setDate(today);
                    }}
                    accessibilityRole="button"
                    style={[styles.today, { borderColor: c.border }]}
                  >
                    <Text variant="label" tone="accent">
                      Today
                    </Text>
                  </Pressable>
                </>
              )}
              {iconButton(
                searching ? 'close' : 'search',
                searching ? 'Close search' : 'Search',
                () => {
                  setSearching(!searching);
                  setQuery('');
                },
              )}
            </View>
            {searching ? (
              <FormInput
                label="Search your calendar"
                value={query}
                onChangeText={setQuery}
                autoFocus
                autoCorrect={false}
                testID="calendy-search"
              />
            ) : null}
          </>
        ) : null}
      </View>

      {tab === 'world' ? (
        <Discover
          filters={discover}
          onFilters={setDiscover}
          onOpen={openWorld}
          actions={world}
          countries={prefs.countries}
          onRemember={(h) => add({ date: h.date, title: h.name, allDay: '1' })}
          onPublish={canPublish ? publish : undefined}
        />
      ) : tab === 'clock' ? (
        <WorldClock calendy={calendy} />
      ) : calendy.missing ? (
        <View style={styles.empty}>
          <Ionicons name="cloud-offline-outline" size={34} color={c.textMuted} />
          <Text tone="muted" style={{ textAlign: 'center' }}>
            Couldn’t open My Calendar. It opens offline after the first time.
          </Text>
        </View>
      ) : fills ? (
        <View style={{ flex: 1, paddingTop: space.sm }}>
          {bar}
          {view === 'day' ? (
            <Animated.View key={date} entering={enter} style={{ flex: 1, paddingTop: space.sm }}>
              <CalendyDay
                date={date}
                today={today}
                items={byDay.get(date) ?? []}
                onOpen={show}
                onAdd={(time) => canAdd && add({ time })}
                onMove={mover}
              />
            </Animated.View>
          ) : view === 'schedule' ? (
            <ScheduleView
              days={shown}
              today={today}
              prefs={prefs}
              byDay={byDay}
              clashing={clashing}
              onOpen={show}
              onAdd={canAdd ? (d) => add({ date: d }) : undefined}
            />
          ) : (
            <ListView
              events={focused === 'all' || focused === 'personal' ? events : []}
              world={shared.filter((e) => items.some((i) => i.world?.eventId === e.eventId))}
              query={query}
              me={me}
              onOpenEvent={openListed}
              onOpenWorld={openWorld}
              onArchive={(l, archived) => {
                for (const e of l) void calendy.actions.update(e.eventId, { archived });
                setNote({ text: archived ? 'Archived' : 'Back on your calendar' });
              }}
              onDelete={(l) => {
                for (const e of l) void calendy.actions.remove(e);
                setNote({ text: l.length === 1 ? 'Deleted' : `${l.length} events deleted` });
              }}
              onExport={(l) =>
                void exportEvents(l).catch((x: Error) => setNote({ text: x.message, bad: true }))
              }
            />
          )}
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: space.lg, paddingBottom: 130, gap }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={c.accent}
              onRefresh={() => {
                setRefreshing(true);
                void calendy.reload().finally(() => setRefreshing(false));
              }}
            />
          }
        >
          <ClockDashboard
            prefs={prefs}
            next={next}
            specials={specials}
            small={clockSmall}
            onSmall={(on) => {
              setClockSmall(on);
              void store.setSetting(CLOCK_KEY, on ? 'small' : 'big');
            }}
            onStyle={(style) => void calendy.actions.prefs({ clock: { ...prefs.clock, style } })}
            onOpen={show}
            onCities={() => setTab('clock')}
          />
          {bar}
          {view === 'month' ? (
            <>
              <Animated.View key={date.slice(0, 7)} entering={enter}>
                <CalendyMonth
                  date={date}
                  selected={date}
                  today={today}
                  prefs={prefs}
                  byDay={byDay}
                  onPick={(d) => {
                    setDir(0);
                    setDate(d);
                  }}
                />
              </Animated.View>
              {specialDays && !prefs.look.compact ? <KindLegend /> : null}
              {heading(date)}
              {dayList(date, 'Nothing on this day.')}
            </>
          ) : view === 'week' ? (
            <Animated.View key={first} entering={enter} style={{ gap }}>
              {shown.map((d) => {
                const weekend = prefs.weekendDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay());
                return (
                  <View
                    key={d}
                    style={[
                      styles.weekDay,
                      weekend && { backgroundColor: alpha('#D97706', theme.dark ? 0.12 : 0.08) },
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        setDate(d);
                        setView('day');
                      }}
                      accessibilityRole="button"
                    >
                      {heading(d)}
                    </Pressable>
                    {dayList(d, 'Free')}
                  </View>
                );
              })}
            </Animated.View>
          ) : view === 'year' ? (
            <YearView
              date={date}
              today={today}
              prefs={prefs}
              byDay={byDay}
              onMonth={openMonth}
              onDay={openDay}
            />
          ) : view === 'timeline' ? (
            <GanttView days={shown} today={today} prefs={prefs} items={items} onOpen={show} />
          ) : agendaDays.length ? (
            agendaDays.map((d) => (
              <View key={d} style={{ gap: space.sm }}>
                {heading(d)}
                {(byDay.get(d) ?? []).filter((i) => i.date === d || d === first).map(row)}
              </View>
            ))
          ) : (
            <Text tone="muted">
              {query || filter !== 'all' || focused !== 'all'
                ? 'Nothing matches.'
                : 'Nothing in the next two months.'}
            </Text>
          )}
        </ScrollView>
      )}

      {tab === 'calendar' && adding ? (
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: alpha('#000000', 0.35) }]}
          onPress={() => setAdding(false)}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
      ) : null}
      {tab === 'calendar' && choices.length ? (
        <View style={styles.fabs} pointerEvents="box-none">
          {adding
            ? choices.map(([icon, label, go, id]) => (
                <Pressable
                  key={id}
                  onPress={() => {
                    setAdding(false);
                    go();
                  }}
                  testID={id}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  style={[
                    styles.choice,
                    { backgroundColor: c.surfaceRaised, borderColor: c.border },
                  ]}
                >
                  <Text variant="bodyStrong">{label}</Text>
                  <Ionicons name={icon} size={20} color={c.accent} />
                </Pressable>
              ))
            : null}
          <Pressable
            onPress={() => (choices.length > 1 ? setAdding(!adding) : choices[0]![2]())}
            testID="calendy-new"
            accessibilityRole="button"
            accessibilityLabel={adding ? 'Close' : choices.length > 1 ? 'Add' : choices[0]![1]}
            accessibilityState={{ expanded: adding }}
            style={[styles.fab, { backgroundColor: c.accent, borderColor: c.accent }]}
          >
            <Ionicons name={adding ? 'close' : 'add'} size={28} color={c.onAccent} />
          </Pressable>
        </View>
      ) : null}
      <NoteBar note={note} onClose={() => setNote(null)} />

      <CalendyItemSheet
        item={open}
        calendy={calendy}
        nameOf={nameOf}
        onClose={() => setOpen(null)}
        onEdit={(i, only) =>
          add({ event: i.event!.eventId, ...(only ? { only: i.occurrence! } : {}) })
        }
        onDuplicate={(e) => add({ event: e.eventId, copy: '1' })}
        onNote={setNote}
        onOpenMeeting={(id) => router.push({ pathname: '/meeting/[id]', params: { id } })}
        onOpenJourney={(id) =>
          router.push({ pathname: '/journey', params: { section: 'goals', id } } as Href)
        }
        onOpenBirthday={(id) => router.push({ pathname: '/birthday/[id]', params: { id } })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  seg: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
  },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.pill },
  view: { paddingHorizontal: 11, paddingVertical: 5, borderBottomWidth: 2 },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 7 },
  nav: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 34 },
  today: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: 40 },
  weekDay: { gap: space.sm, padding: space.sm, borderRadius: radius.md },
  fabs: {
    position: 'absolute',
    right: space.lg,
    bottom: space.xl,
    gap: space.md,
    alignItems: 'flex-end',
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 5,
    boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: 13,
    elevation: 5,
    boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
  },
});

export default withSection('my-calendy', MyCalendy);
