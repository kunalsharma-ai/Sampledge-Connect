import { Ionicons } from '@expo/vector-icons';
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  anyGameById,
  findRoomCode,
  hubGameTitle,
  roomGame,
  sectionOfGame,
  type ArenaTopRow,
  type Difficulty,
  type GamePrefs,
  type HubGame,
  type MyMatches,
  type PlayFriend,
  type PlayerCard,
} from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { PersonAvatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { FindOpponentHero } from '../../components/games/match/Hero';
import {
  battleGames,
  OpenRoomRow,
  roomModeLabel,
  useNow,
} from '../../components/games/match/Battle';
import { GamePicker } from '../../components/games/match/MatchLayer';
import { OnlinePlayersCard } from '../../components/games/match/Online';
import { WeeklyCups } from '../../components/games/WeeklyCups';
import { PartyPanel } from '../../components/games/match/Party';
import { WatchList } from '../../components/games/match/Watch';
import { PlayerFace, recordLine } from '../../components/games/match/PlayerFace';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { lastPlayed, useGamesApi } from '../../lib/gamesHub';
import {
  MATCH_GAMES,
  isRaceGame,
  openMatchRoom,
  useGamingArena,
  useMatchFinder,
  type MatchSection,
} from '../../lib/matchFinder';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/**
 * The Gaming Arena on the phone (docs/multiplayer.md): who is looking for a match, open rooms,
 * rooms by code, your connections and your matches. Every number is the server's, of this moment.
 */
function GamingArenaScreen() {
  const p = useLocalSearchParams<{ section?: string }>();
  const section: MatchSection = p.section === 'brain' ? 'brain' : 'games';
  const api = useGamesApi();
  const { arena, refused, failed, reload } = useGamingArena(section);
  const now = useNow(arena?.serverNow);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const { theme } = useTheme();
  const c = theme.colors;
  const enter = async (r: { roomId: string } | { code: string }) => {
    setBusy(true);
    setError(null);
    try {
      openMatchRoom((await api.match.join(r)).roomId);
    } catch (e) {
      setError((e as Error).message);
      void reload();
    } finally {
      setBusy(false);
    }
  };
  const clean = findRoomCode(code);
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Gaming Arena' }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void reload().finally(() => setRefreshing(false));
              }}
            />
          }
          testID="gaming-arena"
        >
          {refused ? (
            <Card icon="lock-closed" title="Playing with other players is not open">
              <Text tone="muted">{refused}</Text>
            </Card>
          ) : !arena ? (
            failed ? (
              <Card icon="cloud-offline" title="The Gaming Arena didn’t load">
                <Button title="Try again" icon="refresh" onPress={() => void reload()} />
              </Card>
            ) : (
              <Text tone="muted">Opening the Gaming Arena…</Text>
            )
          ) : (
            <>
              <FindOpponentHero section={section} arenaLink={false} />
              <OnlinePlayersCard section={section} />
              <WeeklyCups section={section} />
              <Card icon="people-circle" title="Gaming Party">
                <PartyPanel section={section} />
              </Card>
              {error ? <Text tone="danger">{error}</Text> : null}
              <Card icon="enter" title="Open rooms">
                {arena.rooms.length ? (
                  arena.rooms.map((r) => (
                    <OpenRoomRow
                      key={r.roomId}
                      room={r}
                      now={now}
                      busy={busy}
                      onJoin={() => void enter({ roomId: r.roomId })}
                    />
                  ))
                ) : (
                  <Text tone="muted">
                    No open room right now. Make one below and others can join you.
                  </Text>
                )}
                <Text variant="label">Have a room code?</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    value={code}
                    onChangeText={(t) => {
                      const v = t.slice(0, 600);
                      // A pasted link or the whole invitation is as good as the code.
                      setCode((v.length > 12 && findRoomCode(v)) || v.toUpperCase());
                    }}
                    placeholder="Code or link"
                    placeholderTextColor={c.textSubtle}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    accessibilityLabel="Room code"
                    style={[styles.code, { color: c.text, borderColor: c.border }]}
                    testID="room-code"
                  />
                  <Button
                    title="Join"
                    busy={busy}
                    disabled={!clean}
                    onPress={() => clean && void enter({ code: clean })}
                  />
                </View>
              </Card>
              <NewRoom section={section} />
              <Card icon="eye" title="Watch live">
                <WatchList section={section} />
              </Card>
              <Friends section={section} />
              <Matches section={section} />
              <Top section={section} last={arena.me.lastGame} />
              <PlayPrefs me={arena.me.card} onSaved={() => void reload()} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
export default withSection('games', GamingArenaScreen);

function Card({
  icon,
  title,
  sub,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  sub?: string;
  children: React.ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={styles.head}>
        <Ionicons name={icon} size={20} color={c.accent} />
        <Text variant="heading" style={{ flexShrink: 1 }}>
          {title}
        </Text>
      </View>
      {sub ? (
        <Text variant="meta" tone="muted">
          {sub}
        </Text>
      ) : null}
      {children}
    </View>
  );
}
function Row({
  left,
  title,
  sub,
  right,
  on,
}: {
  left: React.ReactNode;
  title: string;
  sub: string;
  right?: React.ReactNode;
  on?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      style={[
        styles.row,
        { borderColor: c.border, backgroundColor: on ? alpha(c.accent, 0.12) : c.background },
      ]}
    >
      {left}
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {right}
    </View>
  );
}
function Small({
  title,
  onPress,
  disabled,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      hitSlop={6}
      style={[styles.small, { backgroundColor: c.accent, opacity: disabled ? 0.5 : 1 }]}
    >
      <Text variant="label" style={{ color: c.onAccent }}>
        {title}
      </Text>
    </Pressable>
  );
}
function Choice({
  on,
  title,
  onPress,
  disabled,
}: {
  on: boolean;
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled }}
      style={[
        styles.choice,
        {
          backgroundColor: on ? c.accent : c.surfaceRaised,
          borderColor: c.border,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <Text variant="label" style={{ color: on ? c.onAccent : c.text }}>
        {title}
      </Text>
    </Pressable>
  );
}

/** Played with people you know: a private room only. */
const closeGames = () =>
  ['sketch', 'truths', 'guesswho', 'thisorthat']
    .map((id) => anyGameById(id))
    .filter((g): g is HubGame => !!g && roomGame(g, false));

function NewRoom({ section }: { section: MatchSection }) {
  const api = useGamesApi();
  const f = useMatchFinder();
  const { theme } = useTheme();
  const c = theme.colors;
  const games = useMemo(
    () => MATCH_GAMES[section].concat(section === 'games' ? closeGames() : []),
    [section],
  );
  const [game, setGame] = useState<HubGame>(
    () =>
      games.find((g) => g.id === f?.lastGame(section)) ??
      games.find((g) => g.id === (section === 'games' ? 'chess' : 'brain-quickcalc')) ??
      games[0]!,
  );
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState(true);
  const [size, setSize] = useState({ max: 2, teams: false });
  const [fill, setFill] = useState(true);
  const [level, setLevel] = useState<Difficulty>('medium');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canGroup = game.modes.includes('group');
  const canTwo = game.modes.includes('two');
  const canOpen = roomGame(game, true);
  const levels = !!game.difficulty && isRaceGame(game);
  // How many, for this game: two, three to eight, or two teams.
  const sizes = [
    ...(canTwo ? [{ max: 2, teams: false }] : []),
    ...(canGroup
      ? [3, 4, 6, 8]
          .filter((x) => x >= game.players.min && x <= game.players.max)
          .map((max) => ({ max, teams: false }))
      : []),
    ...[4, 6, 8]
      .filter((x) => battleGames(section, x, true).some((g) => g.id === game.id))
      .map((max) => ({ max, teams: true })),
  ];
  const pick = sizes.find((x) => x.max === size.max && x.teams === size.teams) ?? sizes[0];
  const mode = !pick || pick.max === 2 ? 'two' : pick.teams ? 'teams' : 'group';
  // Quick battle only knows games strangers can play.
  const fills =
    open && canOpen && mode !== 'two' && battleGames(section, pick!.max, false).includes(game);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.match.open({
        game: game.id,
        mode,
        open: open && canOpen,
        ...(mode !== 'two' ? { maxPlayers: pick!.max } : {}),
        ...(fills && fill ? { fill: true } : {}),
        ...(levels ? { difficulty: level } : {}),
      });
      openMatchRoom(r.roomId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card icon="add-circle" title="Make a room">
      <Pressable onPress={() => setPicking(true)} accessibilityRole="button">
        <Row
          left={<Text style={{ fontSize: 28 }}>{game.emoji}</Text>}
          title={game.title}
          sub="Tap to change the game"
          right={<Ionicons name="chevron-down" size={18} color={c.textMuted} />}
        />
      </Pressable>
      <View style={styles.wrap}>
        <Choice
          on={open && canOpen}
          disabled={!canOpen}
          title="Open for everyone"
          onPress={() => setOpen(true)}
        />
        <Choice
          on={!open || !canOpen}
          title="Private, with a code"
          onPress={() => setOpen(false)}
        />
      </View>
      {!canOpen ? (
        <Text variant="meta" tone="muted">
          {game.title} is for people you know, so its room always has a code.
        </Text>
      ) : null}
      {sizes.length > 1 ? (
        <View style={styles.wrap}>
          {sizes.map((x) => (
            <Choice
              key={`${x.max}-${x.teams}`}
              on={x === pick}
              title={roomModeLabel({ mode: x.teams ? 'teams' : 'group', max: x.max })}
              onPress={() => setSize(x)}
            />
          ))}
        </View>
      ) : null}
      {fills ? (
        <View style={styles.head}>
          <Text style={{ flex: 1 }}>Fill free places with players who press Quick battle</Text>
          <Switch
            value={fill}
            onValueChange={setFill}
            trackColor={{ true: c.accent }}
            accessibilityLabel="Fill free places"
          />
        </View>
      ) : null}
      {levels ? (
        <View style={styles.wrap}>
          {DIFFICULTIES.map((d) => (
            <Choice
              key={d}
              on={level === d}
              title={DIFFICULTY_LABELS[d]}
              onPress={() => setLevel(d)}
            />
          ))}
        </View>
      ) : null}
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button title="Make the room" icon="enter" busy={busy} onPress={() => void create()} />
      {picking ? (
        <GamePicker
          section={section}
          title="Which game?"
          any={false}
          games={games}
          onClose={() => setPicking(false)}
          onPick={(id) => {
            setPicking(false);
            const g = games.find((x) => x.id === id);
            if (g) setGame(g);
          }}
        />
      ) : null}
    </Card>
  );
}

const STATE: Record<PlayFriend['state'], string> = {
  available: '🟢 Available to play',
  playing: '🟠 Playing',
  online: '🔵 Online, not playing now',
  offline: '⚪ Offline',
};
function Friends({ section }: { section: MatchSection }) {
  const api = useGamesApi();
  const [people, setPeople] = useState<PlayFriend[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [who, setWho] = useState<PlayFriend | null>(null);
  const [all, setAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      void api.match
        .friends()
        .then((d) => live && (setPeople(d.people), setFailed(false)))
        .catch(() => live && setFailed(true));
    load();
    const id = setInterval(load, 20_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [api]);
  const invite = async (id: string, p: PlayFriend) => {
    setWho(null);
    setError(null);
    try {
      const g = anyGameById(id)!;
      const r = await api.createRoom({
        game: id,
        mode: 'two',
        invite: [p.userId],
        ...(g.settings ? { settings: g.settings } : {}),
      });
      openMatchRoom(r.roomId);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const list = people ?? [];
  const show = all ? list : list.slice(0, 8);
  return (
    <Card icon="people" title="Your connections">
      {failed && !people ? (
        <Text tone="muted">Your connections didn’t load. We try again.</Text>
      ) : null}
      {people && !list.length ? (
        <Text tone="muted">
          Nobody to invite yet. Find an opponent, and press Connect after a good match.
        </Text>
      ) : null}
      {error ? <Text tone="danger">{error}</Text> : null}
      {show.map((p) => (
        <Row
          key={p.userId}
          left={<PersonAvatar userId={p.userId} name={p.displayName} uri={p.avatarUrl} size={40} />}
          title={p.displayName}
          sub={
            p.state === 'playing' && p.game ? `🟠 Playing ${hubGameTitle(p.game)}` : STATE[p.state]
          }
          right={<Small title="Challenge" onPress={() => setWho(p)} />}
        />
      ))}
      {list.length > show.length ? (
        <Button title={`Show all ${list.length}`} kind="quiet" onPress={() => setAll(true)} />
      ) : null}
      {who ? (
        <GamePicker
          section={section}
          title={`Challenge ${who.displayName}`}
          any={false}
          onClose={() => setWho(null)}
          onPick={(g) => g && void invite(g, who)}
        />
      ) : null}
    </Card>
  );
}

const RESULT = { win: 'Won', loss: 'Lost', draw: 'Draw' } as const;
function Matches({ section }: { section: MatchSection }) {
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const f = useMatchFinder();
  const [mine, setMine] = useState<MyMatches | null>(null);
  useEffect(() => {
    let live = true;
    void api.match
      .history()
      .then((m) => live && setMine(m))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api]);
  if (!mine) return null;
  const rows = mine.history.filter((h) => sectionOfGame(h.game) === section).slice(0, 10);
  const r = mine.record;
  return (
    <Card
      icon="time"
      title="Your matches"
      sub={r.played ? `${r.wins} won · ${r.losses} lost · ${r.draws} drawn` : undefined}
    >
      {rows.length ? (
        rows.map((h) => (
          <Row
            key={h.id}
            left={<PlayerFace avatar={h.against.avatar} name={h.against.name} size={36} />}
            title={h.against.name}
            sub={`${anyGameById(h.game)?.emoji} ${hubGameTitle(h.game)} · ${lastPlayed(h.at)}`}
            right={
              <Text
                variant="label"
                style={{
                  color:
                    h.result === 'win' ? c.success : h.result === 'loss' ? c.danger : c.textMuted,
                }}
              >
                {RESULT[h.result]}
                {h.ratingChange ? ` ${h.ratingChange > 0 ? '+' : ''}${h.ratingChange}` : ''}
              </Text>
            }
          />
        ))
      ) : (
        <Text tone="muted">Your matches with other players show here.</Text>
      )}
      <Button
        title="My gaming profile"
        icon="person-circle"
        kind="quiet"
        onPress={() => f?.setProfile({ key: null, section })}
      />
    </Card>
  );
}

function Top({ section, last }: { section: MatchSection; last: string | null }) {
  const api = useGamesApi();
  const [game, setGame] = useState(
    () =>
      MATCH_GAMES[section].find((g) => g.id === last)?.id ??
      (section === 'games' ? 'chess' : 'brain-quickcalc'),
  );
  const [rows, setRows] = useState<ArenaTopRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState(false);
  const load = useCallback(() => {
    let live = true;
    setRows(null);
    setFailed(false);
    void api.match
      .top(game)
      .then((r) => live && setRows(r.rows))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [api, game]);
  useEffect(load, [load]);
  const g = anyGameById(game);
  return (
    <Card icon="trophy" title="Top players">
      <Button
        title={`${g?.emoji} ${g?.title}`}
        icon="swap-horizontal"
        kind="quiet"
        accessibilityLabel={`Top players of ${g?.title}. Change the game`}
        onPress={() => setPicking(true)}
      />
      {failed ? <Text tone="muted">The top players didn’t load.</Text> : null}
      {rows && !rows.length ? (
        <Text tone="muted">Nobody has a rated match in this game yet. Be the first!</Text>
      ) : null}
      {(rows ?? []).slice(0, 10).map((r) => (
        <Row
          key={r.rank}
          on={r.me}
          left={
            <View style={styles.head}>
              <Text variant="bodyStrong" style={{ width: 26, textAlign: 'center' }}>
                {['🥇', '🥈', '🥉'][r.rank - 1] ?? r.rank}
              </Text>
              <PlayerFace avatar={r.avatar} name={r.name} size={32} />
            </View>
          }
          title={r.me ? `${r.name} (you)` : r.name}
          sub={recordLine(r.record)}
          right={<Text variant="bodyStrong">{r.record.rating}</Text>}
        />
      ))}
      {picking ? (
        <GamePicker
          section={section}
          title="Top players of which game?"
          any={false}
          onClose={() => setPicking(false)}
          onPick={(x) => {
            setPicking(false);
            if (x) setGame(x);
          }}
        />
      ) : null}
    </Card>
  );
}

const INVITES: [GamePrefs['invites'], string][] = [
  ['everyone', 'Everyone'],
  ['connections', 'Only my connections'],
  ['nobody', 'Nobody'],
];
/** Available to play, who may invite you, and what others see. */
function PlayPrefs({ me, onSaved }: { me: PlayerCard; onSaved: () => void }) {
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const [prefs, setPrefs] = useState<GamePrefs | null>(null);
  const [error, setError] = useState<string | null>(null);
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
  const save = async (p: Partial<GamePrefs>) => {
    if (!prefs) return;
    const before = prefs;
    setPrefs({ ...prefs, ...p });
    setError(null);
    try {
      setPrefs(await api.setPrefs({ ...prefs, ...p }));
      onSaved();
    } catch (e) {
      setPrefs(before);
      setError((e as Error).message);
    }
  };
  const row = (
    key: 'available' | 'hidden' | 'showPhoto' | 'matchNudges' | 'watchable',
    title: string,
    sub: string,
  ) => (
    <View style={styles.head}>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="meta" tone="muted">
          {sub}
        </Text>
      </View>
      <Switch
        value={!!prefs?.[key]}
        disabled={!prefs}
        onValueChange={(on) => void save({ [key]: on })}
        trackColor={{ true: c.accent }}
        accessibilityLabel={title}
        testID={`pref-${key}`}
      />
    </View>
  );
  return (
    <Card icon="options" title="Playing with others">
      <Row
        left={<PlayerFace avatar={me.avatar} name={me.name} size={44} />}
        title={me.name}
        sub="Your name in games"
      />
      <Text variant="meta" tone="muted">
        This is all a player you don’t know sees, with your results in games.
      </Text>
      {row(
        'available',
        'Available to play',
        'Players can challenge you, and we tell you when somebody waits for an opponent.',
      )}
      {row(
        'hidden',
        'Appear offline in games',
        'You are not on the list of online players and nobody can challenge you. You can still look for an opponent.',
      )}
      {row('showPhoto', 'Show my photo', 'Players you don’t know see your photo, not your avatar.')}
      {row(
        'watchable',
        'Others may watch my matches',
        'Only matches with players from anywhere, and only when everybody in them allows it.',
      )}
      {row('matchNudges', 'Tell me when players are waiting', 'At most once a day.')}
      <Text variant="bodyStrong">Who may challenge or invite me</Text>
      <View style={styles.wrap}>
        {INVITES.map(([id, label]) => (
          <Choice
            key={id}
            on={(prefs?.invites ?? 'everyone') === id}
            disabled={!prefs}
            title={label}
            onPress={() => void save({ invites: id })}
          />
        ))}
      </View>
      {error ? <Text tone="danger">{error}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  small: { borderRadius: 999, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  choice: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    minHeight: 38,
    justifyContent: 'center',
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  code: {
    flex: 1,
    minWidth: 0,
    height: 48,
    borderWidth: 1,
    borderRadius: radius.md,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 4,
  },
});
