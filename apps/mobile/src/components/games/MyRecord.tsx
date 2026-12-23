import {
  DIFFICULTY_LABELS,
  anyGameById,
  fmtPct,
  hubGameTitle,
  recordRows,
  type GameStats,
  type GameTally,
} from '@sampledge/contracts';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { ShareResult } from './ShareResult';

const VIEWS = [
  ['all', 'All games'],
  ['solo', 'On my own'],
  ['computer', 'Computer'],
  ['people', 'People'],
] as const;

function ResultBar({ t }: { t: GameTally }) {
  const c = useTheme().theme.colors;
  return (
    <View
      accessible
      accessibilityLabel={`${fmtPct(t.winRate)} won, ${fmtPct(t.drawRate)} drawn, ${fmtPct(t.lossRate)} lost`}
      style={[styles.bar, { backgroundColor: c.border }]}
    >
      <View style={{ width: `${t.winRate}%`, backgroundColor: c.success }} />
      <View style={{ width: `${t.drawRate}%`, backgroundColor: c.textSubtle }} />
      <View style={{ width: `${t.lossRate}%`, backgroundColor: c.danger }} />
    </View>
  );
}

function Rows({ t }: { t: GameTally }) {
  return (
    <View style={styles.rows}>
      {recordRows(t).map((r) => (
        <View key={r.label} style={styles.cell}>
          <Text variant="meta" tone="muted">
            {r.label}
          </Text>
          <Text variant="bodyStrong">{r.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** My stats: the whole record, by who you played (docs/games-hub.md → Statistics). */
export function RecordCard({ stats }: { stats: GameStats }) {
  const c = useTheme().theme.colors;
  const [view, setView] = useState<(typeof VIEWS)[number][0]>('all');
  const t = view === 'all' ? stats.record : stats.byMode[view];
  const best = stats.bestPerformance;
  return (
    <View style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
      <View style={styles.tabs}>
        {VIEWS.map(([id, label]) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityState={{ selected: view === id }}
            onPress={() => setView(id)}
            style={[styles.tab, { backgroundColor: view === id ? c.accent : c.surface }]}
          >
            <Text variant="label" style={{ color: view === id ? c.onAccent : c.textMuted }}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.head}>
        <View>
          <Text variant="display" style={{ color: c.success }}>
            {fmtPct(t.winRate)}
          </Text>
          <Text variant="meta" tone="muted">
            Win rate
          </Text>
        </View>
        {(
          [
            ['Won', t.wins, t.winRate],
            ['Drawn', t.draws, t.drawRate],
            ['Lost', t.losses, t.lossRate],
          ] as const
        ).map(([label, n, pct]) => (
          <View key={label}>
            <Text variant="bodyStrong">{n}</Text>
            <Text variant="meta" tone="muted">
              {label} {fmtPct(pct)}
            </Text>
          </View>
        ))}
      </View>
      <ResultBar t={t} />
      <Rows t={t} />
      {best && view === 'all' ? (
        <View style={[styles.best, { backgroundColor: alpha('#F59E0B', 0.14) }]}>
          <Text variant="label">
            🏆 Best performance: {hubGameTitle(best.game)}
            {best.difficulty ? `, ${DIFFICULTY_LABELS[best.difficulty]}` : ''}, score{' '}
            {best.score.toLocaleString('en-US')} (+{best.points})
          </Text>
        </View>
      ) : null}
      <Text variant="meta" tone="muted">
        Win rate is games won out of games completed, draws included. Games left early on your own
        don’t change it. Leaving a match against people counts as a loss.
      </Text>
    </View>
  );
}

/** One line per game; tap for the full record of that game. */
export function PerGameRecords({ stats }: { stats: GameStats }) {
  const c = useTheme().theme.colors;
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      {(all ? stats.perGame : stats.perGame.slice(0, 6)).map((g) => (
        <Pressable
          key={g.game}
          accessibilityRole="button"
          accessibilityState={{ expanded: open === g.game }}
          onPress={() => setOpen(open === g.game ? null : g.game)}
          style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
        >
          <View style={styles.game}>
            <Text style={{ fontSize: 20 }}>{anyGameById(g.game)?.emoji ?? '🎮'}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{hubGameTitle(g.game)}</Text>
              <Text variant="meta" tone="muted">
                {g.wins} won, {g.draws} drawn, {g.losses} lost
              </Text>
            </View>
            <Text variant="bodyStrong">{fmtPct(g.winRate)}</Text>
          </View>
          {open === g.game ? (
            <>
              <ResultBar t={g} />
              <Rows t={g} />
              {g.wins > 0 ? (
                <ShareResult kind="certificate" refId={g.game} label="Share a certificate" />
              ) : null}
            </>
          ) : null}
        </Pressable>
      ))}
      {stats.perGame.length > 6 ? (
        <Pressable onPress={() => setAll(!all)} accessibilityRole="button">
          <Text variant="label" tone="accent">
            {all ? 'Show fewer' : `Show all ${stats.perGame.length} games`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 1, padding: space.md, gap: space.md },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tab: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 16 },
  bar: { flexDirection: 'row', height: 10, borderRadius: 999, overflow: 'hidden' },
  rows: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
  cell: { width: '50%' },
  best: { borderRadius: 12, padding: 10 },
  game: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
