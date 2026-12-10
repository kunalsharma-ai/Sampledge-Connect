import type { QrCardSvg } from '@sampledge/contracts';
import { forwardRef, type ComponentType, type Ref } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml, type XmlProps } from 'react-native-svg';
import type { PngSource } from '../../lib/scanCard';

// SvgXml hands every prop, `ref` included (React 19), to the Svg it draws, which can make a PNG.
const Xml = SvgXml as unknown as ComponentType<XmlProps & { ref?: Ref<PngSource> }>;

/** A rendered QR card (the same SVG the web app and downloads use), scaled to `width`. */
export const QrCardView = forwardRef<
  PngSource,
  { card: QrCardSvg; width: number; style?: StyleProp<ViewStyle>; label?: string }
>(function QrCardView({ card, width, style, label }, ref) {
  const height = (card.height / card.width) * width;
  return (
    <View
      style={[{ width, height }, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label ?? 'Your SampConnect QR code'}
    >
      <Xml ref={ref} xml={card.svg} width={width} height={height} />
    </View>
  );
});
