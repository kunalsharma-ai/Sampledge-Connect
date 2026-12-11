import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_LABELS,
  SOCIAL_NETWORKS,
  socialLink,
  type SocialAccount,
  type SocialNetwork,
} from '@sampledge/contracts';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown, FadeOutLeft, LinearTransition } from 'react-native-reanimated';
import { SocialGlyph } from '../RichProfileView';
import { Text } from '../Text';
import { alpha, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * Your social accounts in the order people see them: add one, edit it, move it up or down,
 * open the link to check it, remove it.
 */
export function SocialLinksEditor({
  value,
  onChange,
}: {
  value: SocialAccount[];
  onChange: (next: SocialAccount[]) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [adding, setAdding] = useState(false);
  const free = SOCIAL_NETWORKS.filter((n) => !value.some((s) => s.network === n));
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  const add = (n: SocialNetwork) => {
    onChange([...value, { network: n, value: '' }]);
    setAdding(false);
  };
  const iconBtn = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    onPress: () => void,
    disabled = false,
    color = c.textMuted,
  ) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ padding: 4, opacity: disabled ? 0.3 : 1 }}
    >
      <Ionicons name={icon} size={18} color={color} />
    </Pressable>
  );

  return (
    <View style={{ gap: space.sm }} testID="social-links-editor">
      <Text variant="meta" tone="muted">
        These show on your profile in this order. Use the arrows to reorder.
      </Text>
      {value.length === 0 ? (
        <View style={[styles.empty, { borderColor: c.border }]}>
          <Text tone="muted" style={{ textAlign: 'center' }}>
            No social accounts yet. Add Instagram, LinkedIn, X and more so people can find you.
          </Text>
        </View>
      ) : null}
      {value.map((s, i) => {
        const label = SOCIAL_LABELS[s.network].label;
        const href = socialLink(s.network, s.value);
        return (
          <Animated.View
            key={s.network}
            entering={FadeInDown.springify()}
            exiting={FadeOutLeft}
            layout={LinearTransition.springify()}
            style={[styles.row, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
            testID={`social-row-${s.network}`}
          >
            <View style={[styles.icon, { backgroundColor: c.surfaceSunken }]}>
              <SocialGlyph network={s.network} />
            </View>
            <TextInput
              value={s.value}
              onChangeText={(t) =>
                onChange(value.map((x, k) => (k === i ? { ...x, value: t } : x)))
              }
              placeholder={`${label}: ${SOCIAL_LABELS[s.network].placeholder}`}
              placeholderTextColor={c.textSubtle}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus={!s.value}
              maxLength={200}
              accessibilityLabel={label}
              style={[styles.input, { color: c.text }]}
            />
            {iconBtn(
              'open-outline',
              `Open ${label} link to check it`,
              () => href && void Linking.openURL(href),
              !href,
            )}
            <View>
              {iconBtn('chevron-up', `Move ${label} up`, () => move(i, -1), i === 0)}
              {iconBtn(
                'chevron-down',
                `Move ${label} down`,
                () => move(i, 1),
                i === value.length - 1,
              )}
            </View>
            {iconBtn(
              'trash-outline',
              `Remove ${label}`,
              () => onChange(value.filter((_, k) => k !== i)),
              false,
              c.danger,
            )}
          </Animated.View>
        );
      })}
      {free.length ? (
        adding ? (
          <View style={[styles.grid, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}>
            {free.map((n) => (
              <Pressable
                key={n}
                onPress={() => add(n)}
                accessibilityRole="button"
                accessibilityLabel={`Add ${SOCIAL_LABELS[n].label}`}
                style={({ pressed }) => [
                  styles.pick,
                  pressed && { backgroundColor: c.surfaceSunken },
                ]}
              >
                <View style={[styles.icon, { backgroundColor: c.surfaceSunken }]}>
                  <SocialGlyph network={n} />
                </View>
                <Text variant="meta" numberOfLines={1}>
                  {SOCIAL_LABELS[n].label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Pressable
            onPress={() => setAdding(true)}
            accessibilityRole="button"
            style={[styles.add, { backgroundColor: alpha(c.accent, 0.1) }]}
          >
            <Ionicons name="add" size={18} color={c.accent} />
            <Text variant="label" tone="accent">
              Add a social account
            </Text>
          </Pressable>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.xs,
  },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, fontSize: typeScale.body.fontSize, paddingVertical: 8 },
  empty: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    padding: space.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.xs,
  },
  pick: { width: '25%', alignItems: 'center', gap: 4, paddingVertical: space.sm, borderRadius: 10 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.md,
    paddingVertical: space.sm + 2,
  },
});
