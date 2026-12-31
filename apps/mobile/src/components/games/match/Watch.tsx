import { Ionicons } from '@expo/vector-icons';
import {
  GAME_KINDS,
  ROOM_RULES,
  WATCH_BEAT_MS,
  WATCH_CHEERS,
  anyGameById,
  hubGameTitle,
  type ChessState,
  type GameKind,
  type LudoState,
  type WatchCheer,
  type WatchRow,
  type WatchView,
} from '@sampledge/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { classicView, useGamesApi } from '../../../lib/gamesHub';
import { useMatchFinder, type MatchSection } from '../../../lib/matchFinder';
import { useWorkspace } from '../../../state/AppProvider';
import { alpha, radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { Text } from '../../Text';
import { ChessTable } from '../CanvasBoard';
import { ClassicTable } from '../ClassicTable';
import { Board } from '../GameCard';
import { LudoTable } from '../LudoTable';
import { StatusBar } from 'expo-status-bar';
import { useFullView } from '../../../lib/fullView';
import { FullViewButton, fullContent } from '../FullView';
import { SceneView } from '../SceneView';
import { useNow } from './Battle';
import { PlayerFace } from './PlayerFace';

/**
 * Watching a match on the phone (docs/multiplayer.md → Watching), the same as on the web: public
 * matches whose players all said yes. The players only get a number and now and then a cheer.
 */
export function WatchList({ section, onOpen }: { section: MatchSection; onOpen?: () => void }) {
  const api = useGamesApi();
  const f = useMatchFinder();
  const { theme } = useTheme();
  const c = theme.colors;
  const [rows, setRows] = useState<WatchRow[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => {
      if (AppState.currentState === 'active')
        void api.match
          .watchList(section)
          .then((r) => live && setRows(r.matches))
          .catch(() => live && setRows((x) => x ?? []));
    };
    load();
    const id = setInterval(load, 10_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [api, section]);
  if (!rows) return <Text tone="muted">Looking for matches…</Text>;
  if (!rows.length)
    return (
      <Text tone="muted" testID="watch-none">
        No match to watch right now. Only matches whose players all allow it show here. You can
        allow it for yours under “Playing with others” in the Gaming Arena.
      </Text>
    );
  return (
    <View style={{ gap: 8 }} testID="watch-list">
      {rows.map((r) => (
        <Pressable
          key={r.roomId}
          onPress={() => {
            onOpen?.();
            f?.setWatching(r.roomId);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Watch ${hubGameTitle(r.game)}: ${r.players.map((p) => p.name).join(' vs ')}`}
          style={[styles.row, { borderColor: c.border, backgroundColor: c.background }]}
          testID="watch-go"
        >
          <Text style={{ fontSize: 28, lineHeight: 36 }}>{anyGameById(r.game)?.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {hubGameTitle(r.game)}
            </Text>
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {r.players.map((p) => p.name).join(' vs ')}
              {r.watching ? ` · ${r.watching} watching` : ''}
            </Text>
          </View>
          <Ionicons name="eye" size={20} color={c.accent} />
          <Text variant="label" tone="accent">
            Watch
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const noMove = () => undefined;

export function WatchScreen({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const [v, setV] = useState<WatchView | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const now = useNow(v?.serverNow);
  const [full] = useFullView();
  const take = useCallback(
    (n: WatchView) => setV((cur) => (cur && cur.version > n.version ? cur : n)),
    [],
  );
  const live = !over && v?.status !== 'finished' && v?.status !== 'cancelled';
  useEffect(() => {
    if (!live) return;
    let on = true;
    let failed = 0;
    const load = () => {
      if (AppState.currentState !== 'active') return;
      void api.match
        .watch(roomId)
        .then((n) => {
          failed = 0;
          if (on) take(n);
        })
        .catch((e) => {
          const gone = (e as { code?: string }).code === 'NOT_FOUND';
          if (on && (gone || ++failed > 4)) setOver((e as Error).message);
        });
    };
    load();
    const id = setInterval(load, WATCH_BEAT_MS);
    return () => {
      on = false;
      clearInterval(id);
    };
  }, [api, roomId, take, live]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 2500);
    return () => clearTimeout(t);
  }, [note]);
  const cheer = async (emoji: WatchCheer) => {
    try {
      take(await api.match.cheer(roomId, emoji));
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  const done = !!v && v.status !== 'active';
  const line = (s: WatchView['seats'][number], i: number) =>
    s.gone
      ? 'Left the game'
      : done
        ? v!.winners?.includes(i)
          ? 'Won'
          : v!.winners?.length
            ? 'Lost'
            : 'Draw'
        : s.done
          ? 'Finished'
          : s.turn
            ? 'Plays now'
            : v!.board
              ? 'Waiting'
              : 'Playing';
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: c.background,
          paddingTop: insets.top + (full ? 4 : space.md),
        }}
      >
        {full ? <StatusBar hidden /> : null}
        <View style={styles.head}>
          <Text variant="title" style={{ flex: 1 }} numberOfLines={1}>
            {v ? `${anyGameById(v.game)?.emoji} ${hubGameTitle(v.game)}` : 'Watch a match'}
          </Text>
          <FullViewButton style={{ marginRight: space.md }} />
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
            ...(full ? fullContent : { padding: space.lg, gap: space.md }),
            paddingBottom: insets.bottom + space.xl,
          }}
          testID="watch"
        >
          {over ? (
            <>
              <Text variant="heading">This match is over for viewers</Text>
              <Text tone="muted">{over}</Text>
            </>
          ) : !v ? (
            <Text tone="muted">Opening the match…</Text>
          ) : (
            <>
              <View style={styles.wrap}>
                {v.seats.map((s, i) => (
                  <View
                    key={i}
                    style={[
                      styles.seat,
                      {
                        borderColor: s.turn && !done ? c.accent : c.border,
                        backgroundColor: s.turn && !done ? alpha(c.accent, 0.12) : c.surfaceRaised,
                        opacity: s.gone ? 0.5 : 1,
                      },
                    ]}
                    testID="watch-seat"
                  >
                    <PlayerFace avatar={s.avatar} name={s.name} size={36} />
                    <View style={{ flex: 1 }}>
                      <Text variant="label" numberOfLines={1}>
                        {v.winners?.includes(i) ? '👑 ' : ''}
                        {s.name}
                      </Text>
                      <Text variant="meta" tone="muted" numberOfLines={1}>
                        {v.mode === 'teams' && s.team !== null ? `${v.teamNames[s.team]} · ` : ''}
                        {line(s, i)}
                      </Text>
                    </View>
                    {s.score !== null ? <Text variant="heading">{s.score}</Text> : null}
                  </View>
                ))}
              </View>
              {v.board ? (
                <WatchedBoard v={v} now={now} done={done} />
              ) : (
                <Text tone="muted" style={{ textAlign: 'center' }}>
                  Here you see the live scores of this match.
                </Text>
              )}
              <View style={[styles.wrap, { justifyContent: 'center' }]}>
                {WATCH_CHEERS.map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => void cheer(e)}
                    disabled={done}
                    accessibilityRole="button"
                    accessibilityLabel={`Cheer ${e}`}
                    style={({ pressed }) => [
                      styles.cheer,
                      {
                        borderColor: pressed ? c.accent : c.border,
                        backgroundColor: c.surfaceRaised,
                        opacity: done ? 0.5 : 1,
                      },
                    ]}
                    testID="watch-cheer"
                  >
                    <Text style={{ fontSize: 20, lineHeight: 28 }}>{e}</Text>
                    {v.cheers[e] ? <Text variant="label">{v.cheers[e]}</Text> : null}
                  </Pressable>
                ))}
              </View>
              <Text variant="label" tone="muted" style={{ textAlign: 'center' }}>
                {note ?? `👁 ${v.watching} watching`}
              </Text>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

/** The board as the players see it, without any way to touch it. */
function WatchedBoard({ v, now, done }: { v: WatchView; now: () => number; done: boolean }) {
  const { theme } = useTheme();
  const names = v.seats.map((s) => s.name);
  const seats = v.seats.map((_, i) => `seat-${i}`);
  const toMove = seats.filter((_, i) => v.seats[i]!.turn);
  if (v.kind === 'chess')
    return (
      <ChessTable
        state={{
          view: v.board as ChessState,
          names: [names[0]!, names[1]!],
          seat: null,
          myTurn: false,
          over: done,
          running: !done,
          ink: theme.colors.text,
        }}
        now={now}
        onMove={noMove}
      />
    );
  if (v.kind === 'ludo')
    return (
      <LudoTable
        view={v.board as LudoState}
        names={names}
        seat={null}
        myTurn={false}
        onMove={noMove}
      />
    );
  if ((GAME_KINDS as readonly string[]).includes(v.kind))
    return (
      <ClassicTable
        kind={v.kind as GameKind}
        board={v.board}
        version={v.version}
        context={{ seat: -1, canPlay: false, names, done }}
        onMove={noMove}
        flat={
          <Board
            g={classicView(v.kind as GameKind, v.board, seats, toMove, done, v.version)}
            seat={0}
            canPlay={false}
            onMove={noMove}
            nameOf={(u) => names[seats.indexOf(u)] ?? 'Player'}
            self="viewer"
          />
        }
      />
    );
  const scene = ROOM_RULES[v.kind]?.scene?.(v.board, 0, {
    now: now(),
    names,
    local: {},
    myTurn: false,
  });
  return scene ? (
    <SceneView game={v.kind} scene={scene} onAction={noMove} disabled now={now} />
  ) : null;
}

/** For the players: how many watch, and a cheer that comes and goes beside it. */
export function WatchedBy({ roomId }: { roomId: string }) {
  const { engine } = useWorkspace();
  const [n, setN] = useState(0);
  const [cheer, setCheer] = useState<WatchCheer | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const off = engine.events.on('gameWatch', (e) => {
      if (e.roomId !== roomId) return;
      setN(e.watching);
      if (!e.cheer) return;
      setCheer(e.cheer);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCheer(null), 2_500);
    });
    return () => {
      off();
      clearTimeout(timer.current);
    };
  }, [engine, roomId]);
  if (!n) return null;
  return (
    <Text variant="meta" tone="muted" style={{ textAlign: 'center' }} testID="watched-by">
      👁 {n} watching {cheer ?? ''}
    </Text>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  seat: {
    flexGrow: 1,
    flexBasis: '46%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 2,
    borderRadius: radius.lg,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  cheer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    minHeight: 42,
    paddingHorizontal: 12,
  },
});
