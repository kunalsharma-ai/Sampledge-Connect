import { Ionicons } from '@expo/vector-icons';
import { PROFILE_AUDIENCE_LABELS, type ProfileAudience } from '@sampledge/contracts';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { BottomSheet } from './Connect';

const ICON: Record<ProfileAudience, keyof typeof Ionicons.glyphMap> = {
  everyone: 'globe-outline',
  members: 'people-outline',
  followers: 'heart-outline',
  connections: 'person-outline',
  selected: 'checkbox-outline',
  nobody: 'lock-closed-outline',
  hidden: 'eye-off-outline',
};

/** One choice from a short list, opened from the line it belongs to. */
export function PickLine<K extends string>({
  label,
  hint,
  value,
  options,
  onChange,
  divider,
  icon,
}: {
  label: string;
  hint?: string;
  value: K;
  options: { id: K; label: string; hint?: string; icon?: keyof typeof Ionicons.glyphMap }[];
  onChange: (v: K) => void;
  divider?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [open, setOpen] = useState(false);
  const now = options.find((o) => o.id === value);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${now?.label ?? value}`}
        testID={`pick-${label}`}
        style={({ pressed }) => [
          styles.line,
          divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
          pressed && { opacity: 0.7 },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Text variant="label">{label}</Text>
          {hint ? (
            <Text variant="meta" tone="muted">
              {hint}
            </Text>
          ) : null}
        </View>
        <View style={[styles.value, { borderColor: c.border }]}>
          {icon ? <Ionicons name={icon} size={13} color={c.textMuted} /> : null}
          <Text variant="meta" numberOfLines={1}>
            {now?.label ?? value}
          </Text>
          <Ionicons name="chevron-down" size={12} color={c.textSubtle} />
        </View>
      </Pressable>
      {open ? (
        <BottomSheet title={label} hint={hint} onClose={() => setOpen(false)}>
          <View accessibilityRole="radiogroup" accessibilityLabel={label}>
            {options.map((o) => (
              <Pressable
                key={o.id}
                onPress={() => {
                  setOpen(false);
                  if (o.id !== value) onChange(o.id);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: o.id === value }}
                aria-checked={o.id === value}
                accessibilityLabel={o.label}
                style={styles.option}
              >
                {o.icon ? <Ionicons name={o.icon} size={20} color={c.textMuted} /> : null}
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{o.label}</Text>
                  {o.hint ? (
                    <Text variant="meta" tone="muted">
                      {o.hint}
                    </Text>
                  ) : null}
                </View>
                {o.id === value ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
              </Pressable>
            ))}
          </View>
        </BottomSheet>
      ) : null}
    </>
  );
}

/** Who sees one part of your profile. */
export function AudienceLine({
  value,
  offered,
  ...rest
}: {
  label: string;
  hint?: string;
  value: ProfileAudience;
  offered: readonly ProfileAudience[];
  onChange: (a: ProfileAudience) => void;
  divider?: boolean;
}) {
  // A choice the Console no longer offers stays listed for who already has it.
  const list = offered.includes(value) ? offered : [...offered, value];
  return (
    <PickLine
      {...rest}
      value={value}
      icon={ICON[value]}
      options={list.map((a) => ({ id: a, icon: ICON[a], ...PROFILE_AUDIENCE_LABELS[a] }))}
    />
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 11,
    paddingHorizontal: space.lg,
  },
  value: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: 190,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
});
