import { PointsNote } from '../../components/rewards/Policy';
import {
  BRAIN_CATEGORY_BY_ID,
  BRAIN_GAME_BY_ID,
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  QUICK_VARIANTS,
  TYPING_DURATIONS,
  TYPING_LANGUAGES,
  TYPING_MAX_SECS,
  TYPING_MIN_SECS,
  TYPING_MODES,
  TYPING_TARGETS,
  anyGameById,
  arenaPackChoices,
  parseTypingVariant,
  typingVariantId,
  type BrainBoard,
  type BrainGame,
  type Difficulty,
} from '@sampledge/contracts';
import { WaysToPlay } from '../../components/games/match/Hero';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Chip, GradientButton, LevelBadge, LineChart } from '../../components/brain/BrainBits';
import { fmtSecs } from '../../components/brain/TypingBoard';
import { Button } from '../../components/Button';
import { RankCard } from '../../components/rankings/RankCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useBrainApi, useBrainOverview } from '../../lib/brain';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PlayViewChoice } from '../../components/games/FullView';
import { withSection } from '../../ui/section';

/** The last level and variants picked, kept while the app is open. */
let lastLevel: Difficulty = 'medium';
const lastVariant: Record<string, string> = {};

/** One arena game's page on the phone: level, way to play, best, history and leaderboard. */
function BrainGamePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const g = BRAIN_GAME_BY_ID[id ?? ''];
  const { theme } = useTheme();
  const c = theme.colors;
  const { data } = useBrainOverview();
  const [level, setLevel] = useState<Difficulty>(lastLevel);
  const [variant, setVariant] = useState<string | null>(
    () => (g && (lastVariant[g.id] ?? g.defaultVariant ?? g.variants?.[0]?.id)) || null,
  );
  if (!g)
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: 'Brain Arena' }} />
        <View style={{ padding: space.xl }}>
          <Text variant="bodyStrong">This game isn’t available.</Text>
        </View>
      </Screen>
    );
  const cat = BRAIN_CATEGORY_BY_ID[g.arena];
  const st = data?.games[g.id];
  const off = !!data?.disabledGames.includes(g.id);
  const packs = data ? arenaPackChoices(data, g.id) : null;
  const v =
    packs && !packs.some((p) => p.variant === variant) ? (packs[0]?.variant ?? null) : variant;
  const best = v ? st?.bestByVariant[v] : null;
  const pick = (d: Difficulty) => {
    lastLevel = d;
    setLevel(d);
  };
  const pickVariant = (v: string) => {
    lastVariant[g.id] = v;
    setVariant(v);
  };

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: g.title }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}>
        <LinearGradient
          colors={g.colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={{ fontSize: 40 }}>{g.emoji}</Text>
          <Text variant="title" style={{ color: '#fff' }}>
            {g.title}
          </Text>
          <Text variant="meta" style={{ color: 'rgba(255,255,255,0.85)' }}>
            {cat.emoji} {cat.short}
          </Text>
          <Text style={{ color: 'rgba(255,255,255,0.92)' }}>{g.blurb}</Text>
          {st ? (
            <View style={styles.stats}>
              <Mini label="Played" value={st.played} />
              <Mini label="Best" value={st.best.toLocaleString('en-US')} />
              <Mini label="Accuracy" value={st.accuracy === null ? '–' : `${st.accuracy}%`} />
              <Mini label="SampCoins" value={st.points} />
            </View>
          ) : null}
          {st ? <PointsNote onColour /> : null}
        </LinearGradient>

        <View style={{ gap: space.sm }}>
          <Text variant="heading">Level</Text>
          <View style={styles.wrap}>
            {DIFFICULTIES.map((d) => (
              <Chip key={d} on={level === d} onPress={() => pick(d)} testID={`brain-level-${d}`}>
                {DIFFICULTY_LABELS[d]}
              </Chip>
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <LevelBadge d={level} />
            {g.id === 'brain-typing' ? (
              <Text variant="meta" tone="muted">
                Pass: {TYPING_TARGETS[level].wpm} WPM at {TYPING_TARGETS[level].accuracy}% accuracy
              </Text>
            ) : level === 'impossible' ? (
              <Text variant="meta" tone="danger">
                One mistake ends the round
              </Text>
            ) : null}
          </View>
        </View>

        {packs ? (
          <View style={{ gap: space.sm }}>
            <Text variant="heading">Pack</Text>
            <View style={styles.wrap}>
              {packs.map((p) => (
                <Chip key={p.id} on={v === p.variant} onPress={() => pickVariant(p.variant)}>
                  {p.title}
                </Chip>
              ))}
            </View>
            <Text variant="meta" tone="muted">
              {packs.find((p) => p.variant === v)?.description ||
                'Written by your workspace owner.'}
            </Text>
          </View>
        ) : (
          <VariantPicker game={g} variant={variant} onChange={pickVariant} />
        )}

        {off ? (
          <Text tone="danger">Your workspace owner has switched this game off.</Text>
        ) : (
          <PlayViewChoice />
        )}
        {off ? null : (
          <GradientButton
            title="Play"
            icon="play"
            colors={g.colors}
            testID="brain-play"
            onPress={() =>
              router.push({
                pathname: '/brain/play',
                params: { id: g.id, level, ...(v ? { variant: v } : {}) },
              })
            }
          />
        )}
        <RankCard board="brain" game={g.id} />
        {off || packs ? null : (
          <WaysToPlay
            game={anyGameById(g.id)!}
            difficulty={level}
            onFriends={() =>
              router.push({
                pathname: '/brain/battle',
                params: { game: g.id, level, ...(v ? { variant: v } : {}) },
              })
            }
            onComputer={(l) =>
              router.push({
                pathname: '/brain/play',
                params: { id: g.id, level: l, computer: '1', ...(v ? { variant: v } : {}) },
              })
            }
          />
        )}
        {off ? null : (
          <GradientButton
            title="Challenge people"
            icon="flash"
            colors={['#E11D48', '#F97316']}
            testID="brain-challenge-open"
            onPress={() =>
              router.push({
                pathname: '/brain/battle',
                params: { game: g.id, level, ...(v ? { variant: v } : {}) },
              })
            }
          />
        )}

        <View style={[styles.panel, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text variant="heading">How to play</Text>
          {g.howTo.map((h) => (
            <Text key={h} tone="muted">
              • {h}
            </Text>
          ))}
          <Button
            title="Full guide"
            icon="book"
            kind="quiet"
            onPress={() => router.push({ pathname: '/games/guide', params: { game: g.id } })}
          />
        </View>
        {best ? (
          <View style={[styles.panel, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text variant="heading">Personal best for this setting</Text>
            <Text>{best.summary}</Text>
          </View>
        ) : null}
        <History game={g.id} variant={v} />
        <Leaderboard game={g.id} variant={v} />
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', BrainGamePage);

function Mini({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.mini}>
      <Text variant="bodyStrong" style={{ color: '#fff' }}>
        {value}
      </Text>
      <Text variant="meta" style={{ color: 'rgba(255,255,255,0.8)' }}>
        {label}
      </Text>
    </View>
  );
}

function VariantPicker({
  game: g,
  variant,
  onChange,
}: {
  game: BrainGame;
  variant: string | null;
  onChange: (v: string) => void;
}) {
  const [custom, setCustom] = useState('');
  if (g.id === 'brain-typing') {
    const v = parseTypingVariant(variant);
    const set = (p: Partial<typeof v>) => onChange(typingVariantId({ ...v, ...p }));
    return (
      <View style={{ gap: space.md }}>
        <Group title="Language">
          {TYPING_LANGUAGES.map((l) => (
            <Chip key={l.id} on={v.lang === l.id} onPress={() => set({ lang: l.id })}>
              {l.flag} {l.title}
            </Chip>
          ))}
        </Group>
        <Group title="Text">
          {TYPING_MODES.map((m) => (
            <Chip key={m.id} on={v.mode === m.id} onPress={() => set({ mode: m.id })}>
              {m.emoji} {m.title}
            </Chip>
          ))}
        </Group>
        <Group title="Length">
          {TYPING_DURATIONS.map((s) => (
            <Chip key={s} on={v.secs === s} onPress={() => set({ secs: s })}>
              {fmtSecs(s)}
            </Chip>
          ))}
          <CustomSecs
            value={custom}
            on={!(TYPING_DURATIONS as readonly number[]).includes(v.secs)}
            onChange={(txt) => {
              setCustom(txt);
              const n = Math.round(Number(txt));
              if (Number.isFinite(n) && n >= TYPING_MIN_SECS && n <= TYPING_MAX_SECS)
                set({ secs: n });
            }}
          />
        </Group>
      </View>
    );
  }
  if (g.id === 'brain-tables') {
    const opts = ['mix', ...Array.from({ length: 24 }, (_, i) => `t${i + 2}`)];
    return (
      <Group title="Times table">
        {opts.map((o) => (
          <Chip key={o} on={variant === o} onPress={() => onChange(o)}>
            {o === 'mix' ? '🔀 All mixed' : `× ${o.slice(1)}`}
          </Chip>
        ))}
      </Group>
    );
  }
  if (g.variants?.length)
    return (
      <Group title={g.id === 'brain-quickcalc' ? 'Operation' : 'Way to play'}>
        {(g.id === 'brain-quickcalc' ? QUICK_VARIANTS : g.variants).map((x) => (
          <Chip key={x.id} on={variant === x.id} onPress={() => onChange(x.id)}>
            {x.emoji} {x.title}
          </Chip>
        ))}
      </Group>
    );
  return null;
}

function CustomSecs({
  value,
  on,
  onChange,
}: {
  value: string;
  on: boolean;
  onChange: (v: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.custom, { borderColor: on ? c.accent : c.border }]}>
      <Text variant="label">Custom</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="number-pad"
        placeholder={`${TYPING_MIN_SECS}-${TYPING_MAX_SECS}`}
        placeholderTextColor={c.textSubtle}
        style={{ color: c.text, minWidth: 56, paddingVertical: 0 }}
        accessibilityLabel="Custom length in seconds"
      />
      <Text variant="label">s</Text>
    </View>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="heading">{title}</Text>
      <View style={styles.wrap}>{children}</View>
    </View>
  );
}

function History({ game, variant }: { game: string; variant: string | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useBrainApi();
  const [points, setPoints] = useState<number[] | null>(null);
  useEffect(() => {
    void api
      .history(game, variant)
      .then((h) =>
        setPoints(h.map((x) => (game === 'brain-typing' ? (x.stats.wpm ?? 0) : x.score))),
      )
      .catch(() => setPoints([]));
  }, [api, game, variant]);
  if (!points) return null;
  return (
    <View style={[styles.panel, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Text variant="heading">
        {game === 'brain-typing' ? 'Your WPM over time' : 'Your scores over time'}
      </Text>
      <LineChart points={points} color={c.accent} />
    </View>
  );
}

function Leaderboard({ game, variant }: { game: string; variant: string | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useBrainApi();
  const [period, setPeriod] = useState<'week' | 'month' | 'all'>('week');
  const [board, setBoard] = useState<BrainBoard | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setBoard(null);
    void api
      .board(game, period, variant)
      .then((b) => {
        setBoard(b);
        setErr(null);
      })
      .catch((e: Error) => setErr(e.message));
  }, [api, game, period, variant]);
  const rows = board ? [...board.rows, ...(board.mine ? [board.mine] : [])] : [];
  return (
    <View style={[styles.panel, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Text variant="heading">Leaderboard</Text>
      <View style={styles.wrap}>
        {(
          [
            ['week', 'This week'],
            ['month', '30 days'],
            ['all', 'All time'],
          ] as const
        ).map(([p, label]) => (
          <Chip key={p} on={period === p} onPress={() => setPeriod(p)}>
            {label}
          </Chip>
        ))}
      </View>
      {err ? (
        <Text tone="danger">{err}</Text>
      ) : !board ? (
        <Text tone="muted">Loading…</Text>
      ) : !rows.length ? (
        <Text tone="muted">No scores yet for this setting. Be the first!</Text>
      ) : (
        rows.map((r) => (
          <View key={`${r.rank}-${r.userId}`} style={styles.rank}>
            <Text variant="bodyStrong" style={{ width: 32 }}>
              {r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : `#${r.rank}`}
            </Text>
            <View style={{ flex: 1 }}>
              <Text
                variant="label"
                style={r.me ? { color: c.accent } : undefined}
                numberOfLines={1}
              >
                {r.name}
                {r.me ? ' (you)' : ''}
              </Text>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {r.summary}
              </Text>
            </View>
            <Text variant="bodyStrong">{r.score.toLocaleString('en-US')}</Text>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: space.xl, gap: space.xs },
  stats: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  mini: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.2)',
    borderRadius: radius.md,
    paddingVertical: space.sm,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  panel: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    gap: space.sm,
  },
  custom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  rank: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 4 },
});
