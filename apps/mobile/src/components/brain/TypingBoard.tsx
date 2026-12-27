import {
  IMPOSSIBLE_STRIKES,
  TYPING_LANGUAGES,
  TYPING_MODES,
  TYPING_TARGETS,
  keyboardShow,
  parseTypingVariant,
  typingNumbers,
  typingStats,
  typingStrikes,
  typingTimeline,
  type TypingState,
} from '@sampledge/contracts';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useBrainApi, useBrainRun, useTicker } from '../../lib/brain';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { ExhibitBox } from '../games/ExhibitBox';
import { LookSwitch } from '../games/LookSwitch';
import { LineChart, RunFrame, StatTile } from './BrainBits';
import type { BrainBoardProps } from './MathBoard';

export const fmtSecs = (s: number) =>
  s % 60 === 0
    ? `${s / 60} minute${s === 60 ? '' : 's'}`
    : s > 60
      ? `${Math.floor(s / 60)}m ${s % 60}s`
      : `${s} seconds`;

/**
 * Typing Master on the phone: the phone keyboard types into a hidden field, every character
 * is checked with the same rules as the web and the server (docs/brain-arena.md → Typing).
 * Suggestions and autocorrect are off, since a word dropped in at once counts as pasting.
 */
export function TypingBoard({ game, difficulty, variant, onExit }: BrainBoardProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const run = useBrainRun<TypingState>({ game: game.id, difficulty, variant });
  const v = parseTypingVariant(variant);
  const s = run.state;
  const playing = run.phase === 'playing';
  useTicker(playing);
  const elapsed = playing ? run.now() : s?.done ? s.secs * 1000 : 0;
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const [note, setNote] = useState<string | null>(null);
  const [last, setLast] = useState<{ key: string; ok: boolean; at: number } | null>(null);

  // The clock ends the test: one "end" action stamped at the limit.
  useEffect(() => {
    if (!playing || !s || s.startT === null) return;
    const id = setInterval(() => {
      if (run.now() >= s.startT! + s.secs * 1000) run.act({ end: 1 }, s.startT! + s.secs * 1000);
    }, 100);
    return () => clearInterval(id);
  }, [playing, s, run]);

  useEffect(() => {
    if (run.phase === 'ready') setTimeout(() => field.current?.focus(), 300);
  }, [run.phase]);

  const press = (ch: string) => {
    const ok = ch === s?.text[s.typed.length];
    setLast((l) => ({ key: ch, ok, at: (l?.at ?? 0) + 1 }));
    if (run.phase === 'ready') {
      run.begin();
      return run.act({ k: ch }, 0);
    }
    return run.act({ k: ch });
  };

  const lang = TYPING_LANGUAGES.find((l) => l.id === v.lang)!;
  const mode = TYPING_MODES.find((m) => m.id === v.mode)!;
  const active = run.phase === 'ready' || playing;
  const n = s ? typingNumbers(s, elapsed) : null;
  const goal = TYPING_TARGETS[difficulty];
  const pos = s?.typed.length ?? 0;
  const from = s ? Math.max(0, s.text.lastIndexOf(' ', Math.max(0, pos - 60)) + 1) : 0;
  const to = s ? Math.min(s.text.length, pos + 160) : 0;

  const next = s?.text[pos];
  const keys = useMemo(() => keyboardShow(next, last), [next, last]);

  return (
    <RunFrame
      game={game}
      difficulty={difficulty}
      run={run}
      onExit={onExit}
      countdown={false}
      clock={s ? `${Math.max(0, Math.ceil(s.secs - elapsed / 1000))}s` : null}
      result={s ? <TypingResult state={s} game={game.id} variant={variant} /> : null}
    >
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.md }}
        keyboardShouldPersistTaps="always"
      >
        <LookSwitch />
        <Text variant="meta" tone="muted">
          {lang.flag} {lang.title} · {mode.emoji} {mode.title} · {fmtSecs(v.secs)}
          {difficulty === 'expert' ? ' · Corrections only in the current word' : ''}
        </Text>
        {difficulty === 'impossible' ? (
          <Text variant="meta" tone="danger">
            No backspace · {IMPOSSIBLE_STRIKES} mistakes end the test
          </Text>
        ) : null}
        {s && n ? (
          <>
            <View style={styles.row} testID="typing-live">
              <StatTile label="WPM" value={s.startT === null ? '–' : n.wpm} />
              <StatTile
                label="Accuracy"
                value={`${n.accuracy}%`}
                tone={n.accuracy >= goal.accuracy ? 'good' : 'bad'}
              />
              <StatTile
                label={difficulty === 'impossible' ? 'Strikes' : 'Errors'}
                value={difficulty === 'impossible' ? typingStrikes(s) : s.wrong}
                tone={s.wrong ? 'bad' : undefined}
              />
            </View>
            <View style={[styles.track, { backgroundColor: c.surfaceSunken }]}>
              <View
                style={{
                  height: '100%',
                  borderRadius: 3,
                  backgroundColor: '#14B8A6',
                  width: `${Math.min(100, (elapsed / (s.secs * 1000)) * 100)}%`,
                }}
              />
            </View>
            <Pressable
              onPress={() => field.current?.focus()}
              style={styles.textBox}
              testID="typing-text"
            >
              <Text style={styles.mono}>
                {from > 0 ? <Text style={{ color: '#334155' }}>… </Text> : null}
                {[...s.text.slice(from, to)].map((ch, j) => {
                  const i = from + j;
                  const typed = s.typed[i];
                  const done = i < pos;
                  const ok = done && typed === ch;
                  return (
                    <Text
                      key={i}
                      style={
                        i === pos
                          ? styles.caret
                          : done
                            ? {
                                color: ok ? '#E2E8F0' : '#F87171',
                                backgroundColor: ok ? undefined : 'rgba(248,113,113,0.15)',
                              }
                            : { color: '#64748B' }
                      }
                    >
                      {done && !ok && ch === ' ' ? '·' : ch}
                    </Text>
                  );
                })}
              </Text>
              <TextInput
                ref={field}
                value=""
                editable={active}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                spellCheck={false}
                keyboardType={'visible-password' as 'default'}
                contextMenuHidden
                caretHidden
                accessibilityLabel="Type here"
                testID="typing-input"
                style={styles.hidden}
                onKeyPress={(e) => {
                  if (e.nativeEvent.key === 'Backspace' && playing) setNote(run.act({ b: 1 }));
                }}
                onChangeText={(txt) => {
                  for (const ch of [...txt]) {
                    const err = press(ch === '\n' ? ' ' : ch);
                    setNote(err);
                    if (err) break;
                  }
                }}
              />
            </Pressable>
            <ExhibitBox show={keys} flat={null} label="Keyboard" ratio={0.44} />
            <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
              {note ??
                (s.startT === null
                  ? 'Tap the text and start typing: the clock starts with your first key.'
                  : `Pass ${difficulty}: ${goal.wpm} WPM at ${goal.accuracy}% accuracy.`)}
            </Text>
          </>
        ) : null}
      </ScrollView>
    </RunFrame>
  );
}

function TypingResult({
  state,
  game,
  variant,
}: {
  state: TypingState;
  game: string;
  variant: string | null;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const st = typingStats(state);
  const api = useBrainApi();
  const [history, setHistory] = useState<number[]>([]);
  useEffect(() => {
    void api
      .history(game, variant)
      .then((h) => setHistory(h.map((x) => x.stats.wpm ?? x.score / 10)))
      .catch(() => setHistory([]));
  }, [api, game, variant]);
  return (
    <View style={{ gap: space.sm }} testID="typing-result">
      <View style={styles.row}>
        <StatTile label="WPM" value={st.wpm ?? 0} tone="good" />
        <StatTile label="CPM" value={st.cpm ?? 0} />
        <StatTile label="Accuracy" value={`${st.accuracy ?? 0}%`} />
      </View>
      <View style={styles.row}>
        <StatTile label="Raw WPM" value={st.raw ?? 0} />
        <StatTile label="Errors" value={st.errors ?? 0} tone={st.errors ? 'bad' : undefined} />
        <StatTile label="Words right" value={st.words ?? 0} />
      </View>
      <View style={[styles.panel, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Text variant="label">Your speed through the test (WPM each second)</Text>
        <LineChart points={typingTimeline(state).map((p) => p.wpm)} color="#14B8A6" />
      </View>
      {history.length >= 2 ? (
        <View style={[styles.panel, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text variant="label">Your improvement: WPM in your last tests of this kind</Text>
          <LineChart points={history} color="#A78BFA" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  textBox: {
    backgroundColor: '#020617',
    borderRadius: radius.lg,
    padding: space.lg,
    minHeight: 180,
  },
  mono: { fontFamily: 'monospace', fontSize: 21, lineHeight: 34 },
  caret: { color: '#0F172A', backgroundColor: '#5EEAD4' },
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0, left: 0, top: 0 },
  panel: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
});
