import { PointsNote } from '../rewards/Policy';
import { Ionicons } from '@expo/vector-icons';
import {
  BRAIN_CATEGORY_BY_ID,
  DIFFICULTY_COLORS,
  DIFFICULTY_EMOJI,
  DIFFICULTY_LABELS,
  computerScore,
  type BrainGame,
  type Difficulty,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { useFullView } from '../../lib/fullView';
import { FullViewBars, FullViewButton } from '../games/FullView';
import { ComputerContext, type BrainRun } from '../../lib/brain';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

export function LevelBadge({ d }: { d: Difficulty }) {
  return (
    <LinearGradient
      colors={DIFFICULTY_COLORS[d]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.badge}
    >
      <Text variant="meta" style={{ color: '#fff', fontWeight: '700' }} numberOfLines={1}>
        {DIFFICULTY_EMOJI[d]} {DIFFICULTY_LABELS[d]}
      </Text>
    </LinearGradient>
  );
}

/** A labelled number tile. */
export function StatTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: ReactNode;
  tone?: 'good' | 'bad';
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.tile, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
      <Text
        variant="title"
        style={{
          fontVariant: ['tabular-nums'],
          color: tone === 'good' ? c.success : tone === 'bad' ? c.danger : c.text,
        }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      <Text variant="meta" tone="muted" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function Chip({
  on,
  onPress,
  children,
  testID,
}: {
  on: boolean;
  onPress: () => void;
  children: ReactNode;
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[
        styles.chip,
        on
          ? { backgroundColor: alpha(c.accent, 0.15), borderColor: c.accent }
          : { borderColor: c.border, backgroundColor: c.surface },
      ]}
    >
      <Text variant="label" style={{ color: on ? c.accent : c.text }}>
        {children}
      </Text>
    </Pressable>
  );
}

/** The arena's primary button: a gradient in the arena's colours. */
export function GradientButton({
  title,
  icon,
  colors,
  onPress,
  disabled,
  testID,
}: {
  title: string;
  icon?: keyof typeof Ionicons.glyphMap;
  colors: readonly [string, string];
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => ({ opacity: disabled ? 0.5 : pressed ? 0.85 : 1 })}
    >
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.go}>
        {icon ? <Ionicons name={icon} size={18} color="#fff" /> : null}
        <Text variant="bodyStrong" style={{ color: '#fff' }}>
          {title}
        </Text>
      </LinearGradient>
    </Pressable>
  );
}

/** A small line chart (oldest left), for score and speed history. */
export function LineChart({
  points,
  color,
  height = 90,
}: {
  points: number[];
  color: string;
  height?: number;
}) {
  const [w, setW] = useState(0);
  if (points.length < 2)
    return (
      <Text variant="meta" tone="muted">
        Play a few more rounds to see your progress here.
      </Text>
    );
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const xy = points.map((p, i) => [
    (i / (points.length - 1)) * Math.max(1, w - 8) + 4,
    height - 6 - ((p - min) / Math.max(1, max - min)) * (height - 12),
  ]);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height }}>
      {w ? (
        <Svg width={w} height={height}>
          <Polyline
            points={xy.map(([x, y]) => `${x},${y}`).join(' ')}
            fill="none"
            stroke={color}
            strokeWidth={2.5}
          />
          {xy.map(([x, y], i) => (
            <Circle key={i} cx={x} cy={y} r={2.5} fill={color} />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

/**
 * The frame every arena run shares on the phone: header with level and leave, a 3-2-1 countdown
 * before the clock starts, sending to the server, and the verified result.
 */
export function RunFrame<S>({
  game,
  difficulty,
  run,
  onExit,
  clock,
  children,
  result,
  countdown = true,
}: {
  game: BrainGame;
  difficulty: Difficulty;
  run: BrainRun<S>;
  onExit: () => void;
  clock?: ReactNode;
  children: ReactNode;
  result?: ReactNode;
  countdown?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [full] = useFullView();
  const cat = BRAIN_CATEGORY_BY_ID[game.arena];
  const computer = useContext(ComputerContext);
  const mark = computer ? computerScore(game.solo ?? game.id, difficulty) : null;
  const [count, setCount] = useState<number | null>(null);
  const { phase, begin } = run;
  useEffect(() => {
    if (phase !== 'ready' || !countdown) return;
    let n = 3;
    setCount(n);
    const id = setInterval(() => {
      n -= 1;
      if (n <= 0) {
        clearInterval(id);
        setCount(null);
        begin();
      } else setCount(n);
    }, 800);
    return () => clearInterval(id);
  }, [phase, countdown, begin]);

  const leave = () => {
    if (run.phase === 'playing') void run.finish(true);
    onExit();
  };

  return (
    <View style={{ flex: 1 }} testID="brain-run">
      <FullViewBars header={false} />
      <LinearGradient
        colors={cat.colors as [string, string]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.runHead, full && { paddingVertical: 6 }]}
      >
        <Pressable
          onPress={leave}
          accessibilityRole="button"
          accessibilityLabel={run.phase === 'playing' ? 'Leave (counts as quitting)' : 'Back'}
          hitSlop={8}
        >
          <Ionicons name="close" size={24} color="#fff" />
        </Pressable>
        {full ? null : <Text style={{ fontSize: 24 }}>{game.emoji}</Text>}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyStrong" style={{ color: '#fff' }} numberOfLines={1}>
            {game.title}
          </Text>
          <Text variant="meta" style={{ color: 'rgba(255,255,255,0.85)' }} numberOfLines={1}>
            {computer
              ? `🤖 ${mark === null ? 'Reach the computer’s mark' : `Beat ${mark.toLocaleString('en-US')}`}`
              : cat.short}
          </Text>
        </View>
        {full ? null : <LevelBadge d={difficulty} />}
        {run.phase === 'playing' && clock ? (
          <Text variant="title" style={{ color: '#fff', fontVariant: ['tabular-nums'] }}>
            {clock}
          </Text>
        ) : null}
        <FullViewButton />
      </LinearGradient>
      <View style={{ flex: 1 }}>
        {run.phase === 'starting' ? (
          <Center>
            <ActivityIndicator color={c.accent} />
            <Text tone="muted">Getting your round ready…</Text>
          </Center>
        ) : run.phase === 'error' ? (
          <Center>
            <Ionicons name="alert-circle-outline" size={36} color={c.danger} />
            <Text variant="bodyStrong">Something went wrong</Text>
            <Text tone="muted" style={{ textAlign: 'center' }}>
              {run.error}
            </Text>
            <GradientButton
              title="Try again"
              icon="refresh"
              colors={cat.colors as [string, string]}
              onPress={run.restart}
            />
          </Center>
        ) : run.phase === 'finishing' ? (
          <Center>
            <ActivityIndicator color={c.accent} />
            <Text tone="muted">The server is checking your round…</Text>
          </Center>
        ) : run.phase === 'done' ? (
          <ResultPanel game={game} run={run} onExit={onExit}>
            {result}
          </ResultPanel>
        ) : (
          <>
            {children}
            {run.phase === 'ready' && countdown && count !== null ? (
              <View
                style={[
                  StyleSheet.absoluteFill,
                  styles.count,
                  { backgroundColor: alpha(c.background, 0.8) },
                ]}
              >
                <Text style={{ fontSize: 110, fontWeight: '900', color: cat.colors[0] }}>
                  {count}
                </Text>
              </View>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

function Center({ children }: { children: ReactNode }) {
  return <View style={styles.center}>{children}</View>;
}

function ResultPanel<S>({
  game,
  run,
  onExit,
  children,
}: {
  game: BrainGame;
  run: BrainRun<S>;
  onExit: () => void;
  children?: ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const computer = useContext(ComputerContext);
  const r = run.result;
  if (!r) return null;
  const cat = BRAIN_CATEGORY_BY_ID[game.arena];
  return (
    <View style={{ padding: space.lg, gap: space.lg }} testID="brain-result">
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <LinearGradient
          colors={r.won ? ['#FBBF24', '#F97316'] : ['#94A3B8', '#475569']}
          style={styles.trophy}
        >
          <Ionicons name={r.won ? 'trophy' : 'medal'} size={40} color="#fff" />
        </LinearGradient>
        <Text variant="title">
          {computer
            ? r.won
              ? 'You beat the computer!'
              : 'The computer wins this one'
            : r.won
              ? 'Level passed!'
              : 'Round complete'}
        </Text>
        <Text tone="muted" style={{ textAlign: 'center' }}>
          {r.summary}
        </Text>
        {r.points > 0 ? (
          <View style={[styles.points, { backgroundColor: alpha(c.accent, 0.12) }]}>
            <Text variant="label" tone="accent">
              +{r.points} SC
            </Text>
          </View>
        ) : null}
        {r.points > 0 ? <PointsNote style={{ alignSelf: 'center' }} /> : null}
        {r.reward?.lines.map((l) => (
          <Text key={l} variant="meta" tone="muted">
            {l}
          </Text>
        ))}
        <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
          Checked by the server from every {game.id === 'brain-typing' ? 'key' : 'answer'} you gave.
        </Text>
      </View>
      {children}
      <GradientButton
        title="Play again"
        icon="refresh"
        colors={cat.colors as [string, string]}
        onPress={run.restart}
        testID="brain-again"
      />
      <Pressable onPress={onExit} style={styles.quiet} accessibilityRole="button">
        <Text variant="bodyStrong" tone="accent">
          Back to {game.title}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  tile: {
    flex: 1,
    minWidth: 90,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.sm,
    alignItems: 'center',
    gap: 2,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  go: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radius.lg,
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  runHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
  },
  count: { alignItems: 'center', justifyContent: 'center' },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    padding: space.xl,
  },
  trophy: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  points: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  quiet: { alignItems: 'center', paddingVertical: space.sm },
});
