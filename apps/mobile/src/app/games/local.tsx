import {
  GAME_KINDS,
  GameMoveError,
  HUB_GAME_BY_ID,
  ROOM_RULES,
  seededRandom,
  type ChessState,
  type GameKind,
  type RoomKind,
} from '@sampledge/contracts';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button } from '../../components/Button';
import { ChessTable } from '../../components/games/CanvasBoard';
import { FullViewBars, FullViewButton, fullContent } from '../../components/games/FullView';
import { useFullView } from '../../lib/fullView';
import { Board } from '../../components/games/GameCard';
import { ClassicTable } from '../../components/games/ClassicTable';
import { SceneView } from '../../components/games/SceneView';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { classicView } from '../../lib/gamesHub';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const isClassic = (k: string): k is GameKind => (GAME_KINDS as readonly string[]).includes(k);
const IDS = ['local-1', 'local-2'];

/**
 * Two people taking turns on this phone (docs/games-hub.md → One device). It stays here: no
 * points, no record, nothing sent.
 */
function Local() {
  const p = useLocalSearchParams<{ game: string; clock?: string }>();
  const game = HUB_GAME_BY_ID[p.game]!;
  const kind = game.room as RoomKind;
  const rules = ROOM_RULES[kind]!;
  const { theme } = useTheme();
  const started = useRef(0);
  const now = useCallback(() => Date.now() - started.current, []);
  const begin = () => {
    started.current = Date.now();
    return rules.setup(2, seededRandom(Date.now() >>> 0), {
      now: 0,
      settings: { solo: 'local', clock: p.clock },
    }) as unknown;
  };
  const [g, setG] = useState<unknown>(begin);
  const [full] = useFullView();
  const [n, setN] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const outcome = rules.outcome(g as never);
  const toMove = rules.toMove(g as never);
  const turn = toMove[0] ?? 0;
  const names: [string, string] = kind === 'chess' ? ['White', 'Black'] : ['Player 1', 'Player 2'];
  const flagAt = rules.deadline?.(g as never) ?? null;
  useEffect(() => {
    if (flagAt === null) return;
    const id = setTimeout(
      () => setG((x: unknown) => rules.tick!(x as never, now())),
      Math.max(0, flagAt - now()) + 30,
    );
    return () => clearTimeout(id);
  }, [flagAt, rules, now]);
  const move = (m: unknown) => {
    const x = m as { undo?: boolean; redo?: boolean } | null;
    try {
      setG(rules.play(g as never, x?.undo || x?.redo ? 0 : turn, m, now()));
      setN((k) => k + 1);
      setNote(null);
    } catch (e) {
      if (!(e instanceof GameMoveError)) throw e;
      setNote(e.message);
    }
  };
  const view = rules.view(g as never, turn);
  return (
    <Screen edges={full ? ['top', 'bottom'] : ['bottom']}>
      <Stack.Screen options={{ title: game.title }} />
      <FullViewBars />
      <ScrollView
        contentContainerStyle={
          full ? fullContent : { padding: space.md, gap: space.md, paddingBottom: 80 }
        }
        testID="local-runner"
      >
        <FullViewButton style={{ alignSelf: 'flex-end' }} />
        <Text variant="title" style={{ textAlign: 'center' }}>
          {!outcome
            ? `${names[turn]}’s turn`
            : outcome.winners.length === 1
              ? `🏆 ${names[outcome.winners[0]!]} won (${outcome.reason})`
              : `A draw (${outcome.reason})`}
        </Text>
        {note ? <Text tone="danger">{note}</Text> : null}
        <View style={{ alignItems: 'center', width: '100%' }}>
          {kind === 'chess' ? (
            <ChessTable
              state={{
                view: view as ChessState,
                names,
                seat: 0,
                both: true,
                myTurn: !outcome,
                over: !!outcome,
                running: !outcome,
                tools: { undo: true },
                ink: theme.colors.text,
              }}
              now={now}
              onMove={move}
            />
          ) : isClassic(kind) ? (
            <ClassicTable
              kind={kind as GameKind}
              board={view}
              version={n}
              context={{ seat: turn, canPlay: !outcome, names, done: !!outcome }}
              onMove={move}
              flat={
                <Board
                  g={classicView(
                    kind,
                    view,
                    IDS,
                    toMove.map((k) => IDS[k]!),
                    !!outcome,
                    n,
                  )}
                  seat={turn}
                  canPlay={!outcome}
                  onMove={move}
                  nameOf={(u) => names[IDS.indexOf(u)]!}
                  self={IDS[turn]!}
                />
              }
            />
          ) : rules.scene ? (
            <SceneView
              game={kind}
              scene={rules.scene(view, turn, {
                now: Date.now(),
                names,
                local: {},
                myTurn: !outcome,
              })}
              onAction={move}
              disabled={!!outcome}
            />
          ) : null}
        </View>
        <Button
          title={outcome ? 'Play again' : 'Start again'}
          icon="refresh"
          kind={outcome ? undefined : 'quiet'}
          onPress={() => {
            setG(begin());
            setN(0);
          }}
        />
        <Button title="Back to games" kind="quiet" onPress={() => router.back()} />
        <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
          Games on one device earn no SampCoins.
        </Text>
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', Local);
