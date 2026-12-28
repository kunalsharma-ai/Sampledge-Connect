import {
  BRAND_ICONS,
  SOCIAL_PLATFORM_BY_ID,
  type SocialNetwork,
  type SocialPlatformId,
} from '@sampledge/contracts';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from './Text';

/** A platform's own glyph on its colour; the few without one keep their letters. */
export function PlatformMark({ id, size = 32 }: { id: SocialPlatformId; size?: number }) {
  const p = SOCIAL_PLATFORM_BY_ID[id];
  const glyph = BRAND_ICONS[(id === 'whatsapp_channel' ? 'whatsapp' : id) as SocialNetwork];
  const ink = p.color === '#FFFC00' ? '#111' : '#fff';
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: p.color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {glyph ? (
        <Svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24">
          <Path d={glyph.path} fill={ink} />
        </Svg>
      ) : (
        <Text style={{ color: ink, fontWeight: '800', fontSize: size * 0.34 }}>{p.mark}</Text>
      )}
    </View>
  );
}
