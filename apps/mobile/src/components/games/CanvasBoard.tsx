import { BOARD_RUNTIME_JS, boardRuntimeHtml } from '@sampledge/game-boards/runtime';
import { type ElementRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { CanvasBoardProps, LudoBoardProps } from './canvasBoardTypes';

const HTML = boardRuntimeHtml(BOARD_RUNTIME_JS);

/** A board from @sampledge/game-boards in a WebView: the same one the web shows. */
function BoardFrame({
  first,
  updates,
  onAction,
  label,
}: {
  /** The message that sets the board up; sent when the page is ready. */
  first: () => object | null;
  /** Sent whenever it changes, after the first. */
  updates: object;
  onAction: (a: unknown) => void;
  label: string;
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
  const onMessage = (e: WebViewMessageEvent) => {
    let m: { type: string; action?: unknown; height?: number };
    try {
      m = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (m.type === 'ready') setReady(true);
    else if (m.type === 'act') act.current(m.action);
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
        source={{ html: HTML, baseUrl: 'https://localhost/' }}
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
