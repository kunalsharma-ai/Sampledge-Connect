import type { CardDesign } from '@sampledge/contracts';
import { cardDocument } from '@sampledge/contracts/card-studio';
import { useMemo } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useWorkspace } from '../../state/AppProvider';

/**
 * A moving card (docs/creative-studio.md → Cards) in a web view with scripts switched off: the
 * same drawing as on the web. It opens when tapped, and can't leave this page.
 */
export function CardFrame({ card, onTouch }: { card: CardDesign; onTouch?: () => void }) {
  const { engine } = useWorkspace();
  const html = useMemo(
    () => cardDocument(card, { base: engine.siteUrl(''), media: (p) => engine.serverUrl(p) }),
    [card, engine],
  );
  return (
    <View style={{ aspectRatio: 3 / 4, width: '100%' }} onTouchEnd={onTouch}>
      <WebView
        source={{ html, baseUrl: engine.siteUrl('/') }}
        originWhitelist={['*']}
        javaScriptEnabled={false}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(r) => r.navigationType !== 'click'}
        scrollEnabled={false}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      />
    </View>
  );
}
