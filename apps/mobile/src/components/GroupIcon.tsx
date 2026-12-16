import {
  apiUrl,
  groupIconColor,
  type ConversationKind,
  type GroupIcon,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, Text as RNText } from 'react-native';
import { useApp } from '../state/AppProvider';
import { Avatar } from './Avatar';

/** A local draft (not uploaded yet): an emoji, or a photo as a data/file URL. */
export type GroupIconDraft =
  { kind: 'emoji'; emoji: string; color: string } | { kind: 'image'; image: string } | null;

/**
 * A group's icon (docs/groups.md): a photo or picture, or an emoji on a colour. Without one,
 * the usual initials tile.
 */
export function GroupIconView({
  icon,
  name,
  kind = 'group',
  size = 44,
}: {
  icon: GroupIcon | GroupIconDraft | undefined;
  name: string;
  kind?: ConversationKind;
  size?: number;
}) {
  const { session } = useApp();
  if (icon?.kind === 'emoji') {
    const c = groupIconColor(icon.color);
    return (
      <LinearGradient
        colors={[c.from, c.to]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
        }}
        testID="group-icon"
      >
        <RNText style={{ fontSize: Math.round(size * 0.5) }} accessibilityElementsHidden>
          {icon.emoji}
        </RNText>
      </LinearGradient>
    );
  }
  if (icon?.kind === 'image') {
    const uri =
      'image' in icon
        ? icon.image
        : icon.url.startsWith('/') && session?.serverUrl
          ? apiUrl(session.serverUrl, icon.url)
          : icon.url;
    return (
      <Image
        source={{ uri }}
        accessibilityIgnoresInvertColors
        testID="group-icon"
        style={{ width: size, height: size, borderRadius: size / 2 }}
      />
    );
  }
  return <Avatar name={name} size={size} channel={kind.startsWith('channel')} />;
}
