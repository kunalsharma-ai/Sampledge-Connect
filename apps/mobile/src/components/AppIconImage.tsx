import { appIconSvg } from '@sampledge/design-tokens';
import { useMemo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

/** A SampConnect icon variation, drawn from the same design as the shipped PNGs. */
export function AppIconImage({ id, size = 56 }: { id: string; size?: number }) {
  const xml = useMemo(() => appIconSvg(id, { size }), [id, size]);
  return (
    <View style={{ width: size, height: size }} accessibilityIgnoresInvertColors>
      <SvgXml xml={xml} width={size} height={size} />
    </View>
  );
}
