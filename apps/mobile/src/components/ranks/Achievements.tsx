import { ACHIEVEMENT_GROUPS, type MyGames } from '@sampledge/contracts';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { SampCoin } from '../coin/SampCoin';
import { Text } from '../Text';

type Item = MyGames['achievements'][number];
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Achievements by kind: how to get each, how far you are, the date and its SampCoins. */
export function Achievements({ items, share }: { items: Item[]; share?: (a: Item) => ReactNode }) {
  const c = useTheme().theme.colors;
  return (
    <View style={{ gap: space.lg }} testID="achievements">
      {ACHIEVEMENT_GROUPS.map((g) => {
        const list = items.filter((a) => a.group === g.id);
        if (!list.length) return null;
        return (
          <View key={g.id} style={{ gap: space.sm }}>
            <Text variant="label" tone="muted">
              {g.title}
            </Text>
            {list.map((a) => (
              <View
                key={a.id}
                testID={`achievement-${a.id}`}
                style={[
                  styles.item,
                  {
                    backgroundColor: a.earnedAt ? alpha('#F59E0B', 0.14) : c.surfaceRaised,
                    borderColor: a.earnedAt ? alpha('#F59E0B', 0.5) : c.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 30, lineHeight: 38, opacity: a.earnedAt ? 1 : 0.45 }}>
                  {a.emoji}
                </Text>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.row}>
                    <Text variant="bodyStrong" style={{ flex: 1 }}>
                      {a.title}
                    </Text>
                    {a.coins ? (
                      <>
                        <SampCoin size={16} />
                        <Text variant="label">{a.coins} SC</Text>
                      </>
                    ) : null}
                  </View>
                  <Text variant="meta" tone="muted">
                    {a.description}
                  </Text>
                  {a.earnedAt ? (
                    <View style={[styles.row, { flexWrap: 'wrap' }]}>
                      <Text variant="meta">Earned {day(a.earnedAt)}</Text>
                      {share?.(a)}
                    </View>
                  ) : a.target > 1 ? (
                    <View style={styles.row}>
                      <View style={[styles.bar, { backgroundColor: c.border }]}>
                        <View
                          style={{
                            height: '100%',
                            borderRadius: 99,
                            backgroundColor: c.accent,
                            width: `${(a.have / a.target) * 100}%`,
                          }}
                        />
                      </View>
                      <Text variant="meta" tone="muted">
                        {a.have} / {a.target}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bar: { flex: 1, height: 6, borderRadius: 99, overflow: 'hidden' },
});
