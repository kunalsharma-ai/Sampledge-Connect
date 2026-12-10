import { Ionicons } from '@expo/vector-icons';
import { rich, useI18n, useT } from '@sampledge/i18n/react';
import { greetingFor, welcomeLine } from '@sampledge/contracts';
import { SECTION_COLORS, type SectionId } from '@sampledge/design-tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PersonAvatar } from '../Avatar';
import { Glass } from '../Glass';
import { Text } from '../Text';

/**
 * Home dashboard blocks for the phone (work and personal space). Same section colour
 * identities as the web (SECTION_COLORS); motion is short and skipped with reduced motion.
 */

type IconName = keyof typeof Ionicons.glyphMap;

/** Counts up to `value` once, then eases to each new value. */
export function CountUp({
  value,
  variant = 'title',
}: {
  value: number;
  variant?: 'title' | 'heading';
}) {
  const { reducedMotion } = useTheme();
  const [shown, setShown] = useState(reducedMotion ? value : 0);
  const from = useRef(reducedMotion ? value : 0);
  useEffect(() => {
    if (reducedMotion) {
      setShown(value);
      from.current = value;
      return;
    }
    const start = from.current;
    const t0 = Date.now();
    const dur = Math.min(1100, 350 + Math.abs(value - start) * 40);
    let raf = 0;
    const tick = () => {
      const k = Math.min(1, (Date.now() - t0) / dur);
      const eased = 1 - Math.pow(1 - k, 4);
      setShown(Math.round(start + (value - start) * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    from.current = value;
    return () => cancelAnimationFrame(raf);
  }, [value, reducedMotion]);
  return (
    <Text variant={variant} style={{ fontVariant: ['tabular-nums'] }}>
      {shown}
    </Text>
  );
}

/** Rounded gradient tile with a white icon in a section's colours. */
export function SectionIcon({
  section,
  icon,
  size = 30,
}: {
  section: SectionId;
  icon: IconName;
  size?: number;
}) {
  const col = SECTION_COLORS[section];
  return (
    <LinearGradient
      colors={[col.from, col.to]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={icon} size={size * 0.55} color="#fff" />
    </LinearGradient>
  );
}

/** Appears with a short rise; `index` staggers a list of blocks. */
export function Rise({
  index = 0,
  children,
  style,
}: {
  index?: number;
  children: ReactNode;
  style?: ViewStyle;
}) {
  const { reducedMotion } = useTheme();
  return (
    <Animated.View
      entering={
        reducedMotion
          ? undefined
          : FadeInDown.delay(index * 50)
              .springify()
              .damping(18)
      }
      style={style}
    >
      {children}
    </Animated.View>
  );
}

/** Greeting hero: gradient-ring avatar, "Good morning, Name!", summary and quick actions. */
export function HomeHero({
  name,
  userId,
  context,
  summary,
  statusLine,
  right,
  children,
  style,
}: {
  style?: ViewStyle;
  name: string;
  userId?: string | null;
  context: string;
  summary: string[];
  statusLine?: string | null;
  right?: ReactNode;
  children?: ReactNode;
}) {
  const t = useT();
  const { fmt } = useI18n();
  const { theme } = useTheme();
  const c = theme.colors;
  const [now] = useState(() => new Date());
  const g = greetingFor(name, null, now);
  const ring = SECTION_COLORS.statuses;
  return (
    <View
      testID="home-hero"
      style={[styles.hero, { backgroundColor: c.surface, borderColor: c.border }, style]}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id="h1" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={SECTION_COLORS.home.to} stopOpacity={0.45} />
              <Stop offset="1" stopColor={SECTION_COLORS.home.to} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="h2" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={ring.from} stopOpacity={0.3} />
              <Stop offset="1" stopColor={ring.from} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx="92%" cy="0%" r="170" fill="url(#h1)" />
          <Circle cx="15%" cy="110%" r="150" fill="url(#h2)" />
        </Svg>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <LinearGradient
          colors={[ring.from, ring.to]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.ring}
        >
          <View style={[styles.ringInner, { backgroundColor: c.surface }]}>
            <PersonAvatar userId={userId} name={name} size={50} />
          </View>
        </LinearGradient>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="overline" tone="muted" numberOfLines={1}>
            {context}
          </Text>
          <Text variant="title" testID="home-greeting" style={{ marginTop: 2 }}>
            {rich(t(g.template), {
              name: (
                <Text variant="title" style={{ color: c.accent }}>
                  {g.first}
                </Text>
              ),
            })}
          </Text>
        </View>
        {right}
      </View>
      <Text tone="muted" style={{ marginTop: space.sm }}>
        {summary.length
          ? t('You have {items}.', { items: fmt.list(summary) })
          : t('{line} You’re all caught up.', { line: t(welcomeLine(g.part, now.getDate())) })}
      </Text>
      {statusLine ? (
        <Text variant="meta" tone="subtle" numberOfLines={1} style={{ marginTop: 2 }}>
          {statusLine}
        </Text>
      ) : null}
      {children ? <View style={{ marginTop: space.md }}>{children}</View> : null}
    </View>
  );
}

/** Quick action chip in the hero. */
export function QuickChip({
  icon,
  label,
  onPress,
  primary,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.chip,
        primary
          ? { backgroundColor: c.accent, borderColor: c.accent }
          : { backgroundColor: alpha(c.surfaceRaised, 0.8), borderColor: c.border },
        { opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Ionicons name={icon} size={16} color={primary ? c.onAccent : c.text} />
      <Text variant="label" style={{ color: primary ? c.onAccent : c.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Counter tile in a section colour. value null shows "…" while loading. */
export function StatTile({
  section,
  icon,
  label,
  value,
  sub,
  danger,
  onPress,
  index,
}: {
  section: SectionId;
  icon: IconName;
  label: string;
  value: number | null;
  sub: string;
  danger?: boolean;
  onPress?: () => void;
  index?: number;
}) {
  const col = SECTION_COLORS[section];
  return (
    <Rise index={index} style={{ flex: 1 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ?? 'loading'}, ${sub}`}
      >
        <Glass style={styles.stat}>
          <LinearGradient
            pointerEvents="none"
            colors={[alpha(col.from, 0.22), alpha(col.to, 0)]}
            start={{ x: 1, y: 0 }}
            end={{ x: 0.3, y: 0.8 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <SectionIcon section={section} icon={icon} size={26} />
            <Text variant="meta" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
              {label}
            </Text>
          </View>
          {value === null ? (
            <Text variant="title" tone="subtle">
              …
            </Text>
          ) : (
            <CountUp value={value} />
          )}
          <Text variant="meta" tone={danger ? 'danger' : 'muted'} numberOfLines={1}>
            {sub}
          </Text>
        </Glass>
      </Pressable>
    </Rise>
  );
}

/** Section heading with its colour tile, an optional count badge and a "see all" link. */
export function DashSection({
  section,
  icon,
  title,
  count,
  action,
  onAction,
  children,
  index,
  right,
}: {
  section: SectionId;
  icon: IconName;
  title: string;
  count?: number;
  action?: string;
  onAction?: () => void;
  children: ReactNode;
  index?: number;
  right?: ReactNode;
}) {
  return (
    <Rise index={index}>
      <View style={styles.sectionHead}>
        <SectionIcon section={section} icon={icon} size={26} />
        <Text variant="heading">{title}</Text>
        {count ? (
          <View style={[styles.badge, { backgroundColor: SECTION_COLORS[section].from }]}>
            <Text variant="meta" style={{ color: '#fff', fontWeight: '600' }}>
              {count}
            </Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
        {right}
        {action && onAction ? (
          <Pressable onPress={onAction} hitSlop={8} accessibilityRole="link">
            <Text variant="label" tone="accent">
              {action}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </Rise>
  );
}

/** Two-way pill switch (People / Channels). */
export function Segments<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.segments, { backgroundColor: c.surfaceSunken }]}
    >
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            aria-selected={on}
            style={[styles.segment, on && { backgroundColor: c.surface }]}
          >
            <Text variant="label" tone={on ? undefined : 'muted'}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginHorizontal: space.lg,
    marginTop: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  ring: { width: 60, height: 60, borderRadius: 30, padding: 3 },
  ringInner: {
    flex: 1,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stat: { padding: space.md, borderRadius: radius.lg, gap: 4, overflow: 'hidden' },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    marginTop: space.xl,
    marginBottom: space.sm,
  },
  badge: { borderRadius: 999, paddingHorizontal: 7, minWidth: 20, alignItems: 'center' },
  segments: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 3,
    marginHorizontal: space.md,
    marginTop: space.sm,
    marginBottom: space.xs,
  },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: radius.pill },
});
