import { Ionicons } from '@expo/vector-icons';
import type { SectionId } from '@sampledge/design-tokens';
import { router, type Href } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useMissedCalls } from '../state/useCallLog';
import { useInNetwork, useNet } from '../state/useNetwork';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { GradientIcon } from './GradientIcon';
import { PressableScale } from './PressableScale';

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * Top of the Connect tab: a search pill and a row of round shortcuts (new chat, people and
 * requests, communities or channels, meetings), so starting a conversation is one tap.
 */
export function ConnectShortcuts() {
  const { theme } = useTheme();
  const c = theme.colors;
  const network = useInNetwork();
  const req = useNet<{ incoming: unknown[] }>(network ? '/v1/network/requests' : null);
  const requests = req.data?.incoming.length ?? 0;
  const missedCalls = useMissedCalls();
  const items: {
    key: string;
    label: string;
    icon: IconName;
    section: SectionId;
    href: Href;
    count?: number;
  }[] = [
    {
      key: 'new',
      label: 'New chat',
      icon: 'create',
      section: 'messages',
      href: '/new-conversation',
    },
    {
      key: 'calls',
      label: 'Calls',
      icon: 'call',
      section: 'calls',
      href: '/calls' as Href,
      count: missedCalls,
    },
    {
      key: 'contacts',
      label: 'Contacts',
      icon: 'book',
      section: 'calls',
      href: '/contacts' as Href,
    },
    {
      key: 'team',
      label: 'Team status',
      icon: 'radio',
      section: 'calls',
      href: '/team-status' as Href,
    },
    ...(network
      ? [
          {
            key: 'people',
            label: requests ? 'Requests' : 'People',
            icon: 'people' as const,
            section: 'network' as const,
            href: '/people' as Href,
            count: requests,
          },
          {
            key: 'comm',
            label: 'Communities',
            icon: 'people-circle' as const,
            section: 'communities' as const,
            href: '/network/communities' as Href,
          },
          {
            key: 'invite',
            label: 'Invite',
            icon: 'person-add' as const,
            section: 'network' as const,
            href: '/network/invite' as Href,
          },
        ]
      : [
          {
            key: 'channels',
            label: 'Channels',
            icon: 'grid' as const,
            section: 'communities' as const,
            href: '/channels' as Href,
          },
          {
            key: 'meet',
            label: 'Meet',
            icon: 'videocam' as const,
            section: 'meetings' as const,
            href: '/meetings' as Href,
          },
          {
            key: 'saved',
            label: 'Saved',
            icon: 'bookmark' as const,
            section: 'files' as const,
            href: '/saved' as Href,
          },
        ]),
  ];
  return (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      <PressableScale
        onPress={() => router.push('/search')}
        scaleTo={0.98}
        accessibilityRole="search"
        accessibilityLabel="Search chats, people and messages"
        style={[styles.search, { backgroundColor: c.surfaceSunken }]}
      >
        <Ionicons name="search" size={18} color={c.textSubtle} />
        <Text tone="subtle">Search chats, people and messages</Text>
      </PressableScale>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {items.map((i) => (
          <PressableScale
            key={i.key}
            onPress={() => router.push(i.href)}
            haptic
            accessibilityRole="button"
            accessibilityLabel={`${i.label}${i.count ? `, ${i.count}` : ''}`}
            style={styles.item}
          >
            <View>
              <GradientIcon
                sectionKey={SHORTCUT_SECTION[i.key] ?? i.section}
                icon={i.icon}
                size={50}
              />
              {i.count ? (
                <View style={[styles.count, { borderColor: c.background }]}>
                  <Text style={styles.countText}>{i.count}</Text>
                </View>
              ) : null}
            </View>
            <Text variant="meta" numberOfLines={1}>
              {i.label}
            </Text>
          </PressableScale>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    marginHorizontal: space.lg,
    height: 42,
    borderRadius: 21,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
  },
  row: { gap: space.lg, paddingHorizontal: space.lg },
  item: { alignItems: 'center', gap: 6, width: 68 },
  count: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    backgroundColor: '#F43F5E',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  countText: { color: '#fff', fontSize: 10, lineHeight: 12, fontWeight: '700' },
});

/** Each shortcut in the look of the section it opens (design-tokens section-identity.ts). */
const SHORTCUT_SECTION: Record<string, string> = {
  new: 'messages',
  calls: 'calls',
  contacts: 'contacts',
  people: 'people',
  comm: 'communities',
  invite: 'people',
  channels: 'channels',
  meet: 'meetings',
  saved: 'saved',
};
