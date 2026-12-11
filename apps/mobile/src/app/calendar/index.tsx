import { Ionicons } from '@expo/vector-icons';
import {
  CALENDAR_DISPLAY_STATUSES,
  type CalendarDisplayStatus,
  type CalendarFeed,
  type CalendarStats,
  type Meeting,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { ConnectivityBanner } from '../../components/Connectivity';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import {
  agenda,
  CALENDAR_STATUS_LABELS,
  calendarStatus,
  categoryOf,
  feedPath,
  matches,
  monthGrid,
  monthRange,
  STATUS_COLOR,
  statsPath,
} from '../../lib/calendar';
import { addDays, dayKey, dayLabel, startOfDay, timeRange } from '../../lib/time';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useNow } from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

type View_ = 'agenda' | 'month' | 'upcoming';

const STAT_CARDS: {
  key: keyof CalendarStats;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'today', label: 'Today', icon: 'today-outline' },
  { key: 'upcoming', label: 'Upcoming', icon: 'arrow-forward-circle-outline' },
  { key: 'total', label: 'This month', icon: 'calendar-outline' },
  { key: 'completed', label: 'Completed', icon: 'checkmark-done-outline' },
  { key: 'pending', label: 'Pending', icon: 'hourglass-outline' },
  { key: 'rescheduled', label: 'Rescheduled', icon: 'swap-horizontal-outline' },
  { key: 'cancelled', label: 'Cancelled', icon: 'close-circle-outline' },
  { key: 'missed', label: 'Missed', icon: 'alert-circle-outline' },
  { key: 'availableSlots', label: 'Free slots (7 days)', icon: 'time-outline' },
];

/**
 * Calendar & Meetings: stats, month and agenda views, search and status filters, blocked time
 * (yours, company-wide and from SampForce). Reads are cached on the phone for offline use; changes
 * from SampForce, booking links and other devices arrive live.
 */
function Calendar() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const now = useNow();
  const [view, setView] = useState<View_>('agenda');
  const [month, setMonth] = useState(() => startOfDay(new Date()));
  const [day, setDay] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<CalendarDisplayStatus | null>(null);
  const [feed, setFeed] = useState<CalendarFeed | null>(null);
  const [stats, setStats] = useState<CalendarStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const range = useMemo(() => {
    if (view === 'month') return monthRange(month);
    const from = startOfDay(new Date());
    return { from: view === 'agenda' ? addDays(from, -7) : from, to: addDays(from, 60) };
  }, [view, month]);
  const statsRange = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    return { from: first, to: new Date(month.getFullYear(), month.getMonth() + 1, 1) };
  }, [month]);

  const load = useCallback(async () => {
    const fp = feedPath(range.from, range.to);
    const sp = statsPath(statsRange.from, statsRange.to);
    const [f, s] = await Promise.all([
      engine.scheduleCached<CalendarFeed>(fp),
      engine.scheduleCached<CalendarStats>(sp),
    ]);
    if (f) setFeed(f);
    if (s) setStats(s);
    try {
      const [f2, s2] = await Promise.all([
        engine.scheduleLoad<CalendarFeed>(fp),
        engine.scheduleLoad<CalendarStats>(sp),
      ]);
      setFeed(f2 ?? null);
      setStats(s2 ?? null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [engine, range, statsRange]);

  useEffect(() => {
    void load();
    return engine.events.on('calendar', () => void load());
  }, [engine, load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const events = useMemo(
    () => (feed?.events ?? []).filter((m) => matches(m, q, status)),
    [feed, q, status],
  );
  const blocks = useMemo(() => (q || status ? [] : (feed?.blocks ?? [])), [feed, q, status]);
  const listed = useMemo(() => {
    let list = events;
    let bl = blocks;
    if (view === 'month') {
      const k = day ?? dayKey(new Date(now));
      list = list.filter((m) => dayKey(new Date(m.startsAt)) === k);
      bl = bl.filter((b) => dayKey(new Date(b.startsAt)) === k);
    } else if (view === 'upcoming') {
      list = list.filter((m) => Date.parse(m.endsAt) > now && m.status === 'scheduled');
      bl = [];
    }
    return agenda(list, bl);
  }, [events, blocks, view, day, now]);

  const perDay = useMemo(() => {
    const out = new Map<string, Meeting[]>();
    for (const m of events) {
      const k = dayKey(new Date(m.startsAt));
      out.set(k, [...(out.get(k) ?? []), m]);
    }
    return out;
  }, [events]);
  const blockedDays = useMemo(
    () => new Set((feed?.blocks ?? []).map((b) => dayKey(new Date(b.startsAt)))),
    [feed],
  );

  const offline = engineState?.connectivity === 'offline';
  const sync = stats?.sync;

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'Calendar & Meetings',
          headerRight: () => (
            <View style={{ flexDirection: 'row' }}>
              {(
                [
                  ['link-outline', 'Share my calendar', '/booking-pages'],
                  ['remove-circle-outline', 'Block time', '/calendar/block'],
                  ['time-outline', 'Working hours', '/settings/working-hours'],
                  ['add-circle-outline', 'Schedule a meeting', '/meetings/new'],
                ] as const
              ).map(([icon, label, href]) => (
                <Pressable
                  key={href}
                  onPress={() => router.push(href)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  style={{ paddingHorizontal: 6 }}
                >
                  <Ionicons name={icon} size={23} color={c.accent} />
                </Pressable>
              ))}
            </View>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 120 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={c.accent}
          />
        }
      >
        <View style={{ paddingTop: space.sm }}>
          <ConnectivityBanner />
        </View>

        {sync?.connected ? (
          <View
            style={[
              styles.sync,
              {
                backgroundColor: alpha(sync.failed ? c.warning : c.success, 0.12),
                borderColor: alpha(sync.failed ? c.warning : c.success, 0.4),
              },
            ]}
            accessibilityLabel="SampForce sync"
          >
            <Ionicons
              name={sync.failed ? 'warning-outline' : 'sync-outline'}
              size={16}
              color={sync.failed ? c.warning : c.success}
            />
            <Text variant="label" style={{ flex: 1 }}>
              SampForce{' '}
              {sync.failed
                ? `· ${sync.failed} update${sync.failed === 1 ? '' : 's'} failed`
                : sync.pending
                  ? `· ${sync.pending} waiting`
                  : '· synced'}
            </Text>
            <Text variant="meta" tone="subtle">
              {sync.lastSuccessAt
                ? new Date(sync.lastSuccessAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'never'}
            </Text>
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.stats}
          style={{ flexGrow: 0 }}
        >
          {STAT_CARDS.map((s) => (
            <View
              key={s.key}
              style={[styles.stat, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
              accessibilityLabel={`${s.label}: ${stats ? String(stats[s.key]) : 'loading'}`}
            >
              <Ionicons name={s.icon} size={16} color={c.accent} />
              <Text variant="title">{stats ? String(stats[s.key]) : '–'}</Text>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {s.label}
              </Text>
            </View>
          ))}
        </ScrollView>

        <View style={styles.row}>
          {(['agenda', 'month', 'upcoming'] as const).map((v) => (
            <Pressable
              key={v}
              onPress={() => setView(v)}
              accessibilityRole="tab"
              accessibilityState={{ selected: view === v }}
              aria-selected={view === v}
              style={[
                styles.pill,
                {
                  backgroundColor: view === v ? alpha(c.accent, 0.16) : 'transparent',
                  borderColor: view === v ? alpha(c.accent, 0.5) : c.border,
                },
              ]}
            >
              <Text variant="label" tone={view === v ? 'accent' : 'muted'}>
                {v === 'agenda' ? 'Agenda' : v === 'month' ? 'Month' : 'Upcoming'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={[styles.search, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}>
          <Ionicons name="search" size={16} color={c.textSubtle} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search client, company or title"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Search meetings"
            style={{ flex: 1, color: c.text, paddingVertical: 8 }}
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filters}
          style={{ flexGrow: 0 }}
        >
          {CALENDAR_DISPLAY_STATUSES.map((s) => {
            const on = status === s;
            return (
              <Pressable
                key={s}
                onPress={() => setStatus(on ? null : s)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[
                  styles.chip,
                  {
                    borderColor: on ? STATUS_COLOR[s] : c.border,
                    backgroundColor: on ? alpha(STATUS_COLOR[s], 0.15) : 'transparent',
                  },
                ]}
              >
                <View style={[styles.dot, { backgroundColor: STATUS_COLOR[s] }]} />
                <Text variant="meta">{CALENDAR_STATUS_LABELS[s]}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {view === 'month' ? (
          <View style={{ paddingHorizontal: space.lg }}>
            <View style={styles.monthHead}>
              <Pressable
                onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                accessibilityLabel="Previous month"
                hitSlop={8}
              >
                <Ionicons name="chevron-back" size={22} color={c.accent} />
              </Pressable>
              <Text variant="heading">
                {month.toLocaleDateString([], { month: 'long', year: 'numeric' })}
              </Text>
              <Pressable
                onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                accessibilityLabel="Next month"
                hitSlop={8}
              >
                <Ionicons name="chevron-forward" size={22} color={c.accent} />
              </Pressable>
            </View>
            <View style={styles.grid}>
              {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
                <Text key={i} variant="overline" tone="subtle" style={styles.cellHead}>
                  {d}
                </Text>
              ))}
              {monthGrid(month).map((d) => {
                const k = dayKey(d);
                const list = perDay.get(k) ?? [];
                const sel = (day ?? dayKey(new Date(now))) === k;
                const inMonth = d.getMonth() === month.getMonth();
                return (
                  <Pressable
                    key={k}
                    onPress={() => setDay(k)}
                    accessibilityLabel={`${dayLabel(d)}, ${list.length} meeting${list.length === 1 ? '' : 's'}`}
                    style={[
                      styles.cell,
                      {
                        backgroundColor: sel ? alpha(c.accent, 0.16) : 'transparent',
                        borderColor: sel ? c.accent : 'transparent',
                        opacity: inMonth ? 1 : 0.4,
                      },
                    ]}
                  >
                    <Text variant="label" tone={k === dayKey(new Date(now)) ? 'accent' : 'default'}>
                      {d.getDate()}
                    </Text>
                    <View style={styles.dots}>
                      {list.slice(0, 3).map((m) => (
                        <View
                          key={m.meetingId}
                          style={[styles.dot, { backgroundColor: STATUS_COLOR[calendarStatus(m)] }]}
                        />
                      ))}
                      {blockedDays.has(k) ? (
                        <View style={[styles.dot, { backgroundColor: c.textSubtle }]} />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {error && !feed ? (
          <Text tone="danger" style={{ padding: space.lg }}>
            {error}
          </Text>
        ) : null}

        <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
          {listed.length === 0 && feed ? (
            <View style={styles.empty}>
              <Ionicons name="calendar-clear-outline" size={36} color={c.textSubtle} />
              <Text tone="muted" style={{ textAlign: 'center' }}>
                {q || status ? 'No meetings match.' : 'Nothing scheduled here.'}
              </Text>
            </View>
          ) : !feed ? (
            <Text tone="muted" style={{ padding: space.lg, textAlign: 'center' }}>
              {offline
                ? 'Your calendar loads when you are online, then stays on this phone.'
                : 'Loading your calendar…'}
            </Text>
          ) : null}
          {listed.map(([k, items]) => (
            <View key={k} style={{ gap: space.sm }}>
              <Text variant="overline" tone="subtle" style={{ marginTop: space.md }}>
                {dayLabel(new Date(items[0]!.at), new Date(now))}
              </Text>
              {items.map((it) =>
                it.kind === 'block' ? (
                  <View
                    key={it.b.blockId}
                    style={[
                      styles.card,
                      { borderColor: c.border, backgroundColor: c.surfaceSunken },
                    ]}
                  >
                    <Ionicons
                      name={
                        it.b.source === 'sampforce' ? 'briefcase-outline' : 'remove-circle-outline'
                      }
                      size={18}
                      color={c.textSubtle}
                    />
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyStrong">{it.b.title || 'Busy'}</Text>
                      <Text variant="meta" tone="muted">
                        {it.b.allDay ? 'All day' : timeRange(it.b.startsAt, it.b.endsAt)} ·{' '}
                        {it.b.source === 'sampforce'
                          ? 'Blocked in SampForce'
                          : it.b.userId
                            ? 'Blocked'
                            : 'Company-wide'}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <EventRow key={it.m.meetingId} m={it.m} />
                ),
              )}
            </View>
          ))}
          {feed?.holidays.length && view !== 'upcoming' ? (
            <Text variant="meta" tone="subtle" style={{ marginTop: space.md }}>
              Days off: {feed.holidays.map((h) => h.label || h.date).join(', ')}
            </Text>
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

function EventRow({ m }: { m: Meeting }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const st = calendarStatus(m);
  const cat = categoryOf(m);
  const client = m.calendar?.client;
  const sync = m.calendar?.sync.state;
  return (
    <Pressable
      onPress={() => router.push(`/meeting/${m.meetingId}`)}
      accessibilityRole="button"
      accessibilityLabel={`${m.title}, ${timeRange(m.startsAt, m.endsAt)}, ${CALENDAR_STATUS_LABELS[st]}`}
      style={[styles.card, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
    >
      <View style={[styles.bar, { backgroundColor: cat.color }]} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {m.title}
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {timeRange(m.startsAt, m.endsAt)} · {cat.label}
          {client?.company || client?.name ? ` · ${client.company || client.name}` : ''}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={[styles.dot, { backgroundColor: STATUS_COLOR[st] }]} />
          <Text variant="meta">{CALENDAR_STATUS_LABELS[st]}</Text>
          {m.calendar?.source === 'sampforce' ? (
            <Text variant="meta" tone="subtle">
              · SampForce
            </Text>
          ) : m.calendar?.source === 'booking' ? (
            <Text variant="meta" tone="subtle">
              · Booking link
            </Text>
          ) : null}
          {sync === 'failed' || sync === 'action_required' ? (
            <Ionicons name="warning" size={14} color={c.warning} accessibilityLabel="Sync failed" />
          ) : null}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textSubtle} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sync: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.lg,
    marginTop: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stats: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  stat: {
    width: 112,
    gap: 2,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.lg,
    marginTop: space.md,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  filters: { gap: space.xs, paddingHorizontal: space.lg, paddingVertical: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  monthHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.sm,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cellHead: { width: `${100 / 7}%`, textAlign: 'center', paddingVertical: 4 },
  cell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  dots: { flexDirection: 'row', gap: 2, height: 7 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  empty: { alignItems: 'center', gap: space.md, padding: space.xxl },
});

export default withSection('meetings', Calendar);
