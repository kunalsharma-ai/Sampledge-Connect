import { type ElementRef, forwardRef, useImperativeHandle, useRef } from 'react';
import { WebView } from 'react-native-webview';
import { useWorkspace } from '../../state/AppProvider';
import type { AvatarPageHandle, AvatarPageProps } from './avatarPageTypes';

/**
 * Our own page /avatar-view, which holds the 3D engine (docs/avatar-studio.md → The phone). It
 * has no account: it gets an avatar from the app and hands pictures or changes back.
 */
export const AvatarPage = forwardRef<AvatarPageHandle, AvatarPageProps>(function AvatarPage(
  { query = '', onNote, onFail },
  ref,
) {
  const { engine } = useWorkspace();
  const web = useRef<ElementRef<typeof WebView>>(null);
  const address = engine.siteUrl(`/avatar-view${query}`);
  useImperativeHandle(ref, () => ({
    tell: (m) =>
      web.current?.injectJavaScript(
        `window.postMessage(${JSON.stringify(JSON.stringify(m))},'*');true;`,
      ),
  }));
  return (
    <WebView
      ref={web}
      source={{ uri: address }}
      originWhitelist={['http://*', 'https://*']}
      onShouldStartLoadWithRequest={(r) => r.url === address || r.url === 'about:blank'}
      setSupportMultipleWindows={false}
      // 3D pieces and finished pictures are kept, so the next time is quick.
      cacheEnabled
      domStorageEnabled
      onMessage={(e) => {
        if (e.nativeEvent.url.startsWith(engine.siteUrl('/avatar-view')))
          onNote(JSON.parse(e.nativeEvent.data));
      }}
      onError={onFail}
      onHttpError={(e) => e.nativeEvent.url === address && onFail()}
      onContentProcessDidTerminate={onFail}
      onRenderProcessGone={onFail}
      style={{ flex: 1, backgroundColor: 'transparent' }}
    />
  );
});
