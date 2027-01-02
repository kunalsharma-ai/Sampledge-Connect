import { Ionicons } from '@expo/vector-icons';
import {
  anyGameById,
  battleGame,
  BATTLE_SIZES,
  hubGameTitle,
  roomGame,
  sectionOfGame,
  teamGame,
  type ArenaRoom,
  type HubGame,
  type OnlinePlayer,
  type QuickBattleRequest,
  type RoomActionRequest,
  type RoomView,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGamesApi } from '../../../lib/gamesHub';
import {
  MATCH_GAMES,
  openMatchRoom,
  useMatchFinder,
  type MatchSection,
} from '../../../lib/matchFinder';
import { alpha, radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { Button } from '../../Button';
import { Text } from '../../Text';
import { GamePicker, STAGE, StageButton, useMoves } from './MatchLayer';
import { PartyPanel } from './Party';
import { PlayerFace } from './PlayerFace';
import { WatchList } from './Watch';

/**
 * Battle Rooms on the phone (docs/multiplayer.md → Battle Rooms), the same as on the web: Quick
 * battle, open rooms with their free places, the lobby, the roulette and the way back into a game.
 */
type Size = NonNullable<QuickBattleRequest['size']>;
const KINDS: { size: Size; teams: boolean; label: string }[] = [
  { size: 3, teams: false, label: '3 players' },
  { size: 4, teams: false, label: '4 players' },
  { size: 4, teams: true, label: '2 vs 2' },
  { size: 6, teams: false, label: '6 players' },
  { size: 6, teams: true, label: '3 vs 3' },
  { size: 8, teams: false, label: '8 players' },
];
/** The games of a section this many can play. */
export const battleGames = (section: MatchSection, size: number, teams: boolean): HubGame[] =>
  MATCH_GAMES[section].filter(
    (g) => (teams ? teamGame(g) : battleGame(g)) && g.players.max >= size,
  );
export const roomModeLabel = (r: { mode: string; max: number }) =>
  r.mode === 'teams' ? `${r.max / 2} vs ${r.max / 2}` : `${r.max} players`;

/** Seconds until `at` on the server's clock (`off`: how far this phone is behind it). */
function useLeft(at: number | null | undefined, now: () => number): number | null {
  const [, tick] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (!at) return;
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [at]);
  return at ? Math.max(0, Math.ceil((at - now()) / 1000)) : null;
}
/** The server's clock as a function that stays the same. */
export function useNow(serverNow: number | undefined): () => number {
  const off = useRef(0);
  useEffect(() => {
    if (serverNow) off.current = serverNow - Date.now();
  }, [serverNow]);
  return useRef(() => Date.now() + off.current).current;
}

/** A room others can join: who is in it and how many places are free. */
export function OpenRoomRow({
  room: r,
  now,
  busy,
  onJoin,
}: {
  room: ArenaRoom;
  now: () => number;
  busy: boolean;
  onJoin: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const left = useLeft(r.status === 'lobby' ? r.startAt : null, now);
  const free = r.max - r.players;
  return (
    <View
      style={[styles.room, { borderColor: c.border, backgroundColor: c.background }]}
      testID="open-room"
    >
      <Text style={{ fontSize: 28, lineHeight: 36 }}>{anyGameById(r.game)?.emoji}</Text>
      <View style={{ flex: 1, gap: 6 }}>
        <View>
          <Text variant="bodyStrong" numberOfLines={1}>
            {hubGameTitle(r.game)}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {roomModeLabel(r)} · by {r.host.name}
          </Text>
        </View>
        <View
          style={styles.faces}
          accessible
          accessibilityLabel={`${r.players} of ${r.max} players`}
        >
          {r.faces.map((x, i) => (
            <PlayerFace key={i} avatar={x.avatar} name={x.name} size={28} />
          ))}
          {Array.from({ length: Math.max(0, Math.min(free, 8 - r.faces.length)) }, (_, i) => (
            <View key={`free-${i}`} style={[styles.freeSmall, { borderColor: c.textSubtle }]} />
          ))}
        </View>
      </View>
      {r.status === 'lobby' && free > 0 ? (
        <Pressable
          onPress={onJoin}
          disabled={busy}
          accessibilityRole="button"
          hitSlop={6}
          style={[styles.join, { backgroundColor: c.accent, opacity: busy ? 0.5 : 1 }]}
          testID="open-room-join"
        >
          <Text variant="label" style={{ color: c.onAccent }}>
            Join{left !== null ? ` · ${left}s` : ''}
          </Text>
        </Pressable>
      ) : (
        <Text variant="label" style={{ color: r.status === 'active' ? c.success : c.textMuted }}>
          {r.status === 'active' ? 'Playing' : 'Full'}
        </Text>
      )}
    </View>
  );
}

/** A sheet from below with a title. */
export function Sheet({
  title,
  onClose,
  children,
  testID,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  testID: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.back}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: c.surface }]} testID={testID}>
          <View style={styles.sheetHead}>
            <Text variant="title" style={{ flex: 1 }}>
              {title}
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={10}
            >
              <Ionicons name="close" size={26} color={c.text} />
            </Pressable>
          </View>
          <ScrollView
            contentContainerStyle={{
              padding: space.lg,
              gap: space.md,
              paddingBottom: insets.bottom + space.lg,
            }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** How many, which game, go: the server finds a free place or opens a room that fills up. */
function BattleSetup({
  section,
  rooms,
  now,
  onClose,
}: {
  section: MatchSection;
  rooms: ArenaRoom[];
  now: () => number;
  onClose: () => void;
}) {
  const f = useMatchFinder();
  const { theme } = useTheme();
  const c = theme.colors;
  const [kind, setKind] = useState(KINDS[1]!);
  const [game, setGame] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const games = battleGames(section, kind.size, kind.teams);
  const g = game ? games.find((x) => x.id === game) : undefined;
  const waiting = rooms.filter(
    (r) => r.status === 'lobby' && r.mode !== 'two' && r.players < r.max,
  );
  const go = async (what: () => Promise<boolean> | undefined) => {
    setBusy(true);
    const ok = await what();
    setBusy(false);
    if (ok) onClose();
  };
  if (picking)
    return (
      <GamePicker
        section={section}
        title={`Which game for ${kind.label}?`}
        games={games}
        onClose={() => setPicking(false)}
        onPick={(id) => {
          setGame(id);
          setPicking(false);
        }}
      />
    );
  return (
    <Sheet title="Battle room" onClose={onClose} testID="battle-setup">
      <View style={styles.wrap}>
        {KINDS.filter((x) => battleGames(section, x.size, x.teams).length).map((x) => {
          const on = x === kind;
          return (
            <Pressable
              key={x.label}
              onPress={() => setKind(x)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[
                styles.kind,
                {
                  borderColor: on ? c.accent : c.border,
                  backgroundColor: on ? alpha(c.accent, 0.14) : c.background,
                },
              ]}
              testID={`battle-${x.size}${x.teams ? '-teams' : ''}`}
            >
              <Text variant="heading">{x.label}</Text>
              <Text variant="meta" tone="muted">
                {x.teams ? 'Two teams' : 'Everybody for themselves'}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        onPress={() => setPicking(true)}
        accessibilityRole="button"
        style={[styles.room, { borderColor: c.border, backgroundColor: c.background }]}
        testID="battle-game"
      >
        <Text style={{ fontSize: 28, lineHeight: 36 }}>{g?.emoji ?? '🎲'}</Text>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{g?.title ?? 'Any game'}</Text>
          <Text variant="meta" tone="muted">
            Tap to choose a game
          </Text>
        </View>
        <Ionicons name="chevron-down" size={18} color={c.textMuted} />
      </Pressable>
      <Button
        title="Quick battle"
        icon="flash"
        busy={busy}
        onPress={() =>
          void go(() =>
            f?.battle({ game: g?.id ?? null, size: kind.size, teams: kind.teams, section }),
          )
        }
      />
      <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
        Free places fill up with real players by themselves, and the match starts on its own.
      </Text>
      {f?.error ? <Text tone="danger">{f.error}</Text> : null}
      {waiting.length ? <Text variant="bodyStrong">Or join a room that is waiting</Text> : null}
      {waiting.slice(0, 4).map((r) => (
        <OpenRoomRow
          key={r.roomId}
          room={r}
          now={now}
          busy={busy}
          onJoin={() => void go(() => f?.join({ roomId: r.roomId }))}
        />
      ))}
    </Sheet>
  );
}

/** Spin: somebody who is free right now, and a game. One more press asks them. */
function Roulette({ section, onClose }: { section: MatchSection; onClose: () => void }) {
  const api = useGamesApi();
  const f = useMatchFinder();
  const moves = useMoves();
  const [free, setFree] = useState<OnlinePlayer[] | null>(null);
  const [show, setShow] = useState<{ p: OnlinePlayer; g: HubGame } | null>(null);
  const [turning, setTurning] = useState(false);
  const games = MATCH_GAMES[section];
  useEffect(() => {
    let live = true;
    const load = () =>
      void api.match
        .players(section)
        .then((l) => live && setFree(l.players.filter((p) => p.open)))
        .catch(() => live && setFree((x) => x ?? []));
    load();
    const id = setInterval(load, 8_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [api, section]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const spin = () => {
    const people = free ?? [];
    if (!people.length) return;
    setTurning(true);
    let last = show?.p.key;
    // Faces run past, slower and slower, and the last one stays.
    const step = (i: number) => {
      const others = people.filter((p) => p.key !== last);
      const from = others.length ? others : people;
      const p = from[Math.floor(Math.random() * from.length)]!;
      last = p.key;
      setShow({ p, g: games[Math.floor(Math.random() * games.length)]! });
      if (i >= 16) return setTurning(false);
      timer.current = setTimeout(() => step(i + 1), 60 + i * i * 1.4);
    };
    step(moves ? 0 : 16);
  };
  return (
    <Sheet title="Challenge roulette" onClose={onClose} testID="roulette">
      <LinearGradient
        colors={STAGE}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.wheel}
      >
        {free?.length || show ? (
          <>
            <View style={styles.reels}>
              <View style={styles.reel}>
                {show ? (
                  <PlayerFace avatar={show.p.avatar} name={show.p.name} size={76} />
                ) : (
                  <Text style={styles.big}>❔</Text>
                )}
              </View>
              <View style={styles.reel}>
                <Text style={styles.big}>{show?.g.emoji ?? '🎲'}</Text>
              </View>
            </View>
            <View style={{ minHeight: 52, justifyContent: 'center' }}>
              <Text
                variant={show && !turning ? 'heading' : 'body'}
                style={[styles.white, styles.center]}
                accessibilityLiveRegion="polite"
              >
                {turning
                  ? 'Who will it be?'
                  : show
                    ? `${show.p.name}\n${show.g.title}`
                    : `${free!.length} player${free!.length === 1 ? ' is' : 's are'} free. Spin for a player and a game!`}
              </Text>
            </View>
            {show && !turning ? (
              <StageButton
                solid
                title="Challenge"
                icon="flash"
                onPress={() => {
                  onClose();
                  void f?.ask(show.p, show.g.id);
                }}
                testID="roulette-ask"
              />
            ) : null}
            <StageButton
              solid={!show}
              title={show ? 'Spin again' : 'Spin'}
              icon="sync"
              disabled={turning || !free?.length}
              onPress={spin}
              testID="roulette-spin"
            />
          </>
        ) : (
          <>
            <Text style={styles.big}>🎯</Text>
            <Text style={[styles.white, styles.center]}>
              {free
                ? 'Nobody is free at this moment. We can wait for the next player and pick the game by chance.'
                : 'Looking who is free…'}
            </Text>
            {free ? (
              <StageButton
                solid
                title="Wait for the next player"
                icon="search"
                onPress={() => {
                  onClose();
                  void f?.find({ game: null, section, roulette: true });
                }}
              />
            ) : null}
          </>
        )}
      </LinearGradient>
    </Sheet>
  );
}

/** Roulette, private room and Battle Rooms, under the big button. */
export function PlayTiles({
  section,
  rooms,
  serverNow,
  arenaLink,
}: {
  section: MatchSection;
  rooms: ArenaRoom[];
  serverNow?: number;
  arenaLink: boolean;
}) {
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const now = useNow(serverNow);
  const [box, setBox] = useState<'roulette' | 'room' | 'battle' | 'party' | 'watch' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const close = () => setBox(null);
  const together = useMatchFinder()?.party?.party?.members.length ?? 0;
  const waiting = rooms.filter((r) => r.status === 'lobby').length;
  const tile = (id: string, emoji: string, title: string, sub: string, go: () => void) => (
    <Pressable
      key={id}
      onPress={go}
      accessibilityRole="button"
      testID={`tile-${id}`}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: c.surfaceRaised, borderColor: pressed ? c.accent : c.border },
      ]}
    >
      <Text style={{ fontSize: 26, lineHeight: 34 }}>{emoji}</Text>
      <Text variant="bodyStrong">{title}</Text>
      <Text variant="meta" tone="muted">
        {sub}
      </Text>
    </Pressable>
  );
  const openPrivate = async (game: string) => {
    close();
    setError(null);
    try {
      openMatchRoom((await api.match.open({ game, mode: 'two', open: false })).roomId);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <>
      <View style={styles.wrap} testID="play-tiles">
        {tile('battle', '👥', 'Battle room', '3 to 8 players or two teams', () => setBox('battle'))}
        {tile('roulette', '🎯', 'Roulette', 'Spin for a player and a game', () =>
          setBox('roulette'),
        )}
        {tile('room', '🔑', 'Private room', 'Share a code with anyone', () => setBox('room'))}
        {tile(
          'party',
          '🎉',
          'Gaming Party',
          together ? `${together} together` : 'One group, many games',
          () => setBox('party'),
        )}
        {tile('watch', '👀', 'Watch live', 'See others play and cheer', () => setBox('watch'))}
        {arenaLink
          ? tile(
              'rooms',
              '🚪',
              'Open rooms',
              waiting ? `${waiting} waiting for players` : 'Join or make one',
              () => router.push({ pathname: '/games/arena', params: { section } }),
            )
          : null}
      </View>
      {error ? <Text tone="danger">{error}</Text> : null}
      {box === 'battle' ? (
        <BattleSetup section={section} rooms={rooms} now={now} onClose={close} />
      ) : box === 'roulette' ? (
        <Roulette section={section} onClose={close} />
      ) : box === 'party' ? (
        <Sheet title="Gaming Party" onClose={close} testID="party-sheet">
          <PartyPanel section={section} onLeave={close} />
        </Sheet>
      ) : box === 'watch' ? (
        <Sheet title="Watch live" onClose={close} testID="watch-sheet">
          <WatchList section={section} onOpen={close} />
        </Sheet>
      ) : box === 'room' ? (
        <GamePicker
          section={section}
          title="Private room: which game?"
          any={false}
          onClose={close}
          onPick={(g) => g && void openPrivate(g)}
        />
      ) : null}
    </>
  );
}

/** You are still in a game, here or on another device. */
export function ResumeBar({ section }: { section: MatchSection }) {
  const f = useMatchFinder();
  const { theme } = useTheme();
  const c = theme.colors;
  const reload = f?.reload;
  useEffect(() => {
    void reload?.();
  }, [reload]);
  const r = f?.state?.resume;
  if (!r || f?.looking || sectionOfGame(r.game) !== section) return null;
  return (
    <View
      style={[styles.room, { borderColor: c.accent, borderWidth: 2, backgroundColor: c.surface }]}
      testID="match-resume"
    >
      <Text style={{ fontSize: 28, lineHeight: 36 }}>{anyGameById(r.game)?.emoji}</Text>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">
          {r.status === 'active' ? 'Your match is still running' : 'Your room is still waiting'}
        </Text>
        <Text variant="meta" tone="muted">
          {hubGameTitle(r.game)}
        </Text>
      </View>
      <Button title="Go back" onPress={() => openMatchRoom(r.roomId)} />
    </View>
  );
}

const TEAM = ['#63AB89', '#F97316'];

/** Who is here, who is ready and when it begins. */
export function BattleLobby({
  room,
  me,
  busy,
  act,
  now,
  onExit,
}: {
  room: RoomView;
  me: string;
  busy: boolean;
  act: (b: RoomActionRequest, quiet?: boolean) => Promise<RoomView | null>;
  now: () => number;
  onExit: () => void;
}) {
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const [error, setError] = useState<string | null>(null);
  const b = room.battle!;
  const joined = room.members.filter((m) => m.status === 'joined');
  const mine = joined.find((m) => m.userId === me);
  const host = room.hostId === me;
  const teams = room.mode === 'teams';
  const ready = b.ready.includes(me);
  const left = useLeft(b.startAt, now);
  const free = Math.max(0, room.max - joined.length);
  // Others act at the same time: what you press counts for the room as it is then.
  const press = (x: RoomActionRequest, quiet?: boolean) => act({ ...x, version: undefined }, quiet);
  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    if (!b.startAt) return;
    const id = setTimeout(
      () => void pressRef.current({ action: 'tick' }, true),
      Math.max(0, b.startAt - now()) + 150,
    );
    return () => clearTimeout(id);
  }, [b.startAt, now]);

  if (!mine)
    return (
      <View style={[styles.out, { backgroundColor: c.surfaceRaised }]} testID="battle-out">
        <Text variant="title" style={styles.center}>
          You are not in this room any more
        </Text>
        <Text tone="muted" style={styles.center}>
          A place is given back when somebody is away for a while.
        </Text>
        {error ? <Text tone="danger">{error}</Text> : null}
        {room.match?.listed && free ? (
          <Button
            title="Join again"
            onPress={() =>
              void api.match
                .join({ roomId: room.roomId })
                .then((r) =>
                  router.replace({ pathname: '/games/room/[id]', params: { id: r.roomId } }),
                )
                .catch((e) => setError((e as Error).message))
            }
          />
        ) : null}
        <Button title="Back" kind="quiet" onPress={onExit} />
      </View>
    );

  const sizes = room.teamNames.map((_, t) => joined.filter((m) => (m.team ?? 0) === t).length);
  const enough = joined.length >= Math.max(2, room.min);
  const even = !teams || new Set(sizes).size <= 1;
  const status =
    left !== null
      ? free
        ? `Starts in ${left} seconds with those who are here`
        : 'Everybody is here!'
      : !enough
        ? free === 1
          ? 'One more player is needed'
          : 'Waiting for more players'
        : !even
          ? 'Both teams need the same number of players'
          : 'It starts as soon as everybody is ready';
  const seat = (m: (typeof joined)[number]) => {
    const p = room.match?.players[m.userId];
    const on = m.kind === 'computer' || b.ready.includes(m.userId);
    const name = m.userId === me ? 'You' : (m.name ?? p?.name ?? 'Player');
    return (
      <View
        key={m.userId}
        style={[
          styles.seat,
          {
            backgroundColor: c.surfaceRaised,
            borderColor: on ? c.success : c.border,
            opacity: m.away ? 0.6 : 1,
          },
        ]}
        testID="battle-seat"
      >
        <PlayerFace
          avatar={
            p?.avatar ?? { emoji: '🙂', from: '#189060', to: '#C4693D', spec: null, photo: null }
          }
          name={name}
          size={54}
        />
        <Text variant="label" numberOfLines={1}>
          {m.userId === room.hostId ? '👑 ' : ''}
          {name}
        </Text>
        <Text variant="meta" style={{ color: on ? c.success : c.textMuted }}>
          {m.away ? 'Reconnecting…' : on ? '✓ Ready' : 'Not ready yet'}
        </Text>
        {host && m.userId !== me ? (
          <Pressable
            onPress={() => void press({ action: 'remove', userId: m.userId })}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${name}`}
            hitSlop={8}
            style={styles.kick}
          >
            <Ionicons name="person-remove-outline" size={17} color={c.textMuted} />
          </Pressable>
        ) : null}
      </View>
    );
  };
  const empty = (key: string, team?: number) =>
    team !== undefined && (mine.team ?? 0) !== team ? (
      <Pressable
        key={key}
        onPress={() => void press({ action: 'team', userId: me, team })}
        disabled={busy}
        accessibilityRole="button"
        style={[styles.seat, styles.dashed, { borderColor: c.accent }]}
        testID="battle-switch"
      >
        <Ionicons name={team ? 'arrow-forward' : 'arrow-back'} size={22} color={c.accent} />
        <Text variant="label" tone="accent">
          Play here
        </Text>
      </Pressable>
    ) : (
      <View key={key} style={[styles.seat, styles.dashed, { borderColor: c.border }]}>
        <Text variant="meta" tone="muted">
          Free place
        </Text>
      </View>
    );
  return (
    <View style={{ gap: space.md }} testID="battle-lobby">
      <LinearGradient
        colors={STAGE}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.head}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="title" style={styles.white}>
            {roomModeLabel(room)}
          </Text>
          <Text style={styles.white} accessibilityLiveRegion="polite">
            {status}
          </Text>
          <Text variant="label" style={styles.white} testID="battle-count">
            {joined.length} of {room.max} here
            {b.fill && free ? ' · free places fill up by themselves' : ''}
          </Text>
        </View>
        <View style={styles.clock}>
          {left !== null ? (
            <Text style={styles.clockText}>{left}</Text>
          ) : (
            <Ionicons name="hourglass-outline" size={28} color="#fff" />
          )}
        </View>
      </LinearGradient>
      <Button
        title={ready ? 'You are ready · undo' : 'I’m ready'}
        icon="checkmark"
        kind={ready ? 'quiet' : 'primary'}
        busy={busy}
        onPress={() => void press({ action: ready ? 'unready' : 'ready' })}
      />
      {host && enough && even ? (
        <Button
          title="Start now"
          icon="play"
          kind={ready ? 'primary' : 'quiet'}
          busy={busy}
          onPress={() => void press({ action: 'start' })}
        />
      ) : null}
      {teams ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {room.teamNames.slice(0, 2).map((t, i) => (
            <View
              key={t}
              style={[styles.team, { borderColor: TEAM[i], backgroundColor: alpha(TEAM[i]!, 0.1) }]}
            >
              <Text variant="heading" style={styles.center}>
                {t}
              </Text>
              {joined.filter((m) => (m.team ?? 0) === i).map(seat)}
              {Array.from({ length: Math.max(0, room.max / 2 - sizes[i]!) }, (_, x) =>
                empty(`free-${i}-${x}`, i),
              )}
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.wrap}>
          {joined.map(seat)}
          {Array.from({ length: free }, (_, x) => empty(`free-${x}`))}
        </View>
      )}
      {host &&
      !b.fill &&
      free &&
      room.match?.source === 'code' &&
      roomGame(anyGameById(room.game)!, true) &&
      BATTLE_SIZES.some((x) => x === room.max) ? (
        <View style={{ gap: 8 }}>
          <Text variant="meta" tone="muted">
            {free} place{free === 1 ? '' : 's'} still free. Real players who look for a battle can
            take {free === 1 ? 'it' : 'them'}.
          </Text>
          <Button
            title="Let others in"
            icon="people"
            kind="quiet"
            onPress={() =>
              void api.match.fill(room.roomId).catch((e) => setError((e as Error).message))
            }
          />
          {error ? <Text tone="danger">{error}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  white: { color: '#fff' },
  center: { textAlign: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  room: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  faces: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  freeSmall: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderStyle: 'dashed' },
  join: { borderRadius: 999, paddingHorizontal: 14, minHeight: 38, justifyContent: 'center' },
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { borderTopLeftRadius: 26, borderTopRightRadius: 26, maxHeight: '88%' },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
  },
  kind: {
    flexGrow: 1,
    flexBasis: '45%',
    borderWidth: 2,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  wheel: { borderRadius: 24, padding: space.lg, gap: 12, alignItems: 'center' },
  reels: { flexDirection: 'row', gap: 12 },
  reel: {
    width: 112,
    height: 112,
    borderRadius: 24,
    borderWidth: 4,
    borderColor: '#FACC15',
    backgroundColor: 'rgba(0,0,0,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  big: { fontSize: 56, lineHeight: 70 },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  out: { borderRadius: radius.lg, padding: space.lg, gap: space.md, alignItems: 'center' },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 24,
    padding: space.lg,
  },
  clock: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clockText: { color: '#fff', fontSize: 30, lineHeight: 38, fontWeight: '900' },
  team: { flex: 1, borderWidth: 2, borderRadius: 22, padding: 8, gap: 8 },
  seat: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 122,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderWidth: 2,
    borderRadius: radius.lg,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  dashed: { borderStyle: 'dashed' },
  kick: { position: 'absolute', right: 8, top: 8 },
});
