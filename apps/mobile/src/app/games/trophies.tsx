import { hubGameTitle, type TrophyView } from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useCompetitionLive } from '../../lib/gameCompetition';
import { useFameApi } from '../../lib/gameFame';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/** Games → Trophies: weekly mystery box and my trophy room (docs/game-fame.md). */
function TrophiesScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useFameApi();
  const room = useCompetitionLive(useCallback(() => api.trophies('me'), [api]));
  const box = useCompetitionLive(useCallback(() => api.mystery(), [api]));
  const [note, setNote] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const r = room.data;
  const m = box.data;
  const card = [styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }];
  const pinned = new Set(r?.showcase.map((x) => x.id) ?? []);
  const pin = (t: TrophyView) => {
    if (!r) return;
    const ids = pinned.has(t.id)
      ? r.showcase.filter((x) => x.id !== t.id).map((x) => x.id)
      : [...r.showcase.map((x) => x.id), t.id].slice(-3);
    void api
      .showcase(ids)
      .then((x) => room.setData(x))
      .catch((e: Error) => setNote(e.message));
  };
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Trophies' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void Promise.all([room.reload(), box.reload()]).finally(() => setRefreshing(false));
            }}
          />
        }
        testID="trophies"
      >
        {note ? <Text tone="danger">{note}</Text> : null}
        {m?.enabled ? (
          <View style={[card, { alignItems: 'center' }]} testID="mystery-box">
            <Text variant="title">Weekly mystery box</Text>
            <Text style={{ fontSize: 56 }}>
              {m.status === 'opened' ? (m.reward?.emoji ?? '🎁') : '🎁'}
            </Text>
            {m.status === 'opened' && m.reward ? (
              <Text variant="bodyStrong">
                {m.reward.label}! +{m.reward.points} points
              </Text>
            ) : m.status === 'ready' ? (
              <Button
                title="Open the box"
                icon="gift"
                onPress={() =>
                  void api
                    .openMystery()
                    .then((x) => box.setData(x))
                    .catch((e: Error) => setNote(e.message))
                }
              />
            ) : (
              <Text tone="muted">
                Played {m.daysPlayed} of {m.daysNeeded} days this week.
              </Text>
            )}
            <Text variant="meta" tone="muted">
              Free, one per week, prize fixed for the week. Chances:{' '}
              {m.odds.map((o) => `${o.emoji} ${o.points} pts ${o.chance}%`).join(' · ')}
            </Text>
          </View>
        ) : null}
        {room.error && !r ? <Text tone="danger">{room.error}</Text> : null}
        {r ? (
          <>
            <View style={styles.hero}>
              <Text variant="heading" style={{ color: '#fff' }}>
                🏆 Your trophies
              </Text>
              <Text style={{ color: '#fff' }}>
                🥇 {r.counts.gold} · 🥈 {r.counts.silver} · 🥉 {r.counts.bronze} · ⚔️{' '}
                {r.counts.battles} · 🤺 {r.counts.challenges} · 🏅 {r.counts.achievements}
              </Text>
            </View>
            {r.trophies.length ? (
              r.trophies.map((t) => (
                <View key={t.id} style={[card, styles.row]}>
                  <Text style={{ fontSize: 28 }}>{t.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">{t.title}</Text>
                    <Text variant="meta" tone="muted">
                      {t.detail}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => pin(t)}
                    accessibilityRole="button"
                    accessibilityLabel={pinned.has(t.id) ? `Unpin ${t.title}` : `Pin ${t.title}`}
                  >
                    <Text>{pinned.has(t.id) ? '📌' : '📍'}</Text>
                  </Pressable>
                </View>
              ))
            ) : (
              <Text tone="muted">
                No trophies yet. Win a tournament, a team battle or earn badges.
              </Text>
            )}
            {r.records.length ? (
              <View style={{ gap: space.sm }}>
                <Text variant="title">Personal bests</Text>
                {r.records.map((x) => (
                  <Text key={x.game}>
                    {hubGameTitle(x.game)} · {x.best} pts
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
  hero: { borderRadius: radius.lg, padding: space.lg, gap: 4, backgroundColor: '#B45309' },
});

export default withSection('games', TrophiesScreen);
