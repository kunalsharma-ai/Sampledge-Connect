import { Ionicons } from '@expo/vector-icons';
import {
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
  type NotificationHealth,
  type PushStatus,
} from '@sampledge/contracts';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Glass } from '../../components/Glass';
import { NotificationPrefsSection } from '../../components/NotificationPrefsSection';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import {
  easProjectId,
  expoPushToken,
  pushPermission,
  requestPushPermission,
  type PushPermission,
} from '../../lib/push';
import { devicePlatform, useApp, useWorkspace } from '../../state/AppProvider';
import { useNotifications } from '../../state/hooks';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type Status = 'ok' | 'setup' | 'off';

const PERMISSION_LABEL: Record<PushPermission, string> = {
  granted: 'Allowed',
  denied: 'Blocked in system settings',
  undetermined: 'Not asked yet',
  unsupported: 'Not available in the web preview',
};

/** What works today (in-app), and what push delivery still needs before it can be turned on. */
export default function NotificationSettings() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { sessionState, engineState, space: appSpace } = useApp();
  const networkSpace = appSpace === 'network';
  const { engine } = useWorkspace();
  const [server, setServer] = useState<PushStatus | null | 'error'>(null);
  const { unread } = useNotifications();
  const [permission, setPermission] = useState<PushPermission>('undetermined');
  const projectId = easProjectId();
  const demo = sessionState === 'demo';
  const [health, setHealth] = useState<NotificationHealth | null>(null);
  const [kind, setKind] = useState<TestKind>('messages');
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const check = useCallback(() => {
    void pushPermission().then(setPermission);
    if (demo) return;
    void engine
      .pushStatus()
      .then(setServer)
      .catch(() => setServer('error'));
    void engine
      .notificationHealth()
      .then(setHealth)
      .catch(() => undefined);
  }, [engine, demo]);
  useEffect(check, [check]);

  const sendTest = async (delay: number) => {
    setBusy(true);
    setTest(null);
    try {
      const r = await engine.testNotification(kind, delay);
      setTest(
        r.error === 'no-device'
          ? { ok: false, text: 'This phone isn’t registered for push yet (see above).' }
          : r.error === 'no-provider'
            ? { ok: false, text: 'Push isn’t set up on the server yet.' }
            : r.error === 'failed'
              ? { ok: false, text: r.reason ?? 'The push service refused it.' }
              : delay
                ? {
                    ok: true,
                    text: `On its way in ${delay} s. Lock the phone or leave the app now: it arrives with sound anyway.`,
                  }
                : kind === 'all'
                  ? { ok: true, text: 'Sending one of every kind, a second and a half apart.' }
                  : { ok: true, text: 'Sent. Leave the app to see how it looks when you’re away.' },
      );
      setTimeout(check, (delay + 3) * 1000);
    } catch (e) {
      setTest({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const mine = health?.devices.find((d) => d.thisDevice) ?? null;
  const off = (health?.pushOff ?? []).filter((x) => x !== 'online');

  const allow = async () => {
    const p = await requestPushPermission();
    setPermission(p);
    const token = p === 'granted' ? await expoPushToken().catch(() => null) : null;
    const s = token ? await engine.registerPush(token, devicePlatform) : null;
    if (s) setServer(s);
  };

  const live = server && server !== 'error' ? server : null;

  const feedOk = !demo && !engineState?.notificationsError;
  const rows: { title: string; detail: string; status: Status }[] = [
    {
      title: 'In-app notifications',
      detail: demo
        ? 'Sample mentions and replies stored on this phone.'
        : feedOk
          ? `On. Mentions and replies appear in Activity and as a banner. ${unread} unread.`
          : (engineState?.notificationsError ?? 'Waiting for the server.'),
      status: demo || feedOk ? 'ok' : 'off',
    },
    {
      title: 'Permission on this device',
      detail: PERMISSION_LABEL[permission],
      status: permission === 'granted' ? 'ok' : permission === 'unsupported' ? 'off' : 'setup',
    },
    {
      title: 'This phone registered for push',
      detail: live?.tokenRegistered
        ? 'Yes. The server has this phone’s push token.'
        : !projectId
          ? 'Needs setup: this build has no EAS project ID, so the phone cannot get a push token.'
          : permission !== 'granted'
            ? 'Waiting for permission on this device.'
            : 'Not yet. It registers the next time the app opens online.',
      status: live?.tokenRegistered ? 'ok' : 'setup',
    },
    {
      title: 'Push delivery from the server',
      detail: demo
        ? 'No server in the demo workspace.'
        : live
          ? live.enabled
            ? `On, through ${live.provider === 'expo' ? 'Expo Push' : live.provider}.`
            : 'Needs setup: the server has no push provider configured. Tokens are stored meanwhile.'
          : server === 'error'
            ? 'Could not check the server.'
            : engineState?.connectivity === 'offline'
              ? 'Offline. Checked when you reconnect.'
              : 'Checking…',
      status: live?.enabled ? 'ok' : demo || !live ? 'off' : 'setup',
    },
    ...(health
      ? [
          {
            title: mine?.lastError
              ? 'Last notification to this phone failed'
              : mine?.lastSentAt
                ? `Last notification delivered ${ago(mine.lastSentAt)}`
                : 'No notification delivered to this phone yet',
            detail:
              mine?.lastError ??
              (mine?.lastSentAt ? 'Delivered by the push service.' : 'Send a test below.'),
            status: (mine?.lastError ? 'off' : mine?.lastSentAt ? 'ok' : 'setup') as Status,
          },
          {
            title: health.dnd ? 'Do not disturb is holding notifications' : 'Not in do not disturb',
            detail: health.dnd
              ? 'Your status or quiet hours hold them. Priority people and allowed calls still ring.'
              : 'Nothing is being held back.',
            status: (health.dnd ? 'setup' : 'ok') as Status,
          },
          {
            title: off.length
              ? `${off.length} kind${off.length > 1 ? 's' : ''} switched off`
              : 'Every kind is switched on',
            detail: off.length
              ? `${off.map((x) => NAMES[x]).join(', ')}. Change it under What notifies you.`
              : 'Messages, calls, groups, requests, tasks, meetings, games, birthdays, likes and comments.',
            status: (off.length ? 'setup' : 'ok') as Status,
          },
        ]
      : []),
  ];

  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }}>
        <Glass>
          {rows.map((r, i) => (
            <View
              key={r.title}
              style={[
                styles.row,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <StatusIcon status={r.status} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{r.title}</Text>
                <Text variant="meta" tone="muted">
                  {r.detail}
                </Text>
              </View>
            </View>
          ))}
        </Glass>

        {permission === 'undetermined' ? (
          <Pressable
            onPress={() => void allow()}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.btn,
              { backgroundColor: c.accent, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text variant="bodyStrong" tone="onAccent">
              Allow notifications on this device
            </Text>
          </Pressable>
        ) : permission === 'denied' && Platform.OS !== 'web' ? (
          <Pressable
            onPress={() => void Linking.openSettings()}
            accessibilityRole="button"
            style={[styles.btn, { borderColor: c.border, borderWidth: StyleSheet.hairlineWidth }]}
          >
            <Text variant="bodyStrong" tone="accent">
              Open system settings
            </Text>
          </Pressable>
        ) : null}

        {!demo ? (
          <View style={{ gap: space.sm }} testID="notification-test">
            <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
              Test a notification
            </Text>
            <Glass style={{ padding: space.lg, gap: space.md }}>
              <View style={styles.chips}>
                {TEST_KINDS.map((k) => (
                  <Pressable
                    key={k}
                    onPress={() => setKind(k)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: kind === k }}
                    style={[
                      styles.chip,
                      {
                        borderColor: kind === k ? c.accent : c.border,
                        backgroundColor: kind === k ? c.accent : 'transparent',
                      },
                    ]}
                  >
                    <Text variant="meta" tone={kind === k ? 'onAccent' : 'default'}>
                      {k === 'all' ? 'Every kind' : NAMES[k]}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Pressable
                  onPress={() => void sendTest(0)}
                  disabled={busy}
                  accessibilityRole="button"
                  style={[
                    styles.btn,
                    styles.half,
                    { borderColor: c.border, borderWidth: StyleSheet.hairlineWidth },
                  ]}
                >
                  <Text variant="bodyStrong" tone="accent">
                    Send now
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => void sendTest(LATER_S)}
                  disabled={busy}
                  accessibilityRole="button"
                  style={[styles.btn, styles.half, { backgroundColor: c.accent }]}
                >
                  <Text variant="bodyStrong" tone="onAccent">
                    Send in {LATER_S} s
                  </Text>
                </Pressable>
              </View>
              <Text variant="meta" tone={test ? (test.ok ? 'accent' : 'danger') : 'muted'}>
                {test?.text ??
                  `“Send in ${LATER_S} s” gives you time to lock the phone or close the app, to hear it the way it arrives when you’re away.`}
              </Text>
            </Glass>
          </View>
        ) : null}

        {Platform.OS !== 'web' ? (
          <View style={{ gap: space.sm }}>
            <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
              Still nothing when the app is closed?
            </Text>
            <Glass style={{ padding: space.lg, gap: space.sm }}>
              {(Platform.OS === 'android' ? ANDROID_STEPS : IOS_STEPS).map((t) => (
                <View key={t} style={{ flexDirection: 'row', gap: space.sm }}>
                  <Text tone="subtle">•</Text>
                  <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                    {t}
                  </Text>
                </View>
              ))}
              <Pressable
                onPress={() => void Linking.openSettings()}
                accessibilityRole="button"
                style={[
                  styles.btn,
                  { borderColor: c.border, borderWidth: StyleSheet.hairlineWidth },
                ]}
              >
                <Text variant="bodyStrong" tone="accent">
                  Open SampConnect’s system settings
                </Text>
              </Pressable>
            </Glass>
          </View>
        ) : null}

        <View style={{ gap: space.sm }}>
          <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
            What push needs
          </Text>
          <Glass style={{ padding: space.lg, gap: space.sm }}>
            {[
              'An Expo (EAS) project ID in the app config, and a device build made with EAS.',
              'iOS: an Apple Developer account and an APNs key uploaded to EAS.',
              'Android: a Firebase project, its google-services.json, and FCM credentials uploaded to EAS. Each notification tone has its own Android channel, so the sound you pick plays even when the app is closed.',
              'Server: an admin turns on Push notifications in More → Integrations (and adds an Expo access token if your account requires one).',
            ].map((t) => (
              <View key={t} style={{ flexDirection: 'row', gap: space.sm }}>
                <Text tone="subtle">•</Text>
                <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                  {t}
                </Text>
              </View>
            ))}
          </Glass>
        </View>

        {!demo ? <NotificationPrefsSection work={!networkSpace} /> : null}

        <Text variant="meta" tone="subtle">
          To mute a conversation or limit it to @mentions, open it and tap the bell at the top.
        </Text>
      </ScrollView>
    </Screen>
  );

  function StatusIcon({ status }: { status: Status }) {
    const [name, color] =
      status === 'ok'
        ? (['checkmark-circle', c.success] as const)
        : status === 'setup'
          ? (['construct-outline', c.warning] as const)
          : (['remove-circle-outline', c.textSubtle] as const);
    return <Ionicons name={name} size={20} color={color} style={{ marginTop: 1 }} />;
  }
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, padding: space.lg },
  btn: { height: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  half: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});

type TestKind = NotificationCategory | 'all';
const TEST_KINDS: TestKind[] = [
  'messages',
  'calls',
  'groups',
  'work',
  'meetings',
  'games',
  'reactions',
  'all',
];
const LATER_S = 10;
const NAMES = Object.fromEntries(NOTIFICATION_CATEGORIES.map((x) => [x.id, x.name])) as Record<
  NotificationCategory,
  string
>;

const ANDROID_STEPS = [
  'Settings → Apps → SampConnect → Notifications: allowed, and each SampConnect sound channel on with sound.',
  'Settings → Apps → SampConnect → Battery: Unrestricted (some phones call it “No restrictions” or “Don’t optimise”), so the phone doesn’t hold notifications while it sleeps.',
  'Xiaomi, Oppo, Vivo, Realme, OnePlus: also turn on Autostart for SampConnect and lock it in the recent apps list.',
  'Turn off Do not disturb, or allow SampConnect in it.',
];
const IOS_STEPS = [
  'Settings → Notifications → SampConnect: Allow Notifications, Sounds and Badges on, Banners persistent if you like.',
  'Turn off Focus, or add SampConnect to the allowed apps of your Focus.',
  'Settings → Notifications → Scheduled Summary: leave SampConnect out of it so messages arrive at once.',
];

function ago(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}
