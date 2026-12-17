import { Ionicons } from '@expo/vector-icons';
import { colleagueKey } from '@sampledge/contracts';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { openInAccount } from '../lib/accountSwitch';
import { useApp } from '../state/AppProvider';
import { useOtherAccount } from '../state/useOtherAccount';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/**
 * One chat per person (docs/unified-app.md). A colleague's SampConnect Network chat is folded
 * into your work chat with them in Messages. In the work chat this links to those earlier
 * Network messages; in the Network chat it continues in the work chat.
 */
export function SamePersonBanner({
  kind,
  memberIds,
  selfId,
}: {
  kind: string;
  memberIds: readonly string[];
  selfId: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { space: appSpace, sessions } = useApp();
  const { other, colleagues } = useOtherAccount(sessions, appSpace);
  const peer = kind === 'dm' ? memberIds.find((id) => id !== selfId) : undefined;

  const target = useMemo(() => {
    if (!peer) return null;
    if (appSpace === 'network') {
      const workId = colleagues.get(peer);
      return workId
        ? {
            text: 'You work together, so you have one chat: these are earlier messages.',
            action: 'Continue in your chat',
            open: () =>
              void openInAccount(sessions, 'work', {
                pathname: '/person/[id]',
                params: { id: workId },
              }),
          }
        : null;
    }
    if (other?.space !== 'network') return null;
    const twin = other.conversations.find(
      (x) =>
        x.lastMessageAt &&
        colleagueKey(
          {
            space: 'network',
            conversationId: x.conversationId,
            kind: x.kind,
            memberIds: x.memberIds,
            me: other.me,
          },
          colleagues,
        ) === peer,
    );
    return twin
      ? {
          text: 'Messages you exchanged through SampConnect Network are part of this chat.',
          action: 'See earlier messages',
          open: () =>
            void openInAccount(sessions, 'network', {
              pathname: '/conversation/[id]',
              params: { id: twin.conversationId },
            }),
        }
      : null;
  }, [peer, appSpace, colleagues, other, sessions]);

  if (!target) return null;
  return (
    <Pressable
      testID="same-person-banner"
      accessibilityRole="button"
      onPress={target.open}
      style={{
        marginHorizontal: space.md,
        marginBottom: space.xs,
        padding: space.sm,
        borderRadius: radius.md,
        backgroundColor: alpha(c.accent, 0.1),
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
      }}
    >
      <Ionicons
        name={appSpace === 'network' ? 'business-outline' : 'time-outline'}
        size={16}
        color={c.accent}
      />
      <View style={{ flex: 1 }}>
        <Text variant="label" tone="muted">
          {target.text}
        </Text>
        <Text variant="label" tone="accent" style={{ fontWeight: '700' }}>
          {target.action}
        </Text>
      </View>
    </Pressable>
  );
}
