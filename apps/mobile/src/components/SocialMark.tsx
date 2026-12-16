import { SOCIAL_PLATFORM_BY_ID, type SocialPlatformId } from '@sampledge/contracts';
import { View } from 'react-native';
import { Text } from './Text';

/** A social platform's round mark (its colour and short letters; no trademarked logos). */
export function PlatformMark({ id, size = 32 }: { id: SocialPlatformId; size?: number }) {
  const p = SOCIAL_PLATFORM_BY_ID[id];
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
      <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * 0.34 }}>{p.mark}</Text>
    </View>
  );
}
