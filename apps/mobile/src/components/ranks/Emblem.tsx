import { rankEmblem, type RankSystem } from '@sampledge/contracts';
import { memo, useId } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

/** A rank's emblem, the same drawing as on the web (docs/player-ranks.md → Emblems). */
export const Emblem = memo(function Emblem({
  system,
  art,
  size,
  locked,
}: {
  system: RankSystem | 'streak';
  art: number;
  size: number;
  locked?: boolean;
}) {
  const id = `rank${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View
      style={{ width: size, height: size, opacity: locked ? 0.35 : 1 }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SvgXml xml={rankEmblem(system, art, id)} width={size} height={size} />
    </View>
  );
});
