import {
  PERF_BOARDS,
  PERF_CATEGORY_INFO,
  PERF_LEVELS,
  PERF_LEVEL_INFO,
  PERF_MODE_COLORS,
  PERF_MODE_LABELS,
  type BrainPerfMe,
  type CategoryScore,
  type PerfBoard,
  type PerfBoardPeriod,
  type PerfBoardResponse,
  type PerfBoardScope,
  type PerfCategory,
  type PerfMode,
  type TrendPoint,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { useWorkspace } from '../../../state/AppProvider';
import { radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { PersonAvatar } from '../../Avatar';
import { PersonLink } from '../../PersonLink';
import { Text } from '../../Text';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Brain Performance Center calls (docs/brain-performance.md). */
function useBrainPerf() {
  const { engine } = useWorkspace();
  return useMemo(
    () => ({
      me: () =>
        engine.brainPerformance<BrainPerfMe>(
          'GET',
          `/v1/brain/performance/me?tz=${-new Date().getTimezoneOffset()}`,
        ),
      board: (q: Record<string, string>) =>
        engine.brainPerformance<PerfBoardResponse>(
          'GET',
          `/v1/brain/performance/leaderboard?${new URLSearchParams(q)}`,
        ),
      setPrefs: (leaderboard: PerfBoardScope) =>
        engine.brainPerformance<{ leaderboard: PerfBoardScope }>(
          'PUT',
          '/v1/brain/performance/prefs',
          { leaderboard },
        ),
    }),
    [engine],
  );
}

/** Re-reads after games finish or rules change (`games` events). */
function useLive<T>(read: () => Promise<T>) {
  const { engine } = useWorkspace();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    read()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [read]);
  useEffect(() => load(), [load]);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const off = engine.events.on('games', () => {
      if (t) clearTimeout(t);
      t = setTimeout(load, 400);
    });
    return () => {
      off();
      if (t) clearTimeout(t);
    };
  }, [engine, load]);
  return { data, error, reload: load };
}

function Ring({
  value,
  size,
  stroke,
  colors,
  id,
  children,
}: {
  value: number | null;
  size: number;
  stroke: number;
  colors: [string, string];
  id: string;
  children?: React.ReactNode;
}) {
  const { theme } = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(p, {
      toValue: Math.max(0, Math.min(1, (value ?? 0) / 100)),
      duration: 1400,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [value, p]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={colors[0]} />
            <Stop offset="1" stopColor={colors[1]} />
          </SvgGradient>
        </Defs>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={theme.colors.border}
          strokeWidth={stroke}
          fill="none"
        />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={p.interpolate({ inputRange: [0, 1], outputRange: [c, 0] })}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

const pct = (v: number | null) => (v == null ? '–' : `${Math.round(v * 100)}%`);
const ms = (v: number | null) =>
  v == null ? '–' : v < 1000 ? `${v} ms` : `${(v / 1000).toFixed(1)} s`;

export function PerformanceCenter({
  onPractise,
}: {
  onPractise?: (category: PerfCategory, mode: PerfMode) => void;
}) {
  const api = useBrainPerf();
  const { theme } = useTheme();
  const c = theme.colors;
  const { data, error, reload } = useLive(api.me);
  const [tab, setTab] = useState<'me' | 'board'>('me');
  if (error)
    return (
      <View style={{ padding: space.lg }}>
        <Text variant="heading">Couldn&apos;t load your dashboard</Text>
        <Text tone="muted">{error}</Text>
      </View>
    );
  if (!data)
    return (
      <View style={{ padding: space.lg }}>
        <Text tone="muted">Loading your performance…</Text>
      </View>
    );
  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.lg }}
      testID="brain-performance"
    >
      <View style={[styles.tabs, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
        {(
          [
            ['me', 'My performance'],
            ['board', 'Leaderboard'],
          ] as const
        ).map(([id, label]) => (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === id }}
            onPress={() => setTab(id)}
            style={[styles.tab, tab === id && { backgroundColor: c.accent }]}
          >
            <Text variant="label" style={{ color: tab === id ? c.onAccent : c.textMuted }}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      {!data.rules.enabled ? (
        <Text variant="meta" tone="muted">
          Tracking is paused by your workspace. Games still earn points but don&apos;t change these
          scores.
        </Text>
      ) : null}
      {tab === 'me' ? (
        <Overview data={data} onPractise={onPractise} />
      ) : (
        <Board me={data} onPrefs={reload} />
      )}
      <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
        {data.disclaimer}
      </Text>
    </ScrollView>
  );
}

function Overview({
  data,
  onPractise,
}: {
  data: BrainPerfMe;
  onPractise?: (category: PerfCategory, mode: PerfMode) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const s = data.snapshot;
  const lvl = PERF_LEVEL_INFO[s.level.level];
  const next = s.level.next ? PERF_LEVEL_INFO[s.level.next] : null;
  const T = s.totals;
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const stats: [string, string, string][] = [
    ['🪙', 'Total points', T.points.toLocaleString('en')],
    ['🎯', 'Accuracy', pct(T.accuracy)],
    ['🎮', 'Games', String(T.runs)],
    ['⏱️', 'Practice hours', String(T.hours)],
    ['⚡', 'Avg response', ms(T.avgResponseMs)],
    ['🔥', 'Streak', `${T.streak} d`],
    ['🏆', 'Ranking', data.rank ? `#${data.rank.rank} of ${data.rank.of}` : '–'],
    ['⭐', 'Personal best', T.personalBest == null ? '–' : String(T.personalBest)],
    [
      '📈',
      'Improvement',
      T.improvementPct == null ? '–' : `${T.improvementPct > 0 ? '+' : ''}${T.improvementPct}%`,
    ],
    ['🎖️', 'Top badge', s.highestAchievement ? s.highestAchievement.title : '–'],
  ];
  return (
    <>
      <LinearGradient
        colors={[`${lvl.colors[0]}44`, `${lvl.colors[1]}11`, c.surface]}
        style={[styles.hero, { borderColor: c.border }]}
        testID="bp-hero"
      >
        <Text variant="overline" tone="muted" style={{ textAlign: 'center' }}>
          GAME-BASED BRAIN PERFORMANCE
        </Text>
        <Ring id="hero" value={s.index} size={210} stroke={16} colors={lvl.colors}>
          <Text style={{ fontSize: 48, fontWeight: '900', color: c.text }}>
            {s.index == null ? '–' : Math.round(s.index)}
            <Text variant="heading" tone="muted">
              /100
            </Text>
          </Text>
          <Text variant="label" style={{ color: lvl.colors[0], fontWeight: '800' }}>
            {lvl.label.toUpperCase()} LEVEL
          </Text>
        </Ring>
        <View style={styles.row}>
          <LinearGradient
            colors={lvl.colors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.pill}
          >
            <Text variant="label" style={{ color: '#fff', fontWeight: '700' }}>
              {lvl.badge} {lvl.label}
            </Text>
          </LinearGradient>
          <View style={[styles.pill, { borderColor: c.border, borderWidth: 1 }]}>
            <Text variant="label">IQ-style {s.iqStyle ?? '–'}</Text>
          </View>
        </View>
        <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
          {data.iqStyleLabel}
          {s.provisional ? ' · early estimate' : ''}
        </Text>
        <View style={{ width: '100%', gap: 4 }}>
          <Text variant="label">
            {next
              ? `Next: ${next.badge} ${next.label} · ${Math.round(s.level.progress * 100)}%`
              : 'Top level reached'}
          </Text>
          <Bar value={s.level.progress} colors={[lvl.colors[0], (next ?? lvl).colors[1]]} />
          {s.level.needs.length ? (
            <Text variant="meta" tone="muted">
              Still needed: {s.level.needs.join(' · ')}
            </Text>
          ) : null}
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            {PERF_LEVELS.map((l, i) => (
              <Text
                key={l}
                style={{ fontSize: 18, opacity: i <= PERF_LEVELS.indexOf(s.level.level) ? 1 : 0.3 }}
              >
                {PERF_LEVEL_INFO[l].badge}
              </Text>
            ))}
          </View>
        </View>
      </LinearGradient>

      <View style={styles.grid}>
        {stats.map(([icon, label, value]) => (
          <View
            key={label}
            style={[styles.stat, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            <Text variant="meta" tone="muted">
              {icon} {label}
            </Text>
            <Text variant="heading" numberOfLines={1}>
              {value}
            </Text>
          </View>
        ))}
      </View>

      <Text variant="title">Intelligence categories</Text>
      {s.categories.map((cat) => (
        <CategoryRow key={cat.category} c={cat} onPractise={onPractise} />
      ))}

      <Text variant="title">Difficulty progression</Text>
      <View
        style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
        testID="bp-modes"
      >
        {s.modes.map((m) => (
          <View key={m.mode} style={{ gap: 4 }}>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <Text variant="label">{PERF_MODE_LABELS[m.mode]}</Text>
              <Text variant="label">{m.pct}%</Text>
            </View>
            <Bar value={m.pct / 100} colors={PERF_MODE_COLORS[m.mode]} />
          </View>
        ))}
      </View>

      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Text variant="title">Analytics</Text>
        <View style={styles.row}>
          {(['weekly', 'monthly'] as const).map((p) => (
            <Pressable
              key={p}
              onPress={() => setPeriod(p)}
              style={[styles.chip, { backgroundColor: period === p ? c.accent : c.surfaceRaised }]}
            >
              <Text variant="meta" style={{ color: period === p ? c.onAccent : c.text }}>
                {p === 'weekly' ? 'Weekly' : 'Monthly'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Trend points={period === 'weekly' ? s.weekly : s.monthly} />
        <Text variant="meta" tone="muted">
          Line: average game score · dots: each {period === 'weekly' ? 'week' : 'month'}
        </Text>
      </View>

      <Text variant="title">Achievements</Text>
      <View style={styles.grid}>
        {s.achievements.map((a) => (
          <View
            key={a.id}
            style={[
              styles.badge,
              { backgroundColor: c.surface, borderColor: c.border, opacity: a.earned ? 1 : 0.5 },
            ]}
          >
            <Text style={{ fontSize: 26 }}>{a.emoji}</Text>
            <Text variant="meta" style={{ textAlign: 'center', fontWeight: '700' }}>
              {a.title}
            </Text>
            {!a.earned ? <Bar value={a.progress} colors={[c.accent, c.accent]} /> : null}
          </View>
        ))}
      </View>

      <Text variant="title">Recommended practice</Text>
      {s.recommended.map((t) => {
        const info = PERF_CATEGORY_INFO[t.category];
        return (
          <Pressable
            key={t.category}
            disabled={!onPractise}
            onPress={() => onPractise?.(t.category, t.mode)}
            style={[styles.card, styles.row, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            <LinearGradient colors={info.colors} style={styles.icon}>
              <Text style={{ fontSize: 22 }}>{info.emoji}</Text>
            </LinearGradient>
            <View style={{ flex: 1 }}>
              <Text variant="label" style={{ fontWeight: '700' }}>
                {info.label} · {PERF_MODE_LABELS[t.mode]}
              </Text>
              <Text variant="meta" tone="muted">
                {t.reason}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </>
  );
}

function CategoryRow({
  c: cat,
  onPractise,
}: {
  c: CategoryScore;
  onPractise?: (category: PerfCategory, mode: PerfMode) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const info = PERF_CATEGORY_INFO[cat.category];
  const facts: string[] = [
    cat.category === 'typing' && cat.wpm != null ? `${Math.round(cat.wpm)} WPM` : null,
    `Accuracy ${pct(cat.accuracy)}`,
    `Avg ${ms(cat.avgSolveMs)}`,
    `${cat.correct} correct`,
    cat.hardestMode ? `Cleared ${PERF_MODE_LABELS[cat.hardestMode]}` : null,
    cat.consistency != null ? `Consistency ${cat.consistency}` : null,
  ].filter((x): x is string => !!x);
  return (
    <Pressable
      disabled={!onPractise}
      onPress={() => onPractise?.(cat.category, cat.hardestMode ?? 'easy')}
      testID={`bp-cat-${cat.category}`}
    >
      <LinearGradient
        colors={[`${info.colors[0]}33`, `${info.colors[1]}0D`, c.surface]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.card, styles.row, { borderColor: c.border }]}
      >
        <Ring id={`c-${cat.category}`} value={cat.score} size={70} stroke={7} colors={info.colors}>
          <Text variant="heading">{cat.score == null ? '–' : Math.round(cat.score)}</Text>
        </Ring>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading">
            {info.emoji} {info.label}
          </Text>
          <Text variant="meta" tone="muted">
            {cat.score == null
              ? 'Not played yet'
              : `${cat.runs} games${cat.provisional ? ' · early estimate' : ''}`}
          </Text>
          <Text variant="meta">{facts.join(' · ')}</Text>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

function Bar({ value, colors }: { value: number; colors: [string, string] }) {
  const { theme } = useTheme();
  const w = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(w, {
      toValue: Math.max(0, Math.min(1, value)),
      duration: 1100,
      useNativeDriver: false,
    }).start();
  }, [value, w]);
  return (
    <View style={[styles.bar, { backgroundColor: theme.colors.border }]}>
      <Animated.View
        style={{
          height: '100%',
          width: w.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
        }}
      >
        <LinearGradient
          colors={colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ flex: 1, borderRadius: 99 }}
        />
      </Animated.View>
    </View>
  );
}

function Trend({ points }: { points: TrendPoint[] }) {
  const { theme } = useTheme();
  const w = 320;
  const h = 120;
  const have = points.map((p, i) => ({ p, i })).filter(({ p }) => p.score != null);
  const x = (i: number) => 8 + (points.length <= 1 ? 0 : (i / (points.length - 1)) * (w - 16));
  const y = (v: number) => 8 + (1 - v / 100) * (h - 16);
  const d = have.map(({ p, i }, k) => `${k ? 'L' : 'M'}${x(i)},${y(p.score!)}`).join(' ');
  if (!have.length)
    return (
      <Text variant="meta" tone="muted">
        Play a few arena games to see your trend.
      </Text>
    );
  return (
    <Svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`}>
      <Path d={d} stroke={theme.colors.accent} strokeWidth={3} fill="none" />
      {have.map(({ p, i }) => (
        <Circle
          key={i}
          cx={x(i)}
          cy={y(p.score!)}
          r={4}
          fill={theme.colors.surface}
          stroke={theme.colors.accent}
          strokeWidth={2}
        />
      ))}
    </Svg>
  );
}

const OPT: [PerfBoardScope, string][] = [
  ['off', 'Private'],
  ['team', 'Teams'],
  ['department', 'Department'],
  ['org', 'Organization'],
];

function Board({ me, onPrefs }: { me: BrainPerfMe; onPrefs: () => void }) {
  const api = useBrainPerf();
  const { theme } = useTheme();
  const c = theme.colors;
  const [board, setBoard] = useState<PerfBoard>('overall');
  const [period, setPeriod] = useState<PerfBoardPeriod>('all');
  const [opt, setOpt] = useState<PerfBoardScope>(me.prefs.leaderboard);
  const scope = me.rules.leaderboard === 'off' ? 'team' : me.rules.leaderboard;
  const read = useCallback(() => api.board({ board, period, scope }), [api, board, period, scope]);
  const { data, reload } = useLive(read);
  const maxOpt = OPT.findIndex(([s]) => s === me.rules.leaderboard);
  if (me.rules.leaderboard === 'off')
    return <Text tone="muted">Your workspace has turned these leaderboards off.</Text>;
  return (
    <View style={{ gap: space.md }} testID="bp-leaderboard">
      <Text variant="label">Show me on leaderboards (private by default)</Text>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        {OPT.filter((_, i) => i <= maxOpt).map(([s, l]) => (
          <Pressable
            key={s}
            onPress={async () => {
              setOpt(s);
              const r = await api.setPrefs(s).catch(() => null);
              if (r) setOpt(r.leaderboard);
              onPrefs();
              reload();
            }}
            style={[styles.chip, { backgroundColor: opt === s ? c.accent : c.surfaceRaised }]}
          >
            <Text variant="meta" style={{ color: opt === s ? c.onAccent : c.text }}>
              {l}
            </Text>
          </Pressable>
        ))}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {PERF_BOARDS.map((b) => (
          <Pressable
            key={b}
            onPress={() => setBoard(b)}
            style={[styles.chip, { backgroundColor: board === b ? c.accent : c.surfaceRaised }]}
          >
            <Text variant="meta" style={{ color: board === b ? c.onAccent : c.text }}>
              {b === 'overall'
                ? '🧠 Overall'
                : `${PERF_CATEGORY_INFO[b].emoji} ${PERF_CATEGORY_INFO[b].label}`}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.row}>
        {(
          [
            ['week', 'Weekly'],
            ['month', 'Monthly'],
            ['all', 'All-time'],
          ] as const
        ).map(([p, l]) => (
          <Pressable
            key={p}
            onPress={() => setPeriod(p)}
            style={[styles.chip, { backgroundColor: period === p ? c.accent : c.surfaceRaised }]}
          >
            <Text variant="meta" style={{ color: period === p ? c.onAccent : c.text }}>
              {l}
            </Text>
          </Pressable>
        ))}
      </View>
      {data && !data.entries.length ? (
        <Text tone="muted">Nobody here yet. People appear once they opt in.</Text>
      ) : null}
      {data?.entries.map((e) => (
        <View
          key={e.userId}
          style={[
            styles.card,
            styles.row,
            { backgroundColor: e.me ? `${c.accent}22` : c.surface, borderColor: c.border },
          ]}
        >
          <Text variant="heading" style={{ width: 36 }}>
            {e.rank === 1 ? '👑' : e.rank === 2 ? '🥈' : e.rank === 3 ? '🥉' : `#${e.rank}`}
          </Text>
          <PersonAvatar
            userId={e.userId}
            name={e.name}
            size={36}
            presence={false}
            uri={e.avatarUrl ?? undefined}
            openProfile={!e.me}
          />
          <View style={{ flex: 1 }}>
            <PersonLink
              userId={e.me ? null : e.userId}
              name={e.name}
              variant="label"
              style={{ fontWeight: '700' }}
            >
              {e.name}
              {e.me ? ' (you)' : ''}
            </PersonLink>
            <Text variant="meta" tone="muted">
              {e.department ?? '—'} · {PERF_LEVEL_INFO[e.level].badge}{' '}
              {PERF_LEVEL_INFO[e.level].label} · {e.games} games
            </Text>
          </View>
          <Text variant="heading">{e.score}</Text>
        </View>
      ))}
      {data?.mine.rank ? (
        <Text variant="meta" tone="muted">
          Your place: #{data.mine.rank}
          {data.mine.optedIn ? '' : ' (only you see this)'}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', borderRadius: 99, borderWidth: 1, padding: 4, gap: 4 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 99 },
  hero: {
    borderRadius: 28,
    borderWidth: 1,
    padding: space.lg,
    alignItems: 'center',
    gap: space.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: {
    width: '48%',
    flexGrow: 1,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space.md,
    gap: 2,
  },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: space.md, gap: space.sm },
  badge: {
    width: '31%',
    flexGrow: 1,
    alignItems: 'center',
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space.sm,
    gap: 4,
  },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99 },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 8, borderRadius: 99, overflow: 'hidden' },
});
