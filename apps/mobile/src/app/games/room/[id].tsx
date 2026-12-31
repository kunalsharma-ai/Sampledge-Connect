import { PointsNote } from '../../../components/rewards/Policy';
import { Ionicons } from '@expo/vector-icons';
import {
  MatchAfter,
  MatchChat,
  MatchCountdown,
  MatchPlayers,
  RoomCode,
  isRaceRoom,
  useMatchHere,
  useMatchStart,
  RatedTag,
  MatchConnect,
  connectFailed,
  connecting,
} from '../../../components/games/match/MatchRoom';
import { WatchedBy } from '../../../components/games/match/Watch';
import { BattleLobby } from '../../../components/games/match/Battle';
import { PlayerFace } from '../../../components/games/match/PlayerFace';
import { confirmThen } from '../../../lib/confirm';
import {
  anyGameById,
  guestGameOk,
  roomComputersOk,
  GAME_KINDS,
  HUB_GAME_BY_ID,
  isLiveGame,
  roomScene,
  type GameKind,
  type ChessState,
  type LudoState,
  type RoomActionRequest,
  type RoomView,
  type Stroke,
  type LiveRoomState,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Polyline, Rect } from 'react-native-svg';
import { PersonAvatar } from '../../../components/Avatar';
import { LogoLoader } from '../../../components/AnimatedLogo';
import { Button } from '../../../components/Button';
import { Board } from '../../../components/games/GameCard';
import { TurningCoin } from '../../../components/coin/SampCoin';
import {
  FullViewBars,
  FullViewButton,
  fullBoard,
  fullContent,
} from '../../../components/games/FullView';
import { useFullView } from '../../../lib/fullView';
import { Prize } from '../../../components/games/Prize';
import { BrainBattlePanel } from '../../../components/brain/BattlePanel';
import { ArenaRunPanel } from '../../../components/games/ArenaRun';
import { ChessTable, LiveBoard } from '../../../components/games/CanvasBoard';
import { LudoTable } from '../../../components/games/LudoTable';
import { ShareResult } from '../../../components/games/ShareResult';
import { ClassicTable } from '../../../components/games/ClassicTable';
import { SceneView } from '../../../components/games/SceneView';
import { GuestChat, GuestLinkPanel } from '../../../components/games/GuestLink';
import { RoomChatButton } from '../../../components/games/RoomChat';
import { RoomCompetitionPanel } from '../../../components/games/MatchResult';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import {
  classicView,
  useGamesApi,
  useRoom,
  useRoomReward,
  useGamePeople,
} from '../../../lib/gamesHub';
import { useWorkspace } from '../../../state/AppProvider';
import { alpha, radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { withSection } from '../../../ui/section';

const isClassic = (k: string): k is GameKind => (GAME_KINDS as readonly string[]).includes(k);

/** Live games whose buttons leave the corner free, not the middle. */
const CORNER_CHAT = [
  'puckclash',
  'tagtitans',
  'monstermash',
  'tugtitans',
  'kingdomcards',
  'beatstage',
];

/** A multiplayer game room on the phone: waiting room, live game and result (docs/games-hub.md). */
function RoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useGamesApi();
  const { selfId, engine } = useWorkspace();
  const { height: screenH, width: screenW } = useWindowDimensions();
  const peopleName = useGamePeople();
  const { theme } = useTheme();
  const c = theme.colors;
  const { room, setRoom, error, reload } = useRoom(id);
  // Guests and computers carry their names in the room.
  const extra = (u: string) => room?.members.find((m) => m.userId === u)?.name;
  const nameOf = (u: string) => extra(u) ?? peopleName(u);
  const [full] = useFullView();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, unknown>>({});
  const offset = useRef(0);
  useEffect(() => {
    if (room?.serverNow) offset.current = room.serverNow - Date.now();
  }, [room?.serverNow]);
  const now = useCallback(() => Date.now() + offset.current, []);
  useEffect(() => setLocal({}), [room?.version]);

  useMatchHere(room, setRoom, selfId, (id) =>
    router.replace({ pathname: '/games/room/[id]', params: { id } }),
  );
  const starting = useMatchStart(room, now);
  const [scrollOn, setScrollOn] = useState(true);
  // Live games need the corner under the thumb: the chat button goes beside the table, or between
  // the buttons of the ring. With five buttons the place after the last one is free.
  const liveGame =
    room?.kind === 'live' && room.status === 'active' ? (room.board as LiveRoomState).game : null;
  const tableH = Math.round(
    liveGame && liveGame !== 'puckclash' && liveGame !== 'roboring'
      ? // On a short screen the board gives way, so that the buttons under it are in sight.
        Math.max(240, Math.min(screenH * 0.58, screenH - 380))
      : Math.min(screenH * 0.58, Math.max(300, (screenW - 130) / 0.655)),
  );
  const chatPlace = liveGame
    ? { width: 46, height: 46, right: CORNER_CHAT.includes(liveGame) ? 8 : (screenW - 46) / 2 }
    : null;
  // Both pressed Play again: on to the next match.
  const next = room?.match?.nextRoomId;
  // With more than two only those who pressed Play again go on.
  const goOn = (room?.seats.length ?? 0) <= 2 || !!room?.match?.again.includes(selfId);
  useEffect(() => {
    if (next && goOn) router.replace({ pathname: '/games/room/[id]', params: { id: next } });
  }, [next, goOn]);

  // The same function for as long as the room is open: a run that is being played must not
  // start over because the room was refreshed.
  const roomNow = useRef(room);
  roomNow.current = room;
  const act = useCallback(
    async (body: RoomActionRequest, quiet = false) => {
      const room = roomNow.current;
      if (!room) return null;
      setBusy(true);
      try {
        const r = await api.act(room.roomId, { version: room.version, ...body });
        setRoom((cur) => (!cur || r.version >= cur.version ? r : cur));
        return r;
      } catch (e) {
        if (!quiet) setMsg((e as Error).message);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [api, setRoom],
  );
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2000);
    return () => clearTimeout(t);
  }, [msg]);
  useEffect(() => {
    if (!room || room.status !== 'active' || !room.deadlineAt) return;
    const t = setTimeout(
      () => void act({ action: 'tick' }, true),
      Math.max(200, room.deadlineAt - now() + 300),
    );
    return () => clearTimeout(t);
  }, [room, act, now]);

  if (error && !room)
    return (
      <View style={{ padding: space.lg, gap: space.md, alignItems: 'flex-start' }}>
        <Text tone="danger">{error}</Text>
        <Button title="Try again" icon="refresh" onPress={() => void reload()} />
      </View>
    );
  if (!room)
    return (
      <View style={{ padding: space.lg, gap: space.md, alignItems: 'center' }}>
        <LogoLoader size={56} />
        <Text tone="muted">Opening the game…</Text>
      </View>
    );
  const g = anyGameById(room.game)!;
  // Players who may not know each other: their own chat, clock and result (docs/multiplayer.md).
  const match = room.match ?? null;
  const strangers = !!match && match.source !== 'invite';
  const exit = () => (router.canGoBack() ? router.back() : router.replace('/games'));
  const host = room.hostId === selfId;
  // A Battle Room goes on without its host.
  const cancels = host && room.status === 'lobby' && !room.battle;
  const withGuests = !!room.guestLink || room.members.some((m) => m.kind === 'guest');
  const mine = room.members.find((m) => m.userId === selfId);
  const first = (u: string) => (u === selfId ? 'You' : (extra(u) ?? nameOf(u).split(' ')[0]!));
  const myTurn = room.toMove.includes(selfId);
  const onMove = (move: unknown) => {
    const l = (move as { __local?: Record<string, unknown> } | null)?.__local;
    if (l) return setLocal(l);
    void act({ action: 'move', move });
  };

  let body: React.ReactNode;
  if (match && (connecting(room) || connectFailed(room))) {
    body = (
      <MatchConnect
        room={room}
        me={selfId}
        game={g}
        now={now}
        onExit={exit}
        onCancel={() => void act({ action: 'leave' }).then(exit)}
      />
    );
  } else if (room.status === 'lobby' && room.battle) {
    body = (
      <>
        <BattleLobby room={room} me={selfId} busy={busy} act={act} now={now} onExit={exit} />
        <RoomCode room={room} game={g} />
      </>
    );
  } else if (room.status === 'lobby') {
    const joined = room.members.filter((m) => m.status === 'joined');
    const open =
      room.max - room.members.filter((m) => m.status === 'joined' || m.status === 'invited').length;
    body = (
      <View style={[styles.card, { backgroundColor: c.surfaceRaised }]}>
        <RoomCode room={room} game={g} />
        <Text variant="title">Waiting room</Text>
        <Text variant="meta" tone="muted">
          {joined.length} of {room.max} joined · needs {room.min} ·{' '}
          {strangers
            ? match.listed
              ? 'open for everyone'
              : 'private room'
            : room.visibility === 'public'
              ? 'open to the workspace'
              : 'invite only'}
        </Text>
        {room.members
          .filter((m) => m.status !== 'removed')
          .map((m) => (
            <View key={m.userId} style={styles.member} testID="lobby-member">
              {match?.players[m.userId] ? (
                <PlayerFace
                  avatar={match.players[m.userId]!.avatar}
                  name={match.players[m.userId]!.name}
                  size={34}
                />
              ) : (
                <PersonAvatar userId={m.userId} name={nameOf(m.userId)} size={34} />
              )}
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">
                  {m.userId === selfId ? 'You' : nameOf(m.userId)}
                  {m.userId === room.hostId ? <Text tone="accent"> · Host</Text> : null}
                </Text>
                <Text
                  variant="meta"
                  style={{
                    color:
                      m.status === 'joined'
                        ? c.success
                        : m.status === 'declined'
                          ? c.danger
                          : c.textMuted,
                  }}
                >
                  {m.kind === 'computer'
                    ? 'Computer · ready'
                    : m.status === 'joined'
                      ? m.kind === 'guest'
                        ? 'Joined · guest'
                        : 'Joined'
                      : m.status === 'invited'
                        ? 'Invited'
                        : m.status === 'declined'
                          ? 'Declined'
                          : 'Left'}
                  {room.mode === 'teams' && m.team !== null ? ` · ${room.teamNames[m.team]}` : ''}
                </Text>
              </View>
              {host && m.userId !== selfId && m.status !== 'declined' ? (
                <Pressable
                  accessibilityLabel="Remove"
                  onPress={() => void act({ action: 'remove', userId: m.userId })}
                  hitSlop={8}
                >
                  <Ionicons name="person-remove-outline" size={20} color={c.textMuted} />
                </Pressable>
              ) : null}
            </View>
          ))}
        {mine?.status === 'invited' ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              title="Accept and join"
              icon="play"
              busy={busy}
              onPress={() => void act({ action: 'join' })}
            />
            <Button
              title="Decline"
              kind="quiet"
              onPress={() => void act({ action: 'decline' }).then((r) => r && router.back())}
            />
          </View>
        ) : !mine && room.visibility === 'public' ? (
          <Button title="Join this game" onPress={() => void act({ action: 'join' })} />
        ) : null}
        {strangers && room.mode === 'two' ? (
          <Text tone="muted">
            The game starts by itself as soon as somebody joins. Keep this page open.
          </Text>
        ) : host ? (
          <Button
            title={`Start ${g.title}`}
            icon="trophy"
            busy={busy}
            disabled={joined.length < room.min}
            onPress={() => void act({ action: 'start' })}
          />
        ) : mine?.status === 'joined' ? (
          <Text tone="muted">You’re in. The host starts the game.</Text>
        ) : null}
        {host && HUB_GAME_BY_ID[room.game] && !room.competition && room.mode !== 'teams' ? (
          <>
            {roomComputersOk(HUB_GAME_BY_ID[room.game]!) && open > 0 ? (
              <Button
                title="Add a computer"
                icon="hardware-chip-outline"
                kind="quiet"
                busy={busy}
                onPress={() => void act({ action: 'computer' })}
              />
            ) : null}
            {!strangers && guestGameOk(HUB_GAME_BY_ID[room.game]) ? (
              <GuestLinkPanel room={room} />
            ) : null}
          </>
        ) : null}
      </View>
    );
  } else if (room.status === 'active' || room.status === 'finished') {
    const live = room.status === 'active';
    const canPlay = live && !busy && room.mySeat !== null && !starting;
    let board: React.ReactNode = null;
    if (room.kind === 'chess')
      board = (
        <ChessTable
          state={{
            view: room.board as ChessState,
            names: [first(room.seats[0]!), first(room.seats[1]!)],
            seat: room.mySeat,
            myTurn: canPlay && myTurn,
            over: !live,
            running: live,
            ink: theme.colors.text,
          }}
          now={now}
          onMove={onMove}
        />
      );
    else if (isClassic(room.kind))
      board = (
        <ClassicTable
          kind={room.kind as GameKind}
          board={room.board}
          version={room.version}
          context={{
            seat: room.mySeat ?? -1,
            canPlay: canPlay && myTurn,
            names: room.seats.map(first),
            done: !live,
          }}
          onMove={onMove}
          flat={
            <Board
              g={classicView(room.kind, room.board, room.seats, room.toMove, !live, room.version)}
              seat={room.mySeat ?? 0}
              canPlay={canPlay && myTurn}
              onMove={onMove}
              nameOf={nameOf}
              self={selfId}
            />
          }
        />
      );
    else if (room.kind === 'live' && live && room.mySeat !== null) {
      board = (
        <LiveBoard
          key={room.roomId}
          game={(room.board as LiveRoomState).game}
          seat={room.mySeat}
          names={room.seats.map(first)}
          maxHeight={tableH}
          onInput={(m) => engine.playLive({ roomId: room.roomId, ...m })}
          listen={(fn) => engine.events.on('gameLive', (s) => s.roomId === room.roomId && fn(s))}
          onHold={(on) => setScrollOn(!on)}
        />
      );
    } else if (room.kind === 'ludo')
      board = (
        <LudoTable
          view={room.board as LudoState}
          names={room.seats.map(first)}
          seat={room.mySeat}
          myTurn={canPlay && myTurn}
          onMove={onMove}
        />
      );
    else {
      const sc = roomScene(room, { now: now(), names: room.seats.map(first), local, me: selfId });
      if (sc)
        board = (
          <SceneView
            game={room.kind}
            scene={sc}
            onAction={onMove}
            disabled={!canPlay}
            now={now}
            canvas={
              <Sketch
                room={room}
                canDraw={!!sc.canvas?.canDraw && live}
                round={sc.canvas?.round ?? 0}
              />
            }
          />
        );
    }
    const scores = (room.board as { scores?: number[] } | null)?.scores;
    body = (
      <View style={{ gap: space.md }}>
        {match ? (
          <>
            {/* A live board names everybody itself, and its buttons need the room. */}
            {live && room.seats.length > 2 && isLiveGame(room.game) ? null : (
              <MatchPlayers room={room} me={selfId} now={now} />
            )}
            {live ? <WatchedBy roomId={room.roomId} /> : null}
          </>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6 }}
          >
            {room.seats.map((u, i) => (
              <View
                key={u}
                style={[
                  styles.seat,
                  {
                    borderColor: room.toMove.includes(u) && live ? c.accent : c.border,
                    backgroundColor: c.surfaceRaised,
                  },
                ]}
              >
                <PersonAvatar userId={u} name={nameOf(u)} size={22} />
                <Text variant="label">{first(u)}</Text>
                {Array.isArray(scores) && scores[i] !== undefined ? (
                  <Text variant="label">{scores[i]}</Text>
                ) : null}
                {room.result?.winners.includes(u) ? <Text>👑</Text> : null}
              </View>
            ))}
          </ScrollView>
        )}
        <RatedTag room={room} />
        {room.competition ? (
          <RoomCompetitionPanel
            roomId={room.roomId}
            game={room.game}
            competition={room.competition}
            finished={room.status === 'finished'}
          />
        ) : null}
        {room.status === 'finished' && room.result ? (
          <View
            style={[styles.card, { backgroundColor: c.surfaceRaised, alignItems: 'center' }]}
            testID="game-result"
          >
            <Prize
              outcome={
                room.result.winners.includes(selfId) ? 'win' : room.result.draw ? 'draw' : 'loss'
              }
            />
            <Text variant="heading">
              {room.result.draw
                ? 'It’s a draw'
                : room.result.winners.includes(selfId)
                  ? room.mode === 'teams'
                    ? 'Your team won!'
                    : 'You won!'
                  : `${room.result.winners.map(first).join(' & ')} won`}
            </Text>
            <Text tone="muted">{room.result.reason}</Text>
            {room.seats.includes(selfId) ? <MatchCoins roomId={room.roomId} /> : null}
            {strangers ? (
              <MatchAfter room={room} me={selfId} setRoom={setRoom} onExit={exit} />
            ) : (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {room.seats.includes(selfId) ? (
                  <Button
                    title="Rematch"
                    icon="refresh"
                    onPress={() =>
                      void act({ action: 'rematch' }).then(
                        (r) =>
                          r &&
                          r.roomId !== room.roomId &&
                          router.replace({
                            pathname: '/games/room/[id]',
                            params: { id: r.roomId },
                          }),
                      )
                    }
                  />
                ) : null}
                {room.seats.includes(selfId) && mine?.status === 'joined' ? (
                  <ShareResult kind="result" refId={room.roomId} label="Share" />
                ) : null}
                <Button title="Back to games" kind="quiet" onPress={exit} />
              </View>
            )}
          </View>
        ) : null}
        {room.kind === 'brainbattle' && live ? (
          <BrainBattlePanel room={room} act={act} auto={strangers} />
        ) : null}
        <View>
          {(room.kind === 'arena' || room.kind === 'race') && live ? (
            <ArenaRunPanel
              room={room}
              act={act}
              auto={strangers ? !starting : undefined}
              onDragging={(on) => setScrollOn(!on)}
            />
          ) : null}
          {/* A live game that is over has only its scores left, and those are at the top. */}
          {room.kind === 'live' && !live ? null : (
            <View style={{ alignItems: 'center' }}>{board}</View>
          )}
          {/* A brain battle counts down on its own board. */}
          {strangers && room.kind !== 'brainbattle' ? <MatchCountdown left={starting} /> : null}
        </View>
      </View>
    );
  } else {
    body = (
      <View style={[styles.card, { backgroundColor: c.surfaceRaised, alignItems: 'center' }]}>
        <Text style={{ fontSize: 44 }}>{g.emoji}</Text>
        <Text variant="title">
          {room.status === 'cancelled' ? 'This game was cancelled' : 'This room has closed'}
        </Text>
      </View>
    );
  }

  return (
    <Screen edges={full ? ['top', 'bottom'] : ['bottom']}>
      <Stack.Screen options={{ title: g.title }} />
      <FullViewBars />
      <ScrollView
        contentContainerStyle={
          full
            ? { ...fullContent, paddingBottom: 80 }
            : { padding: space.lg, gap: space.lg, paddingBottom: 80 }
        }
        scrollEnabled={scrollOn || room.status !== 'active'}
        stickyHeaderIndices={full ? [0] : undefined}
        testID="game-room"
      >
        <LinearGradient
          colors={g.colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.head, full && styles.headFull]}
        >
          {full ? null : <Text style={{ fontSize: 28 }}>{g.emoji}</Text>}
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" style={{ color: '#fff' }}>
              {g.title}
            </Text>
            <Text variant="meta" style={{ color: '#fff', opacity: 0.9 }}>
              {strangers && connecting(room)
                ? 'Connecting players'
                : strangers && connectFailed(room)
                  ? 'Not started'
                  : strangers && room.status === 'active' && starting
                    ? 'Match starting'
                    : room.status === 'lobby'
                      ? 'Waiting room'
                      : room.status === 'active'
                        ? myTurn && !isRaceRoom(room)
                          ? 'Your turn'
                          : 'Playing'
                        : 'Game over'}
            </Text>
          </View>
          <FullViewButton />
          {room.status === 'lobby' || room.status === 'active' ? (
            <Pressable
              onPress={() => {
                const go = () =>
                  void act({
                    action: cancels ? 'cancel' : 'leave',
                    version: undefined,
                  }).then((r) => r && exit());
                if (strangers && room.status === 'active')
                  confirmThen(
                    'Leave this match?',
                    room.seats.length > 2
                      ? 'The others play on without you.'
                      : 'Once the game has begun, the other player wins if you leave.',
                    'Leave',
                    go,
                  );
                else go();
              }}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text variant="label" style={{ color: '#fff' }}>
                {cancels ? 'Cancel' : 'Leave'}
              </Text>
            </Pressable>
          ) : null}
        </LinearGradient>
        {msg ? (
          <View style={[styles.toast, { backgroundColor: c.danger }]}>
            <Text style={{ color: '#fff' }}>{msg}</Text>
          </View>
        ) : null}
        <View style={full && fullBoard}>{body}</View>
        {!full && (room.status === 'active' || (room.status === 'finished' && !strangers)) ? (
          <PointsNote style={{ alignSelf: 'center' }} />
        ) : null}
        {withGuests && !match ? <GuestChat room={room} onRoom={setRoom} /> : null}
      </ScrollView>
      {/* Guests can't see the members' chat: a room with guests has one chat for everyone. */}
      {match ? (
        room.status === 'lobby' || room.status === 'active' || room.status === 'finished' ? (
          <MatchChat room={room} me={selfId} setRoom={setRoom} onBlocked={exit} place={chatPlace} />
        ) : null
      ) : withGuests ? null : (
        <RoomChatButton room={room} place={chatPlace} />
      )}
    </Screen>
  );
}
export default withSection('games', RoomScreen);

/** What the finished match gave, or why it gave nothing. */
function MatchCoins({ roomId }: { roomId: string }) {
  const reward = useRoomReward(roomId, true);
  if (!reward) return null;
  if (!reward.points)
    return reward.why ? (
      <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
        {reward.why}
      </Text>
    ) : null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} testID="match-coins">
      <TurningCoin size={44} loop={false} />
      <Text variant="title">+{reward.points} SC</Text>
    </View>
  );
}

const PEN = ['#0F172A', '#EF4444', '#3B82F6', '#22C55E', '#F59E0B'];

/** Sketch and guess on the phone: draw with a finger; strokes go to the room through the server. */
function Sketch({ room, canDraw, round }: { room: RoomView; canDraw: boolean; round: number }) {
  const api = useGamesApi();
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [cur, setCur] = useState<Stroke | null>(null);
  const [color, setColor] = useState(PEN[0]!);
  const size = useRef(300);
  const pending = useRef<Stroke[]>([]);
  useEffect(() => {
    setStrokes([]);
    void api.strokes(room.roomId, round).then((r) => setStrokes(r.strokes));
    return engine.events.on('gameDraw', (e) => {
      if (e.roomId !== room.roomId || e.round !== round) return;
      if (e.clear) setStrokes([]);
      if (!canDraw) setStrokes((s) => [...s, ...e.strokes]);
    });
  }, [api, engine, room.roomId, round, canDraw]);
  useEffect(() => {
    if (!canDraw) return;
    const t = setInterval(() => {
      if (!pending.current.length) return;
      void api
        .draw(room.roomId, { round, strokes: pending.current.splice(0, 20) })
        .catch(() => undefined);
    }, 300);
    return () => clearInterval(t);
  }, [api, canDraw, room.roomId, round]);
  const pt = (x: number, y: number) => [
    Math.max(0, Math.min(1000, Math.round((x / size.current) * 1000))),
    Math.max(0, Math.min(1000, Math.round((y / size.current) * 1000))),
  ];
  const curRef = useRef<Stroke | null>(null);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        curRef.current = {
          c: colorRef.current,
          w: 8,
          p: pt(e.nativeEvent.locationX, e.nativeEvent.locationY),
        };
        setCur({ ...curRef.current });
      },
      onPanResponderMove: (e) => {
        const s = curRef.current;
        if (!s || s.p.length >= 398) return;
        s.p.push(...pt(e.nativeEvent.locationX, e.nativeEvent.locationY));
        setCur({ ...s, p: [...s.p] });
      },
      onPanResponderRelease: () => {
        const s = curRef.current;
        curRef.current = null;
        setCur(null);
        if (!s) return;
        if (s.p.length < 4) s.p.push(s.p[0]! + 1, s.p[1]!);
        setStrokes((x) => [...x, s]);
        pending.current.push(s);
      },
    }),
  ).current;
  const colorRef = useRef(color);
  colorRef.current = color;
  const k = size.current / 1000;
  const line = (s: Stroke, i: number) => (
    <Polyline
      key={i}
      points={s.p.map((v) => v * k).join(' ')}
      stroke={s.c}
      strokeWidth={s.w * k}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  );
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <View
        onLayout={(e) => (size.current = e.nativeEvent.layout.width)}
        style={[styles.canvas, { borderColor: theme.colors.border }]}
        {...(canDraw ? pan.panHandlers : {})}
        testID="sketch-canvas"
      >
        <Svg width="100%" height="100%">
          <Rect x={0} y={0} width="100%" height="100%" fill="#FFFFFF" />
          {strokes.map(line)}
          {cur ? line(cur, -1) : null}
        </Svg>
      </View>
      {canDraw ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          {PEN.map((p) => (
            <Pressable
              key={p}
              accessibilityLabel={`Pen ${p}`}
              onPress={() => setColor(p)}
              style={[
                styles.pen,
                {
                  backgroundColor: p,
                  borderColor: color === p ? theme.colors.accent : 'transparent',
                },
              ]}
            />
          ))}
          <Button
            title="Clear"
            kind="quiet"
            onPress={() => {
              setStrokes([]);
              pending.current = [];
              void api.draw(room.roomId, { round, strokes: [], clear: true });
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  headFull: { borderRadius: 14, paddingVertical: 7, paddingHorizontal: 12, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, padding: 14 },
  card: { borderRadius: radius.lg, padding: space.lg, gap: space.md },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  seat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  toast: { alignSelf: 'center', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  canvas: { width: 300, height: 300, borderRadius: 18, overflow: 'hidden', borderWidth: 1 },
  pen: { width: 26, height: 26, borderRadius: 13, borderWidth: 3 },
});
