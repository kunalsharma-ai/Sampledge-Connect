import { Ionicons } from '@expo/vector-icons';
import { isWorkspaceOwner, type MyNetworkProfile } from '@sampledge/contracts';
import { BRAND_GRADIENTS } from '@sampledge/design-tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { useT } from '@sampledge/i18n/react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { PersonAvatar } from '../../components/Avatar';
import { netErrorText } from '../../components/NetworkBits';
import { StatusLine } from '../../components/StatusLine';
import { Text } from '../../components/Text';
import { shareLink } from '../../lib/shareLink';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { openInAccount } from '../../lib/accountSwitch';
import { useProfile, useRichProfile } from '../../state/hooks';
import { ProfileCover } from '../../components/profile/ProfileCover';
import { useInNetwork, useNet } from '../../state/useNetwork';
import { alpha, radius, space } from '../../theme/themes';
import { ReturnToCall } from '../../calls/ReturnToCall';
import { useTheme } from '../../theme/ThemeProvider';
import { HeaderButton } from '../../ui/AppHeader';
import { PressableScale } from '../../ui/PressableScale';
import { canAdmin, useWorkspaceAccess } from '../../state/useWorkspaceAccess';

type IconName = keyof typeof Ionicons.glyphMap;

/** One row of My Space: `account` opens it in the account it lives in. */
interface Item {
  icon: IconName;
  title: string;
  href: Href;
  account?: 'work' | 'network';
}

/**
 * My Space: everything that is yours (docs/navigation.md → "Phone"). Who you are at the top,
 * then what you made and keep, your circles, and your account. Chats and the app's sections are
 * in Connect, so the two never mix.
 */
export default function ProfileTab() {
  const { theme, org } = useTheme();
  const c = theme.colors;
  const t = useT();
  const insets = useSafeAreaInsets();
  const { session, sessionState, sessions } = useApp();
  const { selfId } = useWorkspace();
  const network = useInNetwork();
  const demo = sessionState === 'demo';
  const me = useProfile(selfId);
  const net = useNet<MyNetworkProfile>(demo ? null : '/v1/network/me');
  const [shared, setShared] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [spaceError, setSpaceError] = useState<string | null>(null);
  const work = !demo && !sessions.isPersonal ? sessions.primary : null;

  const name = demo
    ? 'Demo user'
    : network
      ? (net.data?.displayName ?? session?.user.displayName ?? 'You')
      : (me?.displayName ?? session?.user.displayName ?? 'You');
  const headline = network
    ? net.data?.headline || null
    : [me?.title, org?.organizationName ?? session?.tenant.name].filter(Boolean).join(' · ') ||
      null;
  const handle = net.data?.handle ? `@${net.data.handle}` : null;
  const counts = net.data?.counts;
  const publicUrl = net.data?.publicUrl ?? null;
  const rich = useRichProfile(demo ? null : selfId);
  const openMe = () => router.push({ pathname: '/person/[id]', params: { id: selfId } });
  const owner = work ? isWorkspaceOwner(work.user.role) : false;
  const dual = !!work;
  // Super admins the owner delegated powers to (docs/workspace-admins.md).
  const access = useWorkspaceAccess();
  const superAdmin = !!work && canAdmin(access, work.user.role);

  const lists: { title: string; items: Item[] }[] = [
    {
      title: t('What you share and keep'),
      items: [
        { icon: 'newspaper-outline', title: t('My posts and media'), href: '/content' },
        { icon: 'bookmark-outline', title: t('Saved messages'), href: '/saved' },
        { icon: 'albums-outline', title: t('Saved items and reminders'), href: '/personal-items' },
        { icon: 'time-outline', title: t('Scheduled messages'), href: '/scheduled' },
        { icon: 'lock-closed-outline', title: t('My documents'), href: '/vault' as Href },
        { icon: 'happy-outline', title: t('My avatar'), href: '/avatar' as Href },
        { icon: 'flame-outline', title: t('Streaks and achievements'), href: '/streaks' as Href },
      ],
    },
    {
      title: t('Your circles'),
      items: [
        ...(network || dual
          ? [
              {
                icon: 'people-outline' as IconName,
                title: t('My connections'),
                href: '/people?tab=connections' as Href,
                account: 'network' as const,
              },
            ]
          : []),
        {
          icon: 'chatbubbles-outline',
          title: t('My groups and channels'),
          href: '/messages?filter=groups' as Href,
        },
        {
          icon: 'calendar-number-outline',
          title: t('My calendar and events'),
          href: '/my-calendy' as Href,
          account: 'work',
        },
      ],
    },
    {
      title: t('Account'),
      items: [
        ...(network
          ? [
              {
                icon: 'at-outline' as IconName,
                title: t('Connect ID and discovery'),
                href: '/network/profile' as Href,
              },
            ]
          : []),
        {
          icon: 'notifications-outline',
          title: t('Notifications'),
          href: '/settings/notifications',
        },
        { icon: 'color-palette-outline', title: t('Appearance'), href: '/settings/appearance' },
        {
          icon: 'shield-checkmark-outline',
          title: t('Privacy and security'),
          href: '/settings/security',
        },
        ...(network || dual
          ? [
              {
                icon: 'ban-outline' as IconName,
                title: t('Blocked people'),
                href: '/network/blocked' as Href,
                account: 'network' as const,
              },
            ]
          : []),
        // Everything else (and, for admins, the workspace) is in the one Settings area.
        {
          icon: 'settings-outline',
          title:
            owner || superAdmin
              ? t('Settings and workspace admin')
              : t('All settings and sign out'),
          href: '/settings',
        },
        { icon: 'help-buoy-outline', title: t('Help'), href: '/help' },
      ],
    },
  ];

  const share = async () => {
    if (!publicUrl) return;
    const r = await shareLink(publicUrl, `${name} on SampConnect`);
    setShared(r === 'copied' ? 'Profile link copied' : null);
  };
  const openItem = async (item: Item) => {
    if (!dual || !item.account) return router.push(item.href);
    setSpaceError(null);
    setOpening(true);
    try {
      await openInAccount(sessions, item.account, item.href);
    } catch (e) {
      setSpaceError(netErrorText(e));
    } finally {
      setOpening(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ReturnToCall underStatusBar />
      <ScrollView
        style={{ flex: 1, backgroundColor: c.background }}
        contentContainerStyle={{ paddingBottom: 120 }}
      >
        {/* Cover: your real cover picture (framed as you set it) once you have one */}
        {rich?.bannerUrl ? (
          <ProfileCover
            uri={rich.bannerUrl}
            framing={rich.bannerFraming}
            seed={name + selfId}
            onPress={openMe}
            testID="tab-profile-cover"
          >
            <View
              style={[
                styles.cover,
                { position: 'absolute', left: 0, right: 0, top: insets.top + space.sm },
              ]}
            >
              <View style={styles.coverBar}>
                <View style={{ flex: 1 }} />
                {publicUrl ? (
                  <HeaderButton
                    icon="share-outline"
                    label="Share profile"
                    onDark
                    onPress={() => void share()}
                  />
                ) : null}
                <HeaderButton
                  icon="create-outline"
                  label="Edit profile"
                  onDark
                  onPress={() => router.push('/profile/edit')}
                />
                <HeaderButton
                  icon="settings-outline"
                  label="Settings"
                  onDark
                  onPress={() => router.push('/settings')}
                />
              </View>
            </View>
          </ProfileCover>
        ) : (
          <LinearGradient
            colors={BRAND_GRADIENTS.aurora as unknown as [string, string, string]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.cover, { paddingTop: insets.top + space.sm, height: 150 + insets.top }]}
          >
            <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
              <Circle cx="88%" cy="20%" r="70" fill="rgba(255,255,255,0.10)" />
              <Circle cx="10%" cy="95%" r="90" fill="rgba(255,255,255,0.06)" />
              <Circle cx="70%" cy="80%" r="6" fill="#F5B43C" />
            </Svg>
            <View style={styles.coverBar}>
              <View style={{ flex: 1 }} />
              {publicUrl ? (
                <HeaderButton
                  icon="share-outline"
                  label="Share profile"
                  onDark
                  onPress={() => void share()}
                />
              ) : null}
              <HeaderButton
                icon="create-outline"
                label="Edit profile"
                onDark
                onPress={() => router.push('/profile/edit')}
              />
              <HeaderButton
                icon="settings-outline"
                label="Settings"
                onDark
                onPress={() => router.push('/settings')}
              />
            </View>
          </LinearGradient>
        )}

        {/* Identity */}
        <View style={styles.identity}>
          <View style={[styles.avatarRing, { backgroundColor: c.background }]}>
            <PressableScale
              onPress={openMe}
              accessibilityRole="button"
              accessibilityLabel="View your profile"
              testID="tab-profile-avatar"
            >
              <PersonAvatar userId={selfId} name={name} size={92} />
            </PressableScale>
          </View>
          <Text variant="title" style={{ marginTop: space.sm }} numberOfLines={1}>
            {name}
          </Text>
          {headline ? (
            <Text tone="muted" numberOfLines={2}>
              {headline}
            </Text>
          ) : null}
          {handle ? (
            <Text variant="label" tone="accent">
              {handle}
            </Text>
          ) : null}
          {!network ? (
            <StatusLine userId={selfId} status={me?.userStatus} schedule={me?.dndSchedule} />
          ) : null}
          {counts ? (
            <View style={styles.counts}>
              {(
                [
                  ['Connections', counts.connections, 'connections'],
                  ['Followers', counts.followers, 'followers'],
                  ['Following', counts.following, 'following'],
                ] as const
              ).map(([label, n, kind]) => (
                <PressableScale
                  key={label}
                  onPress={() =>
                    network
                      ? router.push({
                          pathname: '/people-list/[kind]',
                          params: { kind, userId: 'me' },
                        })
                      : router.push('/network/profile')
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`${n} ${label}`}
                  style={styles.count}
                >
                  <Text variant="heading" style={{ fontVariant: ['tabular-nums'] }}>
                    {n}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {label}
                  </Text>
                </PressableScale>
              ))}
            </View>
          ) : null}
          {/* Your account in one place: profile, Scan Profile and availability */}
          <View style={styles.buttons}>
            {(
              [
                ['View profile', 'person-circle-outline', openMe, 'me-view-profile', true],
                [
                  'Scan Profile',
                  'qr-code-outline',
                  () => router.push('/scan-profile'),
                  'me-scan-profile',
                  false,
                ],
                [
                  'Availability',
                  'radio-button-on-outline',
                  () => router.push('/settings/status'),
                  'me-availability',
                  false,
                ],
              ] as const
            ).map(([label, icon, onPress, testID, primary]) => (
              <PressableScale
                key={label}
                onPress={onPress}
                haptic
                testID={testID}
                accessibilityRole="button"
                style={[
                  styles.btn,
                  { backgroundColor: primary ? c.accent : alpha(c.accent, 0.12) },
                ]}
              >
                <Ionicons name={icon} size={16} color={primary ? c.onAccent : c.accent} />
                <Text
                  variant="label"
                  tone={primary ? undefined : 'accent'}
                  style={primary ? { color: c.onAccent } : undefined}
                >
                  {label}
                </Text>
              </PressableScale>
            ))}
          </View>
          {shared ? (
            <Text variant="meta" tone="accent">
              {shared}
            </Text>
          ) : null}
        </View>

        {opening || spaceError ? (
          <View style={styles.section}>
            {opening ? <ActivityIndicator color={c.accent} /> : null}
            {spaceError ? (
              <Text variant="label" tone="danger">
                {spaceError}
              </Text>
            ) : null}
          </View>
        ) : null}

        {lists.map((list) => (
          <View key={list.title} style={styles.section}>
            <Text variant="heading" accessibilityRole="header">
              {list.title}
            </Text>
            <View style={[styles.list, { backgroundColor: c.surface, borderColor: c.border }]}>
              {list.items.map((item, i) => (
                <PressableScale
                  key={item.title}
                  onPress={() => void openItem(item)}
                  scaleTo={0.98}
                  accessibilityRole="button"
                  style={[
                    styles.row,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                  ]}
                >
                  <Ionicons name={item.icon} size={20} color={c.accent} />
                  <Text variant="bodyStrong" style={{ flex: 1 }}>
                    {item.title}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
                </PressableScale>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { paddingHorizontal: space.lg },
  coverBar: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  identity: { alignItems: 'center', marginTop: -56, paddingHorizontal: space.lg, gap: 4 },
  avatarRing: { padding: 4, borderRadius: 60 },
  counts: { flexDirection: 'row', gap: space.xl, marginTop: space.md },
  count: { alignItems: 'center', minWidth: 72 },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.sm,
    marginTop: space.md,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 19,
  },
  section: { paddingHorizontal: space.lg, marginTop: space.xl, gap: space.sm },
  list: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
  },
});
