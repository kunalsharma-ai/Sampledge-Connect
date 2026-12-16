import type { CommunityChallenge } from '@sampledge/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStreaksApi } from '../../lib/streaks';
import { useWorkspace } from '../../state/AppProvider';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** A community's weekly challenge and community streak (docs/streaks.md). Members only. */
export function CommunityChallengeCard({ communityId }: { communityId: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const api = useStreaksApi();
  const [data, setData] = useState<CommunityChallenge | null>(null);
  const load = useCallback(() => {
    api
      .community(communityId)
      .then(setData)
      .catch(() => setData(null));
  }, [api, communityId]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    load();
    const off = engine.events.on('streaks', () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(load, 1500);
    });
    return () => off();
  }, [engine, load]);
  if (!data) return null;
  const pct = Math.min(1, data.progress / data.goal);
  const max = Math.max(data.dayNeeds, ...data.days.map((d) => d.active));
  return (
    <View
      testID="community-challenge"
      style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text variant="overline" tone="muted">
            Weekly challenge
          </Text>
          <Text variant="bodyStrong">
            {data.done ? '🎉 Challenge complete!' : 'Keep the conversation going together'}
          </Text>
          <Text variant="meta" tone="muted">
            Each member counts once a day per group. Goal: {data.goal} this week.
          </Text>
        </View>
        <View style={{ alignItems: 'center' }}>
          <Text variant="title">🔥{data.streak}</Text>
          <Text variant="meta" tone="muted">
            day streak
          </Text>
        </View>
      </View>
      <View style={[styles.bar, { backgroundColor: c.surface }]}>
        <View
          style={{
            width: `${Math.round(pct * 100)}%`,
            height: '100%',
            borderRadius: 5,
            backgroundColor: '#8b5cf6',
          }}
        />
      </View>
      <Text variant="meta" tone="muted">
        {data.progress}/{data.goal} · a day keeps the streak with {data.dayNeeds}+ members
      </Text>
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
        {data.days.map((d, i) => (
          <View key={d.day} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
            <View style={[styles.col, { backgroundColor: c.surface }]}>
              <View
                style={{
                  height: `${Math.round((d.active / max) * 100)}%`,
                  borderRadius: 4,
                  backgroundColor: d.active >= data.dayNeeds ? '#06b6d4' : '#06b6d466',
                }}
              />
            </View>
            <Text variant="meta" tone="muted">
              {WEEKDAYS[i]}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: 6, marginBottom: 12 },
  bar: { height: 10, borderRadius: 5, overflow: 'hidden', marginTop: 6 },
  col: {
    width: '100%',
    height: 40,
    borderRadius: 4,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
});
