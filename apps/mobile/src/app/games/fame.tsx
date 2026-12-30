import type { FameRow } from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useCompetitionLive } from '../../lib/gameCompetition';
import { useFameApi } from '../../lib/gameFame';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const MEDALS = ['🥇', '🥈', '🥉'];

/** Games → Hall of Fame: recent moments with cheers and the all-time greats (docs/game-fame.md). */
function FameScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useFameApi();
  const feed = useCompetitionLive(useCallback(() => api.feed(), [api]));
  const hof = useCompetitionLive(useCallback(() => api.hallOfFame(), [api]));
  const [refreshing, setRefreshing] = useState(false);
  const card = [styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }];
  const cheer = (id: string) =>
    void api.cheer(id).then((r) => {
      if (feed.data)
        feed.setData({
          items: feed.data.items.map((i) =>
            i.id === id ? { ...i, cheered: r.cheered, cheers: r.cheers } : i,
          ),
        });
    });
  const board = (title: string, rows: FameRow[], unit: string) =>
    rows.length ? (
      <View style={card} key={title}>
        <Text variant="title">{title}</Text>
        {rows.map((r, i) => (
          <View key={r.userId} style={styles.row}>
            <Text variant="bodyStrong" style={{ width: 30 }}>
              {i < 3 ? MEDALS[i] : `${i + 1}`}
            </Text>
            <Text style={{ flex: 1 }}>{r.name}</Text>
            <Text variant="bodyStrong">
              {r.value} {r.value === 1 && unit === 'wins' ? 'win' : unit}
            </Text>
          </View>
        ))}
      </View>
    ) : null;
  const h = hof.data;
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Hall of Fame' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void Promise.all([feed.reload(), hof.reload()]).finally(() => setRefreshing(false));
            }}
          />
        }
        testID="hall-of-fame"
      >
        <Text variant="title">Recent moments</Text>
        {feed.data?.items.length ? (
          feed.data.items.map((i) => (
            <View key={i.id} style={[card, styles.row]}>
              <Text style={{ fontSize: 24 }}>{i.emoji}</Text>
              <Text style={{ flex: 1 }}>{i.text}</Text>
              {i.canCheer ? (
                <Pressable
                  onPress={() => cheer(i.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: i.cheered }}
                  accessibilityLabel={i.cheered ? 'Take back your cheer' : 'Cheer'}
                  style={[
                    styles.cheer,
                    { backgroundColor: i.cheered ? c.accent : c.surface, borderColor: c.border },
                  ]}
                >
                  <Text tone={i.cheered ? 'onAccent' : 'default'}>👏 {i.cheers || ''}</Text>
                </Pressable>
              ) : i.cheers ? (
                <Text tone="muted">👏 {i.cheers}</Text>
              ) : null}
            </View>
          ))
        ) : (
          <Text tone="muted">Wins, champions, team battles and new badges show up here.</Text>
        )}
        {hof.error && !h ? <Text tone="muted">{hof.error}</Text> : null}
        {h ? (
          <>
            <View style={styles.hero}>
              <Text variant="heading" style={{ color: '#fff' }}>
                🏛️ Hall of Fame
              </Text>
              {h.seasons.length ? (
                h.seasons.map((s) => (
                  <Text key={s.key} style={{ color: '#fff' }}>
                    {s.label}:{' '}
                    {s.champions.map((x) => `${MEDALS[x.place - 1]} ${x.name}`).join('  ')}
                  </Text>
                ))
              ) : (
                <Text style={{ color: '#fff' }}>Season champions appear when a season ends.</Text>
              )}
            </View>
            {board('🏆 Tournament champions', h.tournaments, 'wins')}
            {board('💰 All-time SampCoins', h.points, 'SC')}
            {board('🔥 Longest win streaks', h.winStreaks, '')}
            {board('🏅 Most badges', h.achievers, '')}
            {board('👏 Most cheered', h.cheered, '')}
            {h.teams.length ? (
              <View style={card}>
                <Text variant="title">⚔️ Greatest teams</Text>
                {h.teams.map((t) => (
                  <Text key={t.teamId}>
                    {t.emoji} {t.name} · {t.wins} {t.wins === 1 ? 'win' : 'wins'} · best run{' '}
                    {t.bestRun}
                  </Text>
                ))}
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  hero: { borderRadius: radius.lg, padding: space.lg, gap: 4, backgroundColor: '#4C1D95' },
  cheer: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
});

export default withSection('games', FameScreen);
