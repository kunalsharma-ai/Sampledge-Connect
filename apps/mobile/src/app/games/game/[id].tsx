import {
  HUB_GAME_BY_ID,
  HUB_MODE_LABELS,
  type Difficulty,
  type HubMode,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../../components/Button';
import { RewardTableCard } from '../../../components/games/CompanyBoard';
import { ContinuePlaying } from '../../../components/games/ContinuePlaying';
import { PeoplePicker } from '../../../components/PeoplePicker';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useGamesApi } from '../../../lib/gamesHub';
import { useDirectory } from '../../../state/hooks';
import { space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { withSection } from '../../../ui/section';

/** One game: pick how to play (solo, vs computer, two players, group, teams) and who to invite. */
function GameDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const g = HUB_GAME_BY_ID[id];
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useGamesApi();
  const people = useDirectory();
  const [mode, setMode] = useState<HubMode>(g?.modes[0] ?? 'solo');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [invite, setInvite] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!g) return null;
  const isRoom = mode === 'two' || mode === 'group' || mode === 'teams';
  const max = mode === 'two' ? 1 : g.players.max - 1;
  const need = mode === 'two' ? 1 : Math.max(0, g.players.min - 1);

  /** The game's own chat room: joined on open, then the full chat screen (emoji, replies…). */
  const openChat = async () => {
    try {
      const info = await api.openChat(g.id);
      router.push({ pathname: '/conversation/[id]', params: { id: info.conversationId } });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.createRoom({
        game: g.id,
        mode: mode as 'two' | 'group' | 'teams',
        invite,
        ...(mode === 'teams'
          ? { teams: invite.map((_, i) => (i % 2 === 0 ? 1 : 0)), hostTeam: 0 }
          : {}),
        ...(g.settings ? { settings: g.settings } : {}),
      });
      router.replace({ pathname: '/games/room/[id]', params: { id: r.roomId } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const chip = (on: boolean, label: string, onPress: () => void) => (
    <Pressable
      key={label}
      onPress={onPress}
      style={[
        styles.chip,
        { backgroundColor: on ? c.accent : c.surfaceRaised, borderColor: c.border },
      ]}
    >
      <Text variant="label" style={{ color: on ? c.onAccent : c.text }}>
        {label}
      </Text>
    </Pressable>
  );

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <LinearGradient
        colors={g.colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.art}
      >
        <Text style={{ fontSize: 64 }}>{g.emoji}</Text>
      </LinearGradient>
      <Text variant="heading">{g.title}</Text>
      <Text tone="muted">{g.blurb}</Text>
      <Text variant="meta" tone="subtle">
        ⏱ {g.minutes}
        {g.players.max > 1 ? ` · ${g.players.min}-${g.players.max} players` : ''}
      </Text>
      <RewardTableCard gameId={g.id} />
      <View style={styles.row}>
        <Button
          title="Players’ chat"
          icon="chatbubbles"
          kind="quiet"
          accessibilityLabel="Open the players’ chat"
          onPress={() => void openChat()}
        />
        <Button
          title="Leaderboard"
          icon="trophy"
          kind="quiet"
          onPress={() => router.push({ pathname: '/games/ranks', params: { game: g.id } } as never)}
        />
      </View>
      {g.resumable ? <ContinuePlaying game={g.id} title="You have an unfinished game" /> : null}
      <Text variant="label">How do you want to play?</Text>
      <View style={styles.row}>
        {g.modes.map((m) => chip(mode === m, HUB_MODE_LABELS[m], () => setMode(m)))}
      </View>
      {!isRoom && g.difficulty ? (
        <>
          <Text variant="label">Difficulty</Text>
          <View style={styles.row}>
            {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) =>
              chip(
                difficulty === d,
                d === 'easy' ? '🙂 Easy' : d === 'medium' ? '😎 Medium' : '🔥 Hard',
                () => setDifficulty(d),
              ),
            )}
          </View>
        </>
      ) : null}
      <View style={{ gap: 4 }}>
        <Text variant="label">How to play</Text>
        {g.howTo.map((h) => (
          <Text key={h} variant="meta" tone="muted">
            • {h}
          </Text>
        ))}
      </View>
      {error ? <Text tone="danger">{error}</Text> : null}
      {isRoom ? (
        <>
          <Button
            title={mode === 'two' ? 'Send challenge' : 'Create game'}
            icon="person-add"
            busy={busy}
            disabled={busy || invite.length < need}
            onPress={() => void create()}
          />
          <Text variant="label">
            Invite people ({invite.length} of {max})
          </Text>
        </>
      ) : (
        <Button
          title="Play now"
          icon="play"
          onPress={() =>
            router.replace({ pathname: '/games/play', params: { game: g.id, mode, difficulty } })
          }
        />
      )}
    </View>
  );

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: g.title }} />
      {isRoom ? (
        <View style={{ flex: 1, padding: space.lg }}>
          <PeoplePicker
            people={people}
            selected={invite}
            onChange={(ids) => setInvite(ids.slice(0, max))}
            header={header}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: space.lg }}>{header}</ScrollView>
      )}
    </Screen>
  );
}
export default withSection('games', GameDetail);

const styles = StyleSheet.create({
  art: { height: 150, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
