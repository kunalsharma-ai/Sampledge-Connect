import { Ionicons } from '@expo/vector-icons';
import {
  CALENDY_LAYERS,
  addDaysYmd,
  calendyDate,
  calendyMonthDays,
  calendyType,
  daysBetweenYmd,
  describeCalendyRepeat,
  nextWorldOccurrence,
  worldAudience,
  worldCategory,
  type CalendyEvent,
  type CalendyItem,
  type CalendyPrefs,
  type WorldEvent,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import { useNow } from '../../state/hooks';
import { calendarFormat, clockText, dayText } from '../../state/useCalendy';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { CalendyRow, Pills } from '../Calendy';
import { Text } from '../Text';

/** The views of My Calendar that came with worldwide events (docs/my-calendy.md → Views). */

const isWeekend = (d: string, p: Pick<CalendyPrefs, 'weekendDays'>) =>
  p.weekendDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay());

/** What is behind the calendar: the person's choice in the settings. */
export function Backdrop({ kind }: { kind: CalendyPrefs['look']['backdrop'] }) {
  const { theme } = useTheme();
  if (kind === 'plain') return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
      {kind === 'paper' ? (
        <View style={{ flex: 1, backgroundColor: alpha('#F5E6C8', theme.dark ? 0.07 : 0.4) }} />
      ) : kind === 'glow' ? (
        <LinearGradient
          colors={[alpha('#10B981', 0.16), 'transparent', alpha('#F59E0B', 0.14)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ flex: 1 }}
        />
      ) : (
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern id="cy-dots" width="18" height="18" patternUnits="userSpaceOnUse">
              <Circle cx="2" cy="2" r="1.1" fill={theme.colors.text} fillOpacity="0.14" />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#cy-dots)" />
        </Svg>
      )}
    </View>
  );
}

/** One small month of the year; drawn again only when something in it changes. */
const SmallMonth = memo(function SmallMonth({
  first,
  today,
  prefs,
  byDay,
  width,
  onMonth,
  onDay,
}: {
  first: string;
  today: string;
  prefs: CalendyPrefs;
  byDay: Map<string, CalendyItem[]>;
  width: number;
  onMonth: (d: string) => void;
  onDay: (d: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const month = first.slice(0, 7);
  const days = calendyMonthDays(first, prefs.weekStart);
  const cell = width / 7;
  const count = days
    .filter((d) => d.startsWith(month))
    .reduce((n, d) => n + (byDay.get(d) ?? []).filter((i) => !i.special).length, 0);
  return (
    <View style={{ width }}>
      <Pressable
        onPress={() => onMonth(first)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${dayText(first, { month: 'long', year: 'numeric' })}`}
        style={{ flexDirection: 'row', alignItems: 'baseline', paddingVertical: 4 }}
      >
        <Text
          variant="bodyStrong"
          tone={today.startsWith(month) ? 'accent' : 'default'}
          style={{ flex: 1 }}
        >
          {dayText(first, { month: 'long' })}
        </Text>
        {count ? (
          <Text variant="meta" tone="muted">
            {count}
          </Text>
        ) : null}
      </Pressable>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {days.map((d) => {
          if (!d.startsWith(month))
            return <View key={d} style={{ width: cell, height: cell + 3 }} />;
          const items = (byDay.get(d) ?? []).filter((i) => !i.special || i.special.major);
          const busy = Math.min(4, items.filter((i) => !i.special).length);
          return (
            <Pressable
              key={d}
              onPress={() => onDay(d)}
              accessibilityRole="button"
              accessibilityLabel={`${dayText(d, { day: 'numeric', month: 'long' })}, ${items.length} entries`}
              style={{
                width: cell,
                height: cell + 3,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 6,
                backgroundColor:
                  d === today ? c.accent : busy ? alpha(c.accent, 0.08 + busy * 0.08) : undefined,
              }}
            >
              <Text
                maxFontSizeMultiplier={1.1}
                tone={d === today ? 'onAccent' : 'default'}
                style={{ fontSize: 10.5, lineHeight: 13 }}
              >
                {Number(d.slice(8))}
              </Text>
              <View style={{ flexDirection: 'row', gap: 1.5, height: 3.5 }}>
                {[...new Set(items.map((i) => i.color))].slice(0, 3).map((x) => (
                  <View
                    key={x}
                    style={{
                      width: 3.5,
                      height: 3.5,
                      borderRadius: 2,
                      backgroundColor: d === today ? c.onAccent : x,
                    }}
                  />
                ))}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

/** A year at a glance: every day shaded by how full it is, with its colours. */
export function YearView({
  date,
  ...rest
}: {
  date: string;
  today: string;
  prefs: CalendyPrefs;
  byDay: Map<string, CalendyItem[]>;
  onMonth: (d: string) => void;
  onDay: (d: string) => void;
}) {
  const { width } = useWindowDimensions();
  const cols = width >= 900 ? 4 : width >= 600 ? 3 : 2;
  const gap = 18;
  const each = (Math.min(width, 1200) - space.lg * 2 - gap * (cols - 1)) / cols;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }} testID="calendy-year">
      {Array.from({ length: 12 }, (_, m) => (
        <SmallMonth
          key={m}
          first={`${date.slice(0, 4)}-${String(m + 1).padStart(2, '0')}-01`}
          width={Math.floor(each)}
          {...rest}
        />
      ))}
    </View>
  );
}

const DAY = 74;
const NAMES = 108;
/** The four weeks the timeline shows. */
export const ganttDays = (date: string, weekStart: number) => {
  const back = (new Date(`${date}T00:00:00Z`).getUTCDay() - weekStart + 7) % 7;
  return Array.from({ length: 28 }, (_, i) => addDaysYmd(date, i - back));
};

/** Weeks side by side: each calendar on its own line, long events as bars across their days. */
export function GanttView({
  days,
  today,
  prefs,
  items,
  onOpen,
}: {
  days: string[];
  today: string;
  prefs: CalendyPrefs;
  items: CalendyItem[];
  onOpen: (i: CalendyItem) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const scroll = useRef<ScrollViewInstance>(null);
  const from = days[0]!;
  const end = days[days.length - 1]!;
  useEffect(() => {
    const at = Math.max(0, days.indexOf(today) - 1) * DAY;
    const t = setTimeout(() => scroll.current?.scrollTo({ x: at, animated: false }), 50);
    return () => clearTimeout(t);
    // Only when other weeks open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);
  const rows = [
    ...CALENDY_LAYERS,
    { id: 'special' as const, label: 'Special days', hint: '', color: '#EA580C' },
  ].flatMap((l) => {
    const mine = items.filter((i) => i.layer === l.id && i.lastDate >= from && i.date <= end);
    if (!mine.length) return [];
    // Bars that overlap go on lines of their own.
    const lines: CalendyItem[][] = [];
    for (const i of mine) {
      const line = lines.find((x) => x[x.length - 1]!.lastDate < i.date);
      if (line) line.push(i);
      else lines.push([i]);
    }
    return [{ ...l, lines, height: lines.length * 34 + 14 }];
  });
  if (!rows.length) return <Text tone="muted">Nothing in these weeks.</Text>;
  return (
    <View
      style={[styles.gantt, { borderColor: c.border, backgroundColor: c.surface }]}
      testID="calendy-gantt"
    >
      <View style={{ width: NAMES, borderRightWidth: 1, borderColor: c.border }}>
        <View style={{ height: 38 }} />
        {rows.map((r) => (
          <View key={r.id} style={[styles.ganttName, { height: r.height, borderColor: c.border }]}>
            <View style={[styles.dot, { backgroundColor: r.color }]} />
            <Text variant="meta" style={{ flex: 1 }}>
              {r.label}
            </Text>
          </View>
        ))}
      </View>
      <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator>
        <View>
          <View style={{ flexDirection: 'row', height: 38 }}>
            {days.map((d) => (
              <View
                key={d}
                style={[
                  styles.ganttDay,
                  { borderColor: c.border },
                  d === today
                    ? { backgroundColor: c.accent }
                    : isWeekend(d, prefs) && { backgroundColor: alpha('#D97706', 0.1) },
                ]}
              >
                <Text variant="meta" tone={d === today ? 'onAccent' : 'muted'}>
                  {dayText(d, { weekday: 'short', day: 'numeric' })}
                </Text>
              </View>
            ))}
          </View>
          {rows.map((r) => (
            <View
              key={r.id}
              style={{
                height: r.height,
                width: days.length * DAY,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderColor: c.border,
              }}
            >
              {r.lines.flatMap((line, n) =>
                line.map((i) => {
                  const a = Math.max(0, daysBetweenYmd(from, i.date));
                  const b = Math.min(days.length - 1, daysBetweenYmd(from, i.lastDate));
                  return (
                    <Pressable
                      key={i.key}
                      onPress={() => onOpen(i)}
                      accessibilityRole="button"
                      accessibilityLabel={`${i.title}, ${dayText(i.date, { day: 'numeric', month: 'long' })}`}
                      style={[
                        styles.bar,
                        {
                          left: a * DAY + 3,
                          width: (b - a + 1) * DAY - 6,
                          top: 7 + n * 34,
                          backgroundColor: alpha(i.color, theme.dark ? 0.38 : 0.22),
                          borderLeftColor: i.color,
                          opacity: i.declined || i.cancelled || i.done ? 0.5 : 1,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 11.5, lineHeight: 15 }} numberOfLines={1}>
                        {i.emoji} {i.title}
                      </Text>
                    </Pressable>
                  );
                }),
              )}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

/** A week as pages of cards: what each day holds, in full; swipe to the next day. */
export function ScheduleView({
  days,
  today,
  prefs,
  byDay,
  clashing,
  onOpen,
  onAdd,
}: {
  days: string[];
  today: string;
  prefs: CalendyPrefs;
  byDay: Map<string, CalendyItem[]>;
  clashing: Set<string>;
  onOpen: (i: CalendyItem) => void;
  onAdd?: (d: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { width } = useWindowDimensions();
  const each = Math.min(300, width * 0.78);
  const scroll = useRef<ScrollViewInstance>(null);
  const first = days[0]!;
  useEffect(() => {
    const at = Math.max(0, days.indexOf(today));
    const t = setTimeout(
      () => scroll.current?.scrollTo({ x: at * (each + space.md), animated: false }),
      50,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);
  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={each + space.md}
      decelerationRate="fast"
      contentContainerStyle={{ gap: space.md, padding: space.lg }}
      testID="calendy-schedule"
    >
      {days.map((d) => {
        const items = byDay.get(d) ?? [];
        return (
          <View
            key={d}
            style={[
              styles.column,
              {
                width: each,
                borderColor: d === today ? c.accent : c.border,
                backgroundColor: isWeekend(d, prefs)
                  ? alpha('#D97706', theme.dark ? 0.1 : 0.07)
                  : alpha(c.surface, 0.7),
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <View
                style={[styles.date, { backgroundColor: d === today ? c.accent : c.surfaceSunken }]}
              >
                <Text variant="heading" tone={d === today ? 'onAccent' : 'default'}>
                  {Number(d.slice(8))}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{dayText(d, { weekday: 'long' })}</Text>
                <Text variant="meta" tone="muted">
                  {items.length ? `${items.length} planned` : 'Free'}
                </Text>
              </View>
              {onAdd ? (
                <Pressable
                  onPress={() => onAdd(d)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Add on ${dayText(d, { weekday: 'long', day: 'numeric', month: 'long' })}`}
                >
                  <Ionicons name="add-circle-outline" size={24} color={c.accent} />
                </Pressable>
              ) : null}
            </View>
            <ScrollView
              nestedScrollEnabled
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: space.sm, paddingBottom: 90 }}
            >
              {items.map((i) => (
                <CalendyRow
                  key={i.key}
                  item={i}
                  clash={clashing.has(i.key)}
                  onOpen={() => onOpen(i)}
                />
              ))}
            </ScrollView>
          </View>
        );
      })}
    </ScrollView>
  );
}

/** The day it is on next, on the reader's calendar. */
const nextDay = (e: CalendyEvent | WorldEvent, now: Date) => {
  const next = nextWorldOccurrence(e, now);
  return next ? (e.allDay ? next.date : calendyDate(next.start, calendarFormat.zone)) : null;
};
type Row =
  | { id: string; kind: 'mine'; e: CalendyEvent; next: string | null }
  | { id: string; kind: 'world'; e: WorldEvent; next: string | null };
type Shelf = 'coming' | 'past' | 'archived';

/** Every event as a list, to look things up and tidy: put away, export, delete. */
export function ListView({
  events,
  world,
  query,
  me,
  onOpenEvent,
  onOpenWorld,
  onArchive,
  onDelete,
  onExport,
}: {
  events: CalendyEvent[];
  world: WorldEvent[];
  query: string;
  me: string;
  onOpenEvent: (e: CalendyEvent, date: string) => void;
  onOpenWorld: (e: WorldEvent) => void;
  onArchive: (e: CalendyEvent[], on: boolean) => void;
  onDelete: (e: CalendyEvent[]) => void;
  onExport: (e: (CalendyEvent | WorldEvent)[]) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const minute = Math.floor(useNow() / 60_000);
  const [shelf, setShelf] = useState<Shelf>('coming');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [asking, setAsking] = useState(false);
  const clear = () => {
    setPicked(new Set());
    setAsking(false);
  };
  useEffect(clear, [shelf, query]);
  const rows = useMemo(() => {
    const at = new Date(minute * 60_000);
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (...t: string[]) => words.every((w) => t.join(' ').toLowerCase().includes(w));
    const all: Row[] = [
      ...events
        .filter((e) =>
          hit(e.title, e.description, e.location, calendyType(e.type).label, e.ownerName),
        )
        .map((e) => ({ id: e.eventId, kind: 'mine' as const, e, next: nextDay(e, at) })),
      ...world
        .filter((e) =>
          hit(
            e.title,
            e.description,
            e.location,
            worldCategory(e.category).label,
            e.organizer.name,
          ),
        )
        .map((e) => ({ id: e.eventId, kind: 'world' as const, e, next: nextDay(e, at) })),
    ];
    const by: Record<Shelf, Row[]> = { coming: [], past: [], archived: [] };
    for (const r of all)
      by[r.kind === 'mine' && r.e.archived ? 'archived' : r.next ? 'coming' : 'past'].push(r);
    by.coming.sort(
      (a, b) => a.next!.localeCompare(b.next!) || (a.e.time ?? '').localeCompare(b.e.time ?? ''),
    );
    by.past.sort((a, b) => b.e.date.localeCompare(a.e.date));
    by.archived.sort((a, b) => b.e.date.localeCompare(a.e.date));
    return by;
  }, [events, world, query, minute]);
  const list = rows[shelf];
  const chosen = list.filter((r) => picked.has(r.id));
  const own = chosen.flatMap((r) => (r.kind === 'mine' && r.e.ownerId === me ? [r.e] : []));
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  return (
    <FlatList
      data={list}
      keyExtractor={(r) => r.id}
      testID="calendy-list"
      contentContainerStyle={{ padding: space.lg, paddingBottom: 130, gap: space.sm }}
      ListHeaderComponent={
        <View style={{ gap: space.sm, paddingBottom: space.sm }}>
          <Pills
            radio
            label="Which events"
            options={(
              [
                ['coming', 'Coming up'],
                ['past', 'Past'],
                ['archived', 'Archived'],
              ] as const
            ).map(([id, label]) => ({
              id: id as Shelf,
              label: rows[id].length ? `${label} (${rows[id].length})` : label,
            }))}
            picked={[shelf]}
            onToggle={setShelf}
          />
          {chosen.length ? (
            <View style={{ gap: space.sm }}>
              <Text variant="label">{chosen.length} selected</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                <Button
                  title="Export"
                  kind="quiet"
                  icon="download-outline"
                  onPress={() => {
                    onExport(chosen.map((r) => r.e));
                    clear();
                  }}
                />
                {own.length ? (
                  <>
                    <Button
                      title={shelf === 'archived' ? 'Bring back' : 'Archive'}
                      kind="quiet"
                      icon="archive-outline"
                      onPress={() => {
                        onArchive(own, shelf !== 'archived');
                        clear();
                      }}
                    />
                    <Button
                      title={asking ? `Delete ${own.length} for good` : 'Delete'}
                      kind="danger"
                      icon="trash-outline"
                      onPress={() => {
                        if (!asking) return setAsking(true);
                        onDelete(own);
                        clear();
                      }}
                    />
                  </>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <Text tone="muted" style={{ textAlign: 'center', padding: 30 }}>
          {query
            ? 'Nothing matches. Try fewer or other words.'
            : shelf === 'archived'
              ? 'Archive an event to take it off your calendar without deleting it.'
              : 'Your events show here as a list.'}
        </Text>
      }
      renderItem={({ item: r }) => {
        const date = r.next ?? r.e.date;
        const kind =
          r.kind === 'mine'
            ? calendyType(r.e.type)
            : { ...worldCategory(r.e.category), label: worldAudience(r.e.audience.kind).short };
        const on = picked.has(r.id);
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Pressable
              onPress={() => toggle(r.id)}
              hitSlop={8}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              accessibilityLabel={`Select ${r.e.title}`}
            >
              <Ionicons
                name={on ? 'checkbox' : 'square-outline'}
                size={22}
                color={on ? c.accent : c.textSubtle}
              />
            </Pressable>
            <Pressable
              onPress={() => (r.kind === 'mine' ? onOpenEvent(r.e, date) : onOpenWorld(r.e))}
              accessibilityRole="button"
              testID="calendy-list-row"
              style={[
                styles.listRow,
                {
                  borderColor: c.border,
                  borderLeftColor: r.e.color,
                  backgroundColor: c.surface,
                },
              ]}
            >
              <Text style={{ fontSize: 21 }}>{kind.emoji}</Text>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {r.e.title}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={2}>
                  {dayText(date, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                  {r.e.time && r.e.timeZone === calendarFormat.zone
                    ? `, ${clockText(r.e.time)}`
                    : ''}
                  {r.e.repeat ? ` · ${describeCalendyRepeat(r.e.repeat, r.e.date)}` : ''}
                  {` · ${kind.label}`}
                </Text>
              </View>
            </Pressable>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  dot: { width: 9, height: 9, borderRadius: 5, marginTop: 4 },
  gantt: {
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  ganttName: {
    flexDirection: 'row',
    gap: 6,
    padding: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  ganttDay: {
    width: DAY,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  bar: {
    position: 'absolute',
    height: 29,
    justifyContent: 'center',
    borderRadius: 8,
    borderLeftWidth: 3,
    paddingHorizontal: 6,
  },
  column: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: space.md,
    gap: space.md,
  },
  date: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 4,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
});
