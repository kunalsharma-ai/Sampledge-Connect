import {
  CAMPAIGN_COLOR_HEX,
  CAMPAIGN_GOAL_LABELS,
  goalValue,
  pct,
  type Campaign,
} from '@sampledge/contracts';
import { View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/** Today as YYYY-MM-DD on this device. */
export function todayYmd(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export const rangeText = (c: { startDate: string | null; endDate: string | null }) => {
  const f = (s: string | null) =>
    s
      ? new Date(`${s}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
      : '';
  return !c.startDate && !c.endDate
    ? 'No dates yet'
    : `${f(c.startDate) || '…'} – ${f(c.endDate) || 'open-ended'}`;
};

export function GoalBar({ c }: { c: Campaign }) {
  const { theme } = useTheme();
  if (c.goal.metric === 'none') return null;
  const v = goalValue(c.results, c.goal.metric);
  const p = Math.min(100, pct(v, c.goal.target));
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="meta" tone="muted">
          {CAMPAIGN_GOAL_LABELS[c.goal.metric]}
        </Text>
        <Text variant="meta" tone="muted">
          {v} / {c.goal.target}
        </Text>
      </View>
      <View
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(p) }}
        style={{
          height: 8,
          borderRadius: 4,
          backgroundColor: theme.colors.surfaceRaised,
          overflow: 'hidden',
        }}
      >
        <View
          style={{ width: `${p}%`, height: '100%', backgroundColor: CAMPAIGN_COLOR_HEX[c.color] }}
        />
      </View>
    </View>
  );
}
