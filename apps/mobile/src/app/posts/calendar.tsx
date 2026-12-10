import { Ionicons } from '@expo/vector-icons';
import { POST_FORMAT_LABEL, type CalendarEntry, type PostStatus } from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { ScheduleSheet } from '../../components/ScheduleSheet';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { localZone } from '../../lib/insights';
import { POSTS } from '../../lib/posts';
import { usePostActions } from '../../state/usePosts';
import { useNet } from '../../state/useNetwork';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const keyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const WORD: Record<PostStatus, string> = {
  scheduled: 'Scheduled',
  published: 'Posted',
  draft: 'Draft',
  failed: 'Didn’t post',
};

function gridOf(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  return Array.from(
    { length: 42 },
    (_, i) => new Date(first.getFullYear(), first.getMonth(), 1 - lead + i),
  );
}

/**
 * Publishing calendar on the phone: a month of what you posted, scheduled and drafted. Tap a
 * day to see its posts; move a scheduled post or draft to another time, or plan a new post
 * for that day.
 */
function PostCalendar() {
  const { theme } = useTheme();
  const c = theme.colors;
  const actions = usePostActions();
  const [month, setMonth] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [moving, setMoving] = useState<CalendarEntry | null>(null);
  const days = useMemo(() => gridOf(month), [month]);
  const from = days[0]!;
  const to = new Date(days[41]!.getTime() + DAY);
  const { data } = useNet<CalendarEntry[]>(
    `${POSTS}/calendar?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
  );
  const byDay = useMemo(() => {
    const m = new Map<string, CalendarEntry[]>();
    for (const e of data ?? []) {
      const k = keyOf(new Date(e.at));
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return m;
  }, [data]);
  const today = startOfDay(new Date());
  const list = (byDay.get(keyOf(day)) ?? []).sort((a, b) => a.at.localeCompare(b.at));
  const tint = (s: PostStatus) =>
    s === 'scheduled'
      ? c.accent
      : s === 'published'
        ? c.success
        : s === 'failed'
          ? c.danger
          : c.textSubtle;

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Calendar' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 120 }}>
        <View style={styles.head}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
            hitSlop={10}
          >
            <Ionicons name="chevron-back" size={22} color={c.text} />
          </Pressable>
          <Text variant="title">
            {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
            hitSlop={10}
          >
            <Ionicons name="chevron-forward" size={22} color={c.text} />
          </Pressable>
        </View>
        <View style={[styles.grid, { borderColor: c.border, backgroundColor: c.surface }]}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <View key={i} style={styles.cell}>
              <Text variant="meta" tone="subtle">
                {d}
              </Text>
            </View>
          ))}
          {days.map((d) => {
            const k = keyOf(d);
            const items = byDay.get(k) ?? [];
            const on = d.getTime() === day.getTime();
            const isToday = d.getTime() === today.getTime();
            const inMonth = d.getMonth() === month.getMonth();
            return (
              <Pressable
                key={k}
                onPress={() => setDay(d)}
                accessibilityRole="button"
                accessibilityLabel={`${d.toLocaleDateString(undefined, { dateStyle: 'full' })}, ${items.length} posts`}
                accessibilityState={{ selected: on }}
                style={styles.cell}
              >
                <View
                  style={[
                    styles.dayNum,
                    on && { backgroundColor: c.accent },
                    !on && isToday && { borderWidth: 1.5, borderColor: c.accent },
                  ]}
                >
                  <Text
                    variant="label"
                    style={{ color: on ? c.onAccent : inMonth ? c.text : c.textSubtle }}
                  >
                    {d.getDate()}
                  </Text>
                </View>
                <View style={styles.dots}>
                  {items.slice(0, 3).map((e) => (
                    <View
                      key={e.postId}
                      style={[styles.dot, { backgroundColor: tint(e.status) }]}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.dayHead}>
          <Text variant="label">{day.toLocaleDateString(undefined, { dateStyle: 'full' })}</Text>
          {day.getTime() >= today.getTime() ? (
            <Button
              title="Plan a post"
              icon="add"
              kind="quiet"
              onPress={() => {
                const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10, 0);
                if (at.getTime() < Date.now() + 5 * 60_000) {
                  at.setTime(Date.now() + 3600_000);
                  at.setMinutes(0, 0, 0);
                }
                router.push({ pathname: '/posts/new', params: { at: at.toISOString() } });
              }}
            />
          ) : null}
        </View>
        {list.length ? (
          list.map((e) => (
            <Pressable
              key={e.postId}
              onPress={() => router.push(`/posts/${e.postId}`)}
              accessibilityRole="button"
              style={[styles.entry, { backgroundColor: c.surface, borderColor: c.border }]}
            >
              {e.thumbUrl ? (
                <Image source={{ uri: e.thumbUrl }} style={styles.thumb} />
              ) : (
                <View style={[styles.thumb, { backgroundColor: alpha(c.accent, 0.12) }]} />
              )}
              <View style={{ flex: 1, gap: 2 }}>
                <Text numberOfLines={1}>
                  {e.title || e.text || POST_FORMAT_LABEL[e.format].one}
                </Text>
                <Text variant="meta" style={{ color: tint(e.status) }}>
                  {WORD[e.status]}
                  {e.status === 'draft'
                    ? ''
                    : ` · ${new Date(e.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`}{' '}
                  · {POST_FORMAT_LABEL[e.format].one}
                </Text>
              </View>
              {e.status !== 'published' ? (
                <Button
                  title="Move"
                  kind="quiet"
                  icon="time-outline"
                  onPress={() => setMoving(e)}
                />
              ) : null}
            </Pressable>
          ))
        ) : (
          <Text tone="subtle">Nothing on this day.</Text>
        )}
      </ScrollView>
      <ScheduleSheet
        visible={!!moving}
        title="Schedule post"
        subtitle="It posts at that time, even if this phone is off."
        onClose={() => setMoving(null)}
        onPick={(at) => {
          const e = moving;
          setMoving(null);
          if (!e) return;
          void actions.edit(
            e.postId,
            { publish: { mode: 'schedule', at: at.toISOString(), timeZone: localZone() } },
            'Reschedule post',
          );
          setDay(startOfDay(at));
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    paddingVertical: space.sm,
  },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 4, gap: 2 },
  dayNum: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { flexDirection: 'row', gap: 2, height: 6 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  dayHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.sm,
  },
  thumb: { width: 44, height: 44, borderRadius: radius.sm },
});

export default withSection('feed', PostCalendar);
