import {
  CARD_LOOKS,
  DIFFICULTY_LABELS,
  HUB_MODE_LABELS,
  OUTCOME_LABELS,
  PLAYER_BOARDS,
  anyGameById,
  hubGameTitle,
  sectionOfGame,
  type GamePrefs,
  type MatchLogRow,
  type MyGames,
  type MyGamingProfile,
  type PlayerBoard,
  type PlayerBoardId,
  type PlayerBoardRow,
  type PlayerCardPrefs,
  type ProfileSection,
  type SectionStats,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { PerformanceDashboard } from '../../components/brain/performance/PerformanceDashboard';
import { Button } from '../../components/Button';
import { MyWallet } from '../../components/coin/Wallet';
import { ContinuePlaying } from '../../components/games/ContinuePlaying';
import { PerGameRecords, RecordCard } from '../../components/games/MyRecord';
import { CardButton, PlayerCard } from '../../components/games/PlayerCard';
import { PlayerNameForm } from '../../components/games/PlayerName';
import { ShareResult } from '../../components/games/ShareResult';
import { Sheet } from '../../components/games/match/Battle';
import { LABEL } from '../../components/games/match/Online';
import { PlayerFace } from '../../components/games/match/PlayerFace';
import { Achievements } from '../../components/ranks/Achievements';
import { Emblem } from '../../components/ranks/Emblem';
import { PlayerRankCard } from '../../components/ranks/PlayerRankCard';
import { Screen } from '../../components/Screen';
import { DetailProvider } from '../../components/streaks/Details';
import { OverallCard, RankLadder } from '../../components/streaks/Journey';
import { Panel, PillRow } from '../../components/streaks/SphereBits';
import { Text } from '../../components/Text';
import { lastPlayed, useGamesApi } from '../../lib/gamesHub';
import { useMatchFinder } from '../../lib/matchFinder';
import { rankStep } from '../../lib/playerRanks';
import { useRewards, useStreakDetails, useStreaks } from '../../lib/streaks';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const TABS = [
  ['overview', 'Overview'],
  ['brain', 'Brain Arena'],
  ['games', 'Games'],
  ['wallet', 'SampCoin Wallet'],
  ['achievements', 'Achievements'],
  ['streaks', 'Streaks'],
  ['boards', 'Leaderboards'],
  ['history', 'Match History'],
  ['stats', 'Statistics'],
] as const;
type TabId = (typeof TABS)[number][0];
const n = (v: number) => v.toLocaleString('en');
const place = (v: number | null) => (v ? `#${n(v)}` : '–');
const pct = (v: number | null) => (v === null ? '–' : `${v}%`);

/** My Gaming Profile (docs/gaming-profile.md): the same nine tabs as on the web. */
export default function MyGamingProfileScreen() {
  const api = useGamesApi();
  const { engine } = useWorkspace();
  const [p, setP] = useState<MyGamingProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The Gaming Center opens one of the tabs directly.
  const { tab: first } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<TabId>(TABS.find(([id]) => id === first)?.[0] ?? 'overview');
  const [open, setOpen] = useState<'name' | 'look' | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(
    () =>
      api.match.me().then(
        (x) => {
          setP(x);
          setError(null);
        },
        (e: Error) => setError(e.message),
      ),
    [api],
  );
  useEffect(() => {
    void load();
    return engine.events.on('games', () => void load());
  }, [load, engine]);
  const saved = () => {
    setOpen(null);
    void load();
  };
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'My Gaming Profile' }} />
      <ScrollView
        testID="my-gaming-profile"
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
          />
        }
      >
        {error && !p ? (
          <>
            <Text tone="danger">{error}</Text>
            <Button title="Try again" onPress={() => void load()} />
          </>
        ) : null}
        {!p && !error ? <Text tone="muted">Opening your profile…</Text> : null}
        {p ? (
          <>
            <PlayerCard card={p.card} status={p.state ? LABEL[p.state] : null}>
              <CardButton
                title={p.name.own ? 'Change name' : 'Pick your name'}
                icon="pencil"
                testID="change-name"
                onPress={() => setOpen('name')}
              />
              <CardButton
                title="Customise"
                icon="color-palette"
                testID="customise"
                onPress={() => setOpen('look')}
              />
            </PlayerCard>
            <ShareResult kind="player" label="Share my card" />
            {p.name.shared ? (
              <Panel>
                <Text>
                  Somebody else in SampConnect had the name “{p.name.own}” first. Pick a new one
                  that is only yours.
                </Text>
              </Panel>
            ) : null}
            <PillRow
              label="My Gaming Profile"
              options={TABS.filter(
                ([id]) => (id !== 'games' && id !== 'brain') || p.sections.includes(id),
              ).map(([id, t]) => [id, t] as [TabId, string])}
              value={tab}
              onChange={setTab}
            />
            {tab === 'overview' ? (
              <Overview p={p} go={setTab} onChanged={() => void load()} />
            ) : null}
            {tab === 'brain' ? <SectionTab p={p} system="brain" go={setTab} /> : null}
            {tab === 'games' ? <SectionTab p={p} system="games" go={setTab} /> : null}
            {tab === 'wallet' ? <MyWallet /> : null}
            {tab === 'achievements' ? (
              <>
                <Text tone="muted">
                  {p.achievements.filter((a) => a.earnedAt).length} of {p.achievements.length}{' '}
                  earned. Each pays its SampCoins once.
                </Text>
                <Achievements
                  items={p.achievements}
                  share={(a) => <ShareResult kind="achievement" refId={a.id} what={a.title} />}
                />
              </>
            ) : null}
            {tab === 'streaks' ? <Streaks /> : null}
            {tab === 'boards' ? <Boards p={p} /> : null}
            {tab === 'history' ? <Matches sections={p.sections} /> : null}
            {tab === 'stats' ? <Statistics p={p} /> : null}
          </>
        ) : null}
      </ScrollView>
      {p && open === 'name' ? (
        <Sheet title="Your player name" onClose={() => setOpen(null)} testID="name-sheet">
          <PlayerNameForm state={p.name} onSaved={saved} />
        </Sheet>
      ) : null}
      {p && open === 'look' ? (
        <LookSheet p={p} onClose={() => setOpen(null)} onSaved={saved} />
      ) : null}
    </Screen>
  );
}

function LookSheet({
  p,
  onClose,
  onSaved,
}: {
  p: MyGamingProfile;
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = useGamesApi();
  const c = useTheme().theme.colors;
  const [prefs, setPrefs] = useState<PlayerCardPrefs>(p.prefs);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api.match.saveCard(prefs);
      onSaved();
    } catch (e) {
      Alert.alert('Not saved', (e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Sheet title="Customise your card" onClose={onClose} testID="look-sheet">
      <PlayerCard
        card={{
          ...p.card,
          look: prefs.look,
          coins: prefs.coins ? p.card.coins : null,
          achievements: prefs.achievements ? p.card.achievements : null,
        }}
      />
      <View style={styles.wrap} accessibilityRole="radiogroup">
        {CARD_LOOKS.map((l) => (
          <Pressable
            key={l.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: prefs.look === l.id }}
            onPress={() => setPrefs({ ...prefs, look: l.id })}
            style={[
              styles.look,
              {
                backgroundColor: l.colors[1],
                borderColor: prefs.look === l.id ? c.text : 'transparent',
              },
            ]}
          >
            <Text variant="label" style={{ color: '#fff', fontWeight: '700' }}>
              {l.title}
            </Text>
          </Pressable>
        ))}
      </View>
      {(
        [
          ['coins', 'Others see my SampCoins'],
          ['achievements', 'Others see my achievements'],
        ] as const
      ).map(([key, title]) => (
        <Toggle
          key={key}
          title={title}
          on={prefs[key]}
          onChange={(v) => setPrefs({ ...prefs, [key]: v })}
        />
      ))}
      <Text variant="meta" tone="muted">
        This is how others see your card, here and when you share it. The avatar is the one you made
        in Avatar Studio.
      </Text>
      <Button title="Save" icon="checkmark" busy={busy} onPress={() => void save()} />
    </Sheet>
  );
}

// ─── small pieces ────────────────────────────────────────────────────────────

const Toggle = ({
  title,
  on,
  onChange,
}: {
  title: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) => (
  <View style={styles.row}>
    <Text style={{ flex: 1 }}>{title}</Text>
    <Switch value={on} onValueChange={onChange} accessibilityLabel={title} />
  </View>
);
function Box({
  title,
  more,
  onMore,
  children,
}: {
  title: string;
  more?: string;
  onMore?: () => void;
  children: ReactNode;
}) {
  return (
    <Panel>
      <View style={styles.row}>
        <Text variant="heading" style={{ flex: 1 }}>
          {title}
        </Text>
        {more && onMore ? <Button title={more} kind="quiet" onPress={onMore} /> : null}
      </View>
      {children}
    </Panel>
  );
}
function Tiles({ of }: { of: [string, string][] }) {
  const c = useTheme().theme.colors;
  return (
    <View style={styles.wrap}>
      {of.map(([label, value]) => (
        <View key={label} style={[styles.tile, { backgroundColor: c.surfaceRaised }]}>
          <Text variant="title">{value}</Text>
          <Text variant="meta" tone="muted">
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

// ─── Overview ────────────────────────────────────────────────────────────────

function Overview({
  p,
  go,
  onChanged,
}: {
  p: MyGamingProfile;
  go: (t: TabId) => void;
  onChanged: () => void;
}) {
  const wins = p.games.wins + p.brain.wins;
  const losses = p.games.losses + p.brain.losses;
  return (
    <>
      <Tiles
        of={[
          ['Finished games', n(p.games.played + p.brain.played)],
          ['Won', n(wins)],
          ['Win rate', pct(wins + losses ? Math.round((wins / (wins + losses)) * 100) : null)],
          ['Matches against people', n(p.people.played)],
        ]}
      />
      {p.sections.includes('games') ? <ContinuePlaying /> : null}
      <Matches sections={p.sections} few onAll={() => go('history')} />
      <Cups p={p} />
      {p.sections.includes('games') ? <Privacy onChanged={onChanged} /> : null}
    </>
  );
}
const Cups = ({ p }: { p: MyGamingProfile }) =>
  p.cups.gold + p.cups.silver + p.cups.bronze ? (
    <Box title="Tournaments">
      <Text variant="title">
        🥇 {p.cups.gold} 🥈 {p.cups.silver} 🥉 {p.cups.bronze}
      </Text>
    </Box>
  ) : null;

const PRIVACY: [
  'leaderboards' | 'pointAlerts' | 'rankAlerts' | 'competitionAlerts' | 'cheerAlerts',
  string,
][] = [
  ['leaderboards', 'Show me on leaderboards'],
  ['pointAlerts', 'Tell me what each game earned'],
  ['rankAlerts', 'Tell me about top 10, #1 and being overtaken'],
  ['competitionAlerts', 'Tell me about tournaments, team invites and battles'],
  ['cheerAlerts', 'Tell me when someone cheers for me'],
];
function Privacy({ onChanged }: { onChanged: () => void }) {
  const api = useGamesApi();
  const [prefs, setPrefs] = useState<GamePrefs | null>(null);
  useEffect(() => {
    let live = true;
    void api
      .me()
      .then((m) => live && setPrefs(m.prefs))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api]);
  if (!prefs) return null;
  const save = async (x: Partial<GamePrefs>) => {
    const before = prefs;
    setPrefs({ ...prefs, ...x });
    try {
      setPrefs(await api.setPrefs({ ...prefs, ...x }));
      onChanged();
    } catch (e) {
      setPrefs(before);
      Alert.alert('Not saved', (e as Error).message);
    }
  };
  return (
    <Box title="Game privacy">
      {PRIVACY.map(([key, title]) => (
        <Toggle key={key} title={title} on={prefs[key]} onChange={(v) => void save({ [key]: v })} />
      ))}
      <Toggle
        title="Let people invite me to games"
        on={prefs.invites === 'everyone'}
        onChange={(v) => void save({ invites: v ? 'everyone' : 'nobody' })}
      />
      <Text variant="meta" tone="muted">
        Off the leaderboards, others see only your name and avatar.
      </Text>
    </Box>
  );
}

// ─── Brain Arena and Games ───────────────────────────────────────────────────

function SectionTab({
  p,
  system,
  go,
}: {
  p: MyGamingProfile;
  system: 'games' | 'brain';
  go: (t: TabId) => void;
}) {
  const s = p[system];
  const games = system === 'games';
  return (
    <>
      <PlayerRankCard system={system} />
      <Tiles
        of={[
          [games ? 'Games played' : 'Rounds played', n(s.played)],
          ['Won', n(s.wins)],
          ...(games ? ([['Lost', n(s.losses)]] as [string, string][]) : []),
          ['Win rate', pct(s.winRate)],
          ['Wins in a row now', n(s.run)],
          ['Longest win run', n(s.bestRun)],
          ['Leaderboard place', place(s.place)],
          ...(games
            ? ([['Won against people', `${n(p.people.wins)} of ${n(p.people.played)}`]] as [
                string,
                string,
              ][])
            : []),
        ]}
      />
      {s.best ? (
        <Box title="Best performance">
          <View style={styles.row}>
            <Text style={styles.emoji}>{anyGameById(s.best.game)?.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{hubGameTitle(s.best.game)}</Text>
              <Text variant="meta" tone="muted">
                Score {n(s.best.score)}
                {s.best.difficulty ? `, ${DIFFICULTY_LABELS[s.best.difficulty]}` : ''} ·{' '}
                {lastPlayed(s.best.at)}
              </Text>
            </View>
          </View>
        </Box>
      ) : null}
      <Box
        title={games ? 'My games' : 'My Brain Arena games'}
        more="Leaderboards"
        onMore={() => go('boards')}
      >
        <GameList s={s} />
      </Box>
      <Matches sections={[system]} only={system} few onAll={() => go('history')} />
    </>
  );
}
function GameList({ s }: { s: SectionStats }) {
  const [all, setAll] = useState(false);
  if (!s.games.length) return <Text tone="muted">Finish a game and it shows here.</Text>;
  const list = all ? s.games : s.games.slice(0, 8);
  return (
    <>
      {list.map((g) => (
        <View key={g.game} style={styles.row}>
          <Text style={styles.emoji}>{anyGameById(g.game)?.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{hubGameTitle(g.game)}</Text>
            <Text variant="meta" tone="muted">
              {n(g.played)} played · {n(g.wins)} won{g.best > 1 ? ` · best ${n(g.best)}` : ''}
            </Text>
          </View>
          {g.rating !== null ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Text variant="label">Rating {n(g.rating)}</Text>
              <Text variant="meta" tone="muted">
                Place {place(g.place)}
              </Text>
            </View>
          ) : null}
        </View>
      ))}
      {s.games.length > list.length ? (
        <Button
          title={`Show all ${s.games.length} games`}
          kind="quiet"
          onPress={() => setAll(true)}
        />
      ) : null}
    </>
  );
}

// ─── Streaks ─────────────────────────────────────────────────────────────────

function Streaks() {
  const { data, error, reload } = useStreaks();
  const rewards = useRewards();
  const details = useStreakDetails();
  const reloadAll = useCallback(async () => {
    await Promise.all([reload(), rewards.reload(), details.reload()]);
  }, [reload, rewards, details]);
  if (!data)
    return (
      <Text tone={error ? 'danger' : 'muted'}>
        {error ? String(error) : 'Loading your streak…'}
      </Text>
    );
  return (
    <DetailProvider
      overview={data}
      rewards={rewards.data}
      rewardsError={rewards.error}
      details={details.data}
      reload={reloadAll}
    >
      <View style={{ gap: space.lg }}>
        <OverallCard data={data} reload={reloadAll} onMission={() => router.push('/streaks')} />
        <RankLadder data={data} />
      </View>
    </DetailProvider>
  );
}

// ─── Leaderboards ────────────────────────────────────────────────────────────

function Boards({ p }: { p: MyGamingProfile }) {
  const api = useGamesApi();
  const finder = useMatchFinder();
  const rated = [...p.games.games, ...p.brain.games].filter((g) => g.rating !== null);
  const [board, setBoard] = useState<PlayerBoardId>('overall');
  const [game, setGame] = useState(rated[0]?.game ?? '');
  const [data, setData] = useState<PlayerBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    api.match.board(board, board === 'game' ? game : undefined).then(
      (x) => live && setData(x),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [api, board, game]);
  const open = (key: string) =>
    finder?.setProfile({ key, section: board === 'brain' ? 'brain' : 'games' });
  return (
    <Box title="Leaderboards">
      <PillRow
        label="Leaderboard"
        options={PLAYER_BOARDS.filter(
          (b) =>
            ((b.id !== 'games' && b.id !== 'brain') || p.sections.includes(b.id)) &&
            (b.id !== 'game' || rated.length),
        ).map((b) => [b.id, b.title] as [PlayerBoardId, string])}
        value={board}
        onChange={setBoard}
      />
      {board === 'game' ? (
        <PillRow
          label="Game"
          options={rated.map((g) => [g.game, hubGameTitle(g.game)] as [string, string])}
          value={game}
          onChange={setGame}
        />
      ) : null}
      <Text variant="meta" tone="muted">
        {PLAYER_BOARDS.find((b) => b.id === board)!.how} SampCoins you hold never count.
      </Text>
      {data?.hidden ? (
        <Text>
          You are not on the leaderboards. Switch “Show me on leaderboards” on in Overview to join.
        </Text>
      ) : null}
      {error ? <Text tone="danger">{error}</Text> : null}
      {!data && !error ? <Text tone="muted">Loading the board…</Text> : null}
      {data && !data.rows.length ? (
        <Text tone="muted">Nobody is on this board yet. Play and be the first.</Text>
      ) : null}
      {data ? (
        <View style={{ gap: 6 }} testID="player-board">
          {data.rows.map((r, i) => (
            <BoardRow key={r.key ?? `me${i}`} r={r} onOpen={finder ? open : undefined} />
          ))}
          {data.me ? (
            <>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                ⋯
              </Text>
              <BoardRow r={data.me} />
            </>
          ) : null}
        </View>
      ) : null}
    </Box>
  );
}
function BoardRow({ r, onOpen }: { r: PlayerBoardRow; onOpen?: (key: string) => void }) {
  const c = useTheme().theme.colors;
  const step = r.badge ? rankStep(r.badge.system, r.badge.rank) : null;
  return (
    <Pressable
      disabled={!r.key || !onOpen}
      accessibilityRole={r.key && onOpen ? 'button' : undefined}
      accessibilityLabel={`Place ${r.place}: ${r.name}${r.me ? ', you' : ''}, ${n(r.value)}`}
      onPress={() => r.key && onOpen?.(r.key)}
      style={[
        styles.board,
        {
          backgroundColor: r.me ? alpha(c.accent, 0.12) : c.surfaceRaised,
          borderColor: r.me ? c.accent : 'transparent',
        },
      ]}
    >
      <Text variant="bodyStrong" style={{ width: 30, textAlign: 'center' }}>
        {['🥇', '🥈', '🥉'][r.place - 1] ?? r.place}
      </Text>
      <PlayerFace avatar={r.avatar} name={r.name} size={38} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {r.name}
          {r.me ? ' (you)' : ''}
        </Text>
        {step ? (
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {step.title}
          </Text>
        ) : null}
      </View>
      {step && r.badge ? <Emblem system={r.badge.system} art={step.art} size={32} /> : null}
      <Text variant="bodyStrong">{n(r.value)}</Text>
    </Pressable>
  );
}

// ─── Match History ───────────────────────────────────────────────────────────

function Matches({
  sections,
  only,
  few,
  onAll,
}: {
  sections: MyGamingProfile['sections'];
  only?: 'games' | 'brain';
  /** Only the last ones, with a way to all of them. */
  few?: boolean;
  onAll?: () => void;
}) {
  const api = useGamesApi();
  const [section, setSection] = useState<ProfileSection>(only ?? 'all');
  const [rows, setRows] = useState<MatchLogRow[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setRows(null);
    setError(null);
    api.match.log(section).then(
      (x) => {
        if (!live) return;
        setRows(x.rows);
        setNext(x.next);
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [api, section]);
  const more = async () => {
    setBusy(true);
    try {
      const x = await api.match.log(section, next);
      setRows((r) => [...(r ?? []), ...x.rows]);
      setNext(x.next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Box
      title={few ? 'Last games' : 'Match History'}
      more={few && rows?.length ? 'All games' : undefined}
      onMore={onAll}
    >
      {!few && sections.length > 1 ? (
        <PillRow
          label="Show"
          options={[
            ['all', 'Everything'],
            ['games', 'Games'],
            ['brain', 'Brain Arena'],
          ]}
          value={section}
          onChange={setSection}
        />
      ) : null}
      {error ? <Text tone="danger">{error}</Text> : null}
      {!rows && !error ? <Text tone="muted">Loading your games…</Text> : null}
      {rows && !rows.length ? <Text tone="muted">No finished game yet.</Text> : null}
      {(few ? (rows ?? []).slice(0, 5) : (rows ?? [])).map((r) => (
        <View key={r.id} style={styles.row}>
          <Text style={styles.emoji}>{anyGameById(r.game)?.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{hubGameTitle(r.game)}</Text>
            <Text variant="meta" tone="muted">
              {[
                r.mode === 'daily' ? 'Daily challenge' : HUB_MODE_LABELS[r.mode],
                r.difficulty ? DIFFICULTY_LABELS[r.difficulty] : null,
                r.players > 1 ? `${r.players} players` : null,
                r.score > 1 ? `score ${n(r.score)}` : null,
                lastPlayed(r.at),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text variant="label" tone={r.outcome === 'win' ? 'accent' : 'muted'}>
              {OUTCOME_LABELS[r.outcome]}
            </Text>
            {r.coins ? <Text variant="meta">+{n(r.coins)} SC</Text> : null}
          </View>
          {few || r.outcome === 'left' || sectionOfGame(r.game) === 'brain' ? null : (
            <ShareResult kind="result" refId={r.id} what={hubGameTitle(r.game)} />
          )}
        </View>
      ))}
      {!few && next ? (
        <Button title="Show older games" busy={busy} onPress={() => void more()} />
      ) : null}
    </Box>
  );
}

// ─── Statistics ──────────────────────────────────────────────────────────────

function Statistics({ p }: { p: MyGamingProfile }) {
  const api = useGamesApi();
  const [me, setMe] = useState<MyGames | null>(null);
  const games = p.sections.includes('games');
  useEffect(() => {
    if (!games) return;
    let live = true;
    void api
      .me()
      .then((x) => live && setMe(x))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, games]);
  const s = me?.stats;
  return (
    <>
      {s ? (
        <>
          <RecordCard stats={s} />
          <Cups p={p} />
          <Text variant="label">Share outside SampConnect</Text>
          <View style={styles.wrap}>
            <ShareResult kind="record" label="My record" disabled={!s.record.completed} />
            <ShareResult
              kind="streak"
              label="My streak"
              disabled={s.streak < 2 && s.record.winStreak < 2}
            />
            <ShareResult kind="rank" label="My place this week" disabled={!s.rankThisWeek} />
          </View>
          {s.perGame.length ? (
            <Box title="By game">
              <PerGameRecords stats={s} />
            </Box>
          ) : null}
        </>
      ) : null}
      {p.sections.includes('brain') ? (
        <PerformanceDashboard
          onGame={(id) => router.push({ pathname: '/brain/game', params: { id } } as never)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: '45%', borderRadius: radius.lg, padding: space.md, gap: 2 },
  emoji: { fontSize: 24, lineHeight: 32 },
  look: {
    flexGrow: 1,
    flexBasis: '30%',
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 3,
  },
  board: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
});
