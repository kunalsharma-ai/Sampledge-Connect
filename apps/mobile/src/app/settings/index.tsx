import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useT } from '@sampledge/i18n/react';
import { isWorkspaceOwner } from '@sampledge/contracts';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useApp } from '../../state/AppProvider';
import { useInNetwork } from '../../state/useNetwork';
import { useComplianceMe } from '../../components/ComplianceBits';
import { canAdmin, useWorkspaceAccess } from '../../state/useWorkspaceAccess';
import { useBusinessMe } from '../../state/useBusiness';
import { openInAccount } from '../../lib/accountSwitch';
import { netErrorText } from '../../components/NetworkBits';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandFoot } from '../../components/AnimatedLogo';

type IconName = keyof typeof Ionicons.glyphMap;
interface Item {
  icon: IconName;
  title: string;
  hint: string;
  href: Href;
  /** Which account opens it when the other one is on screen (workspace areas: work). */
  account?: 'work' | 'network';
}
interface Group {
  id: string;
  title: string;
  items: Item[];
}

/**
 * The one Settings area (docs/settings.md): everything that sets the app up instead of being
 * used every day, in groups. The workspace group shows only what the owner or a delegated super
 * admin may manage (the server refuses everyone else too). Every screen keeps its own route, so
 * links and notifications to /settings/notifications, /admin/integrations... still open it.
 */
export default function SettingsHome() {
  const { theme } = useTheme();
  const c = theme.colors;
  const t = useT();
  const { sessionState, sessions, signOut, engineState } = useApp();
  const network = useInNetwork();
  const work = sessionState !== 'demo' && !sessions.isPersonal ? sessions.primary : null;
  const owner = !!work && isWorkspaceOwner(work.user.role);
  const access = useWorkspaceAccess();
  const can = (needs?: Parameters<typeof canAdmin>[2]) =>
    owner || (!!work && canAdmin(access, work.user.role, needs));
  const compliance = useComplianceMe(!network && sessionState !== 'demo');
  // Business access: only when SampConnect turned Business on for this workspace.
  const business = useBusinessMe();
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);

  const groups: Group[] = [
    {
      id: 'account',
      title: 'Your account',
      items: [
        {
          icon: 'sparkles-outline',
          title: 'Edit profile',
          hint: 'Cover, mood, birthday, socials, privacy',
          href: '/profile/edit',
        },
        ...(network
          ? [
              {
                icon: 'eye-outline' as IconName,
                title: 'Profile privacy & visibility',
                hint: 'Who sees your photo, name, work and connections',
                href: '/network/privacy' as Href,
              },
              {
                icon: 'at-outline' as IconName,
                title: 'Connect ID and discovery',
                hint: 'How people find you',
                href: '/network/profile' as Href,
              },
            ]
          : [
              {
                icon: 'person-circle-outline' as IconName,
                title: 'Work details and time zone',
                hint: 'Title, department, time zone',
                href: '/settings/profile' as Href,
              },
            ]),
        {
          icon: 'happy-outline',
          title: 'Status and quiet hours',
          hint: 'Your status, do not disturb',
          href: '/settings/status',
        },
        {
          icon: 'lock-closed-outline',
          title: 'Privacy and security',
          hint: 'Last seen, read receipts, 2-step, sign-in methods',
          href: '/settings/security',
        },
        {
          icon: 'shield-checkmark-outline',
          title: 'My Safety & Privacy',
          hint: 'Blocked people, your reports, who can reach you',
          href: '/settings/safety' as Href,
        },
        ...(work
          ? [
              {
                icon: 'key-outline' as IconName,
                title: 'Password',
                hint: 'Change your password',
                href: '/settings/password' as Href,
              },
            ]
          : []),
        {
          icon: 'phone-portrait-outline',
          title: 'Devices',
          hint: 'Where you are signed in',
          href: '/settings/devices',
        },
        {
          icon: 'diamond-outline',
          title: 'Plan and usage',
          hint: 'Your plan and what you’ve used',
          href: '/settings/plan',
        },
      ],
    },
    {
      id: 'app',
      title: 'App and communication',
      items: [
        {
          icon: 'color-palette-outline',
          title: 'Appearance & Personalisation',
          hint: 'Light, dark, colours',
          href: '/settings/appearance',
        },
        {
          icon: 'shapes-outline',
          title: t('Iconverse Studio'),
          hint: 'Icons, styles, colours and movement',
          href: '/settings/icons',
        },
        {
          icon: 'swap-vertical-outline',
          title: t('Arrange menu'),
          hint: 'Your own order of sections',
          href: '/arrange-menu',
        },
        {
          icon: 'language-outline',
          title: t('Language'),
          hint: '37 languages',
          href: '/settings/language',
        },
        {
          icon: 'chatbubble-ellipses-outline',
          title: 'Translation',
          hint: 'Translate messages, never translate',
          href: '/settings/translation',
        },
        {
          icon: 'chatbubbles-outline',
          title: 'Chat themes',
          hint: 'Bubbles and backgrounds',
          href: '/settings/chat-theme',
        },
        {
          icon: 'apps-outline',
          title: 'App icon',
          hint: 'Your home screen icon',
          href: '/settings/app-icon',
        },
        {
          icon: 'notifications-outline',
          title: 'Notifications',
          hint: 'Alerts, tones, do not disturb',
          href: '/settings/notifications',
        },
        {
          icon: 'color-wand-outline',
          title: 'Notification studio',
          hint: 'Pop-up position, size, style, timing, mute',
          href: '/settings/notification-studio',
        },
        {
          icon: 'musical-notes-outline',
          title: 'Ringtones and calls',
          hint: 'Ringtones, call sounds, noise cancellation',
          href: '/settings/call-sounds',
        },
        {
          icon: 'pulse-outline',
          title: 'Test calls',
          hint: 'Check camera, mic and connection',
          href: '/settings/call-test',
        },
        ...(network
          ? []
          : [
              {
                icon: 'image-outline' as IconName,
                title: 'Call background',
                hint: 'Blur or a photo behind you',
                href: '/settings/call-background' as Href,
              },
              {
                icon: 'time-outline' as IconName,
                title: 'Working hours',
                hint: 'When people can book you, and your time zone',
                href: '/settings/working-hours' as Href,
              },
            ]),
        {
          icon: 'recording-outline',
          title: 'Recordings & transcripts',
          hint: 'Call recordings, transcripts, notes',
          href: '/call-records',
        },
        {
          icon: 'options-outline',
          title: 'Chats',
          hint: 'Archive, backups, chat tools',
          href: '/chat-management',
        },
        {
          icon: 'server-outline',
          title: 'Manage storage',
          hint: 'What uses your space',
          href: '/manage-storage',
        },
        {
          icon: 'cloud-offline-outline',
          title: 'Offline & storage',
          hint: 'What this phone keeps',
          href: '/settings/storage',
        },
        ...(work
          ? [
              {
                icon: 'link-outline' as IconName,
                title: 'Connected apps',
                hint: 'Apps your admin gave you',
                href: '/my-integrations' as Href,
                account: 'work' as const,
              },
            ]
          : []),
      ],
    },
    {
      id: 'workspace',
      title: 'Workspace',
      items: [
        // AI Assistant lives in Settings too (Kunal 2026-12-16): owner, or AI powers given.
        ...(can(['ai.use', 'ai.manage'])
          ? [
              {
                icon: 'sparkles-outline' as IconName,
                title: 'AI Assistant',
                hint: 'Ask, catch up, needs you',
                href: '/assistant' as Href,
                account: 'work' as const,
              },
            ]
          : []),
        ...(can()
          ? [
              {
                icon: 'shield-checkmark-outline' as IconName,
                title: 'Workspace admin',
                hint: 'Members, admins, devices, audit',
                href: '/admin' as Href,
                account: 'work' as const,
              },
            ]
          : []),
        ...(can(['integrations.manage', 'connectors.manage'])
          ? [
              {
                icon: 'extension-puzzle-outline' as IconName,
                title: 'Integrations',
                hint: 'Email, calls, push, AI and connected apps',
                href: '/admin/integrations' as Href,
                account: 'work' as const,
              },
            ]
          : []),
        ...(can(['tenant.manage'])
          ? [
              {
                icon: 'color-wand-outline' as IconName,
                title: 'Branding',
                hint: 'Name, logo, colours',
                href: '/admin/branding' as Href,
                account: 'work' as const,
              },
            ]
          : []),
        ...(business.enabled && business.canManage && can(['business.manage'])
          ? [
              {
                icon: 'storefront-outline' as IconName,
                title: 'Business access',
                hint: 'Who gets Business and its modules',
                href: '/settings/business-access' as Href,
                account: 'work' as const,
              },
            ]
          : []),
        ...(can(['storage.manage'])
          ? [
              {
                icon: 'pie-chart-outline' as IconName,
                title: 'Workspace storage',
                hint: 'Everyone’s share, auto-delete',
                href: '/admin/storage' as Href,
                account: 'work' as const,
              },
            ]
          : []),
        ...(compliance
          ? [
              {
                icon: 'shield-half-outline' as IconName,
                title: 'Security and compliance',
                hint: 'Archive, legal holds, exports',
                href: '/compliance' as Href,
                account: 'work' as const,
              },
            ]
          : []),
      ],
    },
    {
      id: 'support',
      title: 'Help',
      items: [
        {
          icon: 'help-buoy-outline',
          title: 'Help and guides',
          hint: 'FAQs, guides, support',
          href: '/help',
        },
      ],
    },
  ];

  const needle = q.trim().toLowerCase();
  const shown = groups
    .map((g) => ({
      ...g,
      items: needle
        ? g.items.filter((i) => `${i.title} ${i.hint} ${g.title}`.toLowerCase().includes(needle))
        : g.items,
    }))
    .filter((g) => g.items.length);

  const open = async (i: Item) => {
    setError(null);
    const here = network ? 'network' : 'work';
    if (!i.account || !work || i.account === here) return router.push(i.href);
    try {
      await openInAccount(sessions, i.account, i.href);
    } catch (e) {
      setError(netErrorText(e));
    }
  };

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

  return (
    <Screen edges={[]}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: 120, gap: space.lg }}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[styles.find, { backgroundColor: c.surface, borderColor: c.border }]}
          testID="settings-find"
        >
          <Ionicons name="search" size={18} color={c.textSubtle} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Find a setting"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Find a setting"
            style={{ flex: 1, color: c.text, fontSize: 15, paddingVertical: 10 }}
          />
        </View>
        {error ? (
          <Text variant="label" tone="danger">
            {error}
          </Text>
        ) : null}
        {shown.map((g) => (
          <View key={g.id} style={{ gap: space.sm }} testID={`settings-group-${g.id}`}>
            <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
              {g.title}
            </Text>
            <Glass>
              {g.items.map((i, n) => (
                <Pressable
                  key={i.title}
                  onPress={() => void open(i)}
                  style={({ pressed }) => [
                    styles.row,
                    n > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                    pressed && { backgroundColor: c.surfaceSunken },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${i.title}. ${i.hint}`}
                >
                  <Ionicons name={i.icon} size={20} color={c.accent} />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">{i.title}</Text>
                    <Text variant="meta" tone="subtle" numberOfLines={1}>
                      {i.hint}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
                </Pressable>
              ))}
            </Glass>
          </View>
        ))}
        {!shown.length ? (
          <Text variant="body" tone="muted" style={{ textAlign: 'center' }}>
            No setting matches that.
          </Text>
        ) : null}
        {needle ? null : (
          <Glass>
            <Pressable
              onPress={confirmSignOut}
              style={styles.row}
              accessibilityRole="button"
              accessibilityLabel="Sign out"
            >
              <Ionicons name="log-out-outline" size={20} color={c.danger} />
              <Text variant="bodyStrong" tone="danger" style={{ flex: 1 }}>
                Sign out
              </Text>
            </Pressable>
          </Glass>
        )}
        <BrandFoot />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  find: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
  },
});
