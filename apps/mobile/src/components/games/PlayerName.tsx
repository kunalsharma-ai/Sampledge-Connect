import { Ionicons } from '@expo/vector-icons';
import { GAMER_NAME_MAX, cleanGamerName, gamerNameProblem } from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useGamerNames, useGamesApi } from '../../lib/gamesHub';
import { useWorkspace } from '../../state/AppProvider';
import { usePeople } from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PersonAvatar } from '../Avatar';
import { Button } from '../Button';
import { Text } from '../Text';

/**
 * Your player name (docs/games-hub.md → Player names): shown instead of your profile name in
 * rooms, lobbies, leaderboards, game chat and results. Same checks as the server.
 */
export function PlayerNameCard() {
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const { selfId } = useWorkspace();
  const nameOf = usePeople();
  const { mine, publish } = useGamerNames();
  const [value, setValue] = useState(mine ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => setValue(mine ?? ''), [mine]);
  const clean = cleanGamerName(value);
  const problem = clean ? gamerNameProblem(clean) : null;
  const changed = clean !== (mine ?? '');
  const profile = nameOf(selfId);
  const save = async (name: string | null) => {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      publish(await api.setGamerName(name));
      setSaved(name ? `You play as ${name}` : 'Your profile name shows in games again');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const note = problem ?? error;
  return (
    <View
      testID="player-name"
      style={[styles.card, { borderColor: c.border, backgroundColor: alpha(c.accent, 0.08) }]}
    >
      <View style={styles.row}>
        <PersonAvatar userId={selfId} name={mine ?? profile} size={40} />
        <View style={{ flex: 1 }}>
          <View style={styles.row}>
            <Ionicons name="game-controller" size={16} color={c.accent} />
            <Text variant="bodyStrong">Your player name</Text>
          </View>
          <Text variant="meta" tone="muted">
            Others see {mine ?? profile} in rooms, leaderboards, game chat and results
            {mine ? '' : ' (your profile name until you pick one)'}.
          </Text>
        </View>
      </View>
      <TextInput
        testID="player-name-input"
        value={value}
        onChangeText={setValue}
        maxLength={GAMER_NAME_MAX + 5}
        placeholder="e.g. Pixel Ninja"
        placeholderTextColor={c.textSubtle}
        accessibilityLabel="Player name"
        autoCapitalize="words"
        autoCorrect={false}
        style={[
          styles.input,
          { borderColor: note ? c.danger : c.border, color: c.text, backgroundColor: c.surface },
        ]}
      />
      <Text
        variant="meta"
        tone={note ? 'danger' : 'muted'}
        style={!note && saved ? { color: c.success } : undefined}
      >
        {note ?? saved ?? '3 to 20 letters or numbers. It must be unique in your workspace.'}
      </Text>
      <View style={styles.row}>
        <Button
          title="Save"
          icon="checkmark"
          busy={busy}
          disabled={!!problem || !changed || !clean}
          onPress={() => void save(clean || null)}
        />
        {mine ? (
          <Button
            title="Use my profile name"
            kind="quiet"
            disabled={busy}
            onPress={() => void save(null)}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  input: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    fontSize: 16,
  },
});
