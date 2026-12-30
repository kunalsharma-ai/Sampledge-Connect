import {
  GAMER_NAME_MAX,
  GAMER_NAME_MIN,
  cleanGamerName,
  gamerNameKey,
  gamingNameProblem,
  type GamingNameCheck,
  type GamingNameState,
} from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useGamerNames, useGamesApi } from '../../lib/gamesHub';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';

/**
 * Your player name (docs/gaming-profile.md → The name): one person per name in all of
 * SampConnect. Says while you type whether it is free, and offers others when it is not.
 */
export function PlayerNameForm({
  state,
  onSaved,
}: {
  state: GamingNameState;
  onSaved: () => void;
}) {
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const { publish } = useGamerNames();
  const [value, setValue] = useState(state.own ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<GamingNameCheck | null>(null);
  const clean = cleanGamerName(value);
  const same = gamerNameKey(clean) === gamerNameKey(state.own ?? '') && !state.shared;
  const changed = clean !== (state.own ?? '') || state.shared;
  const problem = clean ? gamingNameProblem(clean) : null;
  useEffect(() => {
    setFound(null);
    setError(null);
    if (!clean || !changed) return;
    let live = true;
    const t = setTimeout(
      () =>
        void api.match
          .checkName(clean)
          .then((r) => live && setFound(r))
          .catch(() => undefined),
      400,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [api, clean, changed]);
  const save = async (name: string | null) => {
    setBusy(true);
    setError(null);
    try {
      publish(await api.setGamerName(name));
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const bad = error ?? problem ?? found?.problem ?? null;
  const good = !bad && !!found?.free && changed;
  const locked = state.left === 0 && !same;
  const { changes, days } = state.rules;
  return (
    <View testID="player-name" style={{ gap: space.md }}>
      {state.shared ? (
        <Text>
          Somebody else in SampConnect had the name “{state.own}” first. Pick a new one to have a
          name that is only yours.
        </Text>
      ) : null}
      <TextInput
        testID="player-name-input"
        value={value}
        onChangeText={setValue}
        maxLength={GAMER_NAME_MAX + 5}
        placeholder="e.g. ShadowKnight"
        placeholderTextColor={c.textSubtle}
        accessibilityLabel="Player name"
        autoCapitalize="words"
        autoCorrect={false}
        style={[
          styles.input,
          {
            borderColor: bad ? c.danger : good ? c.success : c.border,
            color: c.text,
            backgroundColor: c.surface,
          },
        ]}
      />
      <Text
        variant="meta"
        tone={bad ? 'danger' : 'muted'}
        style={good ? { color: c.success, fontWeight: '700' } : undefined}
        accessibilityLiveRegion="polite"
        testID="player-name-says"
      >
        {bad ??
          (good
            ? `✓ ${clean} is free`
            : `${GAMER_NAME_MIN} to ${GAMER_NAME_MAX} letters or numbers. Capitals make no difference.`)}
      </Text>
      {found?.ideas.length && bad ? (
        <View style={styles.wrap} testID="player-name-ideas">
          <Text variant="meta" tone="muted">
            Free right now:
          </Text>
          {found.ideas.map((n) => (
            <Pressable
              key={n}
              accessibilityRole="button"
              onPress={() => setValue(n)}
              style={[
                styles.idea,
                { borderColor: c.border, backgroundColor: alpha(c.accent, 0.1) },
              ]}
            >
              <Text variant="label">{n}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Text variant="meta" tone="muted">
        {locked && state.nextAt
          ? `The next change is possible on ${new Date(state.nextAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.`
          : !state.own || state.shared
            ? `Your first name is free. After that you can change it ${changes} times in ${days} days.`
            : `${state.left} of ${changes} changes left in ${days} days.`}
      </Text>
      <Button
        title="Save name"
        icon="checkmark"
        busy={busy}
        disabled={!!bad || !changed || !clean || locked}
        onPress={() => void save(clean)}
      />
      {state.own ? (
        <Button
          title="Play without an own name"
          kind="quiet"
          disabled={busy}
          onPress={() => void save(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    fontSize: 16,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  idea: {
    minHeight: 40,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
  },
});
