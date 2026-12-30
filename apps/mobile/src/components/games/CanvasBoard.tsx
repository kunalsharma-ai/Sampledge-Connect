import { HUB_GAME_BY_ID } from '@sampledge/contracts';
import { boardRuntimeHtml } from '@sampledge/game-boards/runtime';
import { type ElementRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { setLook, useGameLook, type BoardLook } from '../../lib/gameLook';
import type {
  CanvasBoardProps,
  ChessTableProps,
  ExhibitFrameProps,
  LiveBoardProps,
  LudoBoardProps,
  SceneParts,
  SceneTableProps,
} from './canvasBoardTypes';
import { ZoomKeys } from './ZoomKeys';

let page: string | null = null;
/** The page with every board and the 3D scenes in it, made when the first game opens. */
function boardPage(): string {
  page ??= boardRuntimeHtml(
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@sampledge/game-boards/runtime-3d') as { BOARD_RUNTIME_3D_JS: string })
      .BOARD_RUNTIME_3D_JS,
  );
  return page;
}
interface Note {
  type: string;
  action?: unknown;
  height?: number;
  key?: string;
  move?: unknown;
  look?: BoardLook;
  parts?: SceneParts;
  id?: string;
  i?: number;
  x?: number;
  y?: number;
  travel?: number;
  on?: boolean;
}

/** A board from @sampledge/game-boards in a WebView: the same one the web shows. */
function BoardFrame({
  first,
  updates,
  onAction,
  label,
  also,
  feed,
  onNote,
  testID = 'canvas-board',
  drags,
}: {
  /** The message that sets the board up; sent when the page is ready. */
  first: () => object | null;
  /** Sent whenever it changes, after the first. */
  updates: object;
  onAction: (a: unknown) => void;
  label: string;
  /** A second message, sent on its own when it changes. */
  also?: object | null;
  /** Messages that come many times a second, past React; gives back how to stop. */
  feed?: (send: (m: object) => void) => (() => void) | void;
  /** Anything else the board says. */
  onNote?: (m: Note) => void;
  testID?: string;
  /** Dragging belongs to the board, not to the page (Android). */
  drags?: boolean;
}) {
  const look = useGameLook();
  const web = useRef<ElementRef<typeof WebView>>(null);
  const [ready, setReady] = useState(false);
  const [height, setHeight] = useState(0);
  const act = useRef(onAction);
  act.current = onAction;
  const send = (m: object) =>
    web.current?.injectJavaScript(
      `window.__board&&window.__board.receive(${JSON.stringify(m)});true;`,
    );
  // The look goes first, so a board opens the way it was left; the board sends its own changes.
  useEffect(() => {
    if (ready) send({ type: 'look', look });
  }, [ready, look]);
  useEffect(() => {
    const m = ready ? first() : null;
    if (m) send(m);
    // Only when the page is ready: later changes go out as updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  useEffect(() => {
    if (ready) send(updates);
  }, [ready, updates]);
  useEffect(() => {
    if (ready && also) send(also);
  }, [ready, also]);
  const feeds = useRef(feed);
  feeds.current = feed;
  useEffect(() => (ready ? feeds.current?.(send) : undefined), [ready]);
  const onMessage = (e: WebViewMessageEvent) => {
    let m: Note;
    try {
      m = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (m.type === 'ready') setReady(true);
    else if (m.type === 'act') act.current(m.action);
    else if (m.type === 'size' && m.height) setHeight(m.height);
    else if (m.type === 'look' && m.look) {
      if (JSON.stringify(m.look) !== JSON.stringify(look)) setLook(m.look);
    } else onNote?.(m);
  };
  return (
    <View
      style={{ width: '100%', height: Math.max(height, 240) }}
      accessibilityLabel={label}
      testID={testID}
    >
      <WebView
        ref={web}
        // An address of its own, so the sound choice is remembered on this phone.
        source={{ html: boardPage(), baseUrl: 'https://localhost/' }}
        originWhitelist={['*']}
        onMessage={onMessage}
        scrollEnabled={false}
        nestedScrollEnabled={drags}
        javaScriptEnabled
        domStorageEnabled
        mediaPlaybackRequiresUserAction={false}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      />
      {ready ? null : (
        <View style={{ position: 'absolute', inset: 0, justifyContent: 'center' }}>
          <ActivityIndicator />
        </View>
      )}
    </View>
  );
}

/**
 * An animated adventure or style game on the phone (docs/games-adventure.md). Moves are made
 * inside the WebView on its own clock and arrive with the time they happened, so the bridge
 * never slows the game down.
 */
export function CanvasBoard({ rules, state, elapsed, onAction, locked, label }: CanvasBoardProps) {
  const [clock, setClock] = useState<object>({});
  useEffect(() => {
    setClock({ type: 'clock', elapsed: elapsed(), locked });
  }, [locked, elapsed]);
  return (
    <BoardFrame
      label={label}
      first={() => ({ type: 'init', rules, state, elapsed: elapsed(), locked })}
      updates={clock}
      onAction={onAction}
    />
  );
}

/** The animated Ludo board on the phone. */
export function LudoBoard({ onMove, ...state }: LudoBoardProps) {
  const key = JSON.stringify(state);
  const [msg, setMsg] = useState<object>({});
  useEffect(() => {
    setMsg({ type: 'ludo', state: JSON.parse(key) });
  }, [key]);
  return <BoardFrame label="Ludo" first={() => null} updates={msg} onAction={onMove} />;
}

/** The chess board on the phone (docs/games-hub.md → Chess), in 3D or flat as you choose. */
export function ChessTable({ state, now, onMove, think, onThought }: ChessTableProps) {
  const key = JSON.stringify(state);
  const [msg, setMsg] = useState<object>({});
  useEffect(() => {
    setMsg({ type: 'chess', state: { ...JSON.parse(key), now: now() } });
  }, [key, now]);
  const [ask, setAsk] = useState<object | null>(null);
  const wanted = think?.key;
  useEffect(() => {
    setAsk(think ? { type: 'think', ...think } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
  return (
    <BoardFrame
      label="Chess"
      first={() => null}
      updates={msg}
      onAction={onMove}
      also={ask}
      onNote={(m) => m.type === 'thought' && m.key && onThought?.(m.key, m.move)}
    />
  );
}

/** What of a scene the 3D picture draws; clocks and scores around it are left out. */
function drawn({
  lines: _l,
  stats: _s,
  status: _t,
  controls: _c,
  keys: _k,
  ...scene
}: SceneTableProps['scene']) {
  return scene;
}
/** A scene game on the 3D table (docs/games-hub.md → 3D and 2D). */
export function SceneTable({
  game,
  scene,
  disabled,
  onAction,
  onShows,
  onFailed,
}: SceneTableProps) {
  const key = JSON.stringify({ type: 'table', game, scene: drawn(scene), disabled });
  const [msg, setMsg] = useState<object>({});
  useEffect(() => {
    setMsg(JSON.parse(key));
  }, [key]);
  return (
    <BoardFrame
      label="Game table"
      testID="scene-3d"
      first={() => null}
      updates={msg}
      onAction={onAction}
      onNote={(m) => {
        if (m.type === 'shows' && m.parts) onShows(m.parts);
        else if (m.type === 'failed') onFailed();
      }}
    />
  );
}

/** A question's picture in 3D: flag, outline, landmark, globe, jigsaw. */
export function ExhibitFrame({
  show,
  label,
  ratio,
  maxHeight,
  onPick,
  onDrop,
  onHold,
  onFailed,
  zoom,
}: ExhibitFrameProps) {
  // The countries of the globe are big: they go over once.
  const map = show?.kind === 'globe' ? show.map : null;
  const [msg, setMsg] = useState<object>({});
  useEffect(() => {
    if (show) setMsg({ type: 'exhibit', show: show.kind === 'globe' ? { ...show, map: undefined } : show, ratio, maxHeight }); // prettier-ignore
  }, [show, ratio, maxHeight]);
  const [step, setStep] = useState<object | null>(null);
  if (!show) return <View style={{ height: 240, justifyContent: 'center' }}><ActivityIndicator /></View>; // prettier-ignore
  return (
    <View style={{ width: '100%' }}>
      <BoardFrame
        label={label}
        testID="exhibit-3d"
        first={() => (map ? { type: 'map', map } : null)}
        updates={msg}
        also={step}
        onAction={() => {}}
        onNote={(m) => {
          if (m.type === 'pick' && m.id) onPick?.(m.id);
          else if (m.type === 'drop') onDrop?.(m.i!, m.x!, m.y!, m.travel!);
          else if (m.type === 'hold') onHold?.(!!m.on);
          else if (m.type === 'failed') onFailed();
        }}
        drags={show.kind === 'globe' || show.kind === 'jigsaw'}
      />
      {zoom ? <ZoomKeys zoom={(k) => setStep({ type: 'zoom', k })} /> : null}
    </View>
  );
}

/** Both play at the same moment (docs/games-live.md). */
export function LiveBoard({
  game,
  seat,
  names,
  practice,
  maxHeight,
  onInput,
  listen,
  onHold,
}: LiveBoardProps) {
  const [open] = useState(() => ({ type: 'live', game, seat, names, practice, maxHeight }));
  const [none] = useState<object>({});
  return (
    <BoardFrame
      label={HUB_GAME_BY_ID[game]!.title}
      testID="live-board"
      first={() => open}
      updates={none}
      feed={(send) => listen?.((snap) => send({ type: 'snap', snap }))}
      onAction={(m) => onInput?.(m as Parameters<NonNullable<typeof onInput>>[0])}
      onNote={(m) => m.type === 'hold' && onHold?.(!!m.on)}
      drags
    />
  );
}
