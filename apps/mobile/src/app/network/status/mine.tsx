import { Ionicons } from '@expo/vector-icons';
import {
  DEFAULT_STATUS_ALERTS,
  DEFAULT_STATUS_HOURS,
  STATUS_ADJUST_STEPS_HOURS,
  checkStatusExpiryChange,
  statusDurationLabel,
  statusDurationMinutes,
  statusEndLabel,
  statusLatestEnd,
  uuidv7,
  type NetworkStatus,
  type StatusAlerts,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Button } from '../../../components/Button';
import { ScheduleSheet } from '../../../components/ScheduleSheet';
import { Screen } from '../../../components/Screen';
import { StatusTimer } from '../../../components/StatusTimer';
import { Text } from '../../../components/Text';
import { confirmThen } from '../../../lib/confirm';
import { STATUS_GRADIENT } from '../../../lib/network';
import { serverNow, useTimeLeft } from '../../../lib/server-clock';
import { useWorkspace } from '../../../state/AppProvider';
import { useNet, useStatusFeed } from '../../../state/useNetwork';
import { alpha, radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';

const HOUR = 3_600_000;

/** Sends a new end time: queued offline, every device and viewer updates live. */
function useSetExpiry() {
  const { engine } = useWorkspace();
  return (s: NetworkStatus, at: number) =>
    engine.netAct({
      method: 'PUT',
      path: `/v1/network/statuses/${s.statusId}/expiry`,
      body: { clientActionId: uuidv7(), expiresAt: new Date(at).toISOString() },
      label: `Status now disappears ${statusEndLabel(at, serverNow())}`,
      scopes: ['statuses'],
    });
}

const can = (s: NetworkStatus, at: number) =>
  !checkStatusExpiryChange({
    nowMs: serverNow(),
    createdAtMs: Date.parse(s.createdAt),
    currentMs: Date.parse(s.expiresAt),
    targetMs: at,
  });

/**
 * My status: every active status with its own countdown, chosen length and end time, quick
 * extend/shorten, Manage duration, View, Delete, and the reminder switches.
 */
export default function MyStatus() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { feed } = useStatusFeed();
  const { manage } = useLocalSearchParams<{ manage?: string }>();
  const [managing, setManaging] = useState<string | null>(manage ?? null);
  const setExpiry = useSetExpiry();
  const mine = [...(feed?.mine ?? [])].sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  const target = mine.find((s) => s.statusId === managing) ?? null;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'My status' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}>
        <Text variant="meta" tone="muted">
          Each status disappears on its own timer. Extend, shorten or delete any of them.
        </Text>
        {mine.length === 0 ? (
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text variant="bodyStrong">No active status</Text>
            <Text variant="meta" tone="muted">
              Statuses you post show here with their time left.
            </Text>
          </View>
        ) : null}
        {mine.map((s) => {
          const end = Date.parse(s.expiresAt);
          const local = s.statusId.startsWith('local:');
          return (
            <View
              key={s.statusId}
              testID="my-status-card"
              style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
            >
              <View style={{ flexDirection: 'row', gap: space.md }}>
                <Thumb s={s} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
                      {s.text.trim() ||
                        (s.kind === 'image' ? 'Photo' : s.kind === 'video' ? 'Video' : 'Voice')}
                    </Text>
                    <StatusTimer status={s} variant="card" />
                  </View>
                  <Text variant="meta" tone="muted">
                    {statusDurationLabel(statusDurationMinutes(s))}
                    {s.expiryUpdatedAt ? ' (changed)' : ''}
                  </Text>
                  <Text variant="meta" tone="muted">
                    Disappears {statusEndLabel(end, serverNow())}
                  </Text>
                  <Text variant="meta" tone="subtle">
                    {s.viewCount ?? 0} {(s.viewCount ?? 0) === 1 ? 'view' : 'views'}
                  </Text>
                </View>
              </View>
              <View style={styles.row}>
                <Chip
                  icon="add"
                  label="1h"
                  disabled={local || !can(s, end + HOUR)}
                  onPress={() => void setExpiry(s, end + HOUR)}
                />
                <Chip
                  icon="remove"
                  label="1h"
                  disabled={local || !can(s, end - HOUR)}
                  onPress={() => void setExpiry(s, end - HOUR)}
                />
                <Chip
                  icon="time-outline"
                  label="Manage duration"
                  disabled={local}
                  onPress={() => setManaging(s.statusId)}
                />
                <Chip
                  icon="eye-outline"
                  label="View"
                  onPress={() =>
                    router.push({ pathname: '/network/status/[userId]', params: { userId: 'me' } })
                  }
                />
                <Chip
                  icon="trash-outline"
                  label="Delete"
                  danger
                  onPress={() =>
                    confirmThen(
                      'Delete this status?',
                      'It disappears for everyone now.',
                      'Delete',
                      () =>
                        void engine.netAct({
                          method: 'DELETE',
                          path: `/v1/network/statuses/${s.statusId}`,
                          label: 'Deleting your status',
                          scopes: ['statuses'],
                        }),
                    )
                  }
                />
              </View>
            </View>
          );
        })}
        <Button
          title="New status"
          kind="quiet"
          icon="add"
          onPress={() => router.push('/network/status/new')}
        />
        <Reminders />
      </ScrollView>
      {target ? <ManageDuration status={target} onDone={() => setManaging(null)} /> : null}
    </Screen>
  );
}

function Thumb({ s }: { s: NetworkStatus }) {
  if (s.kind === 'image' && s.media?.url)
    return (
      <Image source={{ uri: s.media.url }} style={styles.thumb} accessibilityIgnoresInvertColors />
    );
  return (
    <LinearGradient
      colors={STATUS_GRADIENT[s.background] ?? STATUS_GRADIENT.ocean}
      style={[styles.thumb, styles.center]}
    >
      <Text
        variant="meta"
        numberOfLines={3}
        style={{ color: '#fff', textAlign: 'center', fontSize: 10 }}
      >
        {s.kind === 'audio' ? '🎙️' : s.kind === 'video' ? '🎥' : s.text}
      </Text>
    </LinearGradient>
  );
}

function Chip({
  icon,
  label,
  onPress,
  disabled,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const fg = danger ? c.danger : c.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={
        icon === 'add' ? `Extend ${label}` : icon === 'remove' ? `Shorten ${label}` : label
      }
      accessibilityState={{ disabled }}
      style={[styles.chip, { backgroundColor: alpha(c.text, 0.06), opacity: disabled ? 0.4 : 1 }]}
    >
      <Ionicons name={icon} size={14} color={fg} />
      <Text variant="meta" style={{ color: fg }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Extend or shorten by steps, pick an exact end, or go back to 24 hours from posting. */
function ManageDuration({ status, onDone }: { status: NetworkStatus; onDone: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const setExpiry = useSetExpiry();
  const left = useTimeLeft(status.expiresAt);
  const current = Date.parse(status.expiresAt);
  const created = Date.parse(status.createdAt);
  const [target, setTarget] = useState(current);
  const [picking, setPicking] = useState(false);
  useEffect(() => setTarget(Date.parse(status.expiresAt)), [status.expiresAt]);
  const now = serverNow();
  const problem =
    target === current
      ? null
      : checkStatusExpiryChange({
          nowMs: now,
          createdAtMs: created,
          currentMs: current,
          targetMs: target,
        });
  const reset = created + DEFAULT_STATUS_HOURS * HOUR;
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onDone}>
      <View
        style={[styles.backdrop, { backgroundColor: alpha('#000000', theme.dark ? 0.55 : 0.3) }]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onDone} accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: c.surfaceRaised }]} testID="manage-duration">
          <Text variant="heading">Manage duration</Text>
          {left <= 0 ? (
            <Text variant="body" style={{ color: c.danger }}>
              This status has ended. Post it again to share it.
            </Text>
          ) : (
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="meta" tone="subtle">
                  Disappears
                </Text>
                <StatusTimer
                  status={{
                    ...status,
                    expiresAt: new Date(target).toISOString(),
                    durationMinutes: (target - created) / 60_000,
                  }}
                  variant="card"
                />
              </View>
              <Text variant="bodyStrong">{statusEndLabel(target, now)}</Text>
              <Text variant="meta" tone="muted">
                {statusDurationLabel((target - created) / 60_000)} in total
                {target !== current ? ` · was ${statusEndLabel(current, now)}` : ''}
              </Text>
            </View>
          )}
          <Text variant="label" tone="muted">
            Extend
          </Text>
          <View style={styles.row}>
            {STATUS_ADJUST_STEPS_HOURS.map((h) => (
              <Chip
                key={h}
                icon="add"
                label={`${h}h`}
                disabled={left <= 0 || !can(status, target + h * HOUR)}
                onPress={() => setTarget(target + h * HOUR)}
              />
            ))}
          </View>
          <Text variant="label" tone="muted">
            Shorten
          </Text>
          <View style={styles.row}>
            {STATUS_ADJUST_STEPS_HOURS.map((h) => (
              <Chip
                key={h}
                icon="remove"
                label={`${h}h`}
                disabled={left <= 0 || !can(status, target - h * HOUR)}
                onPress={() => setTarget(target - h * HOUR)}
              />
            ))}
          </View>
          <View style={styles.row}>
            <Chip
              icon="calendar-outline"
              label="Pick a time"
              disabled={left <= 0}
              onPress={() => setPicking(true)}
            />
            <Chip
              icon="refresh"
              label="Back to 24 hours"
              disabled={left <= 0 || !can(status, reset) || target === reset}
              onPress={() => setTarget(reset)}
            />
          </View>
          <Text variant="meta" tone="subtle">
            Up to 7 days after posting: until {statusEndLabel(statusLatestEnd(created), now)}.
          </Text>
          {problem ? (
            <Text variant="meta" style={{ color: c.danger }}>
              {problem}
            </Text>
          ) : null}
          <View style={[styles.row, { justifyContent: 'flex-end' }]}>
            <Button title="Cancel" kind="quiet" onPress={onDone} />
            <Button
              title="Save new time"
              disabled={left <= 0 || target === current || !!problem}
              onPress={() => void setExpiry(status, target).then(onDone)}
            />
          </View>
        </View>
      </View>
      <ScheduleSheet
        visible={picking}
        title="Disappears at"
        subtitle="Up to 7 days after it was posted."
        pickVerb="Disappear"
        quickPicks={() => []}
        problemOf={(at) =>
          checkStatusExpiryChange({
            nowMs: serverNow(),
            createdAtMs: created,
            currentMs: current,
            targetMs: at.getTime(),
          })
        }
        onPick={(at) => {
          setTarget(at.getTime());
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </Modal>
  );
}

/** Expiring soon / ended / changed by a moderator: synced to every device. */
function Reminders() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { data, reload } = useNet<StatusAlerts>('/v1/network/status-settings');
  const [local, setLocal] = useState<StatusAlerts | null>(null);
  const v = local ?? data ?? DEFAULT_STATUS_ALERTS;
  const rows: [keyof StatusAlerts, string, string][] = [
    ['expiringSoon', 'Expiring soon', '30 minutes before a status of 3 hours or more ends.'],
    ['expired', 'Status ended', 'When a status has disappeared.'],
    ['durationUpdated', 'Duration changed', 'When a moderator changes how long your status lasts.'],
  ];
  return (
    <View
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
      testID="status-alerts"
    >
      <Text variant="bodyStrong">Reminders</Text>
      {rows.map(([k, title, hint]) => (
        <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Text variant="body">{title}</Text>
            <Text variant="meta" tone="muted">
              {hint}
            </Text>
          </View>
          <Switch
            accessibilityLabel={title}
            value={v[k]}
            onValueChange={(on) => {
              setLocal({ ...v, [k]: on });
              void engine
                .netAct({
                  method: 'PUT',
                  path: '/v1/network/status-settings',
                  body: { [k]: on },
                  label: 'Status reminders',
                  scopes: ['statuses'],
                })
                .finally(() => void reload().then(() => setLocal(null)));
            }}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  thumb: { width: 64, height: 64, borderRadius: radius.md, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center', padding: 4 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.lg,
    gap: space.sm,
    paddingBottom: space.xxl,
  },
});
