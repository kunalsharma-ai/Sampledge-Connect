import { Ionicons } from '@expo/vector-icons';
import {
  addDaysYmd,
  addMonthsYmd,
  calendyByDay,
  calendyDate,
  calendyInstant,
  calendyItems,
  calendyMonthDays,
  calendyWeekDays,
  featureUsable,
  type CalendyItem,
  type UpcomingBirthdays,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import Animated, { FadeInLeft, FadeInRight } from 'react-native-reanimated';
import {
  CalendyDay,
  CalendyHero,
  CalendyItemSheet,
  CalendyMonth,
  CalendyRow,
  KindLegend,
} from '../../components/Calendy';
import { ConnectivityBanner } from '../../components/Connectivity';
import { useMyEntitlements } from '../../components/PlanBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useNow, usePeople } from '../../state/hooks';
import { DEVICE_ZONE, dayText, useCalendy, useCalendyMeetings } from '../../state/useCalendy';
import { useCelebrations } from '../../state/useCelebrations';
import { useInNetwork } from '../../state/useNetwork';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const VIEWS = [
  ['month', 'Month'],
  ['week', 'Week'],
  ['day', 'Day'],
  ['upcoming', 'Upcoming'],
] as const;
type View_ = (typeof VIEWS)[number][0];
const AHEAD = 60;

/** My Calendar (docs/my-calendy.md): your own events, reminders and special days. */
function MyCalendy() {
  const { theme, reducedMotion } = useTheme();
  const c = theme.colors;
  const params = useLocalSearchParams<{ event?: string; date?: string }>();
  const calendy = useCalendy();
  const { prefs, events } = calendy;
  const { e: mine } = useMyEntitlements();
  const can = (key: string) => featureUsable(mine, key);
  const specialDays = can('calendar.special_days');
  const canAdd = can('calendar.personal');
  const network = useInNetwork();
  const nameOf = usePeople();
  const today = calendyDate(new Date(useNow()), DEVICE_ZONE);
  const [view, setView] = useState<View_>('month');
  const [date, setDate] = useState(params.date ?? today);
  const [dir, setDir] = useState(0);
  const [open, setOpen] = useState<CalendyItem | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const shown =
    view === 'month'
      ? calendyMonthDays(date, prefs.weekStart)
      : view === 'week'
        ? calendyWeekDays(date, prefs.weekStart)
        : view === 'day'
          ? [date]
          : [today, addDaysYmd(today, AHEAD)];
  const from = shown[0]!;
  const to = shown[shown.length - 1]!;
  const meetings = useCalendyMeetings(
    prefs.layers.meetings && !network,
    calendyInstant(from, null, DEVICE_ZONE),
    calendyInstant(addDaysYmd(to, 1), null, DEVICE_ZONE),
  );
  const bdays = useCelebrations<UpcomingBirthdays>('/v1/celebrations/birthdays', ['birthdays']);
  const base = useMemo(() => {
    const b = bdays.data;
    return {
      events,
      prefs,
      me: calendy.me,
      zone: DEVICE_ZONE,
      specialDays,
      meetings,
      birthdays: b ? [...b.today, ...b.tomorrow, ...b.soon, ...b.later] : [],
    };
  }, [events, prefs, calendy.me, specialDays, meetings, bdays.data]);
  const items = useMemo(() => calendyItems({ ...base, from, to }), [base, from, to]);
  const byDay = useMemo(() => calendyByDay(items), [items]);
  const specials = useMemo(
    () => calendyItems({ ...base, from: today, to: today }).filter((i) => i.special),
    [base, today],
  );

  // Opened from a notification: its day, then the event once it is here.
  const [focus, setFocus] = useState<{ event?: string; date?: string } | null>(null);
  useEffect(() => {
    if (!params.event && !params.date) return;
    if (params.date) setDate(params.date);
    setFocus({ event: params.event, date: params.date });
  }, [params.event, params.date]);
  useEffect(() => {
    if (!focus || calendy.loading || (focus.date && focus.date !== date)) return;
    const hit = focus.event
      ? (items.find((i) => i.event?.eventId === focus.event && i.occurrence === focus.date) ??
        items.find((i) => i.event?.eventId === focus.event))
      : items.find((i) => i.special?.major && i.date === focus.date);
    if (hit) setOpen(hit);
    else if (focus.event && !events.some((x) => x.eventId === focus.event)) {
      // An invitation can arrive before the calendar's own copy: ask once more, then say so.
      let live = true;
      const t = setTimeout(() => {
        if (!live) return;
        const text = 'That event was cancelled or removed.';
        if (Platform.OS === 'web') console.warn(text);
        else Alert.alert('My Calendar', text);
        setFocus(null);
      }, 4000);
      void calendy.reload();
      return () => {
        live = false;
        clearTimeout(t);
      };
    }
    setFocus(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, date, items, calendy.loading]);

  const move = (n: number) => {
    setDir(n);
    setDate(
      view === 'month' ? addMonthsYmd(date, n) : addDaysYmd(date, view === 'week' ? n * 7 : n),
    );
  };
  const add = (extra: Record<string, string> = {}) =>
    router.push({
      pathname: '/my-calendy/edit',
      params: { date: view === 'upcoming' ? today : date, ...extra },
    } as Href);
  const title =
    view === 'month'
      ? dayText(date, { month: 'long', year: 'numeric' })
      : view === 'week'
        ? `${dayText(from, { day: 'numeric', month: 'short' })} – ${dayText(to, { day: 'numeric', month: 'short' })}`
        : dayText(date, { weekday: 'short', day: 'numeric', month: 'long' });
  const enter = reducedMotion
    ? undefined
    : dir > 0
      ? FadeInRight.duration(220)
      : dir < 0
        ? FadeInLeft.duration(220)
        : undefined;

  const dayList = (d: string, empty?: string) => {
    const list = byDay.get(d) ?? [];
    return list.length ? (
      list.map((i) => <CalendyRow key={i.key} item={i} onOpen={() => setOpen(i)} />)
    ) : empty ? (
      <Text tone="muted">{empty}</Text>
    ) : null;
  };
  const heading = (d: string) => (
    <Text variant="label" tone={d === today ? 'accent' : 'default'}>
      {d === today ? 'Today, ' : d === addDaysYmd(today, 1) ? 'Tomorrow, ' : ''}
      {dayText(d, { weekday: 'long', day: 'numeric', month: 'long' })}
    </Text>
  );
  const comingUp = [...byDay.keys()].filter((d) => d >= today).sort();

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'My Calendar',
          headerRight: () => (
            <Pressable
              onPress={() => router.push('/my-calendy/settings' as Href)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="My Calendar settings"
              style={{ paddingHorizontal: 8 }}
            >
              <Ionicons name="options-outline" size={23} color={c.accent} />
            </Pressable>
          ),
        }}
      />
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm }}>
        <ConnectivityBanner />
        <View
          style={[styles.seg, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}
          accessibilityRole="tablist"
        >
          {VIEWS.map(([id, label]) => (
            <Pressable
              key={id}
              onPress={() => {
                setDir(0);
                setView(id);
              }}
              testID={`calendy-view-${id}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: view === id }}
              aria-selected={view === id}
              style={[styles.segItem, view === id && { backgroundColor: c.accent }]}
            >
              <Text variant="label" tone={view === id ? 'onAccent' : 'muted'}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
        {view !== 'upcoming' ? (
          <View style={styles.nav}>
            <Pressable
              onPress={() => move(-1)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="chevron-back" size={24} color={c.accent} />
            </Pressable>
            <Text variant="heading" style={{ flex: 1, textAlign: 'center' }}>
              {title}
            </Text>
            <Pressable
              onPress={() => move(1)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Forward"
            >
              <Ionicons name="chevron-forward" size={24} color={c.accent} />
            </Pressable>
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
          </View>
        ) : null}
      </View>

      {calendy.missing ? (
        <View style={styles.empty}>
          <Ionicons name="cloud-offline-outline" size={34} color={c.textMuted} />
          <Text tone="muted" style={{ textAlign: 'center' }}>
            Couldn’t open My Calendar. It opens offline after the first time.
          </Text>
        </View>
      ) : view === 'day' ? (
        <Animated.View key={date} entering={enter} style={{ flex: 1, paddingTop: space.sm }}>
          <CalendyDay
            date={date}
            today={today}
            items={byDay.get(date) ?? []}
            onOpen={setOpen}
            onAdd={(time) => canAdd && add({ time })}
          />
        </Animated.View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: space.lg, paddingBottom: 120, gap: space.md }}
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
              {specialDays ? <KindLegend /> : null}
              {heading(date)}
              {dayList(date, 'Nothing on this day.')}
              <CalendyHero specials={specials} onOpen={setOpen} />
            </>
          ) : view === 'week' ? (
            <Animated.View key={from} entering={enter} style={{ gap: space.md }}>
              {shown.map((d) => {
                const weekend = prefs.weekendDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay());
                return (
                  <View
                    key={d}
                    style={[
                      styles.weekDay,
                      weekend && {
                        backgroundColor: alpha('#D97706', theme.dark ? 0.12 : 0.08),
                      },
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
          ) : (
            <>
              <CalendyHero specials={specials} onOpen={setOpen} />
              {comingUp.length ? (
                comingUp.map((d) => (
                  <View key={d} style={{ gap: space.sm }}>
                    {heading(d)}
                    {(byDay.get(d) ?? [])
                      .filter((i) => i.date === d || d === today)
                      .map((i) => (
                        <CalendyRow key={i.key} item={i} onOpen={() => setOpen(i)} />
                      ))}
                  </View>
                ))
              ) : (
                <Text tone="muted">Nothing in the next two months.</Text>
              )}
            </>
          )}
        </ScrollView>
      )}

      {canAdd ? (
        <View style={styles.fabs} pointerEvents="box-none">
          {can('calendar.reminders') ? (
            <Pressable
              onPress={() => add({ type: 'reminder' })}
              accessibilityRole="button"
              accessibilityLabel="New reminder"
              style={[
                styles.fab,
                styles.small,
                { backgroundColor: c.surfaceRaised, borderColor: c.border },
              ]}
            >
              <Ionicons name="alarm-outline" size={22} color={c.accent} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => add()}
            testID="calendy-new"
            accessibilityRole="button"
            accessibilityLabel="New event"
            style={[styles.fab, { backgroundColor: c.accent, borderColor: c.accent }]}
          >
            <Ionicons name="add" size={28} color={c.onAccent} />
          </Pressable>
        </View>
      ) : null}

      <CalendyItemSheet
        item={open}
        calendy={calendy}
        nameOf={nameOf}
        onClose={() => setOpen(null)}
        onEdit={(i, only) =>
          add({ event: i.event!.eventId, ...(only ? { only: i.occurrence! } : {}) })
        }
        onOpenMeeting={(id) => router.push({ pathname: '/meeting/[id]', params: { id } })}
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
  nav: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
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
    alignItems: 'center',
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
  small: { width: 46, height: 46, borderRadius: 23 },
});

export default withSection('my-calendy', MyCalendy);
