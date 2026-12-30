import { COGNITIVE_SKILL_INFO, type BrainProgress } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';
import { radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { Text } from '../../Text';

function Meter({ value, colors }: { value: number; colors: [string, string] }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.meter, { backgroundColor: theme.colors.border }]}>
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ width: `${Math.round(value * 100)}%`, height: '100%', borderRadius: 99 }}
      />
    </View>
  );
}

/** The eight cognitive skill scores. */
export function SkillList({
  progress,
  onGame,
}: {
  progress: BrainProgress;
  onGame?: (id: string) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <View
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
      testID="bp-skills"
    >
      {progress.skills.map((s) => {
        const info = COGNITIVE_SKILL_INFO[s.skill];
        return (
          <Pressable
            key={s.skill}
            disabled={!onGame}
            onPress={() => onGame?.(info.practice)}
            accessibilityRole={onGame ? 'button' : undefined}
            accessibilityLabel={`${info.label}, ${s.score == null ? 'not played yet' : Math.round(s.score)}${onGame ? '. Practise' : ''}`}
            style={{ gap: 6, paddingVertical: 4, minHeight: 44 }}
            testID={`bp-skill-${s.skill}`}
          >
            <View style={styles.row}>
              <Text variant="label" style={{ flex: 1 }}>
                {info.emoji} {info.label}
              </Text>
              <Text variant="meta" tone="muted">
                {s.score == null
                  ? 'Not played yet'
                  : s.provisional
                    ? 'Early estimate'
                    : s.change
                      ? `${s.change > 0 ? '▲' : '▼'} ${Math.abs(s.change)}`
                      : ''}
              </Text>
              <Text variant="heading" style={{ minWidth: 34, textAlign: 'right' }}>
                {s.score == null ? '–' : Math.round(s.score)}
              </Text>
            </View>
            <Meter value={(s.score ?? 0) / 100} colors={info.colors} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  meter: { height: 8, borderRadius: 99, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: space.md, gap: space.sm },
});
