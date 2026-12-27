import { LIVE_CATEGORIES, liveCategoryLabel, type LiveCategory } from '@sampledge/contracts';
import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { deviceTimeZone } from '../../lib/time';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { Text } from '../Text';
import { TimeZoneSheet } from '../TimeZoneSheet';
import { liveInput } from './LiveCards';

export const LANGUAGES = [
  ['en', 'English'],
  ['hi', 'Hindi'],
  ['bn', 'Bengali'],
  ['te', 'Telugu'],
  ['mr', 'Marathi'],
  ['ta', 'Tamil'],
  ['gu', 'Gujarati'],
  ['kn', 'Kannada'],
  ['ml', 'Malayalam'],
  ['pa', 'Punjabi'],
  ['ur', 'Urdu'],
  ['ar', 'Arabic'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['de', 'German'],
  ['pt', 'Portuguese'],
  ['id', 'Indonesian'],
  ['ja', 'Japanese'],
  ['zh', 'Chinese'],
] as const;

export function SearchField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (t: string) => void;
  label: string;
}) {
  const c = useTheme().theme.colors;
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={label}
      placeholderTextColor={c.textSubtle}
      accessibilityLabel={label}
      style={[
        liveInput.search,
        { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
      ]}
    />
  );
}

/** One row of choices that scrolls sideways. */
export function ChipRow<K extends string>(props: Parameters<typeof Chips<K>>[0]) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <Chips {...props} />
    </ScrollView>
  );
}

/** Tap a category to filter by it, again for all. */
export function CategoryFilter({
  value,
  onChange,
  live,
}: {
  value: LiveCategory | null;
  onChange: (c: LiveCategory | null) => void;
  /** How many are on air in each. */
  live?: { id: LiveCategory; live: number }[];
}) {
  return (
    <ChipRow
      multi
      label="Category"
      options={LIVE_CATEGORIES.map((x) => {
        const n = live?.find((l) => l.id === x.id)?.live;
        return { key: x.id, label: liveCategoryLabel(x.id) + (n ? ` (${n} live)` : '') };
      })}
      selected={value ? [value] : []}
      onToggle={(k) => onChange(k === value ? null : k)}
    />
  );
}

export function SwitchRow({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text>{label}</Text>
        {hint ? (
          <Text variant="meta" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
      />
    </View>
  );
}

export function ZoneField({ value, onChange }: { value: string; onChange: (z: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        kind="quiet"
        icon="globe-outline"
        title={`Time zone: ${value.replace(/_/g, ' ')}${value === deviceTimeZone() ? ' (this phone)' : ''}`}
        onPress={() => setOpen(true)}
      />
      <TimeZoneSheet
        visible={open}
        value={value}
        onPick={(z) => {
          onChange(z);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
