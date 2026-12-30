import { LinearGradient } from 'expo-linear-gradient';
import { useSectionLook } from '../ui/section';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { ACCOUNT_STATUS_INFO } from '@sampledge/contracts';
import { useAvatarUri, usePresence } from '../state/hooks';
import { presenceLabelOf } from '../lib/presence';
import { PresenceBadge } from './PresenceBadge';
import { weights, mix } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';
import { useAccountStatus } from '../lib/accountStatus';
import { PersonPress } from './PersonLink';
import { AccountStatusIcon } from './safety/AccountStatus';

function initials(name: string): string {
  const parts = name.replace(/^#\s*/, '').trim().split(/\s+/);
  return (
    ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase() ||
    '?'
  );
}

/**
 * A person's photo when there is one, else initials on a gradient whose hue comes from the name,
 * so people are recognisable at a glance. A photo that fails to load (offline, not cached yet)
 * falls back to initials.
 */
export function Avatar({
  name,
  size = 44,
  channel = false,
  uri,
}: {
  name: string;
  size?: number;
  channel?: boolean;
  uri?: string | null;
}) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState<string | null>(null);
  // Channels wear the Community Hub section look (docs/section-looks.md).
  const channelLook = useSectionLook('channels');
  if (uri && !channel && failed !== uri)
    return (
      <Image
        source={{ uri }}
        onError={() => setFailed(uri)}
        accessibilityIgnoresInvertColors
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.colors.surfaceSunken,
        }}
      />
    );
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const t = (h % 100) / 100;
  const a = mix(theme.colors.accent, theme.colors.accentSecondary, t);
  const b = mix(theme.colors.accentSecondary, theme.colors.accent, t * 0.5);
  return (
    <LinearGradient
      colors={channel ? channelLook.stops : [a, b]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.base,
        { width: size, height: size, borderRadius: channel ? size * 0.3 : size / 2 },
      ]}
    >
      <View style={styles.sheen} />
      <Text
        style={{
          fontWeight: weights.semibold,
          fontSize: size * 0.38,
          color: channel ? '#fff' : theme.colors.onAccent,
        }}
      >
        {channel ? '#' : initials(name)}
      </Text>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  sheen: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    top: '-50%',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 999,
  },
});

/**
 * Avatar for a member: their profile photo, kept current, or initials, with their live
 * presence badge bottom-right (when they let you see it). `presence={false}` hides the badge.
 */
export function PersonAvatar({
  userId,
  name,
  size = 44,
  presence = true,
  uri: given,
  openProfile = false,
}: {
  userId: string | null | undefined;
  name: string;
  size?: number;
  presence?: boolean;
  /** Tap opens this person's profile card (only where the photo isn't inside another button). */
  openProfile?: boolean;
  /** A photo link you already have (Network people aren't in the workspace directory). */
  uri?: string | null;
}) {
  const mapped = useAvatarUri(userId);
  const uri = given ?? mapped;
  const view = usePresence(presence ? userId : null);
  // Suspended by SampConnect: the shield takes the place of the presence badge.
  const account = useAccountStatus(userId);
  const out = account && account.status !== 'lifted' ? account.status : null;
  const badge = Math.max(10, Math.round(size * 0.3));
  const photo = (
    <View style={{ width: size, height: size }}>
      <Avatar name={name} size={size} uri={uri} />
      {out ? (
        <View
          testID="account-status-badge"
          accessibilityLabel={ACCOUNT_STATUS_INFO[out].label}
          style={{ position: 'absolute', right: -badge * 0.3, bottom: -badge * 0.3 }}
        >
          <AccountStatusIcon status={out} size={Math.max(16, Math.round(size * 0.42))} />
        </View>
      ) : view?.status ? (
        <PresenceBadge
          status={view.status}
          size={badge}
          label={presenceLabelOf(view)}
          style={{ position: 'absolute', right: -badge * 0.18, bottom: -badge * 0.18 }}
        />
      ) : null}
    </View>
  );
  return openProfile ? (
    <PersonPress userId={userId} name={name}>
      {photo}
    </PersonPress>
  ) : (
    photo
  );
}
