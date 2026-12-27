import {
  C4_COLS,
  C4_ROWS,
  GAME_CATALOG,
  RPS_PICKS,
  checkersMoves,
  chessColorOf,
  chessLegalMoves,
  inCheck,
  type ChessState,
  type CheckersState,
  type DotsState,
  type GameActionRequest,
  type GameKind,
  type GameView,
  type RpsPick,
} from '@sampledge/contracts';
import { chessTheme, pieceSvg } from '@sampledge/game-boards/chess-pieces';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PersonAvatar } from '../Avatar';
import { Button } from '../Button';
import { Text } from '../Text';
import { ChessTable } from './CanvasBoard';
import { ClassicTable } from './ClassicTable';

export const SEAT_COLORS = [
  '#3B82F6',
  '#EF4444',
  '#22C55E',
  '#F59E0B',
  '#A855F7',
  '#EC4899',
  '#14B8A6',
  '#F97316',
];
const seatColor = (kind: GameKind, seat: number) =>
  kind === 'connect4'
    ? ['#F43F5E', '#FACC15'][seat]!
    : kind === 'chess'
      ? ['#F8FAFC', '#1F2937'][seat]!
      : kind === 'checkers'
        ? ['#DC2626', '#111827'][seat]!
        : SEAT_COLORS[seat % SEAT_COLORS.length]!;

// One card at a time plays in 3D: each 3D board is a drawing of its own.
let deepCard: string | null = null;
const deepListeners = new Set<() => void>();
const onDeep = (f: () => void) => {
  deepListeners.add(f);
  return () => void deepListeners.delete(f);
};
const openDeep = (id: string | null) => {
  deepCard = id;
  for (const f of deepListeners) f();
};

type NameOf = (userId: string) => string;
const firstName = (u: string, nameOf: NameOf, self: string) =>
  u === self ? 'You' : (nameOf(u).split(' ')[0] ?? 'Someone');

export function gameStatusLine(g: GameView, self: string, nameOf: NameOf): string {
  const n = (u: string) => firstName(u, nameOf, self);
  switch (g.status) {
    case 'waiting': {
      const pending = g.invited.filter((u) => !g.players.includes(u) && !g.declined.includes(u));
      if (pending.includes(self)) return 'You’re invited. Accept to play';
      return pending.length
        ? `Waiting for ${pending.map(n).join(', ')} to accept`
        : `${g.players.length} joined · waiting for players`;
    }
    case 'active':
      if (g.toMove.includes(self)) return g.toMove.length > 1 ? 'Your answer' : 'Your turn';
      return g.toMove.length === 1
        ? `${n(g.toMove[0]!)}’s turn`
        : `Waiting for ${g.toMove.length} players`;
    case 'finished': {
      const r = g.result!;
      if (r.draw) return `Draw · ${r.reason}`;
      if (!r.winners.length) return `Game over · ${r.reason}`;
      return r.winners.includes(self)
        ? `You won · ${r.reason}`
        : `${r.winners.map(n).join(' & ')} won · ${r.reason}`;
    }
    case 'cancelled':
      return 'Cancelled';
    case 'declined':
      return 'Declined';
  }
}

/**
 * A game inside the chat (docs/games.md): invite, live board, result and rematch. Moves need a
 * connection; the board updates at once and on every other device through message updates.
 */
export function GameCard({
  messageId,
  conversationId,
  game: g,
  nameOf,
}: {
  messageId: string | null;
  conversationId: string;
  game: GameView;
  nameOf: NameOf;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const { width: screenW } = useWindowDimensions();
  const info = GAME_CATALOG[g.kind];
  const seat = g.players.indexOf(selfId);
  const playing = seat >= 0;
  const myTurn = g.status === 'active' && g.toMove.includes(selfId);
  const canPlay = myTurn && !busy && !!messageId;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      Alert.alert(info.title, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const act = (body: GameActionRequest) =>
    messageId ? run(() => engine.gameAction(messageId, body)) : undefined;
  const move = (m: unknown) => act({ action: 'move', move: m, version: g.version });

  const invitedMe = g.invited.includes(selfId);
  const canJoin =
    g.status === 'waiting' &&
    !playing &&
    (!g.invited.length || invitedMe) &&
    !g.declined.includes(selfId) &&
    g.players.length < g.maxPlayers;
  const scores = (g.board as { scores?: number[] } | null)?.scores ?? null;
  // Off until you ask: a chat can show many boards, and each 3D one is a drawing of its own.
  const deep = useSyncExternalStore(onDeep, () => !!messageId && deepCard === messageId);
  const board = (
    <Board g={g} seat={seat} canPlay={canPlay} onMove={move} nameOf={nameOf} self={selfId} />
  );
  const won = g.result?.winners.includes(selfId);

  return (
    <View
      testID={`game-card-${g.kind}`}
      style={[
        styles.card,
        { width: Math.min(320, screenW - 32) },
        { backgroundColor: c.surfaceRaised, borderColor: myTurn ? c.accent : c.border },
        myTurn && { borderWidth: 2 },
      ]}
    >
      <LinearGradient
        colors={info.colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.head}
      >
        <Text style={styles.ghost}>{info.emoji}</Text>
        <View style={styles.emoji}>
          <Text style={{ fontSize: 22 }}>{info.emoji}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyStrong" style={{ color: '#fff' }}>
            {info.title}
          </Text>
          <Text variant="meta" style={{ color: 'rgba(255,255,255,0.88)' }} numberOfLines={1}>
            {gameStatusLine(g, selfId, nameOf)}
          </Text>
        </View>
        {myTurn ? (
          <View style={styles.yourMove}>
            <Text variant="meta" style={{ color: '#000', fontWeight: '700' }}>
              Your move
            </Text>
          </View>
        ) : null}
      </LinearGradient>

      <View style={[styles.players, { borderColor: c.border }]}>
        {g.players.map((u, i) => (
          <View
            key={u}
            style={[
              styles.chip,
              g.status === 'active' &&
                g.toMove.includes(u) && { backgroundColor: alpha(c.accent, 0.16) },
            ]}
          >
            <View style={[styles.ring, { backgroundColor: seatColor(g.kind, i) }]}>
              <PersonAvatar userId={u} name={nameOf(u)} size={20} presence={false} />
            </View>
            <Text variant="meta">{firstName(u, nameOf, selfId)}</Text>
            {g.result?.winners.includes(u) ? <Text variant="meta">👑</Text> : null}
            {scores ? <Text variant="label">{scores[i] ?? 0}</Text> : null}
          </View>
        ))}
        {g.status === 'waiting'
          ? g.invited
              .filter((u) => !g.players.includes(u))
              .map((u) => (
                <View key={u} style={[styles.chip, styles.dashed, { borderColor: c.border }]}>
                  <PersonAvatar userId={u} name={nameOf(u)} size={20} presence={false} />
                  <Text
                    variant="meta"
                    tone="muted"
                    style={
                      g.declined.includes(u) ? { textDecorationLine: 'line-through' } : undefined
                    }
                  >
                    {firstName(u, nameOf, selfId)}
                  </Text>
                </View>
              ))
          : null}
      </View>

      {g.status === 'active' || g.status === 'finished' ? (
        <View style={styles.boardWrap}>
          {messageId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: deep }}
              onPress={() => openDeep(deep ? null : messageId)}
              hitSlop={8}
              style={[styles.deep, { borderColor: deep ? c.accent : c.border }]}
              testID="card-3d"
            >
              <Text variant="label" style={{ color: deep ? c.accent : c.textMuted }}>
                {deep ? '3D on' : 'Play in 3D'}
              </Text>
            </Pressable>
          ) : null}
          {deep && g.kind === 'chess' ? (
            <ChessTable
              state={{
                view: g.board as ChessState,
                names: [0, 1].map((i) => firstName(g.players[i]!, nameOf, selfId)) as [
                  string,
                  string,
                ],
                seat: seat < 0 ? null : seat,
                myTurn: canPlay,
                over: g.status !== 'active',
                running: g.status === 'active',
                ink: c.text,
              }}
              now={Date.now}
              onMove={move}
            />
          ) : deep ? (
            <ClassicTable
              kind={g.kind}
              board={g.board}
              version={g.version}
              context={{
                seat,
                canPlay,
                names: g.players.map((u) => firstName(u, nameOf, selfId)),
                done: g.status === 'finished',
              }}
              onMove={move}
              flat={board}
              deep
            />
          ) : (
            board
          )}
        </View>
      ) : null}

      {g.status === 'finished' && g.result ? (
        <View
          testID="game-result"
          style={[
            styles.result,
            { backgroundColor: won ? alpha(c.success, 0.16) : alpha(c.accent, 0.08) },
          ]}
        >
          <Text style={{ fontSize: 20 }}>
            {won ? '🏆' : g.result.draw ? '🤝' : playing ? '💪' : '🎮'}
          </Text>
          <Text variant="bodyStrong" style={{ color: won ? c.success : c.text, flex: 1 }}>
            {won
              ? 'You won!'
              : g.result.draw
                ? 'It’s a draw'
                : g.result.winners.length
                  ? `${g.result.winners.map((u) => firstName(u, nameOf, selfId)).join(' & ')} won`
                  : 'Game over'}
          </Text>
          <Text variant="meta" tone="muted">
            {g.result.resignedBy
              ? `${firstName(g.result.resignedBy, nameOf, selfId)} ${g.result.reason}`
              : g.result.reason}
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        {g.lastMove?.text && g.status === 'active' ? (
          <Text variant="meta" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
            {firstName(g.lastMove.by, nameOf, selfId)}: {g.lastMove.text}
          </Text>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        {canJoin ? (
          <>
            {invitedMe ? (
              <Button
                title="Decline"
                kind="quiet"
                disabled={busy}
                onPress={() => void act({ action: 'decline' })}
              />
            ) : null}
            <Button
              title={invitedMe ? 'Accept & play' : 'Join'}
              icon="game-controller"
              busy={busy}
              onPress={() => void act({ action: 'join' })}
            />
          </>
        ) : null}
        {g.status === 'waiting' && g.hostId === selfId ? (
          <>
            <Button
              title="Cancel"
              kind="quiet"
              disabled={busy}
              onPress={() => void act({ action: 'cancel' })}
            />
            {g.players.length >= g.minPlayers ? (
              <Button
                title={`Start (${g.players.length})`}
                busy={busy}
                onPress={() => void act({ action: 'start' })}
              />
            ) : null}
          </>
        ) : null}
        {g.status === 'active' && playing ? (
          <Button
            title={g.players.length > 2 ? 'Leave' : 'Resign'}
            kind="quiet"
            icon="flag-outline"
            disabled={busy}
            onPress={() =>
              Alert.alert(
                g.players.length > 2 ? 'End the game for everyone?' : 'Give up this game?',
                undefined,
                [
                  { text: 'Keep playing', style: 'cancel' },
                  {
                    text: 'Yes',
                    style: 'destructive',
                    onPress: () => void act({ action: 'resign' }),
                  },
                ],
              )
            }
          />
        ) : null}
        {g.status === 'finished' && playing ? (
          g.rematchId ? (
            <Text variant="meta" tone="muted">
              Rematch sent below ↓
            </Text>
          ) : (
            <Button
              title="Rematch"
              icon="refresh"
              kind="quiet"
              busy={busy}
              onPress={() =>
                void run(() => engine.createGame(conversationId, g.kind, { rematchOf: messageId }))
              }
            />
          )
        ) : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- boards

export type BoardProps = {
  g: GameView;
  seat: number;
  canPlay: boolean;
  onMove: (m: unknown) => void;
  nameOf: NameOf;
  self: string;
};

export function Board(p: BoardProps) {
  switch (p.g.kind) {
    case 'tictactoe':
      return <TicTacToe {...p} />;
    case 'connect4':
      return <ConnectFour {...p} />;
    case 'chess':
      return <Chess {...p} />;
    case 'checkers':
      return <Checkers {...p} />;
    case 'dots':
      return <Dots {...p} />;
    case 'rps':
      return <Rps {...p} />;
    case 'quiz':
      return <Quiz {...p} />;
    case 'wordguess':
      return <WordGuess {...p} />;
    case 'memory':
      return <Memory {...p} />;
  }
}

function TicTacToe({ g, canPlay, onMove }: BoardProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const b = g.board as { cells: (number | null)[]; line: number[] | null };
  return (
    <View style={[styles.ttt, { backgroundColor: c.surfaceSunken }]}>
      {b.cells.map((v, i) => (
        <Pressable
          key={i}
          accessibilityRole="button"
          accessibilityLabel={`Square ${i + 1}${v === null ? '' : v === 0 ? ', X' : ', O'}`}
          disabled={!canPlay || v !== null}
          onPress={() => onMove({ cell: i })}
          style={[
            styles.tttCell,
            { backgroundColor: b.line?.includes(i) ? alpha(c.success, 0.22) : c.surfaceRaised },
          ]}
        >
          <Text
            style={{ fontSize: 40, fontWeight: '900', color: v === null ? c.text : SEAT_COLORS[v] }}
          >
            {v === null ? '' : v === 0 ? '✕' : '◯'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function ConnectFour({ g, canPlay, onMove }: BoardProps) {
  const b = g.board as { cells: (number | null)[]; line: number[] | null };
  const disc = ['#F43F5E', '#FACC15'];
  return (
    <View style={styles.c4}>
      {Array.from({ length: C4_COLS }, (_, col) => (
        <Pressable
          key={col}
          accessibilityRole="button"
          accessibilityLabel={`Drop in column ${col + 1}`}
          disabled={!canPlay || b.cells[col] !== null}
          onPress={() => onMove({ col })}
          style={{ gap: 4 }}
        >
          {Array.from({ length: C4_ROWS }, (_, row) => {
            const i = row * C4_COLS + col;
            const v = b.cells[i];
            return (
              <View
                key={row}
                style={[
                  styles.disc,
                  { backgroundColor: v === null || v === undefined ? '#0B1F4F' : disc[v] },
                  b.line?.includes(i) && { borderWidth: 3, borderColor: '#fff' },
                ]}
              />
            );
          })}
        </Pressable>
      ))}
    </View>
  );
}

const WALNUT = chessTheme('walnut');
function Chess({ g, seat, canPlay, onMove }: BoardProps) {
  const s = g.board as ChessState;
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => setSel(null), [g.version]);
  const myColor = chessColorOf(s, seat);
  const flip = myColor === 'b';
  const targets = useMemo(() => (sel === null ? [] : chessLegalMoves(s, sel)), [s, sel]);
  const checkSq = inCheck(s) ? s.board.indexOf(s.turn === 'w' ? 'K' : 'k') : -1;
  const tap = (i: number) => {
    if (!canPlay) return;
    const p = s.board[i]!;
    const t = targets.filter((m) => m.to === i);
    if (sel !== null && t.length) {
      const from = sel;
      setSel(null);
      if (t.some((m) => m.promotion))
        Alert.alert(
          'Promote to',
          undefined,
          (['q', 'r', 'b', 'n'] as const).map((k) => ({
            text: { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[k],
            onPress: () => onMove({ from, to: i, promotion: k }),
          })),
        );
      else onMove({ from, to: i });
      return;
    }
    setSel(p && (p === p.toUpperCase() ? 'w' : 'b') === myColor ? i : null);
  };
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <View style={[styles.grid8, { borderColor: '#3F2D1F' }]}>
        {Array.from({ length: 64 }, (_, k) => {
          const i = flip ? 63 - k : k;
          const r = Math.floor(i / 8);
          const col = i % 8;
          const dark = (r + col) % 2 === 1;
          const p = s.board[i]!;
          const last = s.last && (s.last.from === i || s.last.to === i);
          const target = targets.some((m) => m.to === i);
          return (
            <Pressable
              key={i}
              onPress={() => tap(i)}
              accessibilityLabel={`${'abcdefgh'[col]}${8 - r}`}
              style={[
                styles.sq,
                {
                  backgroundColor:
                    sel === i
                      ? '#F6E05E'
                      : i === checkSq
                        ? '#F87171'
                        : last
                          ? dark
                            ? '#BACA44'
                            : '#E8EB98'
                          : dark
                            ? '#B58863'
                            : '#F0D9B5',
                },
              ]}
            >
              {p ? <SvgXml xml={pieceSvg('classic', p, WALNUT)} width="92%" height="92%" /> : null}
              {target ? <View style={[styles.dot, p && styles.dotRing]} /> : null}
            </Pressable>
          );
        })}
      </View>
      {s.history.length ? (
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {s.history
            .slice(-6)
            .map((h, i, a) => {
              const n = s.history.length - a.length + i;
              return n % 2 === 0 ? `${n / 2 + 1}. ${h}` : h;
            })
            .join(' ')}
        </Text>
      ) : null}
    </View>
  );
}

function Checkers({ g, seat, canPlay, onMove }: BoardProps) {
  const s = g.board as CheckersState;
  const [sel, setSel] = useState<number | null>(s.chain);
  useEffect(() => setSel(s.chain), [g.version, s.chain]);
  const legal = useMemo(() => (canPlay ? checkersMoves(s) : []), [s, canPlay]);
  const targets = legal.filter((m) => m.from === sel);
  return (
    <View style={[styles.grid8, { borderColor: '#5B2A12' }]}>
      {Array.from({ length: 64 }, (_, k) => {
        const i = seat === 1 ? 63 - k : k;
        const dark = (Math.floor(i / 8) + (i % 8)) % 2 === 1;
        const p = s.board[i]!;
        const movable = legal.some((m) => m.from === i);
        const t = targets.find((m) => m.to === i);
        return (
          <Pressable
            key={i}
            disabled={!canPlay}
            onPress={() => (t ? onMove({ from: t.from, to: t.to }) : setSel(movable ? i : s.chain))}
            style={[
              styles.sq,
              { backgroundColor: dark ? (sel === i ? '#7C5A2C' : '#6B4423') : '#EBD5B3' },
            ]}
          >
            {p ? (
              <View
                style={[
                  styles.checker,
                  { backgroundColor: p.toLowerCase() === 'a' ? '#DC2626' : '#1F2937' },
                  movable && { borderColor: '#FDE047' },
                ]}
              >
                {p === p.toUpperCase() ? <Text style={{ fontSize: 14 }}>👑</Text> : null}
              </View>
            ) : null}
            {t ? <View style={[styles.dot, { backgroundColor: 'rgba(253,224,71,0.85)' }]} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function Dots({ g, canPlay, onMove }: BoardProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const s = g.board as DotsState;
  const z = s.size;
  const cell = z > 4 ? 50 : 60;
  const pad = 10;
  const size = z * cell + pad * 2;
  const col = (x: number | null) => (x === null ? alpha(c.text, 0.12) : SEAT_COLORS[x]!);
  const bar = (kind: 'h' | 'v', i: number, x: number, y: number) => {
    const owner = (kind === 'h' ? s.h : s.v)[i] ?? null;
    return (
      <Pressable
        key={`${kind}${i}`}
        disabled={!canPlay || owner !== null}
        onPress={() => onMove({ kind, i })}
        accessibilityLabel="Draw this line"
        hitSlop={6}
        style={{
          position: 'absolute',
          left: kind === 'h' ? x + 6 : x - 9,
          top: kind === 'h' ? y - 9 : y + 6,
          width: kind === 'h' ? cell - 12 : 18,
          height: kind === 'h' ? 18 : cell - 12,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <View
          style={{
            width: kind === 'h' ? '100%' : 5,
            height: kind === 'h' ? 5 : '100%',
            borderRadius: 3,
            backgroundColor: col(owner),
          }}
        />
      </Pressable>
    );
  };
  return (
    <View style={{ width: size, height: size }}>
      {s.boxes.map((b, i) =>
        b === null ? null : (
          <View
            key={`b${i}`}
            style={{
              position: 'absolute',
              left: pad + (i % z) * cell + 6,
              top: pad + Math.floor(i / z) * cell + 6,
              width: cell - 12,
              height: cell - 12,
              borderRadius: 6,
              backgroundColor: alpha(SEAT_COLORS[b]!, 0.28),
            }}
          />
        ),
      )}
      {s.h.map((_, i) => bar('h', i, pad + (i % z) * cell, pad + Math.floor(i / z) * cell))}
      {s.v.map((_, i) =>
        bar('v', i, pad + (i % (z + 1)) * cell, pad + Math.floor(i / (z + 1)) * cell),
      )}
      {Array.from({ length: (z + 1) * (z + 1) }, (_, i) => (
        <View
          key={`d${i}`}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: pad + (i % (z + 1)) * cell - 5,
            top: pad + Math.floor(i / (z + 1)) * cell - 5,
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: c.text,
          }}
        />
      ))}
    </View>
  );
}

const RPS_EMOJI: Record<RpsPick, string> = { rock: '✊', paper: '✋', scissors: '✌️' };
function Rps({ g, seat, canPlay, onMove, nameOf, self }: BoardProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const b = g.board as {
    picked: boolean[];
    rounds: { picks: RpsPick[]; winner: number | null }[];
    target: number;
  };
  const last = b.rounds.at(-1);
  return (
    <View style={{ alignItems: 'center', gap: space.sm, width: '100%' }}>
      {last ? (
        <View style={{ flexDirection: 'row', gap: space.lg }}>
          {last.picks.map((p, i) => (
            <View
              key={i}
              style={[
                styles.rpsLast,
                last.winner === i && { backgroundColor: alpha(c.success, 0.16) },
              ]}
            >
              <Text style={{ fontSize: 40 }}>{RPS_EMOJI[p]}</Text>
              <Text variant="meta" tone="muted">
                {firstName(g.players[i]!, nameOf, self)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <Text variant="label">
        Round {b.rounds.length + (g.status === 'active' ? 1 : 0)} · first to {b.target}
      </Text>
      {g.status === 'active' ? (
        seat >= 0 && !b.picked[seat] ? (
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {RPS_PICKS.map((p) => (
              <Pressable
                key={p}
                disabled={!canPlay}
                onPress={() => onMove({ pick: p })}
                accessibilityLabel={p}
                style={[styles.rpsBtn, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}
              >
                <Text style={{ fontSize: 34 }}>{RPS_EMOJI[p]}</Text>
                <Text variant="meta" tone="muted">
                  {p}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Text variant="meta" tone="muted">
            {seat >= 0
              ? 'You picked ✓ waiting for the other pick…'
              : `${b.picked.filter(Boolean).length} of 2 picked`}
          </Text>
        )
      ) : null}
    </View>
  );
}

function Quiz({ g, seat, canPlay, onMove, nameOf, self }: BoardProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const b = g.board as {
    index: number;
    total: number;
    current: { category: string; q: string; options: string[] } | null;
    answered: boolean[];
    history: { options: string[]; correct: number; gained: number[] }[];
  };
  const prev = b.history.at(-1);
  const answered = seat >= 0 && b.answered[seat];
  return (
    <View style={{ gap: space.sm, width: '100%' }}>
      {prev ? (
        <View style={[styles.note, { backgroundColor: c.surfaceSunken }]}>
          <Text variant="meta" tone="muted">
            Last answer:{' '}
            <Text variant="meta" style={{ color: c.success }}>
              {prev.options[prev.correct]}
            </Text>
          </Text>
          <Text variant="meta" tone="muted">
            {g.players
              .map(
                (u, i) =>
                  `${firstName(u, nameOf, self)} ${prev.gained[i] ? `+${prev.gained[i]}` : '✗'}`,
              )
              .join(' · ')}
          </Text>
        </View>
      ) : null}
      {b.current ? (
        <>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="meta" style={{ color: c.accent }}>
              {b.current.category}
            </Text>
            <Text variant="meta" tone="muted">
              Question {b.index + 1} of {b.total}
            </Text>
          </View>
          <View style={[styles.progress, { backgroundColor: c.surfaceSunken }]}>
            <View
              style={{
                width: `${(b.index / b.total) * 100}%`,
                height: '100%',
                borderRadius: 3,
                backgroundColor: c.accent,
              }}
            />
          </View>
          <Text variant="bodyStrong">{b.current.q}</Text>
          {b.current.options.map((o, i) => (
            <Pressable
              key={i}
              disabled={!canPlay || answered}
              onPress={() => onMove({ answer: i })}
              style={[
                styles.option,
                {
                  borderColor: c.border,
                  backgroundColor: c.surfaceSunken,
                  opacity: answered ? 0.6 : 1,
                },
              ]}
            >
              <Text variant="label" tone="muted">
                {'ABCD'[i]}
              </Text>
              <Text variant="body" style={{ flex: 1 }}>
                {o}
              </Text>
            </Pressable>
          ))}
          <Text variant="meta" tone="muted">
            {b.answered.filter(Boolean).length} of {b.answered.length} answered
            {answered ? ' · waiting for the others' : ''}
          </Text>
          {seat === 0 && answered && g.status === 'active' ? (
            <Button
              title="Move on without them"
              kind="quiet"
              onPress={() => onMove({ next: true })}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function WordGuess({ g, seat, canPlay, onMove }: BoardProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const b = g.board as {
    pattern: (string | null)[];
    hint: string;
    guessed: string[];
    misses: number;
    maxMisses: number;
    word: string | null;
  };
  const [solve, setSolve] = useState('');
  return (
    <View style={{ alignItems: 'center', gap: space.sm, width: '100%' }}>
      <Text variant="meta" tone="muted">
        Hint: {b.hint} · {b.pattern.length} letters
      </Text>
      <View style={styles.wrapRow}>
        {b.pattern.map((l, i) => (
          <View
            key={i}
            style={[
              styles.letter,
              { borderColor: l ? c.accent : c.border, backgroundColor: c.surfaceSunken },
            ]}
          >
            <Text variant="heading">{l ?? ' '}</Text>
          </View>
        ))}
      </View>
      <Text>
        {Array.from({ length: b.maxMisses }, (_, i) =>
          i < b.maxMisses - b.misses ? '❤️' : '🖤',
        ).join(' ')}
      </Text>
      {g.status === 'active' ? (
        <>
          <View style={[styles.wrapRow, { maxWidth: 300 }]}>
            {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => {
              const used = b.guessed.includes(l);
              const hit = used && b.pattern.includes(l);
              return (
                <Pressable
                  key={l}
                  disabled={!canPlay || used}
                  onPress={() => onMove({ letter: l })}
                  style={[
                    styles.key,
                    {
                      backgroundColor: hit ? alpha(c.success, 0.25) : c.surfaceSunken,
                      opacity: used && !hit ? 0.35 : 1,
                    },
                  ]}
                >
                  <Text variant="label">{l}</Text>
                </Pressable>
              );
            })}
          </View>
          {seat >= 0 ? (
            <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
              <TextInput
                value={solve}
                onChangeText={(t) => setSolve(t.replace(/[^a-z]/gi, ''))}
                placeholder="Know it? Type the word"
                placeholderTextColor={c.textSubtle}
                editable={canPlay}
                autoCapitalize="characters"
                style={[styles.input, { color: c.text, borderColor: c.border }]}
              />
              <Button
                title="Solve"
                disabled={!canPlay || !solve.trim()}
                onPress={() => {
                  onMove({ solve: solve.trim() });
                  setSolve('');
                }}
              />
            </View>
          ) : null}
        </>
      ) : b.word ? (
        <Text variant="label" tone="muted">
          The word was {b.word}
        </Text>
      ) : null}
    </View>
  );
}

function Memory({ g, canPlay, onMove }: BoardProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const b = g.board as {
    cards: { face: string | null; owner: number | null }[];
    flipped: number[];
    shown: number[];
  };
  const cols = b.cards.length > 16 ? 5 : 4;
  return (
    <View style={[styles.wrapRow, { width: cols * 58 }]}>
      {b.cards.map((card, i) => {
        const up = card.face !== null;
        const body = <Text style={{ fontSize: 26, color: '#fff' }}>{up ? card.face : '?'}</Text>;
        return (
          <Pressable
            key={i}
            disabled={!canPlay || card.owner !== null || b.flipped.includes(i)}
            onPress={() => onMove({ card: i })}
            accessibilityLabel={up ? `Card ${i + 1}, ${card.face}` : `Card ${i + 1}, face down`}
            style={[
              styles.memCard,
              up && { backgroundColor: c.surfaceSunken },
              card.owner !== null && { borderWidth: 3, borderColor: SEAT_COLORS[card.owner] },
              b.shown.includes(i) && { borderWidth: 2, borderColor: c.danger },
            ]}
          >
            {up ? (
              body
            ) : (
              <LinearGradient colors={['#DB2777', '#F59E0B']} style={styles.memBack}>
                {body}
              </LinearGradient>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 320,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    overflow: 'hidden',
  },
  ghost: { position: 'absolute', right: -8, top: -14, fontSize: 64, opacity: 0.2 },
  emoji: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  yourMove: {
    backgroundColor: '#fff',
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  players: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    padding: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
    paddingLeft: 2,
    paddingRight: 8,
    borderRadius: radius.pill,
  },
  dashed: { borderWidth: 1, borderStyle: 'dashed' },
  ring: { borderRadius: 14, padding: 2 },
  boardWrap: { alignItems: 'center', padding: space.sm },
  deep: {
    alignSelf: 'flex-end',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: space.sm,
  },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.sm,
    marginBottom: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingBottom: space.sm,
  },
  ttt: {
    width: 252,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    padding: 6,
    borderRadius: radius.md,
  },
  tttCell: {
    width: 76,
    height: 76,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  c4: {
    flexDirection: 'row',
    gap: 4,
    padding: 6,
    borderRadius: radius.md,
    backgroundColor: '#1D4ED8',
  },
  disc: { width: 34, height: 34, borderRadius: 17 },
  grid8: {
    width: 296,
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: 4,
    borderRadius: 6,
    overflow: 'hidden',
  },
  sq: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  dot: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  dotRing: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'transparent',
    borderWidth: 3,
    borderColor: 'rgba(0,0,0,0.3)',
  },
  checker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rpsLast: { alignItems: 'center', padding: space.sm, borderRadius: radius.md },
  rpsBtn: {
    width: 80,
    height: 80,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { padding: space.sm, borderRadius: radius.md },
  progress: { height: 6, borderRadius: 3, overflow: 'hidden' },
  option: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.sm,
  },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4 },
  letter: {
    width: 28,
    height: 36,
    borderBottomWidth: 3,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  key: { width: 28, height: 30, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  input: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 8, height: 38, width: 170 },
  memCard: {
    width: 54,
    height: 54,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memBack: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
});
