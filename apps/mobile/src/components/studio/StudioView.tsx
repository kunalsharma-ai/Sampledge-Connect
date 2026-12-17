import { studioSize } from '@sampledge/contracts';
import { STUDIO_RUNTIME_JS, studioRuntimeHtml } from '@sampledge/text-studio/runtime';
import {
  type ElementRef,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useApp } from '../../state/AppProvider';
import type { StudioViewHandle, StudioViewProps } from './types';

const HTML = studioRuntimeHtml(STUDIO_RUNTIME_JS);

/**
 * A Text & Status Studio design on the phone. The web renderer runs inside a WebView so
 * fonts, colours, animations and gestures match the web exactly (docs/text-studio.md).
 */
export const StudioView = forwardRef<StudioViewHandle, StudioViewProps>(
  function StudioView(p, ref) {
    const web = useRef<ElementRef<typeof WebView>>(null);
    const [loaded, setLoaded] = useState(false);
    const [reduced, setReduced] = useState(false);
    const base = useApp().session?.serverUrl ?? '';
    const waiters = useRef<((m: { dataUrl: string; mime: string } | Error) => void)[]>([]);
    const handlers = useRef(p);
    handlers.current = p;
    const { w, h } = studioSize(p.design);

    useEffect(() => {
      void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    }, []);
    const send = (msg: object) =>
      web.current?.injectJavaScript(
        `window.__studio&&window.__studio.receive(${JSON.stringify(msg)});true;`,
      );

    const init = useMemo(
      () => ({
        type: 'init',
        design: p.design,
        base,
        edit: !!p.edit,
        still: p.still ?? reduced,
        loop: p.loop ?? true,
        autoplay: p.playing ?? true,
        selectedId: p.selectedId ?? null,
        imageUrls: p.imageUrls,
      }),
      // Re-initialised only for these; the design and selection are sent as updates below.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [base, p.edit, p.still, reduced, p.loop],
    );
    useEffect(() => {
      if (loaded) send(init);
    }, [loaded, init]);
    useEffect(() => {
      if (loaded) send({ type: 'design', design: p.design });
    }, [loaded, p.design]);
    useEffect(() => {
      if (loaded) send({ type: 'select', id: p.selectedId ?? null });
    }, [loaded, p.selectedId]);
    useEffect(() => {
      if (loaded) send({ type: p.playing === false ? 'pause' : 'play' });
    }, [loaded, p.playing]);

    useImperativeHandle(ref, () => ({
      replay: () => send({ type: 'replay' }),
      exportAs: (format, width) =>
        new Promise((resolve, reject) => {
          waiters.current.push((m) => (m instanceof Error ? reject(m) : resolve(m)));
          send({ type: 'export', format, width });
        }),
    }));

    const onMessage = (e: WebViewMessageEvent) => {
      let m: { type: string; [k: string]: unknown };
      try {
        m = JSON.parse(e.nativeEvent.data);
      } catch {
        return;
      }
      const h = handlers.current;
      if (m.type === 'loaded') setLoaded(true);
      else if (m.type === 'select') h.onSelect?.((m.id as string | null) ?? null);
      else if (m.type === 'transform') h.onTransform?.(m.id as string, m.patch as never);
      else if (m.type === 'editText') h.onEditText?.(m.id as string);
      else if (m.type === 'end') h.onEnd?.();
      else if (m.type === 'exported')
        waiters.current.shift()?.({ dataUrl: m.dataUrl as string, mime: m.mime as string });
      else if (m.type === 'error') waiters.current.shift()?.(new Error(String(m.message)));
    };

    const words = p.design.layers
      .filter((l) => l.kind === 'text')
      .map((l) => l.text)
      .join('. ');
    return (
      <View
        pointerEvents={p.edit ? 'auto' : 'none'}
        style={[{ aspectRatio: w / h, overflow: 'hidden' }, p.style]}
        accessible={!p.edit}
        accessibilityLabel={words || 'Design'}
      >
        <WebView
          ref={web}
          source={{ html: HTML, baseUrl: base || undefined }}
          originWhitelist={['*']}
          onMessage={onMessage}
          scrollEnabled={false}
          javaScriptEnabled
          style={{ flex: 1, backgroundColor: 'transparent' }}
        />
      </View>
    );
  },
);
