import {
  CHALLENGE_TYPES,
  COMPETITION_TYPE_LABELS,
  COMPETITIVE_TIE_BREAKS,
  HUB_GAMES,
  SKILL_TIERS,
  STAKES,
  STAKES_LABELS,
  hubGameTitle,
  stakesPreview,
  type ChallengeView,
  type MatchView,
  type OpponentSuggestion,
  type Stakes,
  fmtPct,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { MatchResult, stakesText } from '../../components/games/MatchResult';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useCompetitionApi, useCompetitionLive } from '../../lib/gameCompetition';
import { useGamesApi, usePlayerName } from '../../lib/gamesHub';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const ONE_V_ONE = HUB_GAMES.filter((g) => g.room && g.modes.includes('two'));
const DEADLINES = [
  [1, '1 h'],
  [4, '4 h'],
  [24, '1 day'],
  [72, '3 days'],
  [168, '7 days'],
] as const;
const tierTitle = (id: string) => SKILL_TIERS.find((t) => t.id === id)?.title ?? id;
const when = (iso: string) =>
  new Date(iso).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

function Chips<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={styles.chips} accessibilityRole="radiogroup">
      {options.map(([id, label]) => (
        <Pressable
          key={String(id)}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === id }}
          onPress={() => onChange(id)}
          style={[
            styles.chip,
            { backgroundColor: value === id ? c.accent : c.surfaceRaised, borderColor: c.border },
          ]}
        >
          <Text variant="label" tone={value === id ? 'onAccent' : 'default'}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Challenge Friends on the phone (docs/game-competition.md). Live. */
function ChallengesScreen() {
  const pn = usePlayerName();
  const { theme } = useTheme();
  const c = theme.colors;
  const { selfId } = useWorkspace();
  const api = useCompetitionApi();
  const games = useGamesApi();
  const params = useLocalSearchParams<{ to?: string; game?: string }>();
  const { data, error, reload } = useCompetitionLive(useCallback(() => api.challenges(), [api]));
  const rules = useCompetitionLive(useCallback(() => api.rules(), [api])).data;
  const records = useCompetitionLive(useCallback(() => api.records(), [api])).data;
  const [period, setPeriod] = useState<'week' | 'month' | 'all'>('month');
  const standings = useCompetitionLive(
    useCallback(() => api.standings(period), [api, period]),
  ).data;
  const [form, setForm] = useState<{ to?: string; game?: string } | null>(
    params.to || params.game ? { to: params.to, game: params.game } : null,
  );
  const [match, setMatch] = useState<MatchView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const answer = (ch: ChallengeView, action: 'join' | 'decline' | 'cancel') => {
    setBusy(ch.id);
    void games
      .act(ch.roomId, { action })
      .then(() => {
        if (action === 'join')
          router.push({ pathname: '/games/room/[id]', params: { id: ch.roomId } });
        void reload();
      })
      .finally(() => setBusy(null));
  };

  const row = (ch: ChallengeView, kind: 'in' | 'out' | 'active' | 'past') => (
    <View
      key={ch.id}
      style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
      testID="challenge-row"
    >
      <Text variant="bodyStrong">
        {ONE_V_ONE.find((g) => g.id === ch.game)?.emoji}{' '}
        {ch.fromId === selfId ? 'You' : pn(ch.fromId, ch.fromName)} vs{' '}
        {ch.toId === selfId ? 'you' : pn(ch.toId, ch.toName)} · {hubGameTitle(ch.game)}
      </Text>
      <Text variant="meta" tone="muted">
        {COMPETITION_TYPE_LABELS[ch.type]} · {STAKES_LABELS[ch.stakes]} · {stakesText(ch.preview)}
      </Text>
      {ch.message ? (
        <Text variant="meta" tone="muted">
          “{ch.message}”
        </Text>
      ) : null}
      {kind === 'in' || kind === 'out' ? (
        <Text variant="meta" tone="muted">
          Answer by {when(ch.deadlineAt)}
        </Text>
      ) : null}
      <View style={styles.actions}>
        {kind === 'in' ? (
          <>
            <Button
              title="Accept"
              icon="checkmark"
              busy={busy === ch.id}
              onPress={() => answer(ch, 'join')}
            />
            <Button
              title="Decline"
              kind="quiet"
              disabled={busy === ch.id}
              onPress={() => answer(ch, 'decline')}
            />
          </>
        ) : null}
        {kind === 'out' ? (
          <Button
            title="Withdraw"
            kind="quiet"
            disabled={busy === ch.id}
            onPress={() => answer(ch, 'cancel')}
          />
        ) : null}
        {kind === 'active' ? (
          <Button
            title="Open game"
            onPress={() => router.push({ pathname: '/games/room/[id]', params: { id: ch.roomId } })}
          />
        ) : null}
        {kind === 'past' && ch.result ? (
          <Button title="Result" kind="quiet" onPress={() => setMatch(ch.result)} />
        ) : null}
        {kind === 'past' ? (
          <Button
            title="Rematch"
            kind="quiet"
            icon="refresh"
            onPress={() =>
              setForm({ to: ch.fromId === selfId ? ch.toId : ch.fromId, game: ch.game })
            }
          />
        ) : null}
      </View>
    </View>
  );

  const list = (
    title: string,
    items: ChallengeView[],
    kind: 'in' | 'out' | 'active' | 'past',
    empty: string,
  ) => (
    <View style={{ gap: space.sm }}>
      <Text variant="title">{title}</Text>
      {items.length ? items.map((x) => row(x, kind)) : <Text tone="muted">{empty}</Text>}
    </View>
  );

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Challenges' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void reload().finally(() => setRefreshing(false));
            }}
          />
        }
        testID="challenges"
      >
        <View
          style={[styles.card, { backgroundColor: alpha(c.accent, 0.1), borderColor: c.accent }]}
        >
          <Text variant="heading">⚔️ Challenge Friends</Text>
          <Text tone="muted">
            Pick a game, the stakes and a deadline. Results are checked on the server.
          </Text>
          {!form ? (
            <Button title="Challenge someone" icon="flash" onPress={() => setForm({})} />
          ) : null}
        </View>
        {form ? (
          <NewChallenge
            initial={form}
            onDone={() => {
              setForm(null);
              void reload();
            }}
          />
        ) : null}
        {match ? (
          <View style={{ gap: space.sm }}>
            <MatchResult match={match} onChange={setMatch} />
            <Button title="Close result" kind="quiet" onPress={() => setMatch(null)} />
          </View>
        ) : null}
        {error && !data ? <Text tone="danger">{error}</Text> : null}
        {data ? (
          <>
            {list('Waiting for you', data.incoming, 'in', 'No challenges for you right now.')}
            {list('Playing now', data.active, 'active', 'No challenge games in progress.')}
            {list('Sent', data.outgoing, 'out', 'You haven’t challenged anyone yet.')}
            {list('History', data.past, 'past', 'Finished challenges show here.')}
          </>
        ) : (
          <Text tone="muted">Loading…</Text>
        )}
        {records ? (
          <View style={{ gap: space.sm }} testID="player-records">
            <Text variant="title">My records</Text>
            <View style={styles.stats}>
              {(
                [
                  ['Matches', records.matches],
                  ['Wins', records.wins],
                  ['Losses', records.losses],
                  ['Draws', records.draws],
                  ['Win %', fmtPct(records.winPercent)],
                  ['Net', records.points.net],
                ] as const
              ).map(([k, v]) => (
                <View key={k} style={[styles.stat, { backgroundColor: c.surfaceRaised }]}>
                  <Text variant="meta" tone="muted">
                    {k}
                  </Text>
                  <Text variant="title">{String(v)}</Text>
                </View>
              ))}
            </View>
            <Text variant="meta" tone="muted">
              Earned +{records.points.earned} · deducted −{records.points.deducted} · defeated{' '}
              {records.playersDefeated} players
            </Text>
            {records.ratings.map((r) => (
              <Text key={r.game} variant="meta">
                {hubGameTitle(r.game)}: {r.rating} · {tierTitle(r.tier)}
              </Text>
            ))}
            {records.headToHead.map((h) => (
              <Text key={h.opponentId} variant="label">
                vs {pn(h.opponentId, h.name)}: {h.wins}W · {h.losses}L · {h.draws}D
              </Text>
            ))}
          </View>
        ) : null}
        <View style={{ gap: space.sm }}>
          <Text variant="title">Competitive standings</Text>
          <Chips
            value={period}
            onChange={setPeriod}
            options={[
              ['week', 'Week'],
              ['month', 'Month'],
              ['all', 'All time'],
            ]}
          />
          {standings?.length ? (
            standings.map((r) => (
              <View
                key={r.userId}
                style={[styles.rank, r.me && { backgroundColor: alpha(c.accent, 0.12) }]}
              >
                <Text variant="label" tone="muted">
                  #{r.rank}
                </Text>
                <Text variant="label" style={{ flex: 1 }}>
                  {r.me ? 'You' : pn(r.userId, r.name)} · {r.wins}W {r.losses}L
                </Text>
                <Text variant="label">{r.net} net</Text>
              </View>
            ))
          ) : (
            <Text tone="muted">No counted matches in this period yet.</Text>
          )}
          <Text variant="meta" tone="muted">
            Ties: {COMPETITIVE_TIE_BREAKS.join(', then ')}.
          </Text>
        </View>
        {rules ? (
          <Text variant="meta" tone="muted">
            Loss deductions are {rules.config.deductions ? 'on' : 'off'} here. Friendly matches,
            cancelled games and technical failures never cost points, and deductions never lower
            your XP or level. You can dispute a result for {rules.config.disputeHours} hours.
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', ChallengesScreen);

function NewChallenge({
  initial,
  onDone,
}: {
  initial: { to?: string; game?: string };
  onDone: () => void;
}) {
  const pn = usePlayerName();
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useCompetitionApi();
  const rules = useCompetitionLive(useCallback(() => api.rules(), [api])).data;
  const [game, setGame] = useState(initial.game ?? ONE_V_ONE[0]!.id);
  const [type, setType] = useState<(typeof CHALLENGE_TYPES)[number]>('friendly');
  const [stakes, setStakes] = useState<Stakes>('easy');
  const [hours, setHours] = useState<number>(24);
  const [to, setTo] = useState<string | null>(initial.to ?? null);
  const [message, setMessage] = useState('');
  const [people, setPeople] = useState<OpponentSuggestion[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setPeople(null);
    void api
      .opponents(game)
      .then(setPeople)
      .catch(() => setPeople([]));
  }, [api, game]);
  const p = rules ? stakesPreview(rules.config, type, stakes, game) : null;
  return (
    <View
      style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
      testID="new-challenge"
    >
      <Text variant="title">New challenge</Text>
      <Text variant="label">Game</Text>
      <Chips
        value={game}
        onChange={setGame}
        options={ONE_V_ONE.map((g) => [g.id, `${g.emoji} ${g.title}`] as const)}
      />
      <Text variant="label">Opponent (fairest first)</Text>
      {!people ? (
        <Text tone="muted">Finding fair opponents…</Text>
      ) : (
        people.map((o) => (
          <Pressable
            key={o.userId}
            onPress={() => setTo(o.userId)}
            accessibilityState={{ selected: to === o.userId }}
            style={[
              styles.person,
              {
                borderColor: to === o.userId ? c.accent : c.border,
                backgroundColor: to === o.userId ? alpha(c.accent, 0.1) : 'transparent',
              },
            ]}
          >
            <Text variant="bodyStrong">{pn(o.userId, o.name)}</Text>
            <Text variant="meta" tone="muted">
              {tierTitle(o.tier)} · {o.rating} · {o.why}
            </Text>
          </Pressable>
        ))
      )}
      <Text variant="label">Kind of match</Text>
      <Chips
        value={type}
        onChange={setType}
        options={CHALLENGE_TYPES.map((t) => [t, COMPETITION_TYPE_LABELS[t]] as const)}
      />
      <Text variant="label">Stakes</Text>
      <Chips
        value={stakes}
        onChange={setStakes}
        options={STAKES.map((s) => [s, STAKES_LABELS[s]] as const)}
      />
      {p ? <Text variant="meta">{stakesText(p)}</Text> : null}
      <Text variant="label">Accept within</Text>
      <Chips value={hours} onChange={setHours} options={DEADLINES} />
      <TextInput
        value={message}
        onChangeText={setMessage}
        maxLength={140}
        placeholder="Message (optional)"
        placeholderTextColor={c.textSubtle}
        style={[styles.input, { borderColor: c.border, color: c.text }]}
      />
      {err ? <Text tone="danger">{err}</Text> : null}
      <View style={styles.actions}>
        <Button
          title="Send challenge"
          icon="flash"
          disabled={!to}
          busy={busy}
          onPress={() => {
            if (!to) return;
            setBusy(true);
            setErr(null);
            void api
              .challenge({
                opponentId: to,
                game,
                type,
                stakes,
                deadlineHours: hours,
                message: message.trim() || null,
              })
              .then(onDone)
              .catch((e: Error) => setErr(e.message))
              .finally(() => setBusy(false));
          }}
        />
        <Button title="Cancel" kind="quiet" onPress={onDone} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: 6 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { borderRadius: radius.md, padding: 8, minWidth: 90 },
  rank: { flexDirection: 'row', gap: 8, padding: 6, borderRadius: radius.sm },
  person: { borderWidth: 1, borderRadius: radius.md, padding: 8 },
  input: { borderWidth: 1, borderRadius: radius.md, padding: 8 },
});
