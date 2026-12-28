import { type ElementRef, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useWorkspace } from '../../state/AppProvider';
import { CANVAS_PAGE, canvasDraw, readNote, type CanvasProps } from './cardCanvas';

/** Where a card is made: drag, pinch and turn with your fingers. */
export function CardCanvas(p: CanvasProps) {
  const { engine } = useWorkspace();
  const web = useRef<ElementRef<typeof WebView>>(null);
  const [ready, setReady] = useState(false);
  const { card, page, selected } = p;
  useEffect(() => {
    if (!ready) return;
    const m = canvasDraw({ card, page, selected }, engine.siteUrl(''), (x) => engine.serverUrl(x));
    web.current?.injectJavaScript(`window.__card.draw(${JSON.stringify(m)});true;`);
  }, [ready, card, page, selected, engine]);
  return (
    <View style={{ aspectRatio: 3 / 4, width: '100%' }} testID="card-canvas">
      <WebView
        ref={web}
        source={{ html: CANVAS_PAGE, baseUrl: engine.siteUrl('/') }}
        originWhitelist={['*']}
        scrollEnabled={false}
        onMessage={(e) => {
          if (readNote(e.nativeEvent.data, p)) setReady(true);
        }}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      />
    </View>
  );
}
