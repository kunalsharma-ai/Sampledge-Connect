import { Ionicons } from '@expo/vector-icons';
import {
  BUILT_IN_FEATURES,
  LIMIT_PERIOD_LABELS,
  LIMIT_UNIT_LABELS,
  type LimitUsage,
  type MyEntitlements,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { planBlocks } from '../lib/planBlock';
import { useApp } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';
import { keepEntitlementsFresh } from '../lib/entitlementLoads';

/** A feature's name: the one the console gave it (docs/feature-control.md), or the built-in one. */
export const featureLabel = (key: string, e?: MyEntitlements | null) =>
  e?.labels?.[key] ?? BUILT_IN_FEATURES.find((f) => f.key === key)?.label ?? key;

/** Your plan, features and usage (GET /v1/me/entitlements), live on every change. */
export function useMyEntitlements(): { e: MyEntitlements | null; reload: () => void } {
  const ws = useApp().workspace;
  const [e, setE] = useState<MyEntitlements | null>(null);
  const reload = useCallback(() => {
    ws?.engine
      .platform<MyEntitlements>('GET', '/v1/me/entitlements')
      .then(setE)
      .catch(() => undefined);
  }, [ws]);
  useEffect(() => (ws ? keepEntitlementsFresh(ws.engine, reload) : undefined), [ws, reload]);
  return { e, reload };
}

export function UsageBar({ l }: { l: LimitUsage }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const pct = l.amount ? Math.min(100, (l.used / l.amount) * 100) : 100;
  const tone = pct >= 100 ? c.danger : pct >= 80 ? c.warning : c.accent;
  const per = l.period === 'custom' ? `every ${l.days} days` : LIMIT_PERIOD_LABELS[l.period];
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Text variant="meta" style={{ flex: 1 }}>
          {l.used.toLocaleString()} / {l.amount.toLocaleString()} {LIMIT_UNIT_LABELS[l.unit]} {per}
          {l.scope === 'workspace' ? ', shared' : ''}
        </Text>
        <Text variant="meta" tone="muted">
          resets{' '}
          {new Date(l.resetsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: alpha(c.text, 0.08) }]}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: tone }]} />
      </View>
    </View>
  );
}

/**
 * When the server refuses something because of the plan: say what and why, and offer the
 * Plan & usage screen.
 */
export function PlanBlockAlert() {
  useEffect(
    () =>
      planBlocks.on('block', ({ message, details }) => {
        Alert.alert(
          details.kind === 'limit'
            ? `${details.label}: limit reached`
            : `${details.label} isn’t in your plan`,
          message,
          [
            { text: 'Not now', style: 'cancel' },
            { text: 'See my plan', onPress: () => router.push('/settings/plan') },
          ],
        );
      }),
    [],
  );
  return null;
}

export function PlanIcon({ color }: { color: string }) {
  return (
    <View style={[styles.icon, { backgroundColor: color }]}>
      <Ionicons name="diamond" size={20} color="#fff" />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
