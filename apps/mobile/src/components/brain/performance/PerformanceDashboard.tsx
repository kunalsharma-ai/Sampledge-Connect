import { BRAIN_LEVELS, COGNITIVE_SKILL_INFO, brainGame, type PlayWeek } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';
import { radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { PersonAvatar } from '../../Avatar';
import { Text } from '../../Text';
import { useBrainPerf, useLive } from './PerformanceCenter';
import { LevelLadder, SkillList } from './Progress';

const num = (v: number) => v.toLocaleString('en');
const BRAIN = '#D946EF';

function Weeks({ weeks }: { weeks: PlayWeek[] }) {
  const c = useTheme().theme.colors;
  const max = Math.max(4, ...weeks.map((w) => w.games));
  const last = weeks[weeks.length - 1]!;
  return (
    <View style={{ gap: space.sm }}>
      <View
        style={styles.bars}
        accessible
        accessibilityLabel={`Games per week: ${weeks.map((w) => w.games).join(', ')}`}
      >
        {weeks.map((w) => (
          <View key={w.from} style={styles.week}>
            <Text variant="meta">{w.games || ''}</Text>
            <View
              style={{
                width: '70%',
                height: (w.games / max) * 90,
                overflow: 'hidden',
                borderRadius: 4,
              }}
            >
              <View style={{ flex: w.games - w.brain, backgroundColor: c.accent }} />
              <View style={{ flex: w.brain, backgroundColor: BRAIN }} />
            </View>
            <Text style={{ fontSize: 10, color: c.textMuted }}>
              {`${Number(w.from.slice(8))}/${Number(w.from.slice(5, 7))}`}
            </Text>
          </View>
        ))}
      </View>
      <Text variant="meta" tone="muted">
        <Text style={{ color: c.accent }}>■</Text> Games{'   '}
        <Text style={{ color: BRAIN }}>■</Text> Brain Arena{'   '}This week: {last.minutes} min
      </Text>
    </View>
  );
}

/**
 * Gaming & Brain Performance Dashboard (docs/brain-performance.md → Dashboard): every finished
 * game plus the arena's levels and skills. Own numbers only, all from verified results.
 */
export function PerformanceDashboard({ onGame }: { onGame: (id: string) => void }) {
  const api = useBrainPerf();
  const c = useTheme().theme.colors;
  const { data: d, error, reload } = useLive(api.overview);
  if (error && !d)
    return (
      <Pressable accessibilityRole="button" onPress={reload}>
        <Text tone="muted">Couldn&apos;t load your performance. Tap to try again.</Text>
      </Pressable>
    );
  if (!d) return <Text tone="muted">Loading your performance…</Text>;
  const p = d.progress;
  const level = BRAIN_LEVELS[p.level.level - 1]!;
  const best = p.strongest ? COGNITIVE_SKILL_INFO[p.strongest] : null;
  const card = [styles.card, { backgroundColor: c.surface, borderColor: c.border }];
  const tiles: [string, string][] = [
    ['🎮 Games played', num(d.totals.games)],
    ['⏱️ Gaming hours', String(d.totals.hours)],
    ['⭐ Best skill', best?.label ?? '–'],
    ['🏅 Achievements', num(d.totals.achievements)],
  ];
  return (
    <View style={{ gap: space.md }} testID="performance-dashboard">
      <LinearGradient
        colors={[`${level.colors[0]}44`, `${level.colors[1]}11`, c.surface]}
        style={[styles.hero, { borderColor: c.border }]}
      >
        <View style={styles.row}>
          <LinearGradient colors={level.colors} style={styles.badge}>
            <Text style={{ fontSize: 30 }}>{level.badge}</Text>
          </LinearGradient>
          <View style={{ flex: 1 }}>
            <Text variant="meta" tone="muted">
              Gaming &amp; Brain Performance
            </Text>
            <Text variant="title">{level.label}</Text>
            <Text variant="meta" tone="muted">
              Level {level.n} of {BRAIN_LEVELS.length} · {num(p.xp)} Brain XP
            </Text>
          </View>
        </View>
        <View style={styles.grid}>
          {tiles.map(([label, value]) => (
            <View
              key={label}
              style={[styles.tile, { backgroundColor: c.surface, borderColor: c.border }]}
            >
              <Text variant="meta" tone="muted">
                {label}
              </Text>
              <Text variant="heading" numberOfLines={2}>
                {value}
              </Text>
            </View>
          ))}
        </View>
        <LevelLadder progress={p} />
      </LinearGradient>

      <Text variant="heading">Skill scores</Text>
      <SkillList progress={p} onGame={onGame} />

      <View style={card}>
        <Text variant="heading">Games per week</Text>
        <Weeks weeks={d.weekly} />
      </View>

      {p.improve.length ? (
        <View style={card}>
          <Text variant="heading">Areas to improve</Text>
          {p.improve.map((x) => (
            <Pressable
              key={x.skill}
              accessibilityRole="button"
              onPress={() => onGame(x.game)}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text variant="label">
                {COGNITIVE_SKILL_INFO[x.skill].emoji} {COGNITIVE_SKILL_INFO[x.skill].label}
              </Text>
              <Text variant="meta" tone="muted">
                {x.why}. Try {brainGame(x.game)?.title}.
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {d.records.length ? (
        <View style={card}>
          <Text variant="heading">Personal records</Text>
          {d.records.map((r) => (
            <View key={r.game} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text variant="label" numberOfLines={1}>
                  {r.title}
                </Text>
                <Text variant="meta" tone="muted">
                  {r.played} played · {r.wins} won
                </Text>
              </View>
              <Text variant="heading">{num(r.bestScore)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {d.people.rows.length ? (
        <View style={card}>
          <Text variant="heading">
            {d.people.kind === 'friends' ? 'Friends this month' : 'You and colleagues this month'}
          </Text>
          {d.people.rows.map((r) => (
            <View key={r.userId} style={styles.row}>
              <Text variant="label" style={{ width: 22, textAlign: 'center' }}>
                {r.rank}
              </Text>
              <PersonAvatar
                userId={r.userId}
                name={r.name}
                size={32}
                presence={false}
                uri={r.avatarUrl ?? undefined}
                openProfile={!r.me}
              />
              <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                {r.name}
                {r.me ? ' (you)' : ''}
              </Text>
              <Text variant="label">{num(r.points)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {d.achievements.length ? (
        <View style={card}>
          <Text variant="heading">Latest achievements</Text>
          {d.achievements.slice(0, 5).map((a) => (
            <Text key={a.id}>
              {a.emoji} {a.title}
            </Text>
          ))}
        </View>
      ) : null}
      <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
        {p.note}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 24, borderWidth: 1, padding: space.md, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: {
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    width: '47%',
    flexGrow: 1,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space.sm,
    gap: 2,
  },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: space.md, gap: space.sm },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: 130 },
  week: { flex: 1, alignItems: 'center', gap: 2 },
});
