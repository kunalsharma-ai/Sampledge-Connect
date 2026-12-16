import { Ionicons } from '@expo/vector-icons';
import { isWorkspaceOwner, type MyNetworkProfile } from '@sampledge/contracts';
import { BRAND_GRADIENTS, type SectionId } from '@sampledge/design-tokens';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { PersonAvatar } from '../../components/Avatar';
import { netErrorText } from '../../components/NetworkBits';
import { StatusLine } from '../../components/StatusLine';
import { Text } from '../../components/Text';
import { shareLink } from '../../lib/shareLink';
import { devicePlatform, useApp, useWorkspace } from '../../state/AppProvider';
import { useProfile, useRichProfile } from '../../state/hooks';
import { ProfileCover } from '../../components/profile/ProfileCover';
import { MODULES } from '../../state/modules';
import { useInNetwork, useNet } from '../../state/useNetwork';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { GradientIcon } from '../../ui/GradientIcon';
import { HeaderButton } from '../../ui/AppHeader';
import { PressableScale } from '../../ui/PressableScale';
import { canAdmin, useWorkspaceAccess } from '../../state/useWorkspaceAccess';

type IconName = keyof typeof Ionicons.glyphMap;
interface Tile {
  key: string;
  title: string;
  icon: IconName;
  section: SectionId;
  href: Href;
}

const moduleHref = (key: string): Href | null => {
  const m = MODULES.find((x) => x.key === key);
  return m && m.status === 'available' && m.href ? (m.href as Href) : null;
};

/**
 * Profile: who you are (cover, photo, name, headline, status, counts), quick actions, your
 * spaces and tools as a grid of tiles, and the settings people actually open. Everything
 * else stays one tap away under "All settings and tools".
 */
export default function ProfileTab() {
  const { theme } = useTheme();
  const c = theme.colors;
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
    : [me?.title, session?.tenant.name].filter(Boolean).join(' · ') || null;
  const handle = net.data?.handle ? `@${net.data.handle}` : null;
  const counts = net.data?.counts;
  const publicUrl = net.data?.publicUrl ?? null;
  const rich = useRichProfile(demo ? null : selfId);
  const openMe = () => router.push({ pathname: '/person/[id]', params: { id: selfId } });
  const owner = !network && isWorkspaceOwner(session?.user.role);
  const access = useWorkspaceAccess();
  const superAdmin = !network && canAdmin(access, session?.user.role);
  const aiAdmin = !network && canAdmin(access, session?.user.role, ['ai.manage']);

  const tiles: Tile[] = [
    { key: 'day', title: 'Your day', icon: 'sunny', section: 'home', href: '/your-day' },
    ...(network
      ? ([
          { key: 'people', title: 'People', icon: 'people', section: 'network', href: '/people' },
          {
            key: 'comm',
            title: 'Communities',
            icon: 'people-circle',
            section: 'communities',
            href: '/network/communities',
          },
          {
            key: 'invite',
            title: 'Invite',
            icon: 'person-add',
            section: 'network',
            href: '/network/invite',
          },
        ] as Tile[])
      : (
          [
            ['meetings', 'Meetings', 'videocam', 'meetings'],
            ['tasks', 'Tasks', 'checkbox', 'tasks'],
            ['inbox', 'Inbox', 'mail', 'inbox'],
            ['channels', 'Channels', 'grid', 'messages'],
            ['files', 'Files', 'folder', 'files'],
            ['recordings', 'Recordings', 'recording', 'calls'],
            ['ai', 'Assistant', 'sparkles', 'ai'],
            ['admin', 'Admin', 'shield-checkmark', 'settings'],
          ] as const
        ).flatMap(([key, title, icon, section]): Tile[] => {
          // AI and admin: the owner, or a super admin given those powers (server enforces).
          if (key === 'ai' && !(owner || aiAdmin)) return [];
          if (key === 'admin' && !(owner || superAdmin)) return [];
          const href = moduleHref(key);
          return href ? [{ key, title, icon, section, href }] : [];
        })),
    {
      key: 'contacts',
      title: 'Contacts',
      icon: 'book',
      section: 'calls',
      href: '/contacts' as Href,
    },
    { key: 'saved', title: 'Saved', icon: 'bookmark', section: 'files', href: '/saved' },
    { key: 'help', title: 'Help', icon: 'help-buoy', section: 'settings', href: '/help' },
  ];

  const settings: { icon: IconName; title: string; href: Href }[] = [
    ...(network
      ? [
          {
            icon: 'at-outline' as IconName,
            title: 'Connect ID and discovery',
            href: '/network/profile' as Href,
          },
        ]
      : []),
    { icon: 'color-palette-outline', title: 'Appearance and theme', href: '/settings/appearance' },
    { icon: 'chatbubbles-outline', title: 'Chat theme', href: '/settings/chat-theme' },
    { icon: 'notifications-outline', title: 'Notifications', href: '/settings/notifications' },
    { icon: 'lock-closed-outline', title: 'Privacy and security', href: '/settings/security' },
    { icon: 'cloud-offline-outline', title: 'Offline and storage', href: '/settings/storage' },
    { icon: 'diamond-outline', title: 'Plan and usage', href: '/settings/plan' },
  ];

  const share = async () => {
    if (!publicUrl) return;
    const r = await shareLink(publicUrl, `${name} on SampConnect`);
    setShared(r === 'copied' ? 'Profile link copied' : null);
  };
  const switchSpace = async () => {
    setSpaceError(null);
    if (network) return void sessions.openWork();
    setOpening(true);
    try {
      await sessions.openNetwork({
        name: Constants.deviceName ?? `${Platform.OS} device`,
        platform: devicePlatform,
      });
    } catch (e) {
      setSpaceError(netErrorText(e));
    } finally {
      setOpening(false);
    }
  };

  return (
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
                label="All settings and tools"
                onDark
                onPress={() => router.push('/more')}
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
              label="All settings and tools"
              onDark
              onPress={() => router.push('/more')}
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
              style={[styles.btn, { backgroundColor: primary ? c.accent : alpha(c.accent, 0.12) }]}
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

      {/* Space switch */}
      {work ? (
        <View style={styles.section}>
          <PressableScale
            onPress={() => void switchSpace()}
            disabled={opening}
            accessibilityRole="button"
            accessibilityLabel={
              network ? `Switch to Work: ${work.tenant.name}` : 'Switch to your personal network'
            }
            style={[styles.switch, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            <GradientIcon
              section={network ? 'home' : 'network'}
              icon={network ? 'business' : 'globe'}
              size={38}
            />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">
                {network ? `Switch to Work: ${work.tenant.name}` : 'Switch to Network'}
              </Text>
              <Text variant="meta" tone="muted">
                {network
                  ? 'Back to your organization'
                  : 'Your personal account: friends, follows, communities'}
              </Text>
            </View>
            {opening ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <Ionicons name="swap-horizontal" size={20} color={c.textSubtle} />
            )}
          </PressableScale>
          {spaceError ? (
            <Text variant="label" tone="danger">
              {spaceError}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Tools grid */}
      <View style={styles.section}>
        <Text variant="overline" tone="subtle">
          Your space
        </Text>
        <View style={styles.grid}>
          {tiles.map((t) => (
            <View key={t.key} style={styles.cell}>
              <PressableScale
                onPress={() => router.push(t.href)}
                haptic
                accessibilityRole="button"
                accessibilityLabel={t.title}
                style={styles.tile}
              >
                <GradientIcon
                  sectionKey={HUB_SECTION[t.key] ?? t.section}
                  icon={t.icon}
                  size={46}
                />
                <Text variant="meta" numberOfLines={1} style={{ textAlign: 'center' }}>
                  {t.title}
                </Text>
              </PressableScale>
            </View>
          ))}
        </View>
      </View>

      {/* Settings */}
      <View style={styles.section}>
        <Text variant="overline" tone="subtle">
          Settings
        </Text>
        <View style={[styles.list, { backgroundColor: c.surface, borderColor: c.border }]}>
          {settings.map((s, i) => (
            <PressableScale
              key={s.title}
              onPress={() => router.push(s.href)}
              scaleTo={0.98}
              accessibilityRole="button"
              style={[
                styles.row,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <Ionicons name={s.icon} size={20} color={c.accent} />
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {s.title}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
            </PressableScale>
          ))}
          <PressableScale
            onPress={() => router.push('/more')}
            scaleTo={0.98}
            accessibilityRole="button"
            style={[
              styles.row,
              { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
            ]}
          >
            <Ionicons name="apps-outline" size={20} color={c.accent} />
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              All settings and tools
            </Text>
            <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
          </PressableScale>
        </View>
      </View>
    </ScrollView>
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
  switch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space.xs },
  cell: { width: '25%', padding: space.xs },
  tile: { alignItems: 'center', gap: 6, paddingVertical: space.sm },
  list: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
  },
});

/** Each hub tile in the look of the section it opens (design-tokens section-identity.ts). */
const HUB_SECTION: Record<string, string> = {
  day: 'home',
  people: 'people',
  comm: 'communities',
  invite: 'people',
  contacts: 'contacts',
  saved: 'saved',
  help: 'help',
};
