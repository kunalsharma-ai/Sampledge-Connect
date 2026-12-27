import { Ionicons } from '@expo/vector-icons';
import {
  MIN_ANSWER_MS,
  checkMathAnswer,
  isMathKey,
  mathStats,
  mathTable,
  mathTyped,
  type BrainGame,
  type Difficulty,
  type MathQuestion,
  type MathRoundState,
} from '@sampledge/contracts';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useBrainRun, useTicker } from '../../lib/brain';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { useDeep } from '../../lib/gameLook';
import { LookSwitch } from '../games/LookSwitch';
import { SceneView } from '../games/SceneView';
import { RunFrame, StatTile } from './BrainBits';

export interface BrainBoardProps {
  game: BrainGame;
  difficulty: Difficulty;
  variant: string | null;
  onExit: () => void;
}

/** A question's right answer for people (choices by label, fractions as written). */
export function answerText(q: MathQuestion): string {
  if (q.kind === 'choice') return q.choices?.[q.answer] ?? String(q.answer);
  if (q.kind === 'fraction') return q.choices?.[0] ?? String(q.answer);
  if (q.kind === 'expr') return q.solution ?? `= ${q.answer}`;
  return Number.isInteger(q.answer) ? q.answer.toLocaleString('en-US') : String(q.answer);
}

/** All nine maths games share this board on the phone (same rules as the web). */
export function MathBoard({ game, difficulty, variant, onExit }: BrainBoardProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const run = useBrainRun<MathRoundState>({ game: game.id, difficulty, variant });
  const s = run.state;
  const playing = run.phase === 'playing';
  useTicker(playing, 100);
  const t = playing ? run.now() : 0;
  const q = s && !s.done ? s.qs[s.i] : null;
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    q: MathQuestion;
    given: string | null;
    n: number;
  } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const sinceQ = s ? t - s.qT - s.showMs : 0;
  const qLeft = s?.perQMs != null ? Math.max(0, s.perQMs - sinceQ) : null;
  const roundLeft = s?.roundMs != null ? Math.max(0, s.roundMs - t) : null;
  useEffect(() => {
    if (!playing || !s || s.done) return;
    if (s.roundMs !== null && t >= s.roundMs) run.act({ end: 1 }, s.roundMs);
    else if (s.perQMs !== null && sinceQ >= s.perQMs) {
      const prev = s.qs[s.i]!;
      if (!run.act({ skip: 1 })) setFeedback({ ok: false, q: prev, given: null, n: s.i });
    }
  });

  const answer = (a: unknown) => {
    if (!s || !q || sinceQ < MIN_ANSWER_MS + 50) return;
    const idx = s.i;
    const late = s.perQMs !== null && sinceQ > s.perQMs + 1500;
    const err = run.act({ a });
    if (err) {
      setNote(err);
      return;
    }
    setNote(null);
    const ok = !late && checkMathAnswer(q, a);
    void Haptics.notificationAsync(
      ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
    ).catch(() => {});
    setFeedback({ ok, q, given: String(a), n: idx });
  };

  const clock =
    roundLeft !== null
      ? `${Math.ceil(roundLeft / 1000)}s`
      : qLeft !== null
        ? `${Math.ceil(qLeft / 1000)}s`
        : null;
  const bar =
    s && (qLeft !== null || roundLeft !== null)
      ? roundLeft !== null
        ? roundLeft / s.roundMs!
        : sinceQ < 0
          ? 1
          : qLeft! / s.perQMs!
      : null;

  return (
    <RunFrame
      game={game}
      difficulty={difficulty}
      run={run}
      onExit={onExit}
      clock={clock}
      result={s ? <MathResult state={s} /> : null}
    >
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
      >
        {s ? (
          <View style={styles.row}>
            <StatTile label="Right" value={s.right} tone="good" />
            <StatTile label="Wrong" value={s.wrong} tone={s.wrong ? 'bad' : undefined} />
            <StatTile
              label={s.roundMs !== null ? 'Answered' : 'Question'}
              value={
                s.roundMs !== null
                  ? s.right + s.wrong
                  : `${Math.min(s.i + 1, s.qs.length)}/${s.qs.length}`
              }
            />
          </View>
        ) : null}
        {bar !== null ? (
          <View style={[styles.track, { backgroundColor: c.surfaceSunken }]}>
            <View
              style={{
                height: '100%',
                width: `${Math.max(0, Math.min(100, bar * 100))}%`,
                borderRadius: 4,
                backgroundColor: (qLeft ?? roundLeft ?? 0) < 3000 ? c.danger : '#F59E0B',
              }}
            />
          </View>
        ) : null}
        {note ? (
          <Text variant="meta" tone="danger" style={{ textAlign: 'center' }}>
            {note}
          </Text>
        ) : null}
        {feedback && !feedback.ok ? (
          <View
            style={[
              styles.explain,
              { borderColor: alpha('#F59E0B', 0.4), backgroundColor: alpha('#F59E0B', 0.1) },
            ]}
            testID="math-explain"
          >
            <Ionicons name="bulb-outline" size={20} color="#F59E0B" />
            <View style={{ flex: 1 }}>
              <Text variant="label">
                {feedback.q.prompt}
                {feedback.q.numbers ? ` (${feedback.q.numbers.join(', ')})` : ''}: the answer is{' '}
                {answerText(feedback.q)}
                {feedback.given === null ? ' (time ran out)' : ` (you said ${feedback.given})`}
              </Text>
              <Text variant="meta" tone="muted">
                {feedback.q.explain}
              </Text>
            </View>
          </View>
        ) : feedback?.ok ? (
          <Text variant="label" style={{ textAlign: 'center', color: c.success }}>
            Right!
          </Text>
        ) : null}
        {q && s ? (
          <QuestionCard
            key={s.i}
            game={game.id}
            q={q}
            sinceQ={sinceQ}
            stepMs={q.steps ? s.showMs / q.steps.length : 0}
            onAnswer={answer}
            disabled={!playing}
            flash={feedback && feedback.n === s.i - 1 ? feedback.ok : null}
          />
        ) : null}
      </ScrollView>
    </RunFrame>
  );
}

function QuestionCard({
  game,
  q,
  sinceQ,
  stepMs,
  onAnswer,
  disabled,
  flash,
}: {
  game: string;
  q: MathQuestion;
  sinceQ: number;
  stepMs: number;
  onAnswer: (a: unknown) => void;
  disabled: boolean;
  flash: boolean | null;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [value, setValue] = useState('');
  const showing = q.steps && sinceQ < 0;
  const submit = () => {
    if (value.trim()) onAnswer(value.trim());
  };

  // Chain: one step at a time, nothing left on screen.
  const total = (q.steps?.length ?? 0) * stepMs;
  const k = Math.min((q.steps?.length ?? 1) - 1, Math.floor((sinceQ + total) / stepMs));
  const step = q.steps && showing ? q.steps[k]! : null;
  const { deep } = useDeep();
  const table = useMemo(() => mathTable(q, value, step), [q, value, step]);
  if (deep)
    return (
      <View
        style={[
          styles.table,
          { borderColor: flash === true ? c.success : flash === false ? c.danger : 'transparent' },
        ]}
        testID="math-table"
      >
        {step !== null ? (
          <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
            Step {k + 1} of {q.steps!.length}: keep the total in your head
          </Text>
        ) : null}
        <SceneView
          game={game}
          scene={table}
          disabled={disabled}
          onAction={(a) => {
            if (isMathKey(a)) setValue((v) => mathTyped(v, a.mathKey));
            else onAnswer((a as { a: unknown }).a);
          }}
        />
      </View>
    );
  if (q.steps && showing) {
    return (
      <LinearGradient colors={['#F97316', '#7E22CE']} style={styles.chain} testID="math-chain">
        <Text variant="meta" style={{ color: 'rgba(255,255,255,0.85)' }}>
          Step {k + 1} of {q.steps.length}: keep the total in your head
        </Text>
        <Text style={{ fontSize: 72, fontWeight: '900', color: '#fff' }}>{q.steps[k]}</Text>
      </LinearGradient>
    );
  }

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: c.surface,
          borderColor: flash === true ? c.success : flash === false ? c.danger : c.border,
        },
      ]}
      testID="math-question"
    >
      <LookSwitch />
      <Text variant="overline" tone="muted">
        {q.label}
      </Text>
      <Text
        style={{
          fontSize: q.prompt.length > 14 ? 30 : 40,
          lineHeight: q.prompt.length > 14 ? 38 : 50,
          fontWeight: '900',
          textAlign: 'center',
          color: c.text,
        }}
        testID="math-prompt"
      >
        {q.steps ? 'What is the result?' : q.prompt}
      </Text>
      {q.numbers ? (
        <View style={styles.wrap}>
          {q.numbers.map((n, i) => (
            <Pressable
              key={i}
              onPress={() => setValue((v) => `${v}${v && /\d$/.test(v) ? ' + ' : ''}${n}`)}
            >
              <LinearGradient colors={['#FBBF24', '#DB2777']} style={styles.numTile}>
                <Text variant="title" style={{ color: '#fff' }}>
                  {n}
                </Text>
              </LinearGradient>
            </Pressable>
          ))}
        </View>
      ) : null}
      {q.kind === 'choice' ? (
        <View style={styles.choices}>
          {q.choices!.map((ch, i) => (
            <Pressable
              key={i}
              disabled={disabled}
              onPress={() => onAnswer(i)}
              testID={`math-choice-${i}`}
              style={({ pressed }) => [
                styles.choice,
                {
                  backgroundColor: pressed ? alpha(c.accent, 0.15) : c.surfaceRaised,
                  borderColor: c.border,
                },
              ]}
            >
              <Text variant="title">{ch}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <>
          <View style={[styles.answer, { borderColor: c.accent, backgroundColor: c.background }]}>
            <Text
              variant="title"
              style={{ fontSize: 28, lineHeight: 36, color: value ? c.text : c.textSubtle }}
              testID="math-input"
            >
              {value ||
                (q.kind === 'expr' ? 'e.g. (3 + 5) × 2' : q.kind === 'fraction' ? 'a/b' : '?')}
            </Text>
          </View>
          <Keypad
            expr={q.kind === 'expr'}
            frac={q.kind === 'fraction'}
            disabled={disabled}
            onKey={(k) => setValue((v) => (k === 'del' ? v.slice(0, -1) : v + k))}
            onEnter={submit}
          />
        </>
      )}
    </View>
  );
}

function Keypad({
  expr,
  frac,
  disabled,
  onKey,
  onEnter,
}: {
  expr: boolean;
  frac: boolean;
  disabled: boolean;
  onKey: (k: string) => void;
  onEnter: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '-', '0', '.'];
  const extra = expr ? ['+', '−', '×', '÷', '(', ')'] : frac ? ['/'] : [];
  const key = (label: string, onPress: () => void, tint?: boolean) => (
    <Pressable
      key={label}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label === '⌫' ? 'Delete' : label}
      style={({ pressed }) => [
        styles.key,
        {
          backgroundColor: tint
            ? alpha(c.accent, pressed ? 0.25 : 0.12)
            : pressed
              ? alpha(c.accent, 0.15)
              : c.surfaceSunken,
        },
      ]}
    >
      <Text variant="title" style={tint ? { color: c.accent } : undefined}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View style={styles.pad}>
      {keys.map((k) => key(k === '-' ? '±' : k, () => onKey(k)))}
      {extra.map((k) => key(k, () => onKey(k === '−' ? '-' : k), true))}
      {key('⌫', () => onKey('del'))}
      <Pressable
        disabled={disabled}
        onPress={onEnter}
        style={{ flexGrow: 2, flexBasis: '60%' }}
        testID="math-submit"
      >
        <LinearGradient
          colors={['#F59E0B', '#EA580C']}
          style={[styles.key, { flexDirection: 'row', gap: 6 }]}
        >
          <Ionicons name="checkmark" size={22} color="#fff" />
          <Text variant="bodyStrong" style={{ color: '#fff' }}>
            Enter
          </Text>
        </LinearGradient>
      </Pressable>
    </View>
  );
}

function MathResult({ state }: { state: MathRoundState }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const st = mathStats(state);
  const missed = state.answers.map((a, i) => ({ a, q: state.qs[i]! })).filter((x) => !x.a.ok);
  return (
    <View style={{ gap: space.md }} testID="math-result">
      <View style={styles.row}>
        <StatTile label="Correct" value={st.right ?? 0} tone="good" />
        <StatTile label="Incorrect" value={st.wrong ?? 0} tone={st.wrong ? 'bad' : undefined} />
        <StatTile label="Accuracy" value={`${st.accuracy ?? 0}%`} />
      </View>
      <View style={styles.row}>
        <StatTile label="Average" value={`${((st.avgMs ?? 0) / 1000).toFixed(1)}s`} />
        <StatTile
          label="Fastest"
          value={st.fastestMs ? `${(st.fastestMs / 1000).toFixed(1)}s` : '–'}
        />
        <StatTile label="Score" value={state.score.toLocaleString('en-US')} />
      </View>
      {missed.length ? (
        <View
          style={[
            styles.card,
            { alignItems: 'stretch', backgroundColor: c.surface, borderColor: c.border },
          ]}
        >
          <Text variant="bodyStrong">Learn from the ones you missed</Text>
          {missed.map(({ a, q }, i) => (
            <View key={i} style={{ gap: 2 }}>
              <Text variant="label">
                {q.prompt}
                {q.numbers ? ` (${q.numbers.join(', ')})` : ''} → {answerText(q)}
                <Text variant="meta" tone="muted">
                  {a.given === null ? ' · time ran out' : ` · you said ${a.given}`}
                </Text>
              </Text>
              <Text variant="meta" tone="muted">
                {q.explain}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text variant="bodyStrong" style={{ textAlign: 'center', color: c.success }}>
          Every answer right. Try the next level!
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  table: { borderWidth: 2, borderRadius: radius.lg, paddingVertical: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  explain: {
    flexDirection: 'row',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.md,
  },
  chain: {
    height: 260,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  card: {
    borderRadius: radius.xl,
    borderWidth: 2,
    padding: space.lg,
    gap: space.md,
    alignItems: 'center',
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm },
  numTile: {
    width: 54,
    height: 54,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignSelf: 'stretch' },
  choice: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 60,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.sm,
  },
  answer: {
    alignSelf: 'stretch',
    minHeight: 60,
    borderRadius: radius.md,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pad: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignSelf: 'stretch' },
  key: {
    flexGrow: 1,
    flexBasis: '30%',
    height: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
