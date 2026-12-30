import {
  RADAR_REL_COLORS,
  RADAR_REL_LABELS,
  compactCount,
  radarPrimaryRel,
  type MySpaceSummary,
  type RadarPerson,
  type RadarRelation,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Platform, StyleSheet, TextInput, View } from 'react-native';
import { PersonAvatar } from '../../components/Avatar';
import { Chips } from '../../components/Chips';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { ago } from '../../components/myspace/parts';
import { useNet } from '../../state/useNetwork';
import { weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';

type Filter = 'all' | 'active' | RadarRelation;
const WHAT = {
  status: 'shared a status',
  post: 'posted',
  follow: 'followed you',
  connect: 'connected with you',
} as const;
const FILTERS = ['all', 'active', 'friend', 'colleague', 'following', 'follower'] as const;

/**
 * Everyone on the Social Activity Radar as a list (MySpace → radar → See everyone):
 * active people first, search by name or @ID, filter by relation. Blocked people never show.
 */
export default function RadarPeople() {
  const { theme } = useTheme();
  const c = theme.colors;
  const params = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<Filter>(
    (FILTERS as readonly string[]).includes(params.filter ?? '')
      ? (params.filter as Filter)
      : 'all',
  );
  const [q, setQ] = useState('');
  const data = useNet<MySpaceSummary>('/v1/network/myspace').data;
  const people = data?.radar.people ?? [];
  const totals = data?.radar.totals;
  const needle = q.trim().toLowerCase();
  const shown = useMemo(
    () =>
      people.filter(
        (p) =>
          (filter === 'all' ? true : filter === 'active' ? !!p.active : p.rels.includes(filter)) &&
          (!needle ||
            p.person.displayName.toLowerCase().includes(needle) ||
            p.person.handle.toLowerCase().includes(needle)),
      ),
    [people, filter, needle],
  );
  const label = (f: Filter) => {
    const n = totals
      ? f === 'all'
        ? totals.all
        : f === 'active'
          ? totals.active
          : totals[f]
      : null;
    const name = f === 'all' ? 'All' : f === 'active' ? 'Active today' : RADAR_REL_LABELS[f];
    return n === null ? name : `${name} ${compactCount(n)}`;
  };

  const row = ({ item: p }: { item: RadarPerson }) => (
    <PressableScale
      onPress={() =>
        p.active?.what === 'status'
          ? router.push(`/network/status/${p.person.userId}`)
          : router.push({ pathname: '/network/person/[id]', params: { id: p.person.userId } })
      }
      accessibilityLabel={p.person.displayName}
      style={styles.row}
    >
      <View style={{ opacity: p.active ? 1 : 0.6 }}>
        <PersonAvatar
          userId={p.person.userId}
          name={p.person.displayName}
          uri={p.person.avatarUrl}
          size={40}
          presence={false}
        />
        {p.active ? (
          <View
            style={[
              styles.activeDot,
              {
                backgroundColor: RADAR_REL_COLORS[radarPrimaryRel(p.rels)],
                borderColor: c.surface,
              },
            ]}
          />
        ) : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" numberOfLines={1} style={{ fontWeight: '700' }}>
          {p.person.displayName}
        </Text>
        <Text variant="meta" tone="subtle" numberOfLines={1}>
          {p.active ? `${WHAT[p.active.what]} · ${ago(p.active.at)}` : `@${p.person.handle}`}
        </Text>
      </View>
      <View style={styles.tags}>
        {p.rels.map((r) => (
          <View key={r} style={[styles.tag, { backgroundColor: `${RADAR_REL_COLORS[r]}22` }]}>
            <Text style={{ color: RADAR_REL_COLORS[r], fontSize: 10, fontWeight: '700' }}>
              {RADAR_REL_LABELS[r].replace(/s$/, '')}
            </Text>
          </View>
        ))}
      </View>
    </PressableScale>
  );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Everyone on your radar' }} />
      <FlatList
        data={shown}
        keyExtractor={(p) => p.person.userId}
        renderItem={row}
        contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: 2 }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: space.sm, marginBottom: space.sm }}>
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="Search by name or @ID"
              placeholderTextColor={c.textSubtle}
              accessibilityLabel="Search people on your radar"
              autoCapitalize="none"
              style={[
                styles.input,
                { color: c.text, borderColor: c.border, backgroundColor: c.surface },
              ]}
            />
            <Chips
              label="Show"
              options={FILTERS.map((f) => ({ key: f, label: label(f) }))}
              selected={[filter]}
              onToggle={setFilter}
            />
          </View>
        }
        ListEmptyComponent={
          <Text tone="subtle" style={{ textAlign: 'center', paddingVertical: space.xl }}>
            {data ? 'No one matches.' : 'Loading…'}
          </Text>
        }
        ListFooterComponent={
          totals && totals.all > people.length ? (
            <Text variant="meta" tone="subtle" style={{ marginTop: space.md }}>
              Showing the {people.length} most recent of {totals.all}. Search People to find anyone
              else.
            </Text>
          ) : undefined
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 8 },
  activeDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  tags: { flexDirection: 'row', gap: 4 },
  tag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.pill },
  input: {
    fontWeight: weights.regular,
    fontSize: 16,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
});
