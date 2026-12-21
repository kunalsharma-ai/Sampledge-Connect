import { Ionicons } from '@expo/vector-icons';
import { STATUS_RING_KINDS, STATUS_RING_LABEL, type NetworkPerson } from '@sampledge/contracts';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useApp } from '../state/AppProvider';
import { useStatusFeed } from '../state/useNetwork';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Avatar } from './Avatar';
import { RingChip, StatusRing } from './StatusRing';
import { StatusTimer } from './StatusTimer';
import { Text } from './Text';

/** Status updates at the top of network Home: yours first, then people with new ones. */
export function StatusStrip({ me }: { me: NetworkPerson | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { feed } = useStatusFeed();
  const mine = feed?.mine ?? [];
  // Your own photo and name even before the network profile has loaded (or at work, before
  // SampConnect Network was opened on this phone), never a stand-in "M" for "Me".
  const { session } = useApp();
  const myName = me?.displayName ?? session?.user.displayName ?? 'Me';
  const myPhoto = me?.avatarUrl ?? session?.user.avatarUrl ?? null;
  const mineUnseen = mine.some((s) => !s.viewedByMe);
  const soonest = mine.reduce<(typeof mine)[number] | null>(
    (a, x) => (!a || x.expiresAt < a.expiresAt ? x : a),
    null,
  );
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="overline" tone="subtle" style={{ marginLeft: space.xs }}>
        Status
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        <Pressable
          onPress={() =>
            mine.length
              ? router.push({ pathname: '/network/status/[userId]', params: { userId: 'me' } })
              : router.push('/network/status/new')
          }
          accessibilityRole="button"
          accessibilityLabel={
            mine.length
              ? `Your status, ${mine.length}, ${mineUnseen ? 'not viewed yet' : 'viewed'}`
              : 'Add a status'
          }
          style={styles.item}
        >
          {mine.length ? (
            <StatusRing statuses={mine} size={56}>
              <Avatar name={myName} uri={myPhoto} size={56} />
            </StatusRing>
          ) : (
            <View style={[styles.empty0, { borderColor: c.border }]}>
              <Avatar name={myName} uri={myPhoto} size={56} />
            </View>
          )}
          <Pressable
            onPress={() => router.push('/network/status/new')}
            accessibilityRole="button"
            accessibilityLabel="New status"
            style={[styles.plus, { backgroundColor: c.accent, borderColor: c.background }]}
          >
            <Ionicons name="add" size={16} color={c.onAccent} />
          </Pressable>
          <Text variant="meta" numberOfLines={1} style={styles.name}>
            {mine.length ? 'My status' : 'Add status'}
          </Text>
          {soonest ? (
            // The first of your statuses to disappear: tap to extend, shorten or delete.
            <Pressable
              onPress={() => router.push('/network/status/mine')}
              accessibilityRole="button"
              accessibilityLabel="Manage my statuses"
              hitSlop={6}
            >
              <StatusTimer status={soonest} variant="card" />
            </Pressable>
          ) : null}
        </Pressable>
        {(feed?.people ?? []).map((g) => (
          <Pressable
            key={g.person.userId}
            onPress={() =>
              router.push({
                pathname: '/network/status/[userId]',
                params: { userId: g.person.userId },
              })
            }
            accessibilityRole="button"
            accessibilityLabel={`${g.person.displayName}, ${g.unseen ? `${g.unseen} new` : 'viewed'}, ${STATUS_RING_LABEL[g.ring]}`}
            style={styles.item}
          >
            <StatusRing statuses={g.statuses} size={56}>
              <Avatar name={g.person.displayName} uri={g.person.avatarUrl} size={56} />
            </StatusRing>
            <Text
              variant="meta"
              numberOfLines={1}
              style={styles.name}
              tone={g.unseen ? 'default' : 'muted'}
            >
              {g.person.displayName.split(' ')[0]}
            </Text>
          </Pressable>
        ))}
        {feed && !feed.people.length ? (
          <Text variant="meta" tone="subtle" style={styles.empty}>
            Updates from your connections show here.
          </Text>
        ) : null}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.legend}
      >
        {STATUS_RING_KINDS.map((t) => (
          <RingChip key={t} tone={t} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.md, paddingHorizontal: space.xs, alignItems: 'flex-start' },
  item: { width: 72, alignItems: 'center', gap: 4 },
  empty0: { borderRadius: 40, padding: 3, borderWidth: 1.5, borderStyle: 'dashed' },
  legend: { gap: 6, paddingHorizontal: space.xs },
  plus: {
    position: 'absolute',
    top: 46,
    right: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { maxWidth: 72, textAlign: 'center' },
  empty: { alignSelf: 'center', maxWidth: 200 },
});
