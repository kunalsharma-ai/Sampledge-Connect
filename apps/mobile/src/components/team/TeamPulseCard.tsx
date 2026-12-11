import { Ionicons } from '@expo/vector-icons';
import { TEAM_BUCKET_COLOR, sortTeam, teamBucketOf, teamCounts } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { usePresenceMap, useTeamStatus } from '../../state/useTeamStatus';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { PersonAvatar } from '../Avatar';
import { Text } from '../Text';

/** Home shortcut to Team status: who's online now and the counts (docs/team-status.md). */
export function TeamPulseCard() {
  const { theme } = useTheme();
  const c = theme.colors;
  const team = useTeamStatus();
  const members = useMemo(() => team.data?.members ?? [], [team.data]);
  const ids = useMemo(() => members.map((m) => m.userId), [members]);
  const live = usePresenceMap(ids);
  if (!team.data || members.length === 0) return null;
  const viewOf = (id: string) => live(id) ?? members.find((m) => m.userId === id)?.presence;
  const counts = teamCounts(ids.map(viewOf));
  const online = sortTeam(members, viewOf).filter((m) => {
    const b = teamBucketOf(viewOf(m.userId));
    return b !== 'offline' && b !== 'hidden';
  });
  const pills: [string, number, string][] = [
    ['Available', counts.byBucket.available, TEAM_BUCKET_COLOR.available],
    ['In a call', counts.byBucket.in_call, TEAM_BUCKET_COLOR.in_call],
    ['Busy', counts.byBucket.busy, TEAM_BUCKET_COLOR.busy],
    ['Away', counts.byBucket.away, TEAM_BUCKET_COLOR.away],
  ];
  return (
    <PressableScale
      onPress={() => router.push('/team-status')}
      accessibilityRole="button"
      accessibilityLabel={`Team status, ${counts.online} of ${counts.total} online`}
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
      testID="home-team-pulse"
    >
      <View style={styles.row}>
        <LinearGradient colors={['#10B981', '#0EA5E9']} style={styles.icon}>
          <Ionicons name="radio" size={20} color="#fff" />
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <Text variant="heading">Team status</Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {counts.online} of {counts.total} online · {counts.signedInToday} signed in today
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.textSubtle} />
      </View>
      <View style={[styles.row, { marginTop: space.sm }]}>
        <View style={{ flexDirection: 'row' }}>
          {online.slice(0, 5).map((m, i) => (
            <View
              key={m.userId}
              style={{
                marginLeft: i ? -10 : 0,
                borderRadius: 20,
                borderWidth: 2,
                borderColor: c.surface,
              }}
            >
              <PersonAvatar userId={m.userId} name={m.displayName} size={32} />
            </View>
          ))}
        </View>
        <View style={styles.pills}>
          {pills.map(([label, n, color]) => (
            <View
              key={label}
              style={[styles.pill, { backgroundColor: alpha(color, 0.12), opacity: n ? 1 : 0.5 }]}
            >
              <View style={[styles.dot, { backgroundColor: color }]} />
              <Text variant="meta" style={{ color, fontWeight: '700' }}>
                {n}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.xl, padding: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pills: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 4 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
