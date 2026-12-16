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
import { useInNetwork } from '../../state/useNetwork';
import { useProfile } from '../../state/hooks';
import { MODULES } from '../../state/modules';
import { useComplianceMe } from '../../components/ComplianceBits';
import { usePlatformMe } from '../../components/PlatformBits';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { useT } from '@sampledge/i18n/react';
import { isWorkspaceOwner } from '@sampledge/contracts';

/** Context drawer for everything that does not fit in the bottom bar. */
export default function More() {
  const { theme } = useTheme();
  const t = useT();
  const { session, sessionState, engineState, signOut, sessions } = useApp();
  const { selfId } = useWorkspace();
  const me = useProfile(selfId);
  const network = useInNetwork();
  const work = sessionState !== 'demo' && !sessions.isPersonal ? sessions.primary : null;
  const owner = !!work && isWorkspaceOwner(work.user.role);
  const compliance = useComplianceMe(!network && sessionState !== 'demo');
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
  const showNetwork = network || !!work;
  const name =
    sessionState === 'demo'
      ? 'Demo user'
      : (me?.displayName ?? session?.user.displayName ?? 'Signed in');
  const sub =
    sessionState === 'demo'
      ? 'Local demo workspace, no server'
      : network
        ? `SampConnect Network · ${session?.user.email ?? ''}`
        : `${session?.tenant.name ?? ''} · ${session?.user.email ?? ''}`;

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
      ? [{ title: 'Collaborate', keys: ['saved'] }]
      : [
          {
            title: 'Collaborate',
            keys: [
              'channels',
              'projects',
              'meetings',
              'saved',
              'scheduled',
              'recordings',
              'files',
              'tasks',
            ],
          },
          { title: 'Discover', keys: ['search', ...(owner ? ['ai'] : []), 'insights'] },
          // Admin areas are the workspace owner's only (the server refuses everyone else too).
          // The SampConnect console (Super admin) is a separate app, not part of a workspace.
          ...(owner
            ? [{ title: 'Workspace admin', keys: ['admin', 'integrations', 'branding'] }]
            : []),
          ...(compliance ? [{ title: 'Compliance', keys: ['compliance'] }] : []),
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
                {me?.title && !network ? `${me.title} · ${session?.tenant.name ?? ''}` : sub}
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

        <Glass>
          <Row
            icon="radio-outline"
            title="Team status: who's available, busy, in a call or offline"
            onPress={() => router.push('/team-status')}
          />
        </Glass>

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

        <View style={{ gap: space.sm }}>
          <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
            Settings
          </Text>
          <Glass>
            <Row
              icon="sparkles-outline"
              title="Edit profile: cover, mood, birthday, socials, privacy"
              onPress={() => router.push('/profile/edit')}
            />
            <Row
              icon="balloon-outline"
              title="Celebrations: birthdays, wishes and achievements"
              onPress={() => router.push('/celebrations')}
            />
            <Row
              icon="game-controller-outline"
              title="Games: daily challenges, play with colleagues and friends"
              onPress={() => router.push('/games')}
            />
            {network ? (
              <Row
                icon="at-outline"
                title="Connect ID and discovery"
                onPress={() => router.push('/network/profile')}
                divider
              />
            ) : (
              <>
                <Row
                  icon="person-circle-outline"
                  title="Work details and time zone"
                  onPress={() => router.push('/settings/profile')}
                  divider
                />
                <Row
                  icon="happy-outline"
                  title="Status and quiet hours"
                  onPress={() => router.push('/settings/status')}
                  divider
                />
              </>
            )}
            <Row
              icon="color-palette-outline"
              title="Appearance & Personalisation"
              onPress={() => router.push('/settings/appearance')}
              divider
            />
            <Row
              icon="language-outline"
              title={t('Language')}
              onPress={() => router.push('/settings/language')}
              divider={!network}
            />
            <Row
              icon="chatbubbles-outline"
              title="Chat themes"
              onPress={() => router.push('/settings/chat-theme')}
              divider
            />
            <Row
              icon="apps-outline"
              title="App icon"
              onPress={() => router.push('/settings/app-icon')}
              divider
            />
            {network ? null : (
              <Row
                icon="person-circle-outline"
                title="Call background"
                onPress={() => router.push('/settings/call-background')}
                divider
              />
            )}
            <Row
              icon="musical-notes-outline"
              title="Ringtones and calls"
              onPress={() => router.push('/settings/call-sounds')}
              divider
            />
            <Row
              icon="notifications-outline"
              title="Notifications"
              onPress={() => router.push('/settings/notifications')}
              divider
            />
            {network ? null : (
              <Row
                icon="time-outline"
                title="Working hours"
                onPress={() => router.push('/settings/working-hours')}
                divider
              />
            )}
            <Row
              icon="phone-portrait-outline"
              title="Devices"
              onPress={() => router.push('/settings/devices')}
              divider
            />
            {work ? (
              <Row
                icon="key-outline"
                title="Password"
                onPress={() => router.push('/settings/password')}
                divider
              />
            ) : null}
            <Row
              icon="help-buoy-outline"
              title="Help center"
              onPress={() => router.push('/help')}
              divider
            />
            <Row
              icon="cloud-offline-outline"
              title="Offline & storage"
              onPress={() => router.push('/settings/storage')}
              divider
            />
            <Row icon="log-out-outline" title="Sign out" danger onPress={confirmSignOut} divider />
          </Glass>
        </View>
        <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
          SampConnect · One Workspace. Every Conversation. Connected.
        </Text>
      </ScrollView>
    </Screen>
  );

  function Row({
    icon,
    title,
    onPress,
    planned,
    danger,
    divider,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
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
        <Text variant="bodyStrong" tone={danger ? 'danger' : 'default'} style={{ flex: 1 }}>
          {title}
        </Text>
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
