import {
  HTML_CARD_WIDTH,
  htmlCardDocument,
  htmlCardHeight,
  type HtmlCard,
} from '@sampledge/contracts';
import { memo, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useWorkspace } from '../../state/AppProvider';

/** The phone app in a browser: the card in a frame that may do nothing at all. */
export const HtmlFrame = memo(function HtmlFrame({
  card,
  still,
}: {
  card: HtmlCard;
  still?: boolean;
}) {
  const { engine } = useWorkspace();
  const [width, setWidth] = useState(0);
  const html = useMemo(
    () =>
      htmlCardDocument(card, {
        site: engine.siteUrl(''),
        media: (p) => engine.serverUrl(p),
        still,
      }),
    [card, engine, still],
  );
  const height = htmlCardHeight(card.shape);
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{
        aspectRatio: HTML_CARD_WIDTH / height,
        width: '100%',
        borderRadius: 14,
        overflow: 'hidden',
        backgroundColor: '#ffffff',
      }}
    >
      <iframe
        title={card.title}
        srcDoc={html}
        sandbox=""
        style={{
          border: 0,
          position: 'absolute',
          width: HTML_CARD_WIDTH,
          height,
          transform: `scale(${width / HTML_CARD_WIDTH})`,
          transformOrigin: '0 0',
          pointerEvents: still ? 'none' : undefined,
        }}
      />
    </View>
  );
});
