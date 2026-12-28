import {
  HTML_CARD_WIDTH,
  htmlCardDocument,
  htmlCardHeight,
  type HtmlCard,
} from '@sampledge/contracts';
import { memo, useMemo } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useWorkspace } from '../../state/AppProvider';

/**
 * An HTML card (docs/creative-studio.md → HTML cards) in a web view with scripts, storage and
 * file access switched off, that can go nowhere. The page inside carries its own strict policy.
 */
export const HtmlFrame = memo(function HtmlFrame({
  card,
  still,
}: {
  card: HtmlCard;
  still?: boolean;
}) {
  const { engine } = useWorkspace();
  const site = engine.siteUrl('');
  const html = useMemo(
    () => htmlCardDocument(card, { site, media: (p) => engine.serverUrl(p), still }),
    [card, engine, site, still],
  );
  return (
    <View
      pointerEvents={still ? 'none' : 'auto'}
      style={{
        aspectRatio: HTML_CARD_WIDTH / htmlCardHeight(card.shape),
        width: '100%',
        borderRadius: 14,
        overflow: 'hidden',
        backgroundColor: '#ffffff',
      }}
    >
      <WebView
        source={{ html, baseUrl: `${site}/` }}
        originWhitelist={['*']}
        javaScriptEnabled={false}
        domStorageEnabled={false}
        thirdPartyCookiesEnabled={false}
        allowFileAccess={false}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(r) => r.url === `${site}/` || r.url === 'about:blank'}
        scrollEnabled={!still}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      />
    </View>
  );
});
