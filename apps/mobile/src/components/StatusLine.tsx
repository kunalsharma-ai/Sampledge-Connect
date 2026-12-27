import { Ionicons } from '@expo/vector-icons';
import {
  dndActive,
  effectiveStatus,
  presenceLine,
  type DndSchedule,
  type PresenceView,
  type UserStatus,
} from '@sampledge/contracts';
import { presenceLabelOf } from '../lib/presence';
import { PresenceBadge } from './PresenceBadge';
import { StyleSheet, View } from 'react-native';
import { availabilityTone, statusLine } from '../lib/status';
import { useNow, usePresence } from '../state/hooks';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/**
 * Someone's availability dot and status message ("Busy · 📅 In a meeting · until 3:30 PM"),
 * plus a note while their notifications are paused. Renders nothing when nothing is set.
 */
export function StatusLine({
  userId,
  status,
  schedule,
  center,
  oneLine,
  fallback,
}: {
  /** Show this person's live presence ("Available now", "Offline · Last seen …") too. */
  userId?: string | null;
  status: UserStatus | null | undefined;
  schedule: DndSchedule | null | undefined;
  center?: boolean;
  /** A chat's header has room for one line only: cut the end instead of running over the title. */
  oneLine?: boolean;
  /** Shown when no status is set (for example "Set a status"). */
  fallback?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const now = new Date(useNow());
  const view = usePresence(userId);
  if (userId)
    return (
      <PresenceStatusLine
        view={view}
        status={status}
        center={center}
        oneLine={oneLine}
        now={now}
        fallback={fallback}
      />
    );
  const line = statusLine(status, now);
  const quiet = dndActive(status, schedule, now);
  if (!line && !quiet && !fallback) return null;
  const tone = availabilityTone(status, schedule, now);
  const dot = tone === 'busy' ? c.danger : tone === 'away' ? c.warning : c.success;
  return (
    <View style={[styles.wrap, center && { justifyContent: 'center' }]}>
      {line || quiet ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
      <Text
        variant="meta"
        tone={line ? 'default' : 'muted'}
        numberOfLines={2}
        style={center ? { textAlign: 'center' } : { flexShrink: 1 }}
      >
        {line ?? (quiet ? '' : fallback)}
      </Text>
      {quiet ? (
        <View style={styles.wrap} accessibilityLabel="Notifications paused">
          <Ionicons name="notifications-off-outline" size={13} color={c.textMuted} />
          <Text variant="meta" tone="muted">
            Notifications paused
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  dot: { width: 8, height: 8, borderRadius: 4 },
});

/**
 * Live presence plus the custom status message: "Busy · 📅 Client workshop",
 * "Offline · Last seen today at 10:45 AM". Never both online and an old last-seen time.
 */
function PresenceStatusLine({
  view,
  status,
  center,
  oneLine,
  now,
  fallback,
}: {
  view: PresenceView | undefined;
  status: UserStatus | null | undefined;
  center?: boolean;
  oneLine?: boolean;
  now: Date;
  fallback?: string;
}) {
  const e = effectiveStatus(status, now);
  const custom = [e.emoji, e.text].filter(Boolean).join(' ');
  const line = [presenceLine(view, now), custom].filter(Boolean).join(' · ') || fallback;
  if (!line) return null;
  return (
    <View
      style={[
        styles.wrap,
        center && { justifyContent: 'center' },
        oneLine && { flexWrap: 'nowrap', maxWidth: '100%' },
      ]}
      testID="presence-line"
    >
      {view?.status ? (
        <PresenceBadge status={view.status} size={10} ring={false} label={presenceLabelOf(view)} />
      ) : null}
      <Text
        variant="meta"
        tone="default"
        numberOfLines={oneLine ? 1 : 2}
        style={center ? { textAlign: 'center' } : { flexShrink: 1 }}
      >
        {line}
      </Text>
    </View>
  );
}
