import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Avatar, PersonAvatar } from '../../components/Avatar';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { StatusLine } from '../../components/StatusLine';
import { Text } from '../../components/Text';
import { netErrorText } from '../../components/NetworkBits';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { openInAccount } from '../../lib/accountSwitch';
import { useFeatureShown } from '../../lib/features';
import { useInNetwork } from '../../state/useNetwork';
import { SideSwitch } from '../../components/SideSwitch';
import { useMenuSide } from '../../state/menuSide';
import { useProfile } from '../../state/hooks';
import { MODULES } from '../../state/modules';
import { usePlatformMe } from '../../components/PlatformBits';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { useT } from '@sampledge/i18n/react';
import { isWorkspaceOwner } from '@sampledge/contracts';
import { canAdmin, useWorkspaceAccess } from '../../state/useWorkspaceAccess';

/** Context drawer for everything that does not fit in the bottom bar. */
export default function More() {
  const { theme, org } = useTheme();
  const t = useT();
  const { session, sessionState, engineState, signOut, sessions } = useApp();
  const journey = useFeatureShown('journey.hub');
  const { selfId } = useWorkspace();
  const me = useProfile(selfId);
  const network = useInNetwork();
  const work = sessionState !== 'demo' && !sessions.isPersonal ? sessions.primary : null;
  const owner = !!work && isWorkspaceOwner(work.user.role);
  // Super admins the owner delegated powers to see the admin areas those powers cover.
  const access = useWorkspaceAccess();
  const role = work?.user.role;
  const can = (needs: Parameters<typeof canAdmin>[2]) =>
    owner || (!!work && canAdmin(access, role, needs));
  const [opening, setOpening] = useState(false);
  const [spaceError, setSpaceError] = useState<string | null>(null);

  // One app (docs/unified-app.md): no Work/Network switch. Work tools open in your
  // organization, People and communities in SampConnect Network (linked on first use).
  const go = async (to: 'work' | 'network', href: Href) => {
    if (!work) return router.push(href);
    setOpening(true);
    setSpaceError(null);
    try {
      await openInAccount(sessions, to, href);
    } catch (e) {
      setSpaceError(netErrorText(e));
    } finally {
      setOpening(false);
    }
  };
  // Work | Social (docs/navigation.md → "Work and Social"): this list shows the open side's
  // sections; Settings, Search and your account are on both.
  const side = useMenuSide();
  const showNetwork = (network || !!work) && side === 'social';
  const name =
    sessionState === 'demo'
      ? 'Demo user'
      : (me?.displayName ?? session?.user.displayName ?? 'Signed in');
  // The company's live name (renamed by the owner or SampConnect) before the session's copy.
  const company = org?.organizationName ?? session?.tenant.name ?? '';
  const sub =
    sessionState === 'demo'
      ? 'Local demo workspace, no server'
      : network
        ? `SampConnect Network · ${session?.user.email ?? ''}`
        : `${company} · ${session?.user.email ?? ''}`;

  const confirmSignOut = () => {
    const pending = engineState?.pending ?? 0;
    Alert.alert(
      'Sign out and remove local data?',
      pending > 0
        ? `${pending} message${pending === 1 ? ' is' : 's are'} still queued on this device and will be deleted. They have not reached the server.`
        : 'Cached conversations are removed from this device. They sync again when you sign back in.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
      ],
    );
  };

  // Client Inbox is no longer in the menus (its data stays; docs/unified-app.md).
  const groups: { title: string; keys: string[] }[] =
    !work && network
      ? [{ title: 'Collaborate', keys: ['knowledge', 'vault', 'saved'] }]
      : [
          {
            title: side === 'work' ? 'Work' : 'Shared',
            keys:
              side === 'work'
                ? [
                    'channels',
                    'meetings',
                    'projects',
                    'tasks',
                    'approvals',
                    'analytics',
                    'knowledge',
                    'vault',
                    'recordings',
                    'scheduled',
                    'saved',
                  ]
                : ['saved'],
          },
          {
            title: 'Discover',
            keys: ['search', ...(side === 'social' && !showNetwork ? ['insights'] : [])],
          },
          // Workspace admin, Integrations, Branding, Compliance and your connected apps are
          // in Settings now (docs/settings.md). The SampConnect console is a separate app.
        ];

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 120, gap: space.lg }}>
        <Pressable
          onPress={() => router.push({ pathname: '/person/[id]', params: { id: selfId } })}
          accessibilityRole="button"
          accessibilityLabel={`${name}. View and edit your profile`}
        >
          <Glass style={styles.profile}>
            <PersonAvatar userId={selfId} name={name} size={52} />
            <View style={{ flex: 1 }}>
              <Text variant="heading">{name}</Text>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {me?.title && !network ? `${me.title} · ${company}` : sub}
              </Text>
              <StatusLine userId={selfId} status={me?.userStatus} schedule={me?.dndSchedule} />
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textSubtle} />
          </Glass>
        </Pressable>

        {spaceError ? (
          <Text variant="label" tone="danger" style={{ marginLeft: space.xs }}>
            {spaceError}
          </Text>
        ) : null}
        {opening ? <ActivityIndicator color={theme.colors.accent} /> : null}

        {/* Work | Social, where the Work ⇄ Network switch was */}
        <SideSwitch />

        {side === 'work' ? (
          <Glass>
            <Row
              icon="radio-outline"
              title="Team status: who's available, busy, in a call or offline"
              onPress={() => void go('work', '/team-status')}
            />
          </Glass>
        ) : null}

        {side === 'social' ? (
          <Glass>
            <Row
              icon="calendar-number-outline"
              title="My Calendar: your own events, reminders and festivals"
              onPress={() => void go('work', '/my-calendy' as Href)}
            />
            {journey ? (
              <Row
                icon="leaf-outline"
                title="My Journey: your habits, goals and growth, private to you"
                onPress={() => router.push('/journey' as Href)}
                divider
              />
            ) : null}
            <Row
              icon="balloon-outline"
              title="Celebrations: birthdays, wishes and achievements"
              onPress={() => router.push('/celebrations')}
              divider
            />
            <Row
              icon="megaphone-outline"
              title="Publishing: post to Instagram, X, LinkedIn, YouTube and more at once"
              onPress={() => router.push('/publishing')}
              divider
            />
            <Row
              icon="happy-outline"
              title="Avatar Studio: create your avatar, outfits and stickers"
              onPress={() => router.push('/avatar')}
              divider
            />
            <Row
              icon="flame-outline"
              title="Streaks & Rewards: flames, missions, badges and leaderboards"
              onPress={() => router.push('/streaks')}
              divider
            />
            <Row
              icon="game-controller-outline"
              title="Games: daily challenges, play with colleagues and friends"
              onPress={() => router.push('/games')}
              divider
            />
            <Row
              icon="bulb-outline"
              title="Brain & Skills Arena: typing, maths, memory and logic practice"
              onPress={() => router.push('/brain')}
              divider
            />
          </Glass>
        ) : null}

        {side === 'social' ? (
          <View style={{ gap: space.sm }}>
            <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
              Posts
            </Text>
            <Glass>
              <Row icon="newspaper-outline" title="Feed" onPress={() => router.push('/posts')} />
              <Row
                icon="grid-outline"
                title="My content"
                onPress={() => router.push('/content')}
                divider
              />
              <Row
                icon="add-circle-outline"
                title="Create a post"
                onPress={() => router.push('/posts/new')}
                divider
              />
            </Glass>
          </View>
        ) : null}

        {showNetwork ? (
          <View style={{ gap: space.sm }}>
            <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
              People and communities
            </Text>
            <Glass>
              <Row
                icon="people-outline"
                title="People: find and connect with people outside your company"
                onPress={() => void go('network', '/people')}
              />
              <Row
                icon="trending-up-outline"
                title="Insights"
                onPress={() => void go('network', '/insights')}
                divider
              />
              <Row
                icon="person-add-outline"
                title="Invite someone"
                onPress={() => void go('network', '/network/invite')}
                divider
              />
              <Row
                icon="id-card-outline"
                title="Network profile and privacy"
                onPress={() => void go('network', '/network/profile')}
                divider
              />
              <Row
                icon="ban-outline"
                title="Blocked people"
                onPress={() => void go('network', '/network/blocked')}
                divider
              />
              <Row
                icon="radio-outline"
                title="Post a status"
                onPress={() => void go('network', '/network/status/new')}
                divider
              />
              <Row
                icon="people-circle-outline"
                title="Communities"
                onPress={() => void go('network', '/network/communities')}
                divider
              />
            </Glass>
          </View>
        ) : null}

        {groups.map((g) => (
          <View key={g.title} style={{ gap: space.sm }}>
            <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
              {g.title}
            </Text>
            <Glass>
              {g.keys.map((k, i) => {
                const m = MODULES.find((x) => x.key === k)!;
                const href = (
                  m.status === 'available' && m.href ? m.href : `/planned/${m.key}`
                ) as Href;
                return (
                  <Row
                    key={k}
                    icon={m.icon}
                    title={m.title}
                    planned={m.status === 'planned'}
                    onPress={() => void go('work', href)}
                    divider={i > 0}
                  />
                );
              })}
            </Glass>
          </View>
        ))}

        {/* One Settings area (docs/settings.md): account, privacy, appearance, notifications,
            calls, storage, connected apps, help and, for admins, the workspace. */}
        <Glass>
          <Row
            icon="settings-outline"
            title="Settings"
            subtitle={
              can(undefined)
                ? 'Account, privacy, notifications, apps and workspace admin'
                : 'Account, privacy, appearance, notifications, calls and storage'
            }
            onPress={() => router.push('/settings')}
          />
          <Row
            icon="help-buoy-outline"
            title="Help and guides"
            onPress={() => router.push('/help')}
            divider
          />
          <Row icon="log-out-outline" title="Sign out" danger onPress={confirmSignOut} divider />
        </Glass>
        <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
          SampConnect · One Workspace. Every Conversation. Connected.
        </Text>
      </ScrollView>
    </Screen>
  );

  function Row({
    icon,
    title,
    subtitle,
    onPress,
    planned,
    danger,
    divider,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    subtitle?: string;
    onPress: () => void;
    planned?: boolean;
    danger?: boolean;
    divider?: boolean;
  }) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          styles.row,
          divider && {
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.colors.border,
          },
          pressed && { backgroundColor: theme.colors.surfaceSunken },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${title}${planned ? ', planned' : ''}`}
      >
        <Ionicons
          name={icon}
          size={20}
          color={danger ? theme.colors.danger : theme.colors.accent}
        />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" tone={danger ? 'danger' : 'default'}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="meta" tone="subtle" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {planned ? (
          <View
            style={[styles.tag, { backgroundColor: alpha(theme.colors.accentSecondary, 0.14) }]}
          >
            <Text variant="meta" style={{ color: theme.colors.accentSecondary }}>
              Planned
            </Text>
          </View>
        ) : null}
        {!danger ? (
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textSubtle} />
        ) : null}
      </Pressable>
    );
  }
}

const styles = StyleSheet.create({
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
  },
  tag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
});
