import { TOURNAMENT_FORMAT_LABELS, hubGameTitle, type TournamentView } from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { CupBanner, playForCup, prizeLine } from '../../components/games/WeeklyCups';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useCompetitionLive } from '../../lib/gameCompetition';
import { useTournamentsApi } from '../../lib/gameTournaments';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const MEDALS = ['🥇', '🥈', '🥉'];
const STATUS: Record<TournamentView['status'], string> = {
  registering: 'Sign-up open',
  running: 'Live',
  finished: 'Finished',
  cancelled: 'Cancelled',
};
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

/** Games → Tournaments: season board and tournaments (docs/game-tournaments.md). Live. */
function TournamentsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useTournamentsApi();
  const params = useLocalSearchParams<{ id?: string; section?: string }>();
  const list = useCompetitionLive(useCallback(() => api.list(), [api]));
  const season = useCompetitionLive(useCallback(() => api.season(), [api])).data;
  const [open, setOpen] = useState<string | null>(params.id ?? null);
  const [refreshing, setRefreshing] = useState(false);
  const data = list.data;
  // Games and Brain Arena each show their own cups.
  const only = params.section === 'brain' ? 'brain' : 'games';
  const here = (l: TournamentView[], official = false) =>
    l.filter((t) => t.section === only && t.official === official);
  if (open) return <TournamentDetail id={open} onBack={() => setOpen(null)} />;
  const card = [styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }];
  const row = (t: TournamentView) => (
    <Pressable
      key={t.id}
      onPress={() => setOpen(t.id)}
      style={card}
      accessibilityRole="button"
      accessibilityLabel={`Open ${t.name}`}
      testID="tournament-row"
    >
      <Text variant="bodyStrong">
        🏟️ {t.name} · {STATUS[t.status]}
      </Text>
      <Text variant="meta" tone="muted">
        {hubGameTitle(t.game)} · {TOURNAMENT_FORMAT_LABELS[t.format]} · {t.playerCount}/
        {t.maxPlayers} players{t.joined ? ' · You’re in' : ''}
      </Text>
      <Text variant="meta" tone="muted">
        {t.podium[0]
          ? `🏆 ${t.podium[0].name}`
          : t.status === 'registering'
            ? `Starts ${when(t.startsAt)}`
            : `Ends ${when(t.endsAt)}`}
      </Text>
    </Pressable>
  );
  const section = (title: string, items: TournamentView[], empty: string) => (
    <View style={{ gap: space.sm }}>
      <Text variant="title">{title}</Text>
      {items.length ? items.map(row) : <Text tone="muted">{empty}</Text>}
    </View>
  );
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Tournaments' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void list.reload().finally(() => setRefreshing(false));
            }}
          />
        }
        testID="tournaments"
      >
        {season?.enabled ? (
          <View style={card} testID="season-card">
            <Text variant="title">📅 {season.label}</Text>
            <Text variant="meta" tone="muted">
              Ends {when(season.endsAt)} · top three win {season.prizes.join(' / ')} points
            </Text>
            {season.rows.map((r) => (
              <View key={r.userId} style={styles.row}>
                <Text variant="bodyStrong" style={{ width: 32 }}>
                  {r.rank <= 3 ? MEDALS[r.rank - 1] : `#${r.rank}`}
                </Text>
                <Text style={{ flex: 1 }} tone={r.me ? 'accent' : 'default'}>
                  {r.me ? 'You' : r.name}
                </Text>
                <Text variant="bodyStrong">{r.points}</Text>
              </View>
            ))}
            {season.me && !season.rows.some((r) => r.me) ? (
              <Text tone="accent">
                You’re #{season.me.rank} with {season.me.points} points.
              </Text>
            ) : null}
            {season.past.map((p) => (
              <Text key={p.key} variant="meta" tone="muted">
                {p.label}: {p.champions.map((x) => `${MEDALS[x.place - 1]} ${x.name}`).join('  ')}
              </Text>
            ))}
          </View>
        ) : null}
        {list.error && !data ? <Text tone="danger">{list.error}</Text> : null}
        {data && !data.settings.enabled ? (
          <Text tone="muted">Your workspace owner has switched tournaments off.</Text>
        ) : null}
        {data?.settings.enabled ? (
          <>
            {here([...data.running, ...data.open], true).map((t) => (
              <CupBanner key={t.id} t={t} onChanged={list.reload} />
            ))}
            {section('Live now', here(data.running), 'No tournament is running right now.')}
            {section('Sign-up open', here(data.open), 'Nothing to sign up for yet.')}
            {data.finished.some((t) => t.section === only)
              ? section(
                  'Recent results',
                  data.finished.filter((t) => t.section === only),
                  '',
                )
              : null}
            {data.canCreate ? (
              <Text variant="meta" tone="muted">
                Set up a new tournament from SampConnect on the web (Games → Tournaments).
              </Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function TournamentDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useTournamentsApi();
  const { data: t, error, reload } = useCompetitionLive(useCallback(() => api.view(id), [api, id]));
  const [note, setNote] = useState<string | null>(null);
  const card = [styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }];
  const act = (a: 'join' | 'leave') =>
    void api
      .act(id, a)
      .then(() => {
        setNote(a === 'join' ? 'You’re in! Good luck' : 'You left');
        void reload();
      })
      .catch((e: Error) => setNote(e.message));
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t?.name ?? 'Tournament' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
        testID="tournament-page"
      >
        <Button title="All tournaments" icon="arrow-back" kind="quiet" onPress={onBack} />
        {error && !t ? <Text tone="danger">{error}</Text> : null}
        {t ? (
          <>
            <View style={[styles.hero]}>
              <Text variant="meta" style={{ color: '#fff', fontWeight: '700' }}>
                {STATUS[t.status].toUpperCase()}
              </Text>
              <Text variant="heading" style={{ color: '#fff' }}>
                🏟️ {t.name}
              </Text>
              <Text style={{ color: '#fff', opacity: 0.9 }}>
                {hubGameTitle(t.game)} · {TOURNAMENT_FORMAT_LABELS[t.format]} · {t.playerCount}/
                {t.maxPlayers} players
              </Text>
              <Text style={{ color: '#fff', opacity: 0.9 }}>
                {prizeLine(t)}
                {t.preview ? ` · match win +${t.preview.win}` : ''}
                {t.preview?.deducts ? `, loss −${t.preview.loss}` : ''}
              </Text>
            </View>
            {note ? <Text tone="accent">{note}</Text> : null}
            {t.canJoin ? (
              <Button title="Sign up" onPress={() => act('join')} />
            ) : t.joined && t.status === 'registering' ? (
              <Button title="Leave" kind="quiet" onPress={() => act('leave')} />
            ) : t.joined && t.status === 'running' && !t.mine?.out ? (
              <Button title="Play now" onPress={() => playForCup(t)} />
            ) : null}
            {t.podium.length ? (
              <View style={card}>
                {t.podium.map((p) => (
                  <Text key={p.place} variant="bodyStrong">
                    {MEDALS[p.place - 1]} {p.name}
                    {p.prize ? ` · +${p.prize} points` : ''}
                  </Text>
                ))}
              </View>
            ) : null}
            {t.mine?.match && t.status === 'running' ? (
              <View style={card}>
                <Text variant="bodyStrong">Your match</Text>
                <Text>
                  {[t.mine.match.a, t.mine.match.b]
                    .map((s) => (s ? `${s.name} (${s.best ?? 'not played'})` : 'a bye'))
                    .join(' vs ')}
                </Text>
                <Text variant="meta" tone="muted">
                  Play {hubGameTitle(t.game)} before the round ends: your best result counts.
                </Text>
              </View>
            ) : null}
            {t.rounds?.map((r) => (
              <View key={r.n} style={{ gap: space.sm }}>
                <Text variant="title">{r.label}</Text>
                {r.matches.map((m) => (
                  <View key={m.id} style={card} testID="bracket-match">
                    {[m.a, m.b].map((s, i) => (
                      <View key={i} style={styles.row}>
                        <Text
                          style={{
                            flex: 1,
                            opacity: s && m.winner && m.winner !== s.userId ? 0.5 : 1,
                          }}
                          variant={s && m.winner === s.userId ? 'bodyStrong' : 'body'}
                        >
                          {s ? s.name : 'Bye'}
                          {s && m.winner === s.userId ? ' ✓' : ''}
                        </Text>
                        <Text>{s ? (s.best ?? '–') : ''}</Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            ))}
            {t.standings ? (
              <View style={{ gap: space.sm }}>
                <Text variant="title">Standings</Text>
                {t.standings.length ? (
                  t.standings.map((r) => (
                    <View key={r.userId} style={[card, styles.row]}>
                      <Text variant="bodyStrong" style={{ width: 32 }}>
                        {r.rank <= 3 ? MEDALS[r.rank - 1] : `#${r.rank}`}
                      </Text>
                      <Text style={{ flex: 1 }}>{r.me ? 'You' : r.name}</Text>
                      <Text variant="bodyStrong">{r.best}</Text>
                    </View>
                  ))
                ) : (
                  <Text tone="muted">Nobody has played yet.</Text>
                )}
              </View>
            ) : null}
            <Text variant="meta" tone="muted">
              Players: {(t.players ?? []).map((p) => p.name).join(', ') || 'nobody yet'}
            </Text>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  hero: { borderRadius: radius.lg, padding: space.lg, gap: 4, backgroundColor: '#7C3AED' },
});

export default withSection('games', TournamentsScreen);
