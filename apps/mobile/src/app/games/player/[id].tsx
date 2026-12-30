import {
  PLAYER_TITLE_INFO,
  fmtPct,
  hubGameTitle,
  type GamePlayerProfile,
} from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { PersonAvatar } from '../../../components/Avatar';
import { DIFF_LABEL, PERIOD_LABEL } from '../../../components/games/CompanyBoard';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useGamesApi, usePlayerName } from '../../../lib/gamesHub';
import { useWorkspace } from '../../../state/AppProvider';
import { radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { withSection } from '../../../ui/section';

/** A player's gaming profile: ranks in every period, titles, levels, best games, badges. */
function Player() {
  const pn = usePlayerName();
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useGamesApi();
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [p, setP] = useState<GamePlayerProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      void api
        .player(id)
        .then((x) => {
          setP(x);
          setError(null);
        })
        .catch((e: Error) => setError(e.message)),
    [api, id],
  );
  useEffect(() => {
    load();
    return engine.events.on('gameRanks', load);
  }, [load, engine]);
  const t = p?.totals;
  const box = [styles.box, { backgroundColor: c.surfaceRaised }];
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Gaming profile' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.md }}
        testID="player-profile"
      >
        {error ? <Text tone="danger">{error}</Text> : null}
        {!p && !error ? <Text tone="muted">Loading…</Text> : null}
        {p ? (
          <>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <PersonAvatar
                userId={p.userId}
                name={pn(p.userId, p.name)}
                size={56}
                uri={p.avatarUrl ?? undefined}
              />
              <View style={{ flex: 1 }}>
                <Text variant="heading">{pn(p.userId, p.name)}</Text>
                {p.title ? <Text tone="muted">{p.title}</Text> : null}
              </View>
            </View>
            {p.titles.length ? (
              <View style={styles.wrap}>
                {p.titles.map((x) => (
                  <View
                    key={x.id}
                    style={[styles.pill, { backgroundColor: PLAYER_TITLE_INFO[x.id].color }]}
                  >
                    <Text variant="meta" style={{ color: '#fff' }}>
                      {PLAYER_TITLE_INFO[x.id].emoji} {PLAYER_TITLE_INFO[x.id].title}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {p.hidden ? (
              <Text tone="muted">This player keeps their games private.</Text>
            ) : (
              <>
                <View style={styles.wrap}>
                  {p.ranks.map((r) => (
                    <View key={r.period} style={[...box, { minWidth: 96 }]}>
                      <Text variant="meta" tone="muted">
                        {PERIOD_LABEL[r.period]}
                      </Text>
                      <Text variant="title">{r.rank ? `#${r.rank}` : '–'}</Text>
                      <Text variant="meta" tone="subtle">
                        of {r.of}
                      </Text>
                    </View>
                  ))}
                </View>
                {t ? (
                  <View style={styles.wrap}>
                    {(
                      [
                        ['SampCoins', t.points],
                        ['Played', t.played],
                        ['Wins', t.wins],
                        ['Win %', fmtPct(t.winRate)],
                        ['Beaten', t.defeated],
                        ['Best streak', p.winStreak.best],
                        ['Top score', t.bestScore],
                      ] as const
                    ).map(([l, v]) => (
                      <View key={l} style={[...box, { minWidth: 96 }]}>
                        <Text variant="meta" tone="muted">
                          {l}
                        </Text>
                        <Text variant="title">{String(v)}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {t ? (
                  <View style={{ gap: 4 }}>
                    <Text variant="label">By difficulty</Text>
                    {(['easy', 'medium', 'hard'] as const).map((d) => (
                      <Text key={d} tone="muted">
                        {DIFF_LABEL[d]}: {t.byDifficulty[d].played} played ·{' '}
                        {t.byDifficulty[d].wins} wins · {t.byDifficulty[d].points} SC
                      </Text>
                    ))}
                  </View>
                ) : null}
                {p.byGame.length ? (
                  <View style={{ gap: 4 }}>
                    <Text variant="label">Best games</Text>
                    {p.byGame.slice(0, 6).map((g) => (
                      <Text key={g.game} tone="muted">
                        {hubGameTitle(g.game)}: {g.points} SC · {g.wins}/{g.played} won
                      </Text>
                    ))}
                  </View>
                ) : null}
                {p.badges.length ? (
                  <View style={{ gap: 4 }}>
                    <Text variant="label">Badges ({p.badges.length})</Text>
                    <View style={styles.wrap}>
                      {p.badges.slice(0, 18).map((b) => (
                        <Text
                          key={b.id}
                          variant="meta"
                          style={[styles.pill, { backgroundColor: c.surfaceRaised }]}
                        >
                          {b.emoji} {b.title}
                        </Text>
                      ))}
                    </View>
                  </View>
                ) : null}
                {p.recent.length ? (
                  <View style={{ gap: 4 }}>
                    <Text variant="label">Recent games</Text>
                    {p.recent.slice(0, 6).map((r, i) => (
                      <Text key={i} tone="muted">
                        {r.won ? '🏆' : r.draw ? '🤝' : '🎮'} {hubGameTitle(r.game)}
                        {r.difficulty ? ` · ${r.difficulty}` : ''} · +{r.points}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </>
            )}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', Player);

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  box: { padding: 10, borderRadius: radius.md, alignItems: 'center' },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
});
