import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { confirmThen } from '../../lib/confirm';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { SIGN_IN_EVENT_LABELS, SIGN_IN_HISTORY_DAYS } from '@sampledge/contracts';
import type { SignInEvent, SignInHistory } from '@sampledge/contracts';
import { useI18n } from '@sampledge/i18n/react';
import type { DeviceSession } from '../../sync/transport';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const PLATFORM_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  ios: 'phone-portrait-outline',
  android: 'phone-portrait-outline',
  web: 'globe-outline',
  pwa: 'globe-outline',
  desktop: 'desktop-outline',
};

const PLATFORM_LABEL: Record<string, string> = {
  ios: 'iPhone or iPad',
  android: 'Android',
  web: 'Web browser',
  pwa: 'Installed web app',
  desktop: 'Desktop app',
};

const EVENT_ICON: Record<SignInEvent['kind'], keyof typeof Ionicons.glyphMap> = {
  signed_in: 'log-in-outline',
  failed: 'alert-circle-outline',
  code_failed: 'alert-circle-outline',
  signed_out: 'log-out-outline',
  device_signed_out: 'log-out-outline',
  others_signed_out: 'log-out-outline',
  password_changed: 'key-outline',
  password_reset: 'key-outline',
  two_step_on: 'shield-checkmark-outline',
  two_step_off: 'alert-circle-outline',
  method_connected: 'link-outline',
  method_disconnected: 'unlink-outline',
};
/** Entries shown before "Show more". */
const FIRST = 6;

function when(iso: string): string {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60_000);
  if (mins < 2) return 'Active now';
  if (mins < 60) return `Active ${mins} min ago`;
  if (mins < 24 * 60) return `Active ${Math.round(mins / 60)} h ago`;
  return `Last active ${d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

/**
 * Where you are signed in, and your own sign-in history (docs/sign-in.md). Signing out a device
 * ends its session and stops its push at once.
 */
export default function Devices() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const [devices, setDevices] = useState<DeviceSession[] | null>(null);
  const [events, setEvents] = useState<SignInEvent[] | null>(null);
  const [more, setMore] = useState(false);
  const { t, fmt } = useI18n();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const blocked = engine.serverActionBlocker();

  const load = useCallback(async () => {
    if (engine.serverActionBlocker()) return;
    setLoading(true);
    try {
      const [d, h] = await Promise.all([
        engine.listDevices(),
        engine.mfa<SignInHistory>('GET', '/v1/auth/sign-ins'),
      ]);
      setDevices(d);
      setEvents(h.items);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [engine]);

  useEffect(() => {
    void load();
  }, [load, engineState?.networkUp]);

  const revoke = (d: DeviceSession) =>
    confirmThen(
      `Sign out ${d.name}?`,
      'That device is signed out straight away and stops getting notifications. Messages queued on it that have not been sent are lost.',
      'Sign out',
      () =>
        void (async () => {
          setBusy(d.sessionId);
          try {
            await engine.revokeDevice(d.sessionId);
            await load();
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(null);
          }
        })(),
    );

  const revokeOthers = () =>
    confirmThen(
      t('Sign out all other devices?'),
      t(
        'Every other phone, browser and computer is signed out straight away, in all your SampConnect accounts. This device stays signed in. Messages waiting to be sent on those devices are lost.',
      ),
      t('Sign out'),
      () =>
        void (async () => {
          setBusy('all');
          try {
            await engine.mfa('POST', '/v1/auth/sign-out-others');
            await load();
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(null);
          }
        })(),
    );

  const active = (devices ?? []).filter((d) => !d.revokedAt);
  const current = active.filter((d) => d.current);
  const others = active.filter((d) => !d.current);

  const row = (d: DeviceSession, i: number) => (
    <View
      key={d.sessionId}
      style={[
        styles.row,
        i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: alpha(c.accent, 0.12) }]}>
        <Ionicons
          name={PLATFORM_ICON[d.platform] ?? 'hardware-chip-outline'}
          size={20}
          color={c.accent}
        />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {d.name}
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {PLATFORM_LABEL[d.platform] ?? d.platform} ·{' '}
          {d.current ? 'This device' : when(d.lastSeenAt)}
        </Text>
        <Text variant="meta" tone="subtle">
          Signed in{' '}
          {new Date(d.createdAt).toLocaleDateString([], {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}
        </Text>
      </View>
      {!d.current ? (
        <Button
          title="Sign out"
          kind="danger"
          onPress={() => revoke(d)}
          busy={busy === d.sessionId}
          disabled={!!blocked}
          accessibilityLabel={`Sign out ${d.name}`}
          style={{ paddingVertical: 7, paddingHorizontal: space.md }}
        />
      ) : null}
    </View>
  );

  const eventRow = (e: SignInEvent, i: number) => {
    const warn = e.kind === 'failed' || e.kind === 'code_failed' || e.kind === 'two_step_off';
    return (
      <View
        key={e.id}
        style={[
          styles.row,
          i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
        ]}
      >
        <Ionicons
          name={EVENT_ICON[e.kind] ?? 'time-outline'}
          size={20}
          color={warn ? c.warning : c.textSubtle}
        />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong">
            {t(SIGN_IN_EVENT_LABELS[e.kind])}
            {e.current ? ` · ${t('This device')}` : e.newDevice ? ` · ${t('New device')}` : ''}
          </Text>
          <Text variant="meta" tone="muted">
            {[e.via && t(e.via), e.device, e.ip, fmt.dateTime(e.at)].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Devices' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={c.accent} />
        }
      >
        <Text tone="muted">
          Everywhere your account is signed in. If you lose a phone, sign it out here and it is
          locked out at once.
        </Text>
        {blocked || error ? (
          <View
            style={[styles.note, { backgroundColor: alpha(error ? c.danger : c.warning, 0.12) }]}
          >
            <Text variant="meta" style={{ color: error ? c.danger : c.warning }}>
              {error ?? blocked}
            </Text>
          </View>
        ) : null}
        {devices ? (
          <>
            <View style={{ gap: space.sm }}>
              <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
                This device
              </Text>
              <Glass>{current.map(row)}</Glass>
            </View>
            <View style={{ gap: space.sm }}>
              <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
                Other devices · {others.length}
              </Text>
              {others.length ? (
                <Glass>{others.map(row)}</Glass>
              ) : (
                <Text tone="muted" style={{ marginLeft: space.xs }}>
                  You are not signed in anywhere else.
                </Text>
              )}
              {others.length ? (
                <Button
                  title={t('Sign out all other devices')}
                  kind="danger"
                  icon="log-out-outline"
                  busy={busy === 'all'}
                  disabled={!!blocked}
                  onPress={revokeOthers}
                />
              ) : null}
            </View>
            {events ? (
              <View style={{ gap: space.sm }}>
                <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
                  {t('Sign-in history')}
                </Text>
                <Text variant="meta" tone="muted" style={{ marginLeft: space.xs }}>
                  {t('The last {days} days. If something here wasn’t you, change your password.', {
                    days: SIGN_IN_HISTORY_DAYS,
                  })}
                </Text>
                <Glass>{(more ? events : events.slice(0, FIRST)).map(eventRow)}</Glass>
                {events.length > FIRST ? (
                  <Button
                    title={more ? t('Show less') : t('Show more')}
                    kind="quiet"
                    onPress={() => setMore(!more)}
                  />
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
  },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  note: { padding: space.md, borderRadius: radius.md },
});
