import { Ionicons } from '@expo/vector-icons';
import {
  SPECIAL_DAY_KIND_LABELS,
  addDaysYmd,
  addMonthsYmd,
  calendyDate,
  calendyInstant,
  calendyMonthDays,
  calendyReminderLabel,
  calendySlots,
  describeCalendyRepeat,
  uuidv7,
  type CalendyEvent,
  type CalendyItem,
  type CalendyPrefs,
  type CreateCalendyEvent,
  type SpecialDay,
} from '@sampledge/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNow } from '../state/hooks';
import { calendarFormat, clockText, dayText, timeText, type Calendy } from '../state/useCalendy';
import { exportEvents } from '../lib/calendarFiles';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { PersonAvatar } from './Avatar';
import { Button } from './Button';
import { FileLinks } from './calendar/Fields';
import { Text } from './Text';
import { openAddress } from '../lib/openAddress';

const HOUR = 52;
/** Official holiday: a dot. Cultural occasion: a ring. International observance: a diamond. */
export function KindMark({ kind, size = 9 }: { kind: SpecialDay['kind']; size?: number }) {
  const base = { width: size, height: size };
  return kind === 'official' ? (
    <View style={[base, { borderRadius: size, backgroundColor: '#DC2626' }]} />
  ) : kind === 'cultural' ? (
    <View style={[base, { borderRadius: size, borderWidth: 2, borderColor: '#EA580C' }]} />
  ) : (
    <View
      style={[
        base,
        { borderRadius: 2, backgroundColor: '#A74F21', transform: [{ rotate: '45deg' }] },
      ]}
    />
  );
}

export function KindLegend() {
  return (
    <View style={styles.legend}>
      {(['official', 'cultural', 'observance'] as const).map((k) => (
        <View key={k} style={styles.inline}>
          <KindMark kind={k} />
          <Text variant="meta" tone="muted">
            {SPECIAL_DAY_KIND_LABELS[k]}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A month: weekends tinted, special days marked, up to three colours for what is on. */
export function CalendyMonth({
  date,
  selected,
  today,
  prefs,
  byDay,
  onPick,
}: {
  /** Any day of the month to draw. */
  date: string;
  selected: string;
  today: string;
  prefs: Pick<CalendyPrefs, 'weekStart' | 'weekendDays'>;
  byDay?: Map<string, CalendyItem[]>;
  onPick: (d: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const days = calendyMonthDays(date, prefs.weekStart);
  // A last row that is all next month is left out.
  const shown = days[35]!.slice(0, 7) === date.slice(0, 7) ? days : days.slice(0, 35);
  const weekend = (d: string) => prefs.weekendDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay());
  return (
    <View style={styles.grid}>
      {days.slice(0, 7).map((d) => (
        <Text
          key={d}
          variant="overline"
          tone={weekend(d) ? 'accent' : 'subtle'}
          style={styles.cellHead}
        >
          {dayText(d, { weekday: 'short' }).slice(0, 3)}
        </Text>
      ))}
      {shown.map((d) => {
        const items = byDay?.get(d) ?? [];
        const special = items.find((i) => i.special)?.special;
        const on = d === selected;
        const mine = items.filter((i) => !i.special && !i.declined);
        return (
          <Pressable
            key={d}
            onPress={() => onPick(d)}
            testID={`calendy-day-${d}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={[
              dayText(d, { weekday: 'long', day: 'numeric', month: 'long' }),
              ...items.map((i) => i.title),
            ].join(', ')}
            style={[
              styles.cell,
              {
                backgroundColor: on
                  ? alpha(c.accent, 0.2)
                  : weekend(d)
                    ? alpha('#D97706', theme.dark ? 0.12 : 0.08)
                    : 'transparent',
                borderColor: on ? c.accent : 'transparent',
                opacity: d.slice(0, 7) === date.slice(0, 7) ? 1 : 0.35,
              },
            ]}
          >
            <View style={[styles.num, d === today && { backgroundColor: c.accent }]}>
              <Text
                variant="label"
                tone={d === today ? 'onAccent' : 'default'}
                style={
                  d !== today && special?.kind === 'official' ? { color: c.danger } : undefined
                }
              >
                {Number(d.slice(8))}
              </Text>
            </View>
            <View style={styles.marks}>
              {special ? <KindMark kind={special.kind} size={7} /> : null}
              {mine.slice(0, special ? 2 : 3).map((i) => (
                <View key={i.key} style={[styles.dot, { backgroundColor: i.color }]} />
              ))}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const metaOf = (i: CalendyItem) =>
  [
    i.special ? SPECIAL_DAY_KIND_LABELS[i.special.kind] : i.time ? clockText(i.time) : 'All day',
    i.event?.location || i.world?.location,
    i.cancelled ? 'Cancelled' : i.done ? 'Done' : '',
    i.asked ? 'Answer the invitation' : i.declined ? 'You said no' : '',
  ]
    .filter(Boolean)
    .join(' · ');

export function CalendyRow({
  item,
  onOpen,
  clash = false,
  compact = false,
}: {
  item: CalendyItem;
  onOpen: () => void;
  /** Something else is on at the same time. */
  clash?: boolean;
  compact?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onOpen}
      testID="calendy-item"
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${metaOf(item)}`}
      style={[
        styles.row,
        {
          backgroundColor: c.surface,
          borderColor: c.border,
          borderLeftColor: item.color,
          borderStyle: item.asked ? 'dashed' : 'solid',
          opacity: item.declined || item.done || item.cancelled ? 0.55 : 1,
        },
        compact && { paddingVertical: 3 },
      ]}
    >
      <Text style={{ fontSize: compact ? 16 : 22 }}>{item.emoji}</Text>
      <View style={{ flex: 1 }}>
        <Text
          variant={compact ? 'label' : 'bodyStrong'}
          numberOfLines={1}
          style={item.done || item.cancelled ? { textDecorationLine: 'line-through' } : undefined}
        >
          {item.title}
        </Text>
        <View style={styles.inline}>
          {item.special ? <KindMark kind={item.special.kind} size={8} /> : null}
          <Text variant="meta" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
            {metaOf(item)}
          </Text>
          {item.event?.repeat ? <Ionicons name="repeat" size={13} color={c.textMuted} /> : null}
          {item.event?.reminders.length ? (
            <Ionicons name="notifications-outline" size={13} color={c.textMuted} />
          ) : null}
          {clash ? (
            <Text variant="meta" style={{ color: c.warning, fontWeight: '700' }}>
              Clash
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

/** One day by the hour. Things at the same time sit side by side, never on top of each other. */
export function CalendyDay({
  date,
  today,
  items,
  onOpen,
  onAdd,
  onMove,
}: {
  date: string;
  today: string;
  items: CalendyItem[];
  onOpen: (i: CalendyItem) => void;
  onAdd: (time: string) => void;
  /** Hold an event and drag it to another time; undefined = it can't be moved. */
  onMove: (i: CalendyItem) => ((time: string) => void) | undefined;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const now = useNow();
  const clock = hmIn(new Date(now), calendarFormat.zone).split(':').map(Number) as [number, number];
  const scroll = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const slots = calendySlots(items, date, calendarFormat.zone);
  const first = slots.length ? Math.min(...slots.map((s) => s.top)) : 9 * 60;
  const start = date === today ? Math.min(first, clock[0] * 60) : first;
  useEffect(() => {
    const t = setTimeout(
      () => scroll.current?.scrollTo({ y: Math.max(0, (start / 60) * HOUR - 24), animated: false }),
      50,
    );
    return () => clearTimeout(t);
    // Only when another day opens, never while someone scrolls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);
  const line = ((clock[0] * 60 + clock[1]) / 60) * HOUR;
  return (
    <View style={{ flex: 1 }} testID="calendy-timeline">
      <View style={{ paddingHorizontal: space.lg, gap: space.xs }}>
        {items
          .filter((i) => i.allDay)
          .map((i) => (
            <CalendyRow key={i.key} item={i} onOpen={() => onOpen(i)} />
          ))}
      </View>
      <ScrollView ref={scroll} contentContainerStyle={{ paddingBottom: 110 }}>
        <View style={{ height: HOUR * 24, marginTop: 8 }}>
          {Array.from({ length: 24 }, (_, h) => (
            <Pressable
              key={h}
              onPress={() => onAdd(`${String(h).padStart(2, '0')}:00`)}
              accessibilityRole="button"
              accessibilityLabel={`Add an event at ${clockText(`${String(h).padStart(2, '0')}:00`)}`}
              style={[styles.hour, { top: h * HOUR, borderColor: c.border }]}
            >
              <Text variant="meta" tone="subtle" style={styles.hourText}>
                {clockText(`${String(h).padStart(2, '0')}:00`).replace(':00', '')}
              </Text>
            </Pressable>
          ))}
          <View
            style={styles.lanes}
            pointerEvents="box-none"
            onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          >
            {slots.map((s) => {
              const w = width / s.lanes;
              const h = ((s.bottom - s.top) / 60) * HOUR - 2;
              return (
                <Slot
                  key={s.item.key}
                  item={s.item}
                  top={s.top}
                  onOpen={() => onOpen(s.item)}
                  onMove={s.item.date === date ? onMove(s.item) : undefined}
                  small={s.lanes > 2}
                  style={{ left: s.lane * w, width: w - 4, height: h }}
                />
              );
            })}
          </View>
          {date === today ? (
            <View
              pointerEvents="none"
              style={[styles.nowLine, { top: line, backgroundColor: c.danger }]}
            />
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

/** A timed entry of the day; hold it and drag to another quarter of an hour. */
function Slot({
  item,
  top,
  style,
  small,
  onOpen,
  onMove,
}: {
  item: CalendyItem;
  /** Minutes from midnight. */
  top: number;
  style: { left: number; width: number; height: number };
  small: boolean;
  onOpen: () => void;
  onMove?: (time: string) => void;
}) {
  const { theme } = useTheme();
  const y = useSharedValue(0);
  const up = useSharedValue(0);
  const [to, setTo] = useState<number | null>(null);
  useEffect(() => {
    y.value = 0;
  }, [top, y]);
  const snap = (dy: number) =>
    Math.max(0, Math.min(1425, Math.round((top + (dy / HOUR) * 60) / 15) * 15));
  const hm = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const drag = Gesture.Pan()
    .runOnJS(true)
    .enabled(!!onMove)
    .activateAfterLongPress(300)
    .onStart(() => {
      up.value = withTiming(1, { duration: 120 });
      setTo(top);
    })
    .onUpdate((e) => {
      const m = snap(e.translationY);
      y.value = ((m - top) / 60) * HOUR;
      setTo(m);
    })
    .onEnd((e) => {
      const m = snap(e.translationY);
      if (m !== top) onMove?.(hm(m));
      y.value = withTiming(0, { duration: 160 });
    })
    .onFinalize(() => {
      up.value = withTiming(0, { duration: 120 });
      setTo(null);
    });
  const moving = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value }, { scale: 1 + up.value * 0.03 }],
    zIndex: up.value > 0 ? 10 : 0,
  }));
  return (
    <GestureDetector gesture={drag}>
      <Animated.View
        style={[
          styles.slot,
          style,
          {
            top: (top / 60) * HOUR,
            backgroundColor: to === null ? alpha(item.color, theme.dark ? 0.35 : 0.2) : item.color,
            borderColor: alpha(item.color, 0.6),
            borderLeftColor: item.color,
            opacity: item.declined || item.done || item.cancelled ? 0.5 : 1,
          },
          moving,
        ]}
      >
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={`${item.title}, ${metaOf(item)}`}
          accessibilityHint={onMove ? 'Hold and drag to move it to another time' : undefined}
          style={{ flex: 1 }}
        >
          <Text
            variant="meta"
            style={[{ fontWeight: '600' }, to !== null && { color: '#fff' }]}
            numberOfLines={1}
          >
            {to !== null ? `${clockText(hm(to))} ` : small ? '' : `${item.emoji} `}
            {item.title}
          </Text>
          {style.height > 38 ? (
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {metaOf(item)}
            </Text>
          ) : null}
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

const hmIn = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);

/** The same event again, as a new one. */
const copyOf = (e: CalendyEvent): Omit<CreateCalendyEvent, 'eventId'> => ({
  title: e.title,
  type: e.type,
  color: e.color,
  description: e.description,
  location: e.location,
  link: e.link,
  allDay: e.allDay,
  date: e.date,
  time: e.time,
  durationMinutes: e.durationMinutes,
  days: e.days,
  timeZone: e.timeZone,
  repeat: e.repeat,
  reminders: e.reminders,
  guestIds: e.guests.map((g) => g.userId),
});
/**
 * Moves one of your events to another moment: that day only when it repeats, so the rest of the
 * series stays where it is.
 */
export function moveEvent(calendy: Calendy, item: CalendyItem, start: Date): void {
  const e = item.event!;
  const to = e.allDay
    ? { date: calendyDate(start, calendarFormat.zone), time: null }
    : { date: calendyDate(start, e.timeZone), time: hmIn(start, e.timeZone) };
  if (e.repeat) {
    void calendy.actions.skip(e, item.occurrence!);
    void calendy.actions.create({ ...copyOf(e), ...to, repeat: null, eventId: uuidv7() });
  } else void calendy.actions.update(e.eventId, to);
}

/** Everything about one item, with what you may do with it. */
export function CalendyItemSheet({
  item,
  calendy,
  nameOf,
  onClose,
  onEdit,
  onOpenMeeting,
  onOpenBirthday,
  onOpenJourney,
  onDuplicate,
  onNote,
}: {
  item: CalendyItem | null;
  calendy: Calendy;
  nameOf: (id: string) => string;
  onClose: () => void;
  onEdit: (i: CalendyItem, only: boolean) => void;
  onOpenMeeting: (id: string) => void;
  onOpenBirthday: (userId: string) => void;
  onOpenJourney: (goalId: string) => void;
  onDuplicate: (e: CalendyEvent) => void;
  onNote: (n: { text: string; bad?: boolean; action?: { label: string; go: () => void } }) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const [ask, setAsk] = useState<'edit' | 'delete' | 'postpone' | null>(null);
  const key = item?.key;
  useEffect(() => setAsk(null), [key]);
  if (!item) return null;
  // The latest copy: an answer given here shows at once.
  const e = item.event
    ? (calendy.events.find((x) => x.eventId === item.event!.eventId) ?? item.event)
    : null;
  const owner = !!e && e.ownerId === calendy.me;
  const mine = e && !owner ? e.guests.find((g) => g.userId === calendy.me) : null;
  const long: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  };
  const ends = timeText(item.end);
  // Ticked off here, before the calendar under the sheet has been drawn again.
  const ticked = !!e?.done?.includes(item.occurrence ?? '');
  const when =
    dayText(item.date, long) +
    (item.time
      ? `, ${clockText(item.time)} to ${ends}`
      : item.lastDate !== item.date
        ? ` to ${dayText(item.lastDate, long)}`
        : '');
  const done = (run: () => unknown) => {
    void run();
    onClose();
  };
  const line = (icon: keyof typeof Ionicons.glyphMap, text: string) => (
    <View style={styles.inline}>
      <Ionicons name={icon} size={17} color={c.textMuted} />
      <Text style={{ flex: 1 }}>{text}</Text>
    </View>
  );
  return (
    <Modal transparent visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: alpha('#000000', 0.4) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View
          testID="calendy-sheet"
          style={[
            styles.sheet,
            { backgroundColor: c.surface, paddingBottom: insets.bottom + space.lg },
          ]}
        >
          <ScrollView contentContainerStyle={{ gap: space.md }}>
            <View style={[styles.sheetHead, { backgroundColor: alpha(item.color, 0.16) }]}>
              <Text style={{ fontSize: 34, lineHeight: 42 }}>{item.emoji}</Text>
              <View style={{ flex: 1 }}>
                <Text variant="heading">{item.title}</Text>
                <Text tone="muted">{when}</Text>
              </View>
            </View>
            {item.special ? (
              <>
                <View style={styles.inline}>
                  <KindMark kind={item.special.kind} />
                  <Text>{SPECIAL_DAY_KIND_LABELS[item.special.kind]}</Text>
                </View>
                <Button
                  title="Hide this day from my calendar"
                  kind="quiet"
                  icon="eye-off-outline"
                  onPress={() =>
                    done(() =>
                      calendy.actions.prefs({
                        hidden: [...calendy.prefs.hidden, item.special!.id],
                      }),
                    )
                  }
                />
              </>
            ) : null}
            {item.meetingId ? (
              <Button
                title="Open the meeting"
                icon="videocam-outline"
                onPress={() => done(() => onOpenMeeting(item.meetingId!))}
              />
            ) : null}
            {item.userId ? (
              <Button
                title="Send a wish"
                icon="gift-outline"
                onPress={() => done(() => onOpenBirthday(item.userId!))}
              />
            ) : null}
            {item.goalId ? (
              <Button
                title="Open in My Journey"
                icon="leaf-outline"
                onPress={() => done(() => onOpenJourney(item.goalId!))}
              />
            ) : null}
            {e ? (
              <>
                {!owner ? line('person-outline', `From ${e.ownerName}`) : null}
                {e.repeat ? line('repeat', describeCalendyRepeat(e.repeat, e.date)) : null}
                {e.location ? line('location-outline', e.location) : null}
                {e.link ? (
                  <Pressable
                    onPress={() => void openAddress(e.link!)}
                    accessibilityRole="link"
                    style={styles.inline}
                  >
                    <Ionicons name="open-outline" size={17} color={c.accent} />
                    <Text tone="accent" style={{ flex: 1 }} numberOfLines={2}>
                      {e.link}
                    </Text>
                  </Pressable>
                ) : null}
                {e.description ? <Text>{e.description}</Text> : null}
                {e.reminders.length
                  ? line(
                      'notifications-outline',
                      e.reminders.map((m) => calendyReminderLabel(m, e.allDay)).join(', '),
                    )
                  : null}
                <FileLinks files={e.files} />
                {e.guests.map((g) => (
                  <View key={g.userId} style={styles.inline}>
                    <PersonAvatar
                      userId={g.userId}
                      name={g.name || nameOf(g.userId)}
                      uri={g.avatarUrl}
                      size={28}
                    />
                    <Text style={{ flex: 1 }}>{g.name || nameOf(g.userId)}</Text>
                    <Text variant="meta" tone="muted">
                      {
                        {
                          pending: 'No answer yet',
                          accepted: 'Coming',
                          maybe: 'Maybe',
                          declined: 'Not coming',
                        }[g.response]
                      }
                    </Text>
                  </View>
                ))}
                {mine ? (
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    {(
                      [
                        ['accepted', 'Accept'],
                        ['maybe', 'Maybe'],
                        ['declined', 'Decline'],
                      ] as const
                    ).map(([r, label]) => (
                      <Button
                        key={r}
                        title={label}
                        kind={mine.response === r ? 'primary' : 'quiet'}
                        style={{ flex: 1 }}
                        onPress={() => void calendy.actions.rsvp(e, r)}
                      />
                    ))}
                  </View>
                ) : null}
                {owner && !ask ? (
                  <View style={styles.pills}>
                    <Button
                      title={ticked ? 'Done' : 'Mark done'}
                      kind={ticked ? 'primary' : 'quiet'}
                      icon="checkmark-circle-outline"
                      onPress={() => void calendy.actions.done(e, item.occurrence!, !ticked)}
                    />
                    <Button
                      title="Postpone"
                      kind="quiet"
                      icon="time-outline"
                      onPress={() => setAsk('postpone')}
                    />
                    <Button
                      title="Duplicate"
                      kind="quiet"
                      icon="copy-outline"
                      onPress={() => done(() => onDuplicate(e))}
                    />
                    <Button
                      title={e.archived ? 'Bring back' : 'Archive'}
                      kind="quiet"
                      icon="archive-outline"
                      onPress={() =>
                        done(() => {
                          onNote({
                            text: e.archived
                              ? 'Back on your calendar'
                              : 'Archived. Find it in the List view.',
                          });
                          return calendy.actions.update(e.eventId, { archived: !e.archived });
                        })
                      }
                    />
                    <Button
                      title="Export"
                      kind="quiet"
                      icon="download-outline"
                      onPress={() =>
                        void exportEvents([e]).catch((x: Error) =>
                          onNote({ text: x.message, bad: true }),
                        )
                      }
                    />
                  </View>
                ) : null}
                {owner && ask === 'postpone' ? (
                  <View style={{ gap: space.sm }}>
                    <Text variant="bodyStrong">Postpone{e.repeat ? ' this day' : ''} by</Text>
                    <Pills
                      label="Postpone by"
                      options={
                        e.allDay
                          ? [
                              { id: 1440, label: '1 day' },
                              { id: 2880, label: '2 days' },
                              { id: 10_080, label: '1 week' },
                            ]
                          : [
                              { id: 15, label: '15 minutes' },
                              { id: 60, label: '1 hour' },
                              { id: 180, label: '3 hours' },
                              { id: 1440, label: '1 day' },
                              { id: 10_080, label: '1 week' },
                            ]
                      }
                      picked={[]}
                      onToggle={(m) =>
                        done(() => {
                          // Whole days keep the clock time, also across a clock change.
                          const start =
                            m % 1440
                              ? new Date(item.start.getTime() + m * 60_000)
                              : calendyInstant(
                                  addDaysYmd(item.date, m / 1440),
                                  item.time,
                                  calendarFormat.zone,
                                );
                          moveEvent(calendy, item, start);
                          onNote({
                            text: `Postponed to ${dayText(calendyDate(start, calendarFormat.zone), { weekday: 'long', day: 'numeric', month: 'long' })}${e.allDay ? '' : `, ${timeText(start)}`}`,
                          });
                        })
                      }
                    />
                    <Button title="Not now" kind="quiet" onPress={() => setAsk(null)} />
                  </View>
                ) : owner && ask && e.repeat ? (
                  <View style={{ gap: space.sm }}>
                    <Text variant="bodyStrong">
                      {ask === 'delete' ? 'Delete which days?' : 'Change which days?'}
                    </Text>
                    <Button
                      title="Only this day"
                      kind="quiet"
                      onPress={() =>
                        done(() =>
                          ask === 'delete'
                            ? calendy.actions.skip(e, item.occurrence!)
                            : onEdit({ ...item, event: e }, true),
                        )
                      }
                    />
                    <Button
                      title="All days"
                      kind={ask === 'delete' ? 'danger' : 'quiet'}
                      onPress={() =>
                        done(() =>
                          ask === 'delete'
                            ? calendy.actions.remove(e)
                            : onEdit({ ...item, event: e }, false),
                        )
                      }
                    />
                  </View>
                ) : owner ? (
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    <Button
                      title={ask === 'delete' ? 'Yes, delete' : 'Delete'}
                      kind="danger"
                      icon="trash-outline"
                      style={{ flex: 1 }}
                      onPress={() =>
                        ask === 'delete' ? done(() => calendy.actions.remove(e)) : setAsk('delete')
                      }
                    />
                    <Button
                      title="Edit"
                      icon="pencil"
                      style={{ flex: 1 }}
                      onPress={() =>
                        e.repeat ? setAsk('edit') : done(() => onEdit({ ...item, event: e }, false))
                      }
                    />
                  </View>
                ) : null}
              </>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ── Small controls shared by the editor and the settings ──

export function Pills<T extends string | number>({
  options,
  picked,
  onToggle,
  label,
  radio,
}: {
  options: { id: T; label: string; color?: string }[];
  picked: T[];
  onToggle: (id: T) => void;
  label: string;
  radio?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      style={styles.pills}
      accessibilityRole={radio ? 'radiogroup' : undefined}
      accessibilityLabel={label}
    >
      {options.map((o) => {
        const on = picked.includes(o.id);
        const tint = o.color ?? c.accent;
        return (
          <Pressable
            key={o.id}
            onPress={() => onToggle(o.id)}
            accessibilityRole={radio ? 'radio' : 'checkbox'}
            accessibilityState={{ checked: on }}
            aria-checked={on}
            accessibilityLabel={o.label}
            style={[
              styles.pill,
              {
                borderColor: on ? tint : c.border,
                backgroundColor: on ? alpha(tint, 0.18) : 'transparent',
              },
            ]}
          >
            <Text variant="label">{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SwitchRow({
  title,
  hint,
  value,
  onChange,
  left,
}: {
  title: string;
  hint?: string;
  value: boolean;
  onChange: (on: boolean) => void;
  left?: ReactNode;
}) {
  const { theme } = useTheme();
  return (
    <View style={styles.switchRow}>
      {left}
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        {hint ? (
          <Text variant="meta" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={title}
        trackColor={{ true: theme.colors.accent, false: theme.colors.border }}
      />
    </View>
  );
}

/** A date that opens a small month to pick another. */
export function DatePick({
  label,
  value,
  min,
  onChange,
  prefs,
}: {
  label: string;
  value: string;
  min?: string;
  onChange: (d: string) => void;
  prefs: Pick<CalendyPrefs, 'weekStart' | 'weekendDays'>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(value);
  const arrow = (n: number, icon: 'chevron-back' | 'chevron-forward', say: string) => (
    <Pressable
      onPress={() => setMonth(addMonthsYmd(month, n))}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={say}
    >
      <Ionicons name={icon} size={22} color={c.accent} />
    </Pressable>
  );
  return (
    <View style={[styles.field, { borderColor: c.border, backgroundColor: c.surface }]}>
      <Pressable
        onPress={() => {
          setMonth(value);
          setOpen(!open);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label}: ${dayText(value, { day: 'numeric', month: 'long', year: 'numeric' })}`}
        style={styles.fieldHead}
      >
        <Text tone="muted">{label}</Text>
        <Text variant="bodyStrong">
          {dayText(value, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
        </Text>
      </Pressable>
      {open ? (
        <View style={{ gap: space.sm, paddingBottom: space.sm }}>
          <View style={styles.fieldHead}>
            {arrow(-1, 'chevron-back', 'Previous month')}
            <Text variant="bodyStrong">{dayText(month, { month: 'long', year: 'numeric' })}</Text>
            {arrow(1, 'chevron-forward', 'Next month')}
          </View>
          <CalendyMonth
            date={month}
            selected={value}
            today={calendyDate(new Date(), calendarFormat.zone)}
            prefs={prefs}
            onPick={(d) => {
              if (min && d < min) return;
              onChange(d);
              setOpen(false);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

/** A time that opens hours and minutes to tap. */
export function TimePick({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (t: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [open, setOpen] = useState(false);
  const [h, m] = value.split(':') as [string, string];
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    <View style={[styles.field, { borderColor: c.border, backgroundColor: c.surface }]}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label}: ${clockText(value)}`}
        style={styles.fieldHead}
      >
        <Text tone="muted">{label}</Text>
        <Text variant="bodyStrong">{clockText(value)}</Text>
      </Pressable>
      {open ? (
        <View style={{ gap: space.md, paddingBottom: space.md }}>
          <Pills
            radio
            label="Hour"
            options={Array.from({ length: 24 }, (_, i) => ({
              id: two(i),
              label: clockText(`${two(i)}:00`).replace(':00', ''),
            }))}
            picked={[h]}
            onToggle={(x) => onChange(`${x}:${m}`)}
          />
          <Pills
            radio
            label="Minutes"
            options={[...new Set([...Array.from({ length: 12 }, (_, i) => two(i * 5)), m])]
              .sort()
              .map((x) => ({ id: x, label: `:${x}` }))}
            picked={[m]}
            onToggle={(x) => {
              onChange(`${h}:${x}`);
              setOpen(false);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

/** − 3 + */
export function Stepper({
  value,
  min,
  max,
  say,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  say: string;
  onChange: (n: number) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const button = (n: number, icon: 'remove' | 'add', word: string) => (
    <Pressable
      onPress={() => onChange(Math.max(min, Math.min(max, value + n)))}
      disabled={value + n < min || value + n > max}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`${word}: ${say}`}
      style={{ padding: 6, opacity: value + n < min || value + n > max ? 0.35 : 1 }}
    >
      <Ionicons name={icon} size={18} color={c.accent} />
    </Pressable>
  );
  return (
    <View style={[styles.inline, styles.pill, { borderColor: c.border, paddingVertical: 0 }]}>
      {button(-1, 'remove', 'Fewer')}
      <Text variant="label">{say}</Text>
      {button(1, 'add', 'More')}
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: 4 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cellHead: { width: `${100 / 7}%`, textAlign: 'center', paddingBottom: 4 },
  cell: {
    width: `${100 / 7}%`,
    height: 48,
    alignItems: 'center',
    paddingTop: 4,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  num: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marks: { flexDirection: 'row', gap: 3, height: 8, alignItems: 'center', marginTop: 2 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 4,
  },
  hour: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: HOUR,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  hourText: { width: 52, textAlign: 'right', marginTop: -8 },
  lanes: { position: 'absolute', left: 60, right: space.md, top: 0, bottom: 0 },
  slot: {
    position: 'absolute',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  nowLine: { position: 'absolute', left: 56, right: 0, height: 2 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.lg,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
  },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  field: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  fieldHead: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
});
