import type { CardDesign } from '@sampledge/contracts';
import { cardDocument } from '@sampledge/contracts/card-studio';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useWorkspace } from '../../state/AppProvider';

/** The phone app in a browser: the card in a frame that may not run scripts. */
export function CardFrame({ card }: { card: CardDesign; onTouch?: () => void }) {
  const { engine } = useWorkspace();
  const html = useMemo(
    () => cardDocument(card, { base: engine.siteUrl(''), media: (p) => engine.serverUrl(p) }),
    [card, engine],
  );
  return (
    <View style={{ aspectRatio: 3 / 4, width: '100%' }}>
      <iframe
        title={card.title}
        srcDoc={html}
        sandbox="allow-same-origin"
        style={{ border: 0, width: '100%', height: '100%' }}
      />
    </View>
  );
}
