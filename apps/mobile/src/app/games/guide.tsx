import {
  BRAIN_GAMES,
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  GUIDE_BASICS,
  PACK_BRAIN_GAMES,
  gameGuide,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useGamesHub } from '../../lib/gamesHub';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/** The Game Guide (docs/game-guide.md): every game's page, or one game with ?game=. */
function Guide() {
  const { game, scope } = useLocalSearchParams<{ game?: string; scope?: string }>();
  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{ title: game ? `${gameGuide(game)?.title ?? 'Game'} guide` : 'Game guide' }}
      />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.md }}
        keyboardShouldPersistTaps="handled"
      >
        {game ? <GuidePage id={game} /> : <GuideList brain={scope === 'brain'} />}
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', Guide);

function GuideList({ brain }: { brain: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { hub } = useGamesHub();
  const [q, setQ] = useState('');
  const want = q.trim().toLowerCase();
  const games = brain
    ? BRAIN_GAMES.filter((g) => !PACK_BRAIN_GAMES.some((p) => p.id === g.id))
    : (hub?.games ?? []);
  const shown = games.filter((g) => `${g.title} ${g.blurb}`.toLowerCase().includes(want));
  return (
    <>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Search guides"
        placeholderTextColor={c.textMuted}
        accessibilityLabel="Search guides"
        style={[
          styles.search,
          { color: c.text, borderColor: c.border, backgroundColor: c.surfaceRaised },
        ]}
      />
      {shown.map((g) => (
        <Pressable
          key={g.id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/games/guide', params: { game: g.id } })}
          style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
        >
          <Text style={{ fontSize: 24 }}>{g.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{g.title}</Text>
            <Text variant="meta" tone="muted" numberOfLines={2}>
              {g.blurb}
            </Text>
          </View>
        </Pressable>
      ))}
      {!shown.length ? (
        <Text tone="muted">{hub || brain ? 'No guide matches.' : 'Loading guides…'}</Text>
      ) : null}
      {want
        ? null
        : GUIDE_BASICS.map((b) => <Part key={b.title} title={b.title} lines={b.lines} />)}
    </>
  );
}

function GuidePage({ id }: { id: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const g = useMemo(() => gameGuide(id), [id]);
  if (!g) return <Text tone="muted">There is no guide for this game.</Text>;
  return (
    <>
      <Text variant="title">
        {g.emoji} {g.title}
      </Text>
      <Part title="Objective" lines={[g.objective]} />
      <Part title="How to win" lines={[g.winning]} />
      <Part title="Rules" lines={g.rules} />
      <Part title="Controls" lines={g.controls} />
      <Part title="Scoring" lines={g.scoring} />
      {g.levels.length ? (
        <View style={{ gap: 6 }}>
          <Text variant="label">Levels</Text>
          {DIFFICULTIES.map((d, i) => (
            <View
              key={d}
              style={[styles.level, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
            >
              <Text variant="bodyStrong">{DIFFICULTY_LABELS[d]}</Text>
              {g.levels.map((l) => (
                <View key={l.label} style={styles.fact}>
                  <Text variant="meta" tone="muted">
                    {l.label}
                  </Text>
                  <Text variant="meta" style={{ flex: 1, textAlign: 'right' }}>
                    {l.values[i]}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : null}
      <Part title="Time" lines={[g.time]} />
      <Part title="Playing with others" lines={g.multiplayer} />
      <Part title="The computer" lines={g.computer} />
      <Part title="Tips" lines={g.tips} />
    </>
  );
}

function Part({ title, lines }: { title: string; lines: string[] }) {
  return (
    <View style={{ gap: 4 }}>
      <Text variant="label">{title}</Text>
      {lines.map((l) => (
        <Text key={l} tone="muted">
          {lines.length > 1 ? '• ' : ''}
          {l}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  search: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12, height: 44 },
  card: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'center',
    padding: space.md,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  level: { padding: space.md, borderWidth: 1, borderRadius: radius.md, gap: 2 },
  fact: { flexDirection: 'row', gap: space.md },
});
