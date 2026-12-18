import {
  BATTLE_HOURS,
  STAKES,
  STAKES_LABELS,
  TEAM_BOARD_PERIODS,
  TEAM_COLORS,
  TEAM_EMOJIS,
  hubGameTitle,
  uuidv7,
  type BattleView,
  type Stakes,
  type TeamBoardPeriod,
  type TeamView,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import { PeoplePicker } from '../../components/PeoplePicker';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useCompetitionLive } from '../../lib/gameCompetition';
import { useTeamsApi } from '../../lib/gameTeams';
import { useGamesApi } from '../../lib/gamesHub';
import type { DirectoryEntry } from '../../state/hooks';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const PERIODS: Record<TeamBoardPeriod, string> = {
  week: 'This week',
  month: 'This month',
  all: 'All time',
};
const HOURS: Record<number, string> = { 24: '1 day', 48: '2 days', 72: '3 days', 168: '1 week' };
const STATUS: Record<BattleView['status'], string> = {
  pending: 'Waiting for an answer',
  active: 'Live',
  finished: 'Finished',
  declined: 'Declined',
  cancelled: 'Cancelled',
  expired: 'No answer in time',
};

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

function Mark({ t, big }: { t: { emoji: string; color: string }; big?: boolean }) {
  return (
    <View style={[big ? styles.markBig : styles.mark, { backgroundColor: t.color }]}>
      <Text style={{ fontSize: big ? 30 : 20 }}>{t.emoji}</Text>
    </View>
  );
}

/** Games → Teams: my teams, invites, battles, team board and open teams. Live. */
function TeamsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useTeamsApi();
  const params = useLocalSearchParams<{ team?: string }>();
  const list = useCompetitionLive(useCallback(() => api.list(), [api]));
  const battles = useCompetitionLive(useCallback(() => api.battles(), [api]));
  const [period, setPeriod] = useState<TeamBoardPeriod>('week');
  const board = useCompetitionLive(useCallback(() => api.board(period), [api, period])).data;
  const [open, setOpen] = useState<string | null>(params.team ?? null);
  const [creating, setCreating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const data = list.data;

  const act = async <T,>(fn: () => Promise<T>, ok?: string) => {
    try {
      const r = await fn();
      if (ok) setNote(ok);
      void list.reload();
      void battles.reload();
      return r;
    } catch (e) {
      setNote((e as Error).message);
      return null;
    }
  };

  const others = useMemo(
    () => [...(data?.teams ?? []), ...(data?.mine ?? [])].filter((t) => t.id !== open),
    [data, open],
  );

  if (open)
    return (
      <TeamDetail
        id={open}
        others={others}
        onBack={() => {
          setOpen(null);
          void list.reload();
        }}
      />
    );

  const card = [styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }];
  const row = (t: TeamView) => (
    <Pressable
      key={t.id}
      onPress={() => setOpen(t.id)}
      style={[card, styles.row]}
      accessibilityRole="button"
      accessibilityLabel={`Open ${t.name}`}
      testID="team-row"
    >
      <Mark t={t} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">
          {t.name}
          {t.mine === 'captain' ? ' 👑' : ''}
        </Text>
        <Text variant="meta" tone="muted">
          {t.memberCount} member{t.memberCount === 1 ? '' : 's'} ·{' '}
          {t.visibility === 'private' ? 'Invite only' : 'Open to join'}
        </Text>
      </View>
      <Text variant="bodyStrong">{t.pointsWeek} pts</Text>
    </Pressable>
  );
  const b = battles.data;
  const allBattles = b ? [...b.pending, ...b.active, ...b.past.slice(0, 5)] : [];

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Teams' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void Promise.all([list.reload(), battles.reload()]).finally(() =>
                setRefreshing(false),
              );
            }}
          />
        }
        testID="teams"
      >
        {note ? <Text tone="accent">{note}</Text> : null}
        {list.error && !data ? <Text tone="danger">{list.error}</Text> : null}
        {data && !data.settings.enabled ? (
          <Text tone="muted">Your workspace owner has switched teams off.</Text>
        ) : null}
        {data?.settings.enabled ? (
          <>
            <View style={{ gap: space.sm }}>
              <Text variant="title">My teams</Text>
              {data.mine.length ? (
                data.mine.map(row)
              ) : (
                <Text tone="muted">
                  You’re not in a team yet. Join an open team below
                  {data.canCreate ? ' or start your own' : ''}.
                </Text>
              )}
              {data.canCreate && data.mine.length < data.settings.maxTeamsPerPerson ? (
                <Button title="New team" icon="add" onPress={() => setCreating(true)} />
              ) : null}
            </View>
            {creating ? (
              <CreateTeam
                onDone={(t) => {
                  setCreating(false);
                  if (t) setOpen(t.id);
                }}
              />
            ) : null}
            {data.invites.length ? (
              <View style={{ gap: space.sm }}>
                <Text variant="title">Invitations</Text>
                {data.invites.map((t) => (
                  <View key={t.id} style={[card, { gap: space.sm }]}>
                    <View style={styles.row}>
                      <Mark t={t} />
                      <Text variant="bodyStrong" style={{ flex: 1 }}>
                        {t.name}
                      </Text>
                    </View>
                    <View style={styles.actions}>
                      <Button
                        title="Join"
                        onPress={() => void act(() => api.join(t.id), `You joined ${t.name}`)}
                      />
                      <Button
                        title="No thanks"
                        kind="quiet"
                        onPress={() => void act(() => api.decline(t.id))}
                      />
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={{ gap: space.sm }}>
              <Text variant="title">Team battles</Text>
              {allBattles.length ? (
                allBattles.map((x) => (
                  <BattleCard
                    key={x.id}
                    b={x}
                    onAnswer={(a) =>
                      void act(() => api.answer(x.id, a), a === 'accept' ? 'Battle on!' : undefined)
                    }
                  />
                ))
              ) : (
                <Text tone="muted">
                  No battles yet. A captain can challenge another team from the team’s page.
                </Text>
              )}
            </View>
            <View style={{ gap: space.sm }} testID="team-board">
              <Text variant="title">Team leaderboard</Text>
              <Chips
                value={period}
                onChange={setPeriod}
                options={TEAM_BOARD_PERIODS.map((p) => [p, PERIODS[p]] as const)}
              />
              {board?.rows.length ? (
                board.rows.map((r) => (
                  <Pressable
                    key={r.teamId}
                    onPress={() => setOpen(r.teamId)}
                    style={[card, styles.row, r.mine && { borderColor: c.accent }]}
                  >
                    <Text variant="bodyStrong" style={{ width: 28 }}>
                      {r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : `#${r.rank}`}
                    </Text>
                    <Mark t={r} />
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyStrong">{r.name}</Text>
                      <Text variant="meta" tone="muted">
                        {r.wins} win{r.wins === 1 ? '' : 's'} · {r.active} of {r.members} played
                      </Text>
                    </View>
                    <Text variant="bodyStrong">{r.points}</Text>
                  </Pressable>
                ))
              ) : (
                <Text tone="muted">No team has points yet.</Text>
              )}
            </View>
            {data.teams.length ? (
              <View style={{ gap: space.sm }}>
                <Text variant="title">Open teams</Text>
                {data.teams.map(row)}
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function BattleCard({
  b,
  onAnswer,
}: {
  b: BattleView;
  onAnswer: (a: 'accept' | 'decline' | 'cancel') => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const total = Math.max(1, b.from.score + b.to.score);
  return (
    <View
      style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
      testID="battle-card"
    >
      <Text variant="meta" tone="muted">
        {STATUS[b.status]} · {b.game ? hubGameTitle(b.game) : 'Every game'} ·{' '}
        {STAKES_LABELS[b.stakes]} · {HOURS[b.hours] ?? `${b.hours}h`}
      </Text>
      <View style={styles.row}>
        <Mark t={b.from} />
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {b.from.name} {b.from.score}
          {b.winner === b.from.teamId ? ' 🏆' : ''}
        </Text>
        <Text tone="muted">vs</Text>
        <Text variant="bodyStrong" style={{ flex: 1, textAlign: 'right' }}>
          {b.winner === b.to.teamId ? '🏆 ' : ''}
          {b.to.score} {b.to.name}
        </Text>
        <Mark t={b.to} />
      </View>
      {b.status === 'active' || b.status === 'finished' ? (
        <View style={[styles.bar, { backgroundColor: c.border }]}>
          <View
            style={{ width: `${(b.from.score / total) * 100}%`, backgroundColor: b.from.color }}
          />
          <View style={{ width: `${(b.to.score / total) * 100}%`, backgroundColor: b.to.color }} />
        </View>
      ) : null}
      <Text variant="meta" tone="muted">
        Each member who plays: win +{b.preview.win}
        {b.preview.deducts ? `, loss −${b.preview.loss}` : ', nothing lost on a loss'}.
      </Text>
      {b.mine ? (
        <Text tone={b.mine.deducted ? 'danger' : 'accent'} variant="bodyStrong">
          {b.mine.earned
            ? `+${b.mine.earned} points`
            : b.mine.deducted
              ? `−${b.mine.deducted} points`
              : 'No points'}{' '}
          · {b.mine.why}
        </Text>
      ) : null}
      {b.status === 'pending' ? (
        <View style={styles.actions}>
          {b.canAnswer ? (
            <>
              <Button title="Accept" onPress={() => onAnswer('accept')} />
              <Button title="Decline" kind="quiet" onPress={() => onAnswer('decline')} />
            </>
          ) : (
            <Button title="Withdraw" kind="quiet" onPress={() => onAnswer('cancel')} />
          )}
        </View>
      ) : null}
    </View>
  );
}

function CreateTeam({ onDone }: { onDone: (t: TeamView | null) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useTeamsApi();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(TEAM_EMOJIS[0]!);
  const [color, setColor] = useState<(typeof TEAM_COLORS)[number]>(TEAM_COLORS[0]);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const clientId = useMemo(() => uuidv7(), []);
  return (
    <View
      style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
      testID="team-form"
    >
      <Text variant="title">Start a team</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={20}
        placeholder="Team name (3 to 20 characters)"
        placeholderTextColor={c.textSubtle}
        style={[styles.input, { borderColor: c.border, color: c.text }]}
      />
      <View style={styles.chips}>
        {TEAM_EMOJIS.map((e) => (
          <Pressable
            key={e}
            onPress={() => setEmoji(e)}
            accessibilityLabel={`Emblem ${e}`}
            style={[styles.emoji, { borderColor: emoji === e ? c.accent : c.border }]}
          >
            <Text style={{ fontSize: 20 }}>{e}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.chips}>
        {TEAM_COLORS.map((col) => (
          <Pressable
            key={col}
            onPress={() => setColor(col)}
            accessibilityLabel={`Colour ${col}`}
            style={[
              styles.swatch,
              { backgroundColor: col, borderColor: color === col ? c.text : 'transparent' },
            ]}
          />
        ))}
      </View>
      <Chips
        value={visibility}
        onChange={setVisibility}
        options={[
          ['public', 'Anyone can join'],
          ['private', 'Invite only'],
        ]}
      />
      {err ? <Text tone="danger">{err}</Text> : null}
      <View style={styles.actions}>
        <Button
          title="Create team"
          busy={busy}
          disabled={name.trim().length < 3}
          onPress={() => {
            setBusy(true);
            setErr(null);
            void api
              .create({ clientId, name: name.trim(), emoji, color, visibility })
              .then(onDone)
              .catch((e: Error) => setErr(e.message))
              .finally(() => setBusy(false));
          }}
        />
        <Button title="Cancel" kind="quiet" onPress={() => onDone(null)} />
      </View>
    </View>
  );
}

/** Captain's invite sheet: same people as room invites (GET /v1/games/invitable). */
function InviteModal({
  team,
  onClose,
  onSend,
}: {
  team: TeamView;
  onClose: () => void;
  onSend: (ids: string[]) => void;
}) {
  const games = useGamesApi();
  const [pool, setPool] = useState<DirectoryEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const room = Math.max(1, 50 - team.memberCount);
  useEffect(() => {
    void games
      .invitable()
      .then((r) =>
        setPool(
          r.people.map((p) => ({
            userId: p.userId,
            displayName: p.displayName,
            email: p.handle ? `@${p.handle}` : '',
            role: 'member',
            title: p.title ?? '',
            avatarUrl: p.avatarUrl,
          })),
        ),
      )
      .catch(() => setFailed(true));
  }, [games]);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <Screen>
        <View style={{ flex: 1, padding: space.lg }} testID="team-invite">
          <PeoplePicker
            people={pool ?? []}
            selected={ids}
            onChange={(x) => setIds(x.slice(0, room))}
            exclude={(team.members ?? []).map((m) => m.userId)}
            header={<Text variant="heading">Invite to {team.name}</Text>}
            emptyText={
              failed
                ? 'Couldn’t load people. Check your connection.'
                : pool
                  ? 'No one to invite yet.'
                  : 'Loading…'
            }
          />
          <View style={styles.actions}>
            <Button title="Cancel" kind="quiet" onPress={onClose} />
            <Button
              title={
                ids.length
                  ? `Send ${ids.length} invite${ids.length === 1 ? '' : 's'}`
                  : 'Send invites'
              }
              disabled={!ids.length}
              onPress={() => onSend(ids)}
            />
          </View>
        </View>
      </Screen>
    </Modal>
  );
}

function TeamDetail({
  id,
  others,
  onBack,
}: {
  id: string;
  others: TeamView[];
  onBack: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useTeamsApi();
  const { data: t, error, reload } = useCompetitionLive(useCallback(() => api.view(id), [api, id]));
  const [note, setNote] = useState<string | null>(null);
  const [challenge, setChallenge] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [to, setTo] = useState<string>('');
  const [stakes, setStakes] = useState<Stakes>('medium');
  const [hours, setHours] = useState<number>(48);
  const clientId = useMemo(() => uuidv7(), [challenge]); // eslint-disable-line react-hooks/exhaustive-deps
  const card = [styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }];
  const run = <T,>(p: Promise<T>, ok?: string) =>
    p
      .then((r) => {
        if (ok) setNote(ok);
        void reload();
        return r;
      })
      .catch((e: Error) => {
        setNote(e.message);
        return null;
      });
  const s = t?.stats;
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t?.name ?? 'Team' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
        testID="team-page"
      >
        <Button title="All teams" icon="arrow-back" kind="quiet" onPress={onBack} />
        {error && !t ? <Text tone="danger">{error}</Text> : null}
        {t ? (
          <>
            <View style={[styles.hero, { backgroundColor: t.color }]}>
              <Mark t={t} big />
              <View style={{ flex: 1 }}>
                <Text variant="heading" style={{ color: '#fff' }}>
                  {t.name}
                </Text>
                <Text style={{ color: '#fff', opacity: 0.9 }}>
                  {t.memberCount} member{t.memberCount === 1 ? '' : 's'}
                  {s?.rank.week ? ` · #${s.rank.week} this week` : ''}
                </Text>
                {t.description ? (
                  <Text style={{ color: '#fff', opacity: 0.9 }}>{t.description}</Text>
                ) : null}
              </View>
            </View>
            {note ? <Text tone="accent">{note}</Text> : null}
            <View style={styles.actions}>
              {t.mine ? (
                <Button
                  title="Team chat"
                  icon="chatbubbles"
                  onPress={() =>
                    void run(api.chat(t.id)).then(
                      (r) =>
                        r &&
                        router.push({
                          pathname: '/conversation/[id]',
                          params: { id: r.conversationId },
                        }),
                    )
                  }
                />
              ) : t.visibility === 'public' || t.invited ? (
                <Button
                  title="Join team"
                  onPress={() => void run(api.join(t.id), `You joined ${t.name}`)}
                />
              ) : null}
              {t.mine === 'captain' ? (
                <Button
                  title="Invite people"
                  icon="person-add"
                  kind="quiet"
                  onPress={() => setInviting(true)}
                />
              ) : null}
              {t.mine === 'captain' && others.length ? (
                <Button
                  title="Challenge a team"
                  icon="flash"
                  kind="quiet"
                  onPress={() => {
                    setTo(others[0]!.id);
                    setChallenge((x) => !x);
                  }}
                />
              ) : null}
            </View>
            {inviting ? (
              <InviteModal
                team={t}
                onClose={() => setInviting(false)}
                onSend={(ids) =>
                  void run(
                    api.invite(t.id, ids),
                    `Invited ${ids.length} ${ids.length === 1 ? 'person' : 'people'}`,
                  ).then((r) => r && setInviting(false))
                }
              />
            ) : null}
            {challenge ? (
              <View style={card} testID="battle-form">
                <Text variant="label">Opponent</Text>
                <Chips
                  value={to}
                  onChange={setTo}
                  options={others.map((o) => [o.id, `${o.emoji} ${o.name}`] as const)}
                />
                <Text variant="label">Stakes</Text>
                <Chips
                  value={stakes}
                  onChange={setStakes}
                  options={STAKES.map((x) => [x, STAKES_LABELS[x]] as const)}
                />
                <Text variant="label">Runs for</Text>
                <Chips
                  value={hours}
                  onChange={setHours}
                  options={BATTLE_HOURS.map((h) => [h, HOURS[h]!] as const)}
                />
                <Text variant="meta" tone="muted">
                  Every game counts. The team with more verified points wins; members who don’t play
                  gain or lose nothing.
                </Text>
                <Button
                  title="Send challenge"
                  onPress={() =>
                    void run(
                      api.challenge({ clientId, fromTeamId: t.id, toTeamId: to, stakes, hours }),
                      'Challenge sent',
                    ).then((r) => r && setChallenge(false))
                  }
                />
              </View>
            ) : null}
            {s ? (
              <View style={styles.stats} testID="team-stats">
                {(
                  [
                    ['This week', s.points.week],
                    ['This month', s.points.month],
                    ['All time', s.points.all],
                    ['Played', s.played],
                    ['Won', s.wins],
                    ['Active', `${s.participation}%`],
                    ['Streak', `${s.streak}d`],
                    ['Battles', `${s.battles.wins}W ${s.battles.losses}L ${s.battles.draws}D`],
                  ] as [string, string | number][]
                ).map(([label, v]) => (
                  <View key={label} style={[styles.stat, { backgroundColor: c.surfaceRaised }]}>
                    <Text variant="meta" tone="muted">
                      {label}
                    </Text>
                    <Text variant="title">{String(v)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {t.badges?.length ? (
              <View style={{ gap: space.sm }}>
                <Text variant="title">Team badges</Text>
                {t.badges.map((b) => (
                  <Text key={b.id}>
                    {b.emoji} {b.title} · {b.description}
                  </Text>
                ))}
              </View>
            ) : null}
            <View style={{ gap: space.sm }}>
              <Text variant="title">Members</Text>
              {(t.members ?? []).map((m) => (
                <View key={m.userId} style={[card, styles.row]}>
                  <Text variant="bodyStrong" style={{ flex: 1 }}>
                    {m.name}
                    {m.role === 'captain' ? ' 👑' : ''}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {m.pointsWeek} pts this week
                  </Text>
                </View>
              ))}
            </View>
            {t.mine ? (
              <Button
                title="Leave team"
                kind="danger"
                onPress={() =>
                  Alert.alert('Leave this team?', undefined, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Leave',
                      style: 'destructive',
                      onPress: () => void run(api.leave(t.id)).then((r) => r && onBack()),
                    },
                  ])
                }
              />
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
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  mark: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  markBig: {
    width: 60,
    height: 60,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { borderRadius: radius.md, padding: 8, minWidth: 90 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row' },
  input: { borderWidth: 1, borderRadius: radius.md, padding: 8 },
  emoji: {
    borderWidth: 1,
    borderRadius: 8,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 2 },
});

export default withSection('games', TeamsScreen);
