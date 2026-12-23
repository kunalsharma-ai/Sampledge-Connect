import {
  fmtPct,
  MISSION_PERIOD_LABELS,
  MISSION_PERIODS,
  type MissionView,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useCompetitionLive } from '../../lib/gameCompetition';
import { useMissionsApi } from '../../lib/gameMissions';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

function timeLeft(endsAt: string, now: number) {
  const ms = Math.max(0, Date.parse(endsAt) - now);
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return d ? `${d}d ${h}h left` : h ? `${h}h ${m}m left` : `${m}m left`;
}

/** Game of the Day, my dashboard and missions (docs/game-missions.md). Live. */
function MissionsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useMissionsApi();
  const missions = useCompetitionLive(useCallback(() => api.missions(), [api]));
  const gotd = useCompetitionLive(useCallback(() => api.gameOfTheDay(), [api])).data;
  const dash = useCompetitionLive(useCallback(() => api.dashboard(), [api])).data;
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const data = missions.data;

  const claim = (m: MissionView) => {
    setBusy(m.key);
    void api
      .claim(m.key)
      .then((r) => {
        setNote(r.credited ? `+${r.credited} points added to your wallet` : 'Already claimed');
        if (data)
          missions.setData({
            ...data,
            budget: r.budget,
            missions: data.missions.map((x) => (x.key === m.key ? r.mission : x)),
          });
      })
      .catch((e: Error) => setNote(e.message))
      .finally(() => setBusy(null));
  };

  const stat = (label: string, value: string, sub?: string) => (
    <View key={label} style={[styles.stat, { backgroundColor: c.surfaceRaised }]}>
      <Text variant="meta" tone="muted">
        {label}
      </Text>
      <Text variant="title">{value}</Text>
      {sub ? (
        <Text variant="meta" tone="muted">
          {sub}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Missions' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void missions.reload().finally(() => setRefreshing(false));
            }}
          />
        }
        testID="missions"
      >
        {gotd ? (
          <View
            style={[
              styles.card,
              { backgroundColor: alpha('#F59E0B', 0.12), borderColor: '#F59E0B' },
            ]}
            testID="game-of-the-day"
          >
            <Text variant="meta" style={{ color: '#B45309', fontWeight: '700' }}>
              ⭐ GAME OF THE DAY{gotd.pinned ? ' · picked by your team' : ''}
            </Text>
            <Text variant="heading">
              {gotd.emoji} {gotd.title}
            </Text>
            <Text tone="muted">{gotd.blurb}</Text>
            <Text variant="meta" tone="muted">
              ⏱ {gotd.minutes} ·{' '}
              {gotd.difficulty
                ? `Easy ${gotd.points.easy} · Medium ${gotd.points.medium} · Hard ${gotd.points.hard} pts`
                : `${gotd.points.medium} pts`}
              {gotd.bonus ? ` · +${gotd.bonus} mission bonus` : ''}
            </Text>
            <Text variant="meta" tone="muted">
              {gotd.players} playing today · {timeLeft(gotd.endsAt, now)}
              {gotd.mine.played ? ` · your best ${gotd.mine.best}` : ''}
            </Text>
            {gotd.board.slice(0, 3).map((r) => (
              <Text key={r.userId} variant="meta">
                #{r.rank} {r.me ? 'You' : r.name} · {r.points} pts
              </Text>
            ))}
            <Button
              title={gotd.mine.played ? 'Play again' : 'Play now'}
              icon="play"
              onPress={() =>
                router.push({ pathname: '/games/game/[id]', params: { id: gotd.game } })
              }
            />
          </View>
        ) : null}

        {dash ? (
          <View style={{ gap: space.sm }} testID="gaming-dashboard">
            <Text variant="title">Welcome back, {dash.name} 👋</Text>
            <View style={styles.stats}>
              {stat('Rank this week', dash.rank.week ? `#${dash.rank.week}` : '–')}
              {stat('Available', String(dash.points.available), 'points')}
              {stat('Lifetime', String(dash.points.lifetime), 'points')}
              {stat('Streak', `${dash.streak.current}d`, `longest ${dash.streak.best}`)}
              {stat(
                '1v1',
                `${dash.record.wins}–${dash.record.losses}`,
                `${fmtPct(dash.record.winRate)} wins`,
              )}
            </View>
            {dash.insights.map((x) => (
              <Text key={x} tone="muted">
                • {x}
              </Text>
            ))}
          </View>
        ) : null}

        {note ? <Text tone="accent">{note}</Text> : null}
        {missions.error && !data ? <Text tone="danger">{missions.error}</Text> : null}
        {data && !data.enabled ? (
          <Text tone="muted">Your workspace owner has switched missions off.</Text>
        ) : null}
        {data?.enabled ? (
          <Text variant="meta" tone="muted">
            Optional goals, checked by the server. {data.budget.used} / {data.budget.limit} mission
            points claimed this month.
          </Text>
        ) : null}
        {data?.enabled
          ? MISSION_PERIODS.map((p) => {
              const list = data.missions.filter((m) => m.period === p);
              if (!list.length) return null;
              return (
                <View key={p} style={{ gap: space.sm }}>
                  <Text variant="title">{MISSION_PERIOD_LABELS[p]}</Text>
                  {list.map((m) => (
                    <View
                      key={m.key}
                      style={[
                        styles.card,
                        { backgroundColor: c.surfaceRaised, borderColor: c.border },
                      ]}
                      testID="mission"
                    >
                      <Text variant="bodyStrong">
                        {m.emoji} {m.title} · +{m.points}
                      </Text>
                      <Text variant="meta" tone="muted">
                        {m.description} ({m.difficulty})
                      </Text>
                      <View
                        style={[styles.bar, { backgroundColor: c.border }]}
                        accessibilityRole="progressbar"
                        accessibilityLabel={`${m.title} progress`}
                        accessibilityValue={{ min: 0, max: m.target, now: m.progress }}
                      >
                        <View
                          style={{
                            width: `${m.percent}%`,
                            height: '100%',
                            borderRadius: 4,
                            backgroundColor: m.status === 'active' ? c.accent : '#10B981',
                          }}
                        />
                      </View>
                      <Text variant="meta" tone="muted">
                        {m.progress} / {m.target} ·{' '}
                        {m.status === 'claimed'
                          ? 'Claimed ✓'
                          : m.status === 'complete'
                            ? 'Ready to claim'
                            : timeLeft(m.endsAt, now)}
                      </Text>
                      {m.status === 'complete' ? (
                        <Button
                          title={`Claim ${m.points} points`}
                          icon="gift"
                          busy={busy === m.key}
                          onPress={() => claim(m)}
                        />
                      ) : null}
                    </View>
                  ))}
                </View>
              );
            })
          : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: 6 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { borderRadius: radius.md, padding: 8, minWidth: 100 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
});

export default withSection('games', MissionsScreen);
