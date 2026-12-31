import { PointsNote } from '../../rewards/Policy';
import { Ionicons } from '@expo/vector-icons';
import {
  BATTLE_SIZES,
  HERE_MS,
  MATCH_CHAT_MAX,
  MATCH_REACTIONS,
  anyGameById,
  isLiveGame,
  matchRating,
  matchTextProblem,
  matchableGame,
  sectionOfGame,
  type HubGame,
  type RoomView,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useReducer, useRef, useState } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGamesApi } from '../../../lib/gamesHub';
import { clockText, useMatchFinder } from '../../../lib/matchFinder';
import { alpha, radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { LogoLoader } from '../../AnimatedLogo';
import { Button } from '../../Button';
import { ReadyQuick } from '../../ReadyLines';
import { Text } from '../../Text';
import { STAGE, StageButton } from './MatchLayer';
import { SendRoom } from './SendRoom';
import { PlayerFace } from './PlayerFace';

type SetRoom = (f: (cur: RoomView | null) => RoomView | null) => void;

/** Rooms where everybody plays the same round alone. */
export const isRaceRoom = (r: RoomView) =>
  ['race', 'arena', 'brainbattle', 'live'].includes(r.kind);
const face = (room: RoomView, u: string) =>
  room.match!.players[u] ?? {
    name: 'Player',
    avatar: { emoji: '🙂', from: '#6366F1', to: '#A855F7', spec: null, photo: null },
  };
const nameIn = (room: RoomView, u: string) =>
  room.members.find((m) => m.userId === u)?.name ?? face(room, u).name;

/** While two screens are being brought together it is said this often. */
const CONNECT_BEAT_MS = 1_500;

/** The two are being brought into this room, or it did not work out. */
export const connecting = (room: RoomView) => room.status === 'lobby' && !!room.connect;
export const connectFailed = (room: RoomView) =>
  !!room.connect && (room.status === 'expired' || room.status === 'cancelled');

/** Tells the server this phone is in the match, so the other side sees who dropped out. */
export function useMatchHere(
  room: RoomView | null,
  setRoom: SetRoom,
  me: string,
  /** The place moved to another room: two lonely lobbies became one. */
  onMoved: (roomId: string) => void,
) {
  const moved = useRef(onMoved);
  moved.current = onMoved;
  const api = useGamesApi();
  const inIt = !!room?.members.some((m) => m.userId === me && m.status === 'joined');
  const on =
    !!room?.match && inIt && (room.status === 'active' || room.status === 'lobby' || !!room.result);
  const id = room?.roomId;
  const joining = room?.status === 'lobby' && !!room.connect;
  useEffect(() => {
    if (!on || !id) return;
    const beat = () => {
      if (AppState.currentState !== 'active') return;
      void api.match
        .here(id)
        .then((r) =>
          r.roomId === id
            ? setRoom((cur) => (!cur || r.version >= cur.version ? r : cur))
            : moved.current(r.roomId),
        )
        .catch(() => undefined);
    };
    beat();
    const t = setInterval(beat, joining ? CONNECT_BEAT_MS : HERE_MS);
    // Back in the app: catch up at once.
    const sub = AppState.addEventListener('change', beat);
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [on, id, joining, api, setRoom]);
}

/** Milliseconds until the match starts (0 once it has). */
export function useMatchStart(room: RoomView | null, now: () => number): number {
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const at =
    room?.match && room.status === 'active' && room.startedAt ? Date.parse(room.startedAt) : 0;
  const left = Math.max(0, at - now());
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(tick, Math.min(100, left));
    return () => clearTimeout(id);
  });
  return left;
}
export function MatchCountdown({ left }: { left: number }) {
  if (left <= 0) return null;
  const n = Math.ceil(left / 1000);
  return (
    <View style={styles.count} accessibilityLiveRegion="assertive" testID="match-countdown">
      <Text style={styles.countText}>{n > 3 ? 'Ready' : n}</Text>
    </View>
  );
}

/** The players, whose turn it is and how long they have. */
export function MatchPlayers({ room, me, now }: { room: RoomView; me: string; now: () => number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const m = room.match!;
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const live = room.status === 'active';
  useEffect(() => {
    if (!live) return;
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [live]);
  const scores = (room.board as { scores?: unknown } | null)?.scores;
  const runs = (room.board as { runs?: unknown[] } | null)?.runs;
  const racing = isRaceRoom(room);
  // You first, on both phones.
  const teamOf = (u: string) => room.members.find((x) => x.userId === u)?.team ?? 0;
  const teams = room.mode === 'teams';
  // With teams: yours, then the others.
  const order = [...room.seats].sort(
    (a, b) =>
      (teams ? Math.abs(teamOf(a) - teamOf(me)) - Math.abs(teamOf(b) - teamOf(me)) : 0) ||
      Number(b === me) - Number(a === me),
  );
  const left = m.turnAt && live ? Math.max(0, m.turnAt - now()) : null;
  return (
    <View style={styles.players} testID="match-players">
      {order.map((u) => {
        const i = room.seats.indexOf(u);
        const x = room.members.find((y) => y.userId === u);
        const p = face(room, u);
        const turn = live && !racing && room.toMove.includes(u);
        const name = u === me ? 'You' : nameIn(room, u);
        const score = Array.isArray(scores) ? (scores[i] as unknown) : undefined;
        const line =
          x?.status === 'left'
            ? 'Left the game'
            : live && x?.away && u !== me
              ? 'Reconnecting…'
              : turn
                ? `${u === me ? 'Your turn' : room.seats.length > 2 ? 'Plays' : 'Their turn'}${left !== null ? ` · ${clockText(left)}` : ''}`
                : live
                  ? racing
                    ? runs?.[i]
                      ? 'Finished'
                      : 'Playing'
                    : 'Waiting'
                  : '';
        return (
          <View
            key={u}
            style={[
              styles.player,
              {
                borderColor: turn ? c.accent : c.border,
                backgroundColor: turn ? alpha(c.accent, 0.12) : c.surfaceRaised,
                opacity: x?.status === 'left' ? 0.5 : 1,
              },
            ]}
          >
            <PlayerFace avatar={p.avatar} name={name} size={38} />
            <View style={{ flex: 1 }}>
              <Text variant="label" numberOfLines={1}>
                {teams ? (teamOf(u) ? '🟠 ' : '🔵 ') : ''}
                {room.result?.winners.includes(u) ? '👑 ' : ''}
                {name}
              </Text>
              {line ? (
                <Text
                  variant="meta"
                  tone={turn && left !== null && left < 10_000 ? 'danger' : 'muted'}
                  numberOfLines={1}
                >
                  {line}
                </Text>
              ) : null}
            </View>
            {typeof score === 'number' ? <Text variant="heading">{score}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

/** Rated or not, and why, on every match, as on the web. */
export function RatedTag({ room }: { room: RoomView }) {
  const c = useTheme().theme.colors;
  const r = matchRating(room);
  // A live board of many needs the whole phone.
  if (!r || (room.status === 'active' && room.seats.length > 2 && isLiveGame(room.game)))
    return null;
  return (
    <View style={styles.rated} testID="match-rated">
      <View style={[styles.ratedTag, { borderColor: r.rated ? c.accent : c.border }]}>
        <Text variant="meta" style={{ fontWeight: '700' }}>
          {r.rated ? '★ Rated' : 'Not rated'}
        </Text>
      </View>
      <Text variant="meta" tone="muted" style={{ flexShrink: 1 }}>
        {r.why}
      </Text>
    </View>
  );
}

/** From yes to the first move, as on the web: both on one card, and what to do when one never comes. */
export function MatchConnect({
  room,
  me,
  game,
  now,
  onCancel,
  onExit,
}: {
  room: RoomView;
  me: string;
  game: HubGame;
  now: () => number;
  onCancel: () => void;
  onExit: () => void;
}) {
  const f = useMatchFinder();
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const failed = connectFailed(room);
  useEffect(() => {
    if (failed) return;
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [failed]);
  const k = room.connect!;
  const other = room.members.find((m) => m.userId !== me)?.userId ?? '';
  const them = nameIn(room, other);
  const left = Math.max(0, Math.ceil((k.until - now()) / 1000));
  const side = (u: string, name: string, here: boolean) => (
    <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
      <PlayerFace avatar={face(room, u).avatar} name={name} size={76} />
      <Text variant="bodyStrong" style={{ color: '#fff' }} numberOfLines={1}>
        {name}
      </Text>
      <Text variant="meta" style={{ color: '#fff' }}>
        {here ? '✓ Connected' : 'Connecting…'}
      </Text>
    </View>
  );
  return (
    <LinearGradient
      colors={STAGE}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.connect}
      testID={failed ? 'match-failed' : 'match-connecting'}
    >
      <Text variant="title" style={{ color: '#fff' }}>
        {game.emoji} {game.title}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
        {side(me, 'You', k.me)}
        <Text variant="display" style={{ color: '#fff' }}>
          VS
        </Text>
        {side(other, them, k.them)}
      </View>
      {failed ? (
        <>
          <Text variant="title" style={{ color: '#fff', textAlign: 'center' }}>
            The match didn’t start
          </Text>
          <Text style={{ color: '#fff', textAlign: 'center' }}>
            {room.status === 'cancelled'
              ? 'It was cancelled before it began.'
              : k.them
                ? 'Your connection was away.'
                : `${them} didn’t connect in time.`}{' '}
            Nobody loses anything.
          </Text>
          {f && matchableGame(game) ? (
            <StageButton
              title="Try again"
              solid
              onPress={() => {
                onExit();
                void f.find({ game: room.game });
              }}
              testID="match-retry"
            />
          ) : null}
          <StageButton title="Back to games" onPress={onExit} />
        </>
      ) : (
        <>
          <LogoLoader size={44} color="#fff" />
          <Text variant="bodyStrong" style={{ color: '#fff', textAlign: 'center' }}>
            {k.me && !k.them ? `Waiting for ${them}… ${left}s` : 'Connecting players…'}
          </Text>
          <Text variant="meta" style={{ color: '#fff' }}>
            The match starts by itself
          </Text>
          <StageButton title="Cancel" onPress={onCancel} testID="match-connect-cancel" />
        </>
      )}
    </LinearGradient>
  );
}

/** The code, for people you want in this room. */
export function RoomCode({ room, game }: { room: RoomView; game: HubGame }) {
  const code = room.match?.code;
  const [copied, setCopied] = useState(false);
  if (!code || room.status !== 'lobby') return null;
  return (
    <View style={{ gap: 12, alignSelf: 'stretch' }}>
      <SendRoom room={room} />
      <LinearGradient
        colors={STAGE}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.codeCard}
        testID="room-code-card"
      >
        <Text variant="label" style={styles.white}>
          Room code
        </Text>
        <Text style={styles.code} selectable testID="room-code-text">
          {code}
        </Text>
        <Text variant="meta" style={[styles.white, { textAlign: 'center' }]}>
          {room.match?.listed
            ? 'Also on the list of open rooms: anyone can join.'
            : 'Only people with this code can join.'}
        </Text>
        <StageButton
          solid
          title="Share the code"
          icon="share-social"
          onPress={() =>
            void Share.share({
              message: `Play ${game.title} with me on SampConnect. Open Games, go to the Gaming Arena and enter the room code ${code}`,
            }).catch(() => undefined)
          }
        />
        <StageButton
          title={copied ? 'Code copied' : 'Copy the code'}
          icon={copied ? 'checkmark' : 'copy'}
          onPress={() => void Clipboard.setStringAsync(code).then(() => setCopied(true))}
        />
      </LinearGradient>
    </View>
  );
}

/** Play again, a new opponent, or stay in touch: only when both want it. */
export function MatchAfter({
  room,
  me,
  setRoom,
  onExit,
}: {
  room: RoomView;
  me: string;
  setRoom: SetRoom;
  onExit: () => void;
}) {
  const api = useGamesApi();
  const f = useMatchFinder();
  const { theme } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const m = room.match!;
  const other = room.seats.length === 2 ? room.seats.find((u) => u !== me) : undefined;
  const group = room.seats.length > 2;
  const rest = room.members.filter(
    (x) => x.userId !== me && x.status === 'joined' && room.seats.includes(x.userId),
  );
  // With more than two, those who come make the next game; free places can fill up again.
  const there = group
    ? rest.length > 0 && room.members.some((x) => x.userId === me && x.status === 'joined')
    : !!other && room.members.some((x) => x.userId === other && x.status === 'joined');
  const mine = m.again.includes(me);
  const wanting = rest.filter((x) => m.again.includes(x.userId)).length;
  const size = BATTLE_SIZES.find((x) => x === room.max);
  const theirs = !!other && m.again.includes(other);
  const name = other ? nameIn(room, other) : '';
  const g = anyGameById(room.game);
  const vote = async (what: 'again' | 'connect') => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.match.vote(room.roomId, what);
      setRoom((cur) => (!cur || cur.roomId === r.roomId ? r : cur));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ alignSelf: 'stretch', gap: 10 }} testID="match-after">
      <PointsNote style={{ alignSelf: 'center' }} />
      <Text variant="heading" style={{ textAlign: 'center' }}>
        {group && wanting && !mine
          ? `${wanting} player${wanting === 1 ? ' wants' : 's want'} another round!`
          : theirs && !mine
            ? `${name} wants another round!`
            : 'Want another challenge?'}
      </Text>
      {there ? (
        <Button
          title={mine ? (group ? 'Next room opens…' : `Waiting for ${name}…`) : 'Play again'}
          icon="refresh"
          disabled={busy || mine}
          onPress={() => void vote('again')}
        />
      ) : other ? (
        <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
          {name} has left this match.
        </Text>
      ) : null}
      {group && f && size ? (
        <Button
          title="New battle"
          icon="flash"
          kind={there ? 'quiet' : 'primary'}
          onPress={() => {
            onExit();
            void f.battle({ game: room.game, size, teams: room.mode === 'teams' });
          }}
        />
      ) : null}
      {!group && f && g && matchableGame(g) ? (
        <Button
          title="Find new opponent"
          icon="flash"
          kind={there ? 'quiet' : 'primary'}
          onPress={() => {
            onExit();
            void f.find({ game: room.game });
          }}
        />
      ) : null}
      {other && m.connect === 'both' ? (
        <Text
          variant="bodyStrong"
          style={{ color: theme.colors.success, textAlign: 'center' }}
          testID="match-connected"
        >
          ✓ You and {name} are connected
        </Text>
      ) : other && m.connect === 'mine' ? (
        <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
          You asked to connect. It happens only if they press Connect too.
        </Text>
      ) : other && m.connect ? (
        <Button
          title={`Connect with ${name}`}
          icon="person-add"
          kind="quiet"
          disabled={busy}
          onPress={() => void vote('connect')}
        />
      ) : null}
      {error ? (
        <Text tone="danger" style={{ textAlign: 'center' }}>
          {error}
        </Text>
      ) : null}
      <Button
        title={`Back to ${sectionOfGame(room.game) === 'brain' ? 'Brain Arena' : 'games'}`}
        kind="quiet"
        onPress={onExit}
      />
    </View>
  );
}

const REASONS: [string, string][] = [
  ['offensive', 'Rude or hurtful words'],
  ['harassment', 'Bothering me'],
  ['cheating', 'Cheating'],
  ['spam', 'Spam'],
  ['other', 'Something else'],
];

/** The chat of this match: a sheet over the lower half; it ends with the room. */
export function MatchChat({
  room,
  me,
  setRoom,
  onBlocked,
  place,
}: {
  room: RoomView;
  me: string;
  setRoom: SetRoom;
  onBlocked: () => void;
  /** Where the button goes when the usual corner is needed for playing. */
  place?: ViewStyle | null;
}) {
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const m = room.match!;
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'chat' | 'report' | 'block'>('chat');
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(m.chat.length);
  const [fly, setFly] = useState<{ id: string; text: string } | null>(null);
  const [reason, setReason] = useState('offensive');
  const [details, setDetails] = useState('');
  const others = room.members.filter(
    (x) => x.userId !== me && x.kind !== 'computer' && m.players[x.userId],
  );
  const [who, setWho] = useState<string | null>(null);
  const target = who ?? others[0]?.userId;
  const joined = room.members.some((x) => x.userId === me && x.status === 'joined');
  const list = useRef<ScrollViewInstance>(null);
  const newest = m.chat[m.chat.length - 1];
  const known = useRef(newest?.id);
  useEffect(() => {
    if (open) setSeen(m.chat.length);
    if (newest && newest.id !== known.current) {
      known.current = newest.id;
      // A line shows over the board for a moment while the chat is closed.
      if (newest.by !== me && !open) setFly({ id: newest.id, text: newest.text });
    }
  }, [open, m.chat.length, newest, me]);
  useEffect(() => {
    if (!fly) return;
    const t = setTimeout(() => setFly(null), 3500);
    return () => clearTimeout(t);
  }, [fly]);
  const send = async (raw: string) => {
    const line = raw.trim();
    if (!line || busy) return;
    const bad = matchTextProblem(
      line,
      m.chat.filter((x) => x.by === me).map((x) => x.text),
    );
    if (bad) return setProblem(bad);
    setBusy(true);
    setProblem(null);
    try {
      const r = await api.match.chat(room.roomId, line);
      setRoom((cur) => (!cur || cur.roomId === r.roomId ? r : cur));
      if (raw === text) setText('');
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const report = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await api.match.report(room.roomId, {
        reason,
        ...(details.trim() ? { details: details.trim() } : {}),
        ...(target ? { userId: target } : {}),
      });
      setView('chat');
      setDetails('');
      setNote('Thanks. The moderators will take a look');
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const block = async () => {
    if (!target) return;
    setBusy(true);
    setProblem(null);
    try {
      await api.match.block(room.roomId, target);
      setOpen(false);
      onBlocked();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const unread = m.chat.slice(seen).filter((x) => x.by !== me).length;
  const people =
    others.length > 1 ? (
      <View style={styles.wrap}>
        {others.map((x) => (
          <Pressable
            key={x.userId}
            onPress={() => setWho(x.userId)}
            accessibilityRole="radio"
            accessibilityState={{ checked: target === x.userId }}
            style={[
              styles.quick,
              {
                borderColor: target === x.userId ? c.accent : c.border,
                backgroundColor: c.surfaceRaised,
              },
            ]}
          >
            <Text variant="label">{nameIn(room, x.userId)}</Text>
          </Pressable>
        ))}
      </View>
    ) : null;
  const targetName = target ? nameIn(room, target) : 'this player';
  const icon = (
    name: keyof typeof Ionicons.glyphMap,
    label: string,
    onPress: () => void,
    testID?: string,
  ) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={styles.icon}
      testID={testID}
    >
      <Ionicons name={name} size={22} color={c.textMuted} />
    </Pressable>
  );
  return (
    <>
      {fly && !open ? (
        <View
          pointerEvents="none"
          style={[
            styles.fly,
            { bottom: insets.bottom + 88, backgroundColor: c.surfaceRaised, borderColor: c.border },
          ]}
        >
          <Text variant="heading">{fly.text}</Text>
        </View>
      ) : null}
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={unread ? `Match chat, ${unread} new` : 'Match chat'}
        testID="match-chat-open"
        style={[styles.fab, { bottom: insets.bottom + 18, backgroundColor: c.accent }, place]}
      >
        <Ionicons name="chatbubble-ellipses" size={26} color={c.onAccent} />
        {unread ? (
          <View style={[styles.badge, { backgroundColor: c.danger }]}>
            <Text variant="meta" style={styles.white}>
              {unread}
            </Text>
          </View>
        ) : null}
      </Pressable>
      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => (view === 'chat' ? setOpen(false) : setView('chat'))}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable
            style={{ flex: 1 }}
            onPress={() => setOpen(false)}
            accessibilityLabel="Close chat"
          />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: c.surface,
                borderColor: c.border,
                paddingBottom: insets.bottom + 8,
              },
            ]}
            testID="match-chat"
          >
            <View style={[styles.sheetHead, { borderColor: c.border }]}>
              {others[0] ? (
                <PlayerFace
                  avatar={face(room, others[0].userId).avatar}
                  name={nameIn(room, others[0].userId)}
                  size={34}
                />
              ) : null}
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {others.length === 1 ? nameIn(room, others[0]!.userId) : 'Match chat'}
                </Text>
                <Text variant="meta" tone="muted">
                  Only for this match
                </Text>
              </View>
              {others.length ? (
                <>
                  {icon('flag-outline', 'Report', () => setView('report'), 'match-report')}
                  {icon('ban-outline', 'Block', () => setView('block'), 'match-block')}
                </>
              ) : null}
              {icon('close', 'Close chat', () => setOpen(false))}
            </View>
            {view === 'report' ? (
              <ScrollView
                contentContainerStyle={{ padding: space.lg, gap: 10 }}
                keyboardShouldPersistTaps="handled"
                testID="match-report-form"
              >
                <Text variant="heading">Report {targetName}</Text>
                <Text variant="meta" tone="muted">
                  The moderators see your report with the messages of this match. The player is not
                  told who reported.
                </Text>
                {people}
                {REASONS.map(([id, label]) => (
                  <Pressable
                    key={id}
                    onPress={() => setReason(id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: reason === id }}
                    style={styles.reason}
                  >
                    <Ionicons
                      name={reason === id ? 'radio-button-on' : 'radio-button-off'}
                      size={20}
                      color={c.accent}
                    />
                    <Text>{label}</Text>
                  </Pressable>
                ))}
                <TextInput
                  value={details}
                  onChangeText={setDetails}
                  maxLength={500}
                  multiline
                  placeholder="What happened? (optional)"
                  placeholderTextColor={c.textSubtle}
                  accessibilityLabel="What happened"
                  style={[styles.details, { color: c.text, borderColor: c.border }]}
                />
                {problem ? <Text tone="danger">{problem}</Text> : null}
                <Button title="Send report" busy={busy} onPress={() => void report()} />
                <Button title="Cancel" kind="quiet" onPress={() => setView('chat')} />
              </ScrollView>
            ) : view === 'block' ? (
              <View style={{ padding: space.lg, gap: 10 }}>
                <Text variant="heading">Block {targetName}?</Text>
                {people}
                <Text tone="muted">
                  You won’t be matched with each other again
                  {room.status === 'active' ? ', and you leave this match' : ''}.
                </Text>
                {problem ? <Text tone="danger">{problem}</Text> : null}
                <Button title="Block" kind="danger" busy={busy} onPress={() => void block()} />
                <Button title="Cancel" kind="quiet" onPress={() => setView('chat')} />
              </View>
            ) : (
              <>
                <ScrollView
                  ref={list}
                  style={{ flex: 1 }}
                  contentContainerStyle={{ padding: 12, gap: 8, flexGrow: 1 }}
                  onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
                >
                  {!m.chat.length ? (
                    <Text variant="meta" tone="muted" style={styles.empty}>
                      Say hi! Phone numbers, links and rude words can’t be sent here.
                    </Text>
                  ) : null}
                  {m.chat.map((x) => (
                    <View
                      key={x.id}
                      style={{
                        alignSelf: x.by === me ? 'flex-end' : 'flex-start',
                        maxWidth: '85%',
                      }}
                    >
                      {x.by !== me && others.length > 1 ? (
                        <Text variant="meta" tone="muted">
                          {nameIn(room, x.by)}
                        </Text>
                      ) : null}
                      {x.big ? (
                        <Text style={{ fontSize: 34, lineHeight: 44 }}>{x.text}</Text>
                      ) : (
                        <View
                          style={[
                            styles.bubble,
                            x.by === me
                              ? { backgroundColor: c.accent, borderColor: c.accent }
                              : { backgroundColor: c.background, borderColor: c.border },
                          ]}
                        >
                          <Text style={{ color: x.by === me ? c.onAccent : c.text }}>{x.text}</Text>
                        </View>
                      )}
                    </View>
                  ))}
                </ScrollView>
                {note ? (
                  <Text variant="meta" tone="accent" style={{ paddingHorizontal: 14 }}>
                    {note}
                  </Text>
                ) : null}
                {joined ? (
                  <View style={{ gap: 8, paddingHorizontal: 10, paddingTop: 6 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      {MATCH_REACTIONS.map((e) => (
                        <Pressable
                          key={e}
                          onPress={() => void send(e)}
                          disabled={busy}
                          accessibilityRole="button"
                          accessibilityLabel={`Send ${e}`}
                          hitSlop={4}
                        >
                          <Text style={{ fontSize: 26, lineHeight: 34 }}>{e}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <ReadyQuick onSend={send} disabled={busy} />
                    {problem ? (
                      <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
                        {problem}
                      </Text>
                    ) : null}
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                      <TextInput
                        value={text}
                        onChangeText={(t) => {
                          setText(t);
                          setProblem(null);
                        }}
                        maxLength={MATCH_CHAT_MAX}
                        placeholder="Type a message"
                        placeholderTextColor={c.textSubtle}
                        accessibilityLabel="Message"
                        returnKeyType="send"
                        onSubmitEditing={() => void send(text)}
                        submitBehavior="submit"
                        style={[styles.input, { color: c.text, borderColor: c.border }]}
                        testID="match-chat-input"
                      />
                      <Pressable
                        onPress={() => void send(text)}
                        disabled={!text.trim() || busy}
                        accessibilityRole="button"
                        accessibilityLabel="Send"
                        testID="match-chat-send"
                        style={[
                          styles.send,
                          { backgroundColor: c.accent, opacity: text.trim() ? 1 : 0.5 },
                        ]}
                      >
                        <Ionicons name="send" size={19} color={c.onAccent} />
                      </Pressable>
                    </View>
                  </View>
                ) : null}
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  connect: { borderRadius: 24, padding: space.lg, gap: 14, alignItems: 'center' },
  rated: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  ratedTag: { borderWidth: 1, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 2 },
  white: { color: '#fff' },
  count: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: radius.lg,
  },
  countText: { fontSize: 84, lineHeight: 104, fontWeight: '900', color: '#fff' },
  players: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  player: {
    flexGrow: 1,
    flexBasis: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 2,
    borderRadius: radius.lg,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  codeCard: { borderRadius: radius.lg, padding: space.lg, alignItems: 'center', gap: 8 },
  code: { color: '#fff', fontSize: 36, lineHeight: 46, fontWeight: '900', letterSpacing: 8 },
  fly: {
    position: 'absolute',
    right: 16,
    maxWidth: 250,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    elevation: 8,
  },
  fab: {
    position: 'absolute',
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
  },
  badge: {
    position: 'absolute',
    right: -2,
    top: -2,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  sheet: {
    height: '62%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  icon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  reason: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  details: {
    minHeight: 76,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    textAlignVertical: 'top',
  },
  empty: { margin: 'auto', textAlign: 'center', maxWidth: 240 },
  bubble: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quick: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  input: {
    flex: 1,
    height: 46,
    borderWidth: 1,
    borderRadius: 23,
    paddingHorizontal: 16,
    fontSize: 16,
  },
  send: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
});
