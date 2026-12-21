import { Ionicons } from '@expo/vector-icons';
import {
  formatStatusCountdown,
  statusCountdownSpoken,
  statusDurationMinutes,
  statusTimerTone,
  type NetworkStatus,
} from '@sampledge/contracts';
import { StyleSheet, View } from 'react-native';
import { useTimeLeft } from '../lib/server-clock';
import { alpha } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

const OVERLAY = {
  normal: { bg: 'rgba(0,0,0,0.45)', fg: '#ffffff' },
  warning: { bg: 'rgba(245,158,11,0.9)', fg: '#111111' },
  critical: { bg: 'rgba(220,38,38,0.92)', fg: '#ffffff' },
} as const;

/**
 * The small corner countdown ("23h 45m", "45m", "59s"), from the server's end time and the
 * server clock. Amber when little is left, red at the end. `overlay` sits on photos and video;
 * `card` sits on app surfaces (light and dark themes).
 */
export function StatusTimer({
  status,
  variant = 'overlay',
}: {
  status: Pick<NetworkStatus, 'expiresAt' | 'createdAt'> & { durationMinutes?: number };
  variant?: 'overlay' | 'card';
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const left = useTimeLeft(status.expiresAt);
  const tone = statusTimerTone(left, statusDurationMinutes(status) * 60_000);
  const colors =
    variant === 'overlay'
      ? OVERLAY[tone]
      : tone === 'normal'
        ? { bg: alpha(c.text, 0.07), fg: c.textMuted }
        : {
            bg: alpha(tone === 'warning' ? c.warning : c.danger, 0.14),
            fg: tone === 'warning' ? c.warning : c.danger,
          };
  return (
    <View
      accessible
      accessibilityRole="timer"
      accessibilityLabel={`Disappears in ${statusCountdownSpoken(left)}`}
      testID="status-timer"
      style={[styles.pill, { backgroundColor: colors.bg }]}
    >
      <Ionicons name="time-outline" size={11} color={colors.fg} />
      <Text variant="meta" style={[styles.text, { color: colors.fg }]}>
        {formatStatusCountdown(left)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  text: { fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
