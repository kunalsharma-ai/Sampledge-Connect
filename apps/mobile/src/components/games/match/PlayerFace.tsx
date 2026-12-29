import type { PlayerAvatar, PlayerRecord } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, StyleSheet, View } from 'react-native';
import { AvatarArt } from '../../../lib/avatar';
import { Text } from '../../Text';

/**
 * How a player looks to people who may not know them (docs/multiplayer.md → Player cards): their
 * photo if they switched it on, the avatar they made, or one drawn from their player id. Never a
 * link to a profile.
 */
export function PlayerFace({
  avatar,
  name,
  size = 48,
}: {
  avatar: PlayerAvatar;
  name: string;
  size?: number;
}) {
  return (
    <LinearGradient
      colors={[avatar.from, avatar.to]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.face, { width: size, height: size, borderRadius: size / 2 }]}
      testID="player-face"
    >
      {avatar.photo ? (
        <Image
          source={{ uri: avatar.photo }}
          accessibilityLabel={name}
          style={{ width: size, height: size }}
        />
      ) : avatar.spec ? (
        <AvatarArt spec={avatar.spec} size={size} label={name} />
      ) : (
        <View accessibilityLabel={name} accessibilityRole="image">
          <Text style={{ fontSize: size * 0.52, lineHeight: size * 0.68 }}>{avatar.emoji}</Text>
        </View>
      )}
    </LinearGradient>
  );
}

/** "12 wins · 60%", or that they are new to this game. */
export function recordLine(r: PlayerRecord): string {
  if (!r.played) return 'New to this game';
  return `${r.wins} win${r.wins === 1 ? '' : 's'} · ${Math.round((r.wins / r.played) * 100)}% of ${r.played}`;
}

const styles = StyleSheet.create({
  face: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
