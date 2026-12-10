import { mediaLookMatrix, type MediaLook } from '@sampledge/contracts';
import { useId, useState } from 'react';
import { Image, View, type ImageStyle, type StyleProp } from 'react-native';
import Svg, { Defs, FeColorMatrix, Filter, Image as SvgImage } from 'react-native-svg';

/**
 * A post photo with its colour edits (filter and adjustments), drawn through the same SVG
 * colour matrix the web app uses, so a photo looks the same everywhere. Without edits it is a
 * plain Image.
 */
export function LookImage({
  uri,
  look,
  style,
  accessibilityLabel,
  contain,
}: {
  uri: string;
  look: MediaLook | null | undefined;
  style?: StyleProp<ImageStyle>;
  accessibilityLabel?: string;
  contain?: boolean;
}) {
  const matrix = mediaLookMatrix(look);
  const fid = `look${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  if (!matrix)
    return (
      <Image
        source={{ uri }}
        style={style}
        resizeMode={contain ? 'contain' : 'cover'}
        accessibilityLabel={accessibilityLabel}
      />
    );
  return (
    <View
      style={[style as never, { overflow: 'hidden' }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {box ? (
        <Svg width={box.w} height={box.h}>
          <Defs>
            <Filter id={fid}>
              <FeColorMatrix type="matrix" values={matrix} />
            </Filter>
          </Defs>
          <SvgImage
            href={uri}
            width={box.w}
            height={box.h}
            preserveAspectRatio={contain ? 'xMidYMid meet' : 'xMidYMid slice'}
            filter={`url(#${fid})`}
          />
        </Svg>
      ) : null}
    </View>
  );
}
