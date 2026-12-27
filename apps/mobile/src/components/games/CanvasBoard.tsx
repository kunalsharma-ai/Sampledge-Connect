import { GAMES_WITH_3D } from '@sampledge/game-boards/look';
import { BOARD_RUNTIME_JS, boardRuntimeHtml } from '@sampledge/game-boards/runtime';
import { type ElementRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { CanvasBoardProps, ChessTableProps, LudoBoardProps } from './canvasBoardTypes';

const FLAT = boardRuntimeHtml(BOARD_RUNTIME_JS);
let deep: string | null = null;
/** The page with the 3D scenes in it is bigger, so it is made only for games that have one. */
function pageFor(has3d: boolean): string {
  if (!has3d) return FLAT;
  deep ??= boardRuntimeHtml(
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@sampledge/game-boards/runtime-3d') as { BOARD_RUNTIME_3D_JS: string })
      .BOARD_RUNTIME_3D_JS,
  );
  return deep;
}

/** A board from @sampledge/game-boards in a WebView: the same one the web shows. */
function BoardFrame({
  first,
  updates,
  onAction,
  label,
  has3d = false,
  also,
  onThought,
}: {
  has3d?: boolean;
  /** The message that sets the board up; sent when the page is ready. */
  first: () => object | null;
  /** Sent whenever it changes, after the first. */
  updates: object;
  onAction: (a: unknown) => void;
  label: string;
  /** A second message, sent on its own when it changes. */
  also?: object | null;
  onThought?: (key: string, move: unknown) => void;
}) {
  const web = useRef<ElementRef<typeof WebView>>(null);
  const [ready, setReady] = useState(false);
  const [height, setHeight] = useState(0);
  const act = useRef(onAction);
  act.current = onAction;
  const send = (m: object) =>
    web.current?.injectJavaScript(
      `window.__board&&window.__board.receive(${JSON.stringify(m)});true;`,
    );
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
  const onMessage = (e: WebViewMessageEvent) => {
    let m: { type: string; action?: unknown; height?: number; key?: string; move?: unknown };
    try {
      m = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (m.type === 'ready') setReady(true);
    else if (m.type === 'act') act.current(m.action);
    else if (m.type === 'thought' && m.key) onThought?.(m.key, m.move);
    else if (m.type === 'size' && m.height) setHeight(m.height);
  };
  return (
    <View
      style={{ width: '100%', height: Math.max(height, 240) }}
      accessibilityLabel={label}
      testID="canvas-board"
    >
      <WebView
        ref={web}
        // An address of its own, so the sound choice is remembered on this phone.
        source={{ html: pageFor(has3d), baseUrl: 'https://localhost/' }}
        originWhitelist={['*']}
        onMessage={onMessage}
        scrollEnabled={false}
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
      has3d={GAMES_WITH_3D.includes(rules.split('/')[0]!)}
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
      has3d
      first={() => null}
      updates={msg}
      onAction={onMove}
      also={ask}
      onThought={onThought}
    />
  );
}
