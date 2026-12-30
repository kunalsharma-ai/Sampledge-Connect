import { Ionicons } from '@expo/vector-icons';
import {
  canonicalTimeZone,
  searchTimeZones,
  timeZoneName,
  timeZoneOffset,
  timeZoneOption,
  type TimeZoneOption,
} from '@sampledge/contracts';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { deviceTimeZone } from '../lib/time';
import { weights, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/** Time zones with search by city, country or name; this phone's zone comes first. */
export function TimeZoneSheet({
  visible,
  value,
  onPick,
  onClose,
}: {
  visible: boolean;
  value: string;
  onPick: (zone: string) => void;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [q, setQ] = useState('');
  const current = canonicalTimeZone(value);
  const phone = canonicalTimeZone(deviceTimeZone());
  const results = useMemo<TimeZoneOption[]>(() => {
    const found = searchTimeZones(q);
    if (q.trim()) return found;
    const top = [...new Set([phone, current])].filter(Boolean);
    return [...top.map(timeZoneOption), ...found.filter((z) => !top.includes(z.id))];
  }, [q, phone, current]);
  const close = () => {
    setQ('');
    onClose();
  };
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: c.background }} edges={['top', 'bottom']}>
        <View style={styles.head}>
          <Text variant="title">Time zone</Text>
          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={8}
          >
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        </View>
        <View style={[styles.search, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}>
          <Ionicons name="search" size={18} color={c.textSubtle} />
          <TextInput
            value={q}
            onChangeText={setQ}
            autoCorrect={false}
            placeholder="Search city or country"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Search time zones"
            style={{
              flex: 1,
              color: c.text,
              fontWeight: weights.regular,
              fontSize: 16,
              height: 44,
            }}
          />
        </View>
        <FlatList
          data={results}
          keyExtractor={(z) => z.id}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={16}
          ListEmptyComponent={
            <Text tone="muted" style={{ textAlign: 'center', padding: space.xl }}>
              No time zone matches “{q}”.
            </Text>
          }
          renderItem={({ item }) => {
            const on = item.id === current;
            const offset = timeZoneOffset(item.id);
            return (
              <Pressable
                onPress={() => {
                  onPick(item.id);
                  close();
                }}
                accessibilityRole="button"
                accessibilityLabel={`${timeZoneName(item.id)}, ${offset}`}
                accessibilityState={{ selected: on }}
                style={({ pressed }) => [
                  styles.row,
                  {
                    backgroundColor: on
                      ? c.surfaceRaised
                      : pressed
                        ? c.surfaceSunken
                        : 'transparent',
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text variant={on ? 'bodyStrong' : 'body'} numberOfLines={1}>
                    {timeZoneName(item.id)}
                  </Text>
                  {item.id === phone ? (
                    <Text variant="meta" tone="accent">
                      This phone’s time zone
                    </Text>
                  ) : null}
                </View>
                <Text variant="label" tone="muted">
                  {offset}
                </Text>
                {on ? <Ionicons name="checkmark" size={18} color={c.accent} /> : null}
              </Pressable>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space.lg,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: space.lg,
    paddingVertical: 10,
    minHeight: 52,
  },
});
