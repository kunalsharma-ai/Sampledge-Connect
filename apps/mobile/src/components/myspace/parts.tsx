import { Ionicons } from '@expo/vector-icons';
import { MYSPACE_COLORS, type MySpaceWidgetId } from '@sampledge/contracts';
import type { ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { GradientIcon } from '../../ui/GradientIcon';
import { PressableScale } from '../../ui/PressableScale';
import { Text } from '../Text';

export type IconName = keyof typeof Ionicons.glyphMap;

/** A MySpace card: the widget's own gradient tile, title, an optional count and one action. */
export function MyCard({
  tone,
  icon,
  title,
  subtitle,
  count,
  action,
  children,
  testID,
}: {
  tone: MySpaceWidgetId;
  icon: IconName;
  title: string;
  subtitle?: string;
  count?: number | null;
  action?: { label: string; run: () => void };
  children: ReactNode;
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [from] = MYSPACE_COLORS[tone];
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        { backgroundColor: c.surface, borderColor: alpha(from, theme.dark ? 0.35 : 0.22) },
      ]}
    >
      <View style={styles.head}>
        <GradientIcon icon={icon} size={32} colors={MYSPACE_COLORS[tone]} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="heading" numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="meta" tone="subtle" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {count ? (
          <View style={[styles.count, { backgroundColor: from }]}>
            <Text variant="meta" style={{ color: '#fff', fontWeight: '700' }}>
              {count > 99 ? '99+' : count}
            </Text>
          </View>
        ) : null}
        {action ? (
          <PressableScale
            onPress={action.run}
            accessibilityRole="button"
            accessibilityLabel={`${action.label}: ${title}`}
            hitSlop={8}
            style={styles.action}
          >
            <Text variant="label" style={{ color: from }}>
              {action.label}
            </Text>
            <Ionicons name="chevron-forward" size={14} color={from} />
          </PressableScale>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function CardEmpty({ emoji, text }: { emoji: string; text: string }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.empty, { backgroundColor: theme.colors.surfaceSunken }]}>
      <Text style={{ fontSize: 22 }}>{emoji}</Text>
      <Text variant="meta" tone="muted" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

export function CardLoading() {
  const { theme } = useTheme();
  return (
    <View style={styles.loading} accessibilityLabel="Loading">
      <ActivityIndicator color={theme.colors.textSubtle} />
    </View>
  );
}

export function CardError({ text, retry }: { text: string; retry: () => void }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.empty, { backgroundColor: alpha(theme.colors.danger, 0.08) }]}>
      <Ionicons name="cloud-offline-outline" size={20} color={theme.colors.danger} />
      <Text variant="meta" tone="muted" style={{ flex: 1 }}>
        {text}
      </Text>
      <PressableScale onPress={retry} accessibilityRole="button" hitSlop={8}>
        <Text variant="label" tone="accent">
          Try again
        </Text>
      </PressableScale>
    </View>
  );
}

/** A progress bar in the widget's colours. */
export function Meter({ value, tone }: { value: number; tone: MySpaceWidgetId }) {
  const { theme } = useTheme();
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      style={[styles.meter, { backgroundColor: theme.colors.surfaceSunken }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
    >
      <View
        style={{
          width: `${Math.round(pct * 100)}%`,
          height: '100%',
          borderRadius: 4,
          backgroundColor: MYSPACE_COLORS[tone][0],
        }}
      />
    </View>
  );
}

/** A tappable row: emoji or avatar, two lines, optional right side. */
export function Row({
  lead,
  title,
  detail,
  right,
  onPress,
  label,
}: {
  lead: ReactNode;
  title: string;
  detail?: string;
  right?: ReactNode;
  onPress?: () => void;
  label?: string;
}) {
  const { theme } = useTheme();
  const body = (
    <>
      {lead}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" numberOfLines={1}>
          {title}
        </Text>
        {detail ? (
          <Text variant="meta" tone="subtle" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {right}
    </>
  );
  return onPress ? (
    <PressableScale
      onPress={onPress}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      style={[styles.row, { borderColor: theme.colors.border }]}
    >
      {body}
    </PressableScale>
  ) : (
    <View style={[styles.row, { borderColor: theme.colors.border }]}>{body}</View>
  );
}

export function Emoji({ children, tint }: { children: string; tint?: string }) {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.emoji,
        { backgroundColor: tint ? alpha(tint, 0.15) : theme.colors.surfaceSunken },
      ]}
    >
      <Text style={{ fontSize: 18 }}>{children}</Text>
    </View>
  );
}

/** Horizontal chips (feed tabs, filters). */
export function Chips<T extends string>({
  options,
  value,
  onChange,
  tone,
}: {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  tone: MySpaceWidgetId;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const from = MYSPACE_COLORS[tone][0];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      {options.map((o) => {
        const on = o.id === value;
        return (
          <PressableScale
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.chip, { backgroundColor: on ? from : c.surfaceSunken }]}
          >
            <Text variant="label" style={{ color: on ? '#fff' : c.textMuted }}>
              {o.label}
            </Text>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

export function ago(at: string | number): string {
  const s = Math.max(0, (Date.now() - new Date(at).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86_400)}d ago`;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space.md,
    gap: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  count: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  empty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
  },
  loading: { paddingVertical: space.lg, alignItems: 'center' },
  meter: { height: 8, borderRadius: 4, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.sm,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  emoji: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { gap: space.xs },
  chip: { paddingHorizontal: 12, height: 32, borderRadius: 16, justifyContent: 'center' },
});
