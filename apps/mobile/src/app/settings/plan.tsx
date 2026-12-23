import { Ionicons } from '@expo/vector-icons';
import { ScrollView, View } from 'react-native';
import { Glass } from '../../components/Glass';
import { PlanIcon, UsageBar, featureLabel, useMyEntitlements } from '../../components/PlanBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/** Settings → Plan & usage: your plan, what's limited, how much is left, what's locked. */
export default function PlanScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { e } = useMyEntitlements();
  const all = e ? Object.values(e.features) : [];
  const limited = all.filter((f) => f.limits.length);
  const locked = all.filter((f) => f.access === 'locked');
  const color = e?.plan?.color ?? '#12825c';
  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }}>
        <Glass
          style={{
            padding: space.lg,
            flexDirection: 'row',
            gap: space.md,
            alignItems: 'center',
            backgroundColor: alpha(color, 0.12),
          }}
        >
          <PlanIcon color={color} />
          <View style={{ flex: 1 }}>
            <Text variant="meta" tone="muted">
              {e?.audience === 'personal' ? 'Your personal plan' : 'Your workspace plan'}
            </Text>
            <Text variant="title">{e?.plan?.name ?? 'SampConnect'}</Text>
            {e?.upgradeBy === 'owner' ? (
              <Text variant="meta" tone="muted">
                Ask your workspace owner to upgrade
              </Text>
            ) : e?.upgrades.length ? (
              <Text variant="meta" tone="muted">
                More on: {e.upgrades.map((u) => u.name).join(', ')}
              </Text>
            ) : null}
          </View>
        </Glass>
        {!e ? null : !limited.length && !locked.length ? (
          <Glass style={{ padding: space.lg }}>
            <Text variant="label">Everything is included</Text>
            <Text variant="meta" tone="muted">
              Nothing in your plan is limited.
            </Text>
          </Glass>
        ) : null}
        {limited.map((f) => (
          <Glass
            key={f.key}
            style={{
              padding: space.lg,
              gap: space.sm,
              borderColor: f.exhausted ? c.danger : f.warning ? c.warning : undefined,
              borderWidth: f.exhausted || f.warning ? 1 : 0,
            }}
          >
            <Text variant="label">{featureLabel(f.key, e)}</Text>
            {f.limits.map((l, i) => (
              <UsageBar key={i} l={l} />
            ))}
          </Glass>
        ))}
        {locked.length ? (
          <Glass style={{ padding: space.lg, gap: space.sm }}>
            <Text variant="meta" tone="muted">
              Available on a higher plan
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {locked.map((f) => (
                <View
                  key={f.key}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: space.md,
                    paddingVertical: 6,
                    borderRadius: radius.pill ?? 999,
                    backgroundColor: alpha(c.warning, 0.14),
                  }}
                >
                  <Ionicons name="lock-closed" size={12} color={c.warning} />
                  <Text variant="meta">{featureLabel(f.key, e)}</Text>
                </View>
              ))}
            </View>
          </Glass>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
