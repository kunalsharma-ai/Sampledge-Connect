import { BRAIN_LEVELS, COGNITIVE_SKILL_INFO, type BrainProgress } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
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

/** The ten challenge levels, with the way to the next one. */
export function LevelLadder({ progress }: { progress: BrainProgress }) {
  const { theme } = useTheme();
  const { level } = progress;
  const here = BRAIN_LEVELS[level.level - 1]!;
  const next = level.next ? BRAIN_LEVELS[level.next - 1]! : null;
  return (
    <View style={{ width: '100%', gap: space.sm }} testID="bp-levels">
      <Text variant="label">
        {next ? `Next: ${next.badge} ${next.label}` : 'Top level reached'}
      </Text>
      <Meter value={level.progress} colors={[here.colors[0], (next ?? here).colors[1]]} />
      {level.needs.length ? (
        <Text variant="meta" tone="muted">
          Still needed: {level.needs.join(' · ')}
        </Text>
      ) : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.sm, paddingVertical: 4 }}
      >
        {BRAIN_LEVELS.map((l) => (
          <View
            key={l.id}
            style={{ width: 72, alignItems: 'center', gap: 4 }}
            accessible
            accessibilityLabel={`${l.label}, ${l.n > here.n ? 'not reached yet' : l.n === here.n ? 'your level' : 'reached'}`}
          >
            <LinearGradient
              colors={l.colors}
              style={[
                styles.level,
                l.n > here.n && { opacity: 0.35 },
                l.n === here.n && { borderWidth: 3, borderColor: theme.colors.accent },
              ]}
            >
              <Text style={{ fontSize: 20 }}>{l.badge}</Text>
            </LinearGradient>
            <Text
              variant="meta"
              tone={l.n === here.n ? undefined : 'muted'}
              style={{ textAlign: 'center' }}
              numberOfLines={2}
            >
              {l.label}
            </Text>
          </View>
        ))}
      </ScrollView>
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
  level: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: space.md, gap: space.sm },
});
