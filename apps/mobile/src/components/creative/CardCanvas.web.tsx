import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useWorkspace } from '../../state/AppProvider';
import { CANVAS_PAGE, canvasDraw, readNote, type CanvasProps } from './cardCanvas';

/** The phone app in a browser: the same page in a frame. */
export function CardCanvas(p: CanvasProps) {
  const { engine } = useWorkspace();
  const frame = useRef<HTMLIFrameElement>(null);
  const live = useRef(p);
  live.current = p;
  const [ready, setReady] = useState(false);
  const { card, page, selected } = p;
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source === frame.current?.contentWindow && readNote(e.data, live.current))
        setReady(true);
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  useEffect(() => {
    const w = frame.current?.contentWindow as unknown as {
      __card?: { draw: (m: object) => void };
    } | null;
    if (ready)
      w?.__card?.draw(
        canvasDraw({ card, page, selected }, engine.siteUrl(''), (x) => engine.serverUrl(x)),
      );
  }, [ready, card, page, selected, engine]);
  return (
    <View style={{ aspectRatio: 3 / 4, width: '100%' }} testID="card-canvas">
      <iframe
        ref={frame}
        title="Card"
        srcDoc={CANVAS_PAGE}
        style={{ border: 0, width: '100%', height: '100%' }}
      />
    </View>
  );
}
