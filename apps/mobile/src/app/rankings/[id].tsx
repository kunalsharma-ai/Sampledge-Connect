import { HUB_GAMES, RANKING_INFO } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { BOARD_LOOK, Face, scoreText } from '../../components/rankings/Kit';
import { NonRedeemable } from '../../components/rewards/Policy';
import { Screen } from '../../components/Screen';
import { Panel, PillRow } from '../../components/streaks/SphereBits';
import { Text } from '../../components/Text';
import { useCompetitionApi } from '../../lib/gameCompetition';
import { useRanking, useRankingsApi } from '../../lib/rankings';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

const PLAYABLE = HUB_GAMES.filter((g) => g.room && g.modes.includes('two'));
const THEM = '#7C3AED';
const MINE = '#F59E0B';

/** Somebody's growth beside yours (docs/rankings.md → Growth). */
function Growth() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useTheme().theme.colors;
  const api = useRankingsApi();
  const games = useCompetitionApi();
  const { data, error, reload } = useRanking(`growth ${id}`, (a) => a.growth(id));
  const [busy, setBusy] = useState<string | null>(null);
  const [game, setGame] = useState<string | null>(null);
  const run = (what: string, go: () => Promise<unknown>, said?: string) => {
    setBusy(what);
    go()
      .then(
        async () => {
          await reload();
          if (said) Alert.alert(said);
        },
        (e: Error) => Alert.alert('That didn’t work', e.message),
      )
      .finally(() => setBusy(null));
  };
  const p = data?.person;
  const name = p ? (p.me ? 'You' : p.name) : '';
  const top = Math.max(1, ...(data?.weeks.flatMap((w) => [w.points, p?.me ? 0 : w.mine]) ?? []));
  const day = (w: string) =>
    new Date(`${w}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: p?.me ? 'Your growth' : 'Growth' }} />
      <ScrollView
        testID="rank-growth"
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 96 }}
      >
        {error && !data ? (
          <EmptyState icon="cloud-offline" title="This didn’t load" body={error}>
            <Button title="Try again" onPress={() => void reload()} />
          </EmptyState>
        ) : null}
        {!data && !error ? <Text tone="muted">Loading…</Text> : null}
        {data && p ? (
          <>
            <LinearGradient colors={BOARD_LOOK.overall} style={styles.hero}>
              <View style={styles.line}>
                <Face p={p} size={68} />
                <View style={{ flex: 1 }}>
                  <Text variant="title" style={styles.white}>
                    {name}
                  </Text>
                  <Text variant="label" style={styles.white}>
                    {p.tier ? `${p.tier.emoji} ${p.tier.title} · ` : ''}Level {p.level}
                  </Text>
                  <Text variant="meta" style={styles.white}>
                    🔥 {p.streak} now · longest {data.longest}
                    {data.cheers ? ` · 👏 ${data.cheers} this week` : ''}
                  </Text>
                </View>
              </View>
              <NonRedeemable onColour about="all" />
            </LinearGradient>
            {p.me ? null : (
              <View style={styles.actions}>
                <Button
                  title={data.following ? 'Following growth' : 'Follow growth'}
                  icon={data.following ? 'eye' : 'eye-outline'}
                  kind={data.following ? 'quiet' : 'primary'}
                  busy={busy === 'follow'}
                  onPress={() => run('follow', () => api.follow(p.id, !data.following))}
                />
                <Button
                  title={data.cheered ? 'Cheered this week' : 'Cheer'}
                  icon={data.cheered ? 'heart' : 'heart-outline'}
                  kind="quiet"
                  disabled={data.cheered}
                  busy={busy === 'cheer'}
                  onPress={() => run('cheer', () => api.cheer(p.id))}
                />
                {data.mayChallenge ? (
                  <Button
                    title="Challenge"
                    icon="flash-outline"
                    kind="quiet"
                    onPress={() => setGame((g) => (g ? null : PLAYABLE[0]!.id))}
                  />
                ) : null}
                {p.known ? (
                  <Button
                    title="Profile"
                    icon="person-outline"
                    kind="quiet"
                    onPress={() =>
                      router.push({ pathname: '/person/[id]', params: { id: p.id } } as Href)
                    }
                  />
                ) : null}
              </View>
            )}
            {game ? (
              <Panel>
                <PillRow
                  label="Game"
                  value={game}
                  onChange={setGame}
                  options={PLAYABLE.map((g) => [g.id, `${g.emoji} ${g.title}`])}
                />
                <Button
                  title="Send challenge"
                  busy={busy === 'challenge'}
                  onPress={() =>
                    run(
                      'challenge',
                      async () => {
                        await games.challenge({ opponentId: p.id, game, type: 'friendly' });
                        setGame(null);
                      },
                      'Challenge sent. They have a day to accept.',
                    )
                  }
                />
              </Panel>
            ) : null}
            {data.places.map((x) => (
              <Panel key={x.board}>
                <View style={styles.line}>
                  <Text style={{ fontSize: 24, lineHeight: 32 }}>
                    {RANKING_INFO[x.board].emoji}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">{RANKING_INFO[x.board].title}</Text>
                    <Text variant="meta" tone="muted">
                      {scoreText(x.board, x.score)}
                    </Text>
                  </View>
                  <Text variant="title">#{x.rank}</Text>
                </View>
              </Panel>
            ))}
            <Panel>
              <Text variant="bodyStrong">Points per week</Text>
              <View style={styles.line}>
                <Dot color={THEM} text={name} />
                {p.me ? null : <Dot color={MINE} text="You" />}
              </View>
              <View style={styles.chart}>
                {data.weeks.map((w) => (
                  <View
                    key={w.week}
                    style={{ flex: 1, gap: 4 }}
                    accessible
                    accessibilityLabel={`Week of ${day(w.week)}: ${name} ${w.points}${p.me ? '' : `, you ${w.mine}`}`}
                  >
                    <View style={styles.bars}>
                      {[[w.points, THEM] as const, ...(p.me ? [] : [[w.mine, MINE] as const])].map(
                        ([n, color]) => (
                          <View
                            key={color}
                            style={{
                              flex: 1,
                              maxWidth: 16,
                              borderTopLeftRadius: 4,
                              borderTopRightRadius: 4,
                              height: n ? Math.max(4, (n / top) * 120) : 2,
                              backgroundColor: n ? color : alpha(c.text, 0.15),
                            }}
                          />
                        ),
                      )}
                    </View>
                    <Text
                      style={{ fontSize: 10, lineHeight: 13, textAlign: 'center' }}
                      tone="muted"
                    >
                      {day(w.week)}
                    </Text>
                  </View>
                ))}
              </View>
            </Panel>
            {p.badges.length ? (
              <Panel>
                <Text variant="bodyStrong">Badges</Text>
                <Text>{p.badges.map((b) => `${b.emoji} ${b.title}`).join('   ')}</Text>
              </Panel>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
export default withSection('rankings', Growth);

function Dot({ color, text }: { color: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
      <Text variant="meta" tone="muted">
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 24, padding: space.lg, gap: space.md },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  white: { color: '#fff' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chart: { flexDirection: 'row', gap: 6 },
  bars: {
    height: 120,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 2,
  },
});
