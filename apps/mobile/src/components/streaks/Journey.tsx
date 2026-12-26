import {
  addDays,
  canRestore,
  nextRank,
  overallWords,
  restoreText,
  type ActivityDay,
  type StreakChallengeView,
  type StreakEvent,
  type StreaksOverview,
  streakName,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useStreakHistory, useStreaksApi } from '../../lib/streaks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { DAY_LOOK, fmtShort, useDetail } from './Details';
import { ChallengePeopleLine } from './Duels';
import { Flame, moodOf, useTimeLeft } from './Flame';

const MARK: Record<string, string> = {
  done: '🔥',
  frozen: '❄️',
  recovered: '🦅',
  protected: '🛡️',
  paused: '⏸',
  broken: '💔',
};

export function Pill({ text, color }: { text: string; color: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: alpha(color, 0.16) }]}>
      <Text variant="meta" style={{ fontWeight: '600' }}>
        {text}
      </Text>
    </View>
  );
}

function Track({ pct, color }: { pct: number; color: string }) {
  const { theme } = useTheme();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      style={[styles.track, { backgroundColor: theme.colors.surfaceSunken }]}
    >
      <View style={{ width: `${pct}%`, height: '100%', borderRadius: 4, backgroundColor: color }} />
    </View>
  );
}

/** The SampConnect streak: where it stands today, what is left to do, and what comes next. */
export function OverallCard({
  data,
  reload,
  onMission,
}: {
  data: StreaksOverview;
  reload: () => Promise<void>;
  onMission: (m: StreaksOverview['missions'][number]) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useStreaksApi();
  const { open } = useDetail();
  const [busy, setBusy] = useState(false);
  const o = data.overall;
  const left = useTimeLeft(data.endsAt);
  const words = overallWords(data);
  const next = nextRank(data);
  const from = data.rank && data.rank.days <= o.current ? data.rank.days : 0;
  const pct = next ? Math.max(4, ((o.current - from) / (next.days - from)) * 100) : 100;
  const todo = o.status !== 'done' && o.status !== 'paused';
  const mission = data.missions.find((m) => !m.done);
  const { recovery, freeze, event } = data.rules;
  const restore = async () => {
    setBusy(true);
    try {
      await api.restore('overall');
      await reload();
    } catch (e) {
      Alert.alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View
      testID="overall-streak"
      style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
    >
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="SampConnect streak details"
          onPress={() => open({ kind: 'streak', streak: 'overall' })}
        >
          <Flame days={o.current} size={92} mood={moodOf(o)} from={0} />
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading">{words.title}</Text>
          <Text variant="meta" tone="muted">
            {words.body}
          </Text>
        </View>
      </View>
      <View style={styles.wrap}>
        {todo && o.current > 0 && left ? <Pill text={`⏳ ${left} left`} color="#f59e0b" /> : null}
        {data.todayDone.needs > 1 ? (
          <Pill text={`${data.todayDone.done}/${data.todayDone.needs} today`} color="#94a3b8" />
        ) : null}
        {freeze.enabled ? (
          <Pill text={`❄️ ${o.freezes}/${freeze.max} freezes`} color="#0ea5e9" />
        ) : null}
        {recovery.enabled && recovery.method === 'token' ? (
          <Pill text={`🎟️ ${data.tokens} tokens`} color="#a855f7" />
        ) : null}
        {event ? (
          <Pill text={`⚡ ${event.title}: ${event.multiplierPct / 100}×`} color="#f59e0b" />
        ) : null}
      </View>
      {todo && mission ? (
        <Button title={`${mission.emoji} ${mission.title}`} onPress={() => onMission(mission)} />
      ) : null}
      {o.restore ? (
        <View style={styles.restore}>
          <Text variant="label">Bring back your {o.restore.length}-day streak</Text>
          <Text variant="meta" tone="muted">
            {o.restore.available ? restoreText(recovery, o) : o.restore.reason}
          </Text>
          {canRestore(recovery.method, o) ? (
            <Button
              title={recovery.method === 'approval' ? 'Ask to restore' : 'Restore streak'}
              busy={busy}
              onPress={() => void restore()}
            />
          ) : null}
        </View>
      ) : null}
      <Week data={data} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(
          [
            ['Longest', o.longest],
            ['Active days', o.totalDays],
            ['Completed', o.completedRuns],
          ] as const
        ).map(([k, v]) => (
          <View key={k} style={[styles.stat, { backgroundColor: c.surfaceSunken }]}>
            <Text variant="heading">{v}</Text>
            <Text variant="meta" tone="muted">
              {k}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Text variant="label">
            {data.rank ? `${data.rank.emoji} ${data.rank.title}` : 'No rank yet'}
          </Text>
          {next ? (
            <Text variant="meta" tone="muted">
              {next.emoji} {next.title} at {next.days} days
            </Text>
          ) : null}
        </View>
        <Track pct={pct} color="#f97316" />
        {o.lastAt ? (
          <Text variant="meta" tone="subtle">
            Last activity counted{' '}
            {new Date(o.lastAt).toLocaleString([], {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const lookOf = (st: string) =>
  st === 'broken' ? { bg: '#475569', fg: '#fff' } : (DAY_LOOK[st] ?? DAY_LOOK.none!);

/** Monday to Sunday of this week. */
function Week({ data }: { data: StreaksOverview }) {
  const { theme } = useTheme();
  const { open } = useDetail();
  const dow = (new Date(`${data.today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const state = new Map(data.overall.recent.map((d) => [d.day, d.state]));
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {Array.from({ length: 7 }, (_, i) => {
        const day = addDays(data.today, i - dow);
        const later = day > data.today;
        const st = later ? 'none' : (state.get(day) ?? 'missed');
        const l = st === 'missed' ? DAY_LOOK.none! : lookOf(st);
        return (
          <Pressable
            key={day}
            disabled={later}
            accessibilityLabel={`${fmtShort(day)}: ${later ? 'later' : st}`}
            onPress={() => open({ kind: 'day', day })}
            style={{ alignItems: 'center', gap: 4 }}
          >
            <Text variant="meta" tone="subtle">
              {'MTWTFSS'[i]}
            </Text>
            <View
              style={[
                styles.day,
                later
                  ? { borderWidth: 1, borderStyle: 'dashed', borderColor: theme.colors.border }
                  : {
                      backgroundColor: l.bg,
                      borderWidth: st === 'today' ? 2 : 0,
                      borderColor: '#f97316',
                    },
              ]}
            >
              <Text variant="meta" style={later ? undefined : { color: l.fg, fontWeight: '700' }}>
                {MARK[st] ?? Number(day.slice(8))}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Every rank with its badge, the date it was earned and how far the next one is. */
export function RankLadder({ data }: { data: StreaksOverview }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { open } = useDetail();
  return (
    <View style={{ gap: space.sm }} testID="ranks">
      <Text variant="heading">🏅 Ranks</Text>
      <Text variant="meta" tone="muted">
        Yours for good once you reach them.
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 10 }}
      >
        {data.ranks.map((r) => (
          <Pressable
            key={r.days}
            accessibilityRole="button"
            accessibilityLabel={`${r.title}, ${r.days} days, ${r.earnedAt ? 'earned' : 'not yet'}`}
            onPress={() => open({ kind: 'badge', id: `rank-${r.days}` })}
            style={[
              styles.rank,
              {
                backgroundColor: c.surfaceRaised,
                borderColor: data.rank?.days === r.days ? r.color : c.border,
                borderWidth: data.rank?.days === r.days ? 2 : StyleSheet.hairlineWidth,
              },
            ]}
          >
            <View
              style={[
                styles.medal,
                { backgroundColor: alpha(r.color, 0.18), opacity: r.earnedAt ? 1 : 0.4 },
              ]}
            >
              <Text style={{ fontSize: 24, lineHeight: 30 }}>{r.emoji}</Text>
            </View>
            <Text variant="label" style={{ textAlign: 'center' }} numberOfLines={2}>
              {r.title}
            </Text>
            <Text variant="meta" tone="muted">
              {r.earnedAt ? fmtShort(r.earnedAt.slice(0, 10)) : `${r.days} days`}
            </Text>
            <View style={{ alignSelf: 'stretch', marginTop: 'auto' }}>
              <Track
                pct={r.earnedAt ? 100 : Math.min(99, (data.overall.current / r.days) * 100)}
                color={r.color}
              />
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

// ─── challenges ───────────────────────────────────────────────────────────────

const LEVEL = {
  beginner: ['Beginner', '#22c55e'],
  intermediate: ['Intermediate', '#0ea5e9'],
  advanced: ['Advanced', '#f59e0b'],
  exclusive: ['Exclusive', '#a855f7'],
} as const;
const REPEAT = { day: 'Every day', week: 'Every week', month: 'Every month', once: 'One time' };

export function ChallengesTab({ data }: { data: StreaksOverview }) {
  if (!data.challenges.length)
    return (
      <Text tone="muted">No challenges right now. New ones show up here when they start.</Text>
    );
  const list = [...data.challenges].sort(
    (a, b) => Number(a.status === 'completed') - Number(b.status === 'completed'),
  );
  return (
    <View style={{ gap: space.md }} testID="challenges">
      {list.map((x) => (
        <ChallengeCard key={x.id} x={x} today={data.today} />
      ))}
    </View>
  );
}

function ChallengeCard({ x, today }: { x: StreakChallengeView; today: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [level, color] = LEVEL[x.level];
  return (
    <View
      testID={`challenge-${x.id}`}
      style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
    >
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={[styles.medal, { backgroundColor: alpha(x.color, 0.16) }]}>
          <Text style={{ fontSize: 24, lineHeight: 30 }}>{x.emoji}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{x.title}</Text>
          <Text variant="meta" tone="muted">
            {x.description}
          </Text>
        </View>
      </View>
      <View style={styles.wrap}>
        <Pill text={level} color={color} />
        <Pill text={REPEAT[x.repeat]} color="#94a3b8" />
        {x.company ? <Pill text="Your company" color={c.accent} /> : null}
        {x.points ? <Pill text={`+${x.points} points`} color="#f59e0b" /> : null}
        {x.badge ? <Pill text="🏅 Badge" color="#f59e0b" /> : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="meta" style={{ fontWeight: '700' }}>
          {x.progress.toLocaleString()}/{x.goal.toLocaleString()} · {x.pct}%
        </Text>
        <Text variant="meta" tone="muted">
          {x.status === 'completed'
            ? '✓ Completed'
            : x.end <= today
              ? 'Ends today'
              : `Ends ${fmtShort(x.end)}`}
        </Text>
      </View>
      <Track pct={x.pct} color={x.color} />
      <ChallengePeopleLine id={x.id} />
    </View>
  );
}

// ─── calendar and history ─────────────────────────────────────────────────────

const EVENT: Record<StreakEvent['type'], [string, string]> = {
  milestone: ['🔥', 'reached'],
  rank: ['🏅', 'earned a rank at'],
  broken: ['💔', 'ended at'],
  frozen: ['❄️', 'saved by a freeze at'],
  recovered: ['🦅', 'brought back at'],
  corrected: ['🛠️', 'corrected to'],
};
const METHOD = {
  activity: 'by activity',
  points: 'with points',
  token: 'with a recovery token',
  approval: 'approved by SampConnect',
};

/** A month of the SampConnect streak, and everything that ever happened to your streaks. */
export function CalendarTab({ data }: { data: StreaksOverview }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useStreaksApi();
  const { open } = useDetail();
  const { data: h } = useStreakHistory();
  const [days, setDays] = useState<ActivityDay[]>([]);
  const [month, setMonth] = useState(data.today.slice(0, 7));
  useEffect(() => {
    let live = true;
    api
      .calendar()
      .then((d) => live && setDays(d))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, data.overall.lastAt]);
  const state = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of h?.events ?? [])
      if (e.streak === 'overall' && (e.type === 'broken' || e.type === 'frozen'))
        m.set(e.day, e.type);
    for (const d of data.overall.recent)
      if (d.state !== 'missed' && d.state !== 'done') m.set(d.day, d.state);
    const { activities, overallNeeds } = data.rules;
    for (const d of days) {
      const counts = d.counts as Record<string, number>;
      const n = activities.filter((a) => a.overall && (counts[a.id] ?? 0) >= a.perDay).length;
      if (n >= overallNeeds) m.set(d.day, 'done');
    }
    return m;
  }, [h, data, days]);
  const first = new Date(`${month}-01T12:00:00Z`);
  const lead = (first.getUTCDay() + 6) % 7;
  const total = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const shift = (n: number) =>
    setMonth(
      new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + n, 1))
        .toISOString()
        .slice(0, 7),
    );
  const last = month >= data.today.slice(0, 7);
  return (
    <View style={{ gap: space.lg }}>
      <View
        testID="month-calendar"
        style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pressable accessibilityLabel="Month before" hitSlop={12} onPress={() => shift(-1)}>
            <Text variant="title"> ‹ </Text>
          </Pressable>
          <Text variant="label" style={{ flex: 1, textAlign: 'center' }}>
            {first.toLocaleDateString([], { month: 'long', year: 'numeric', timeZone: 'UTC' })}
          </Text>
          <Pressable
            accessibilityLabel="Month after"
            hitSlop={12}
            disabled={last}
            onPress={() => shift(1)}
            style={{ opacity: last ? 0.3 : 1 }}
          >
            <Text variant="title"> › </Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {[...'MTWTFSS'].map((d, i) => (
            <View key={i} style={styles.cell}>
              <Text variant="meta" tone="subtle">
                {d}
              </Text>
            </View>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <View key={`x${i}`} style={styles.cell} />
          ))}
          {Array.from({ length: total }, (_, i) => {
            const day = `${month}-${String(i + 1).padStart(2, '0')}`;
            const later = day > data.today;
            const st = state.get(day) ?? 'none';
            const l = lookOf(st);
            return (
              <View key={day} style={styles.cell}>
                <Pressable
                  disabled={later}
                  accessibilityLabel={`${fmtShort(day)}: ${st}`}
                  onPress={() => open({ kind: 'day', day })}
                  style={[
                    styles.day,
                    {
                      backgroundColor: later ? 'transparent' : l.bg,
                      borderWidth: st === 'today' ? 2 : 0,
                      borderColor: '#f97316',
                      opacity: later ? 0.35 : 1,
                    },
                  ]}
                >
                  <Text variant="meta" style={{ color: later ? c.textMuted : l.fg }}>
                    {st !== 'done' && MARK[st] ? MARK[st] : i + 1}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
        <Text variant="meta" tone="muted">
          🟧 Done ❄️ Freeze 💔 Ended 🦅 Recovered 🛡️ Protected
        </Text>
      </View>
      <View style={{ gap: space.sm }} testID="streak-history">
        <Text variant="heading">🕘 Streak history</Text>
        {h && !h.events.length ? (
          <Text tone="muted">
            Ranks, freezes, breaks and recoveries show up here. Nothing is ever removed.
          </Text>
        ) : null}
        {h?.events.slice(0, 60).map((e) => (
          <Pressable
            key={e.id}
            accessibilityRole="button"
            onPress={() => open({ kind: 'day', day: e.day })}
            style={{ flexDirection: 'row', gap: 10, paddingVertical: 6 }}
          >
            <Text style={{ fontSize: 18 }}>{EVENT[e.type][0]}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="label">
                {e.title} {EVENT[e.type][1]} {e.length} day{e.length === 1 ? '' : 's'}
              </Text>
              <Text variant="meta" tone="muted">
                {e.detail}
              </Text>
            </View>
            <Text variant="meta" tone="subtle">
              {fmtShort(e.day)}
            </Text>
          </Pressable>
        ))}
        {h?.recoveries.length ? <Text variant="heading">Recoveries</Text> : null}
        {h?.recoveries.slice(0, 8).map((r) => (
          <View key={r.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Text variant="meta" tone="muted" style={{ flex: 1 }}>
              {r.emoji} {r.length}-day {streakName(r.title)} {METHOD[r.method]}
              {r.method === 'points' ? ` (${r.cost})` : ''}
              {r.note ? `: ${r.note}` : ''}
            </Text>
            <Pill
              text={{ done: 'Restored', pending: 'Waiting', declined: 'Declined' }[r.status]}
              color={r.status === 'done' ? '#16a34a' : '#f59e0b'}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

/** Your best rank, for the header. */
export function RankLine({ data }: { data: StreaksOverview }) {
  return data.rank ? (
    <LinearGradient
      colors={['rgba(255,255,255,.28)', 'rgba(255,255,255,.12)']}
      style={[styles.pill, { alignSelf: 'flex-start' }]}
    >
      <Text variant="meta" style={{ color: '#fff', fontWeight: '700' }}>
        {data.rank.emoji} {data.rank.title}
      </Text>
    </LinearGradient>
  ) : null;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    padding: 14,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  track: { height: 7, borderRadius: 4, overflow: 'hidden' },
  stat: { flex: 1, borderRadius: 12, padding: 8, alignItems: 'center' },
  day: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 },
  rank: { width: 122, borderRadius: 18, padding: 10, gap: 6, alignItems: 'center' },
  medal: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restore: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(249,115,22,.12)',
    gap: 6,
  },
});
