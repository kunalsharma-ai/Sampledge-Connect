import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { AvatarArt, useAvatarMotion, usePublicAvatarLookup } from '../../lib/avatar';

/**
 * Someone in a call or a broadcast with the camera off: their 3D avatar, nodding along while
 * they speak, or `children` (their photo) when they have none or keep it out of lists.
 */
export function CameraOffAvatar({
  userId,
  name,
  size,
  speaking = false,
  children,
}: {
  userId: string;
  name: string;
  size: number;
  speaking?: boolean;
  children: ReactNode;
}) {
  const who = usePublicAvatarLookup([userId])(userId);
  const motion = useAvatarMotion();
  if (!who?.avatar?.body3d || !who.inLists) return children;
  return (
    <View style={[StyleSheet.absoluteFill, styles.floor]} pointerEvents="none">
      <AvatarArt
        spec={who.avatar}
        cutout
        pose="portrait"
        expression={speaking ? 'happy' : undefined}
        animate={speaking && motion ? 'nod' : 'none'}
        size={size}
        label={name}
      />
    </View>
  );
}

const styles = StyleSheet.create({ floor: { alignItems: 'center', justifyContent: 'flex-end' } });
