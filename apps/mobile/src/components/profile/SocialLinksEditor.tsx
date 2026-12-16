import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_ACCOUNT_AUDIENCES,
  SOCIAL_LABELS,
  SOCIAL_NETWORKS,
  SOCIAL_NETWORK_SIDE,
  socialLink,
  socialSide,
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

type Side = 'career' | 'social';
const AUDIENCE: Record<(typeof SOCIAL_ACCOUNT_AUDIENCES)[number], string> = {
  everyone: 'Everyone',
  connections: 'Friends',
  only_me: 'Only me',
};

/**
 * One side's external accounts (docs/identity.md → External accounts): CareerSpace's
 * professional profiles or SocialSphere's social handles. `value` is the whole list; only this
 * side's accounts are shown and changed. Nothing is copied between sides; X, a website or a
 * custom link can move to the other side.
 */
export function SocialLinksEditor({
  value,
  onChange,
  side,
}: {
  value: SocialAccount[];
  onChange: (next: SocialAccount[]) => void;
  side: Side;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const mine = value.filter((s) => socialSide(s) === side);
  const free = SOCIAL_NETWORKS.filter(
    (n) =>
      (SOCIAL_NETWORK_SIDE[n] === side || SOCIAL_NETWORK_SIDE[n] === 'either') &&
      (n === 'custom' || !mine.some((s) => s.network === n)) &&
      SOCIAL_LABELS[n].label.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const setMine = (next: SocialAccount[]) => {
    const queue = [...next];
    const out: SocialAccount[] = [];
    for (const s of value) {
      if (socialSide(s) !== side) out.push(s);
      else if (queue.length) out.push(queue.shift()!);
    }
    onChange([...out, ...queue]);
  };
  const update = (item: SocialAccount, patch: Partial<SocialAccount>) =>
    onChange(value.map((x) => (x === item ? { ...x, ...patch } : x)));
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= mine.length) return;
    const next = [...mine];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setMine(next);
  };
  const add = (n: SocialNetwork) => {
    onChange([...value, { network: n, value: '', side, audience: 'everyone' }]);
    setAdding(false);
    setQ('');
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
    <View style={{ gap: space.sm }} testID={`social-links-editor-${side}`}>
      <Text variant="meta" tone="muted">
        {side === 'career'
          ? 'Shown on CareerSpace only. Use the arrows to reorder.'
          : 'Shown on SocialSphere only. Use the arrows to reorder.'}
      </Text>
      {mine.length === 0 ? (
        <View style={[styles.empty, { borderColor: c.border }]}>
          <Text tone="muted" style={{ textAlign: 'center' }}>
            {side === 'career'
              ? 'No professional profiles yet. Add LinkedIn, GitHub or your portfolio.'
              : 'No social handles yet. Add Instagram, Snapchat or WhatsApp.'}
          </Text>
        </View>
      ) : null}
      {mine.map((s, i) => {
        const label = s.network === 'custom' && s.label ? s.label : SOCIAL_LABELS[s.network].label;
        const href = socialLink(s.network, s.value);
        const bad = !!s.value.trim() && !href;
        const canSwap =
          SOCIAL_NETWORK_SIDE[s.network] === 'either' &&
          (s.network === 'custom' ||
            !value.some((o) => o !== s && o.network === s.network && socialSide(o) !== side));
        return (
          <Animated.View
            key={`${s.network}-${value.indexOf(s)}`}
            entering={FadeInDown.springify()}
            exiting={FadeOutLeft}
            layout={LinearTransition.springify()}
            style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
            testID={`social-row-${side}-${s.network}`}
          >
            <View style={styles.row}>
              <View style={[styles.icon, { backgroundColor: c.surfaceSunken }]}>
                <SocialGlyph network={s.network} />
              </View>
              <TextInput
                value={s.value}
                onChangeText={(t) => update(s, { value: t })}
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
                  i === mine.length - 1,
                )}
              </View>
              {iconBtn(
                'trash-outline',
                `Remove ${label}`,
                () => onChange(value.filter((x) => x !== s)),
                false,
                c.danger,
              )}
            </View>
            {bad ? (
              <Text variant="meta" style={{ color: c.danger }}>
                Use a username or a full https:// link.
              </Text>
            ) : null}
            {s.network === 'custom' ? (
              <TextInput
                value={s.label ?? ''}
                onChangeText={(t) => update(s, { label: t || null })}
                placeholder="Platform name, e.g. Mastodon"
                placeholderTextColor={c.textSubtle}
                maxLength={40}
                accessibilityLabel="Platform name"
                style={[styles.small, { color: c.text, borderColor: c.border }]}
              />
            ) : null}
            <TextInput
              value={s.description ?? ''}
              onChangeText={(t) => update(s, { description: t || null })}
              placeholder="Optional note, e.g. Travel photos"
              placeholderTextColor={c.textSubtle}
              maxLength={120}
              accessibilityLabel={`${label} note`}
              style={[styles.small, { color: c.text, borderColor: c.border }]}
            />
            <View style={styles.chips}>
              {SOCIAL_ACCOUNT_AUDIENCES.map((a) => {
                const on = (s.audience ?? 'everyone') === a;
                return (
                  <Pressable
                    key={a}
                    onPress={() => update(s, { audience: a })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${label}: ${AUDIENCE[a]} can see it`}
                    style={[
                      styles.chip,
                      {
                        borderColor: on ? c.accent : c.border,
                        backgroundColor: on ? alpha(c.accent, 0.14) : 'transparent',
                      },
                    ]}
                  >
                    <Text variant="meta">{AUDIENCE[a]}</Text>
                  </Pressable>
                );
              })}
              {canSwap ? (
                <Pressable
                  onPress={() => update(s, { side: side === 'career' ? 'social' : 'career' })}
                  accessibilityRole="button"
                  style={[styles.chip, { borderColor: c.border }]}
                >
                  <Text variant="meta" tone="accent">
                    Move to {side === 'career' ? 'SocialSphere' : 'CareerSpace'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </Animated.View>
        );
      })}
      {adding ? (
        <View style={{ gap: space.xs }}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search platforms"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Search platforms"
            style={[styles.small, { color: c.text, borderColor: c.border }]}
          />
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
        </View>
      ) : (
        <Pressable
          onPress={() => setAdding(true)}
          accessibilityRole="button"
          style={[styles.add, { backgroundColor: alpha(c.accent, 0.1) }]}
        >
          <Ionicons name="add" size={18} color={c.accent} />
          <Text variant="label" tone="accent">
            {side === 'career' ? 'Add a professional profile' : 'Add a social handle'}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.xs,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.xs,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  small: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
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
