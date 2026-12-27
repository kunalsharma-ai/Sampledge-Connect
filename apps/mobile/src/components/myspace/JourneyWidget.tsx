import { Ionicons } from '@expo/vector-icons';
import { tapHabit } from '@sampledge/contracts';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useJourney } from '../../state/useJourney';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { CardEmpty, CardError, CardLoading, Meter, MyCard } from './parts';

const open = () => router.push('/journey' as Href);
/** My Journey on MySpace: what the person chose in its Settings → Layout. Only they see it. */
export function JourneyWidget({ env }: { env: { compact: boolean } }) {
  const c = useTheme().theme.colors;
  const { s, view: v, missing, reload, actions } = useJourney();
  const show = s?.prefs.widgets ?? [];
  const day = (id: string) => v?.by.get(id)?.get(s!.today);
  const fact = (n: string, t: string) => (
    <View style={[styles.fact, { borderColor: c.border }]}>
      <Text variant="heading">{n}</Text>
      <Text variant="meta" tone="muted">
        {t}
      </Text>
    </View>
  );
  return (
    <MyCard
      tone="journey"
      icon="leaf"
      title="My Journey"
      subtitle="Only you see this"
      action={{ label: 'Open', run: open }}
      testID="myspace-journey"
    >
      {!s || !v ? (
        missing ? (
          <CardError text="My Journey didn’t load." retry={() => void reload()} />
        ) : (
          <CardLoading />
        )
      ) : !s.habits.length && !s.goals.length ? (
        <CardEmpty emoji="🌱" text="Open it to start a small habit or set a goal." />
      ) : (
        <View style={{ gap: space.md }}>
          {show.includes('streak') || show.includes('progress') ? (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {show.includes('streak') ? fact(`🔥 ${s.streak.current}`, 'day streak') : null}
              {show.includes('progress')
                ? fact(v.weekPercent === null ? '–' : `${v.weekPercent}%`, 'of this week’s plan')
                : null}
            </View>
          ) : null}
          {show.includes('habits')
            ? [...v.today]
                .sort(
                  (a, b) =>
                    Number(day(a.habitId)?.done ?? false) - Number(day(b.habitId)?.done ?? false),
                )
                .slice(0, env.compact ? 3 : 5)
                .map((h) => {
                  const done = !!day(h.habitId)?.done;
                  return (
                    <View key={h.habitId} style={styles.row}>
                      <Text>{h.icon}</Text>
                      <Text
                        variant="label"
                        tone={done ? 'muted' : 'default'}
                        numberOfLines={1}
                        style={[{ flex: 1 }, done && { textDecorationLine: 'line-through' }]}
                      >
                        {h.name}
                      </Text>
                      <Pressable
                        onPress={() => {
                          const l = tapHabit(h, day(h.habitId), s.today);
                          if (l) void actions.log(h.habitId, s.today, l);
                          else open();
                        }}
                        hitSlop={8}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: done }}
                        accessibilityLabel={`${h.name}, ${done ? 'done' : 'mark as done'}`}
                      >
                        <Ionicons
                          name={done ? 'checkmark-circle' : 'ellipse-outline'}
                          size={32}
                          color={done ? '#059669' : c.textSubtle}
                        />
                      </Pressable>
                    </View>
                  );
                })
            : null}
          {show.includes('goals')
            ? v.goals.slice(0, 3).map((g) => (
                <Pressable
                  key={g.goalId}
                  onPress={open}
                  accessibilityRole="button"
                  accessibilityLabel={`${g.title}, ${g.progress}%`}
                  style={{ gap: 4 }}
                >
                  <View style={styles.row}>
                    <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                      {g.icon} {g.title}
                    </Text>
                    <Text variant="meta" tone="muted">
                      {g.progress}%
                    </Text>
                  </View>
                  <Meter value={g.progress / 100} tone="journey" />
                </Pressable>
              ))
            : null}
        </View>
      )}
    </MyCard>
  );
}
const styles = StyleSheet.create({
  fact: { flex: 1, borderWidth: 1, borderRadius: radius.md, padding: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
