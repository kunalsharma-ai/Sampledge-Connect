import { Ionicons } from '@expo/vector-icons';
import { HUB_GAME_BY_ID, type UnfinishedGame } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { confirmThen } from '../../lib/confirm';
import { lastPlayed, useGamesApi, useUnfinishedGames } from '../../lib/gamesHub';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Vs computer · Hard", "Daily challenge", "Solo · Easy". */
export function sessionModeLabel(x: Pick<UnfinishedGame, 'mode' | 'difficulty' | 'daily'>) {
  if (x.daily) return 'Daily challenge';
  return `${x.mode === 'computer' ? 'Vs computer' : 'Solo'} · ${cap(x.difficulty)}`;
}

/** Opens a saved game where it was left. */
export function resumeGame(
  x: Pick<UnfinishedGame, 'game' | 'mode' | 'difficulty' | 'daily' | 'sessionId'>,
) {
  router.push({
    pathname: '/games/play',
    params: {
      game: x.game,
      mode: x.mode,
      difficulty: x.difficulty,
      ...(x.daily ? { daily: '1' } : {}),
      resume: x.sessionId,
    },
  });
}

/**
 * Continue playing (docs/games-hub.md → Resume): every unfinished solo or vs-computer game,
 * last played first, with progress, level and last played, plus Resume / Restart / End.
 * Saved on the server as you play, so it is the same on every device.
 */
export function ContinuePlaying({
  game,
  title = 'Continue playing',
}: {
  game?: string;
  title?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useGamesApi();
  const { list, error, reload } = useUnfinishedGames();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ tone: 'danger' | 'success'; text: string } | null>(null);
  const rows = (list ?? []).filter((x) => !game || x.game === game);
  if (error && !list)
    return (
      <Pressable onPress={() => void reload()}>
        <Text tone="danger">Your saved games didn’t load: {error}. Tap to try again.</Text>
      </Pressable>
    );
  if (!list || !rows.length) return null;

  const restart = (x: UnfinishedGame) =>
    confirmThen(
      `Restart ${HUB_GAME_BY_ID[x.game]?.title ?? 'game'}?`,
      'Your saved progress for this game is lost and a new game starts from the beginning. It earns no SampCoins.',
      'Restart game',
      () => {
        setBusy(x.sessionId);
        api
          .restartSolo(x.sessionId)
          .then((s) => {
            void reload();
            resumeGame({ ...x, sessionId: s.sessionId });
          })
          .catch((e) =>
            setNote({ tone: 'danger', text: `Couldn’t restart: ${(e as Error).message}` }),
          )
          .finally(() => setBusy(null));
      },
    );
  const end = (x: UnfinishedGame) =>
    confirmThen(
      'End this game?',
      'It leaves Continue playing for good and earns no SampCoins. Finished games stay in your history.',
      'End game',
      () => {
        setBusy(x.sessionId);
        api
          .solo(x.sessionId)
          .then((s) => api.finishSolo(x.sessionId, s.log, s.elapsedMs, true))
          .then(() => {
            setNote({ tone: 'success', text: 'Game ended' });
            void reload();
          })
          .catch((e) =>
            setNote({ tone: 'danger', text: `Couldn’t end it: ${(e as Error).message}` }),
          )
          .finally(() => setBusy(null));
      },
    );

  return (
    <View style={{ gap: space.sm }} testID="continue-playing">
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <Text variant="title">▶ {title}</Text>
        <Text variant="meta" tone="muted">
          {rows.length} unfinished · saved on every device
        </Text>
      </View>
      {note ? <Text tone={note.tone === 'danger' ? 'danger' : 'accent'}>{note.text}</Text> : null}
      {rows.map((x) => {
        const g = HUB_GAME_BY_ID[x.game];
        if (!g) return null;
        const pct = x.progress?.pct ?? null;
        return (
          <View
            key={x.sessionId}
            testID="resume-card"
            style={[
              styles.card,
              {
                backgroundColor: c.surfaceRaised,
                borderColor: c.border,
                opacity: busy === x.sessionId ? 0.6 : 1,
              },
            ]}
          >
            <Pressable
              accessibilityLabel={`Resume ${g.title}`}
              onPress={() => resumeGame(x)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
            >
              <LinearGradient
                colors={g.colors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.icon}
              >
                <Text style={{ fontSize: 24 }}>{g.emoji}</Text>
              </LinearGradient>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {g.title}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {sessionModeLabel(x)}
                  {x.progress?.level ? ` · ${x.progress.level}` : ''}
                </Text>
                <Text variant="meta" tone="subtle">
                  🕒 {lastPlayed(x.updatedAt)}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text variant="title">{pct === null ? '–' : `${Math.round(pct)}%`}</Text>
                <Text variant="meta" tone="muted">
                  done
                </Text>
              </View>
            </Pressable>
            <View style={[styles.track, { backgroundColor: alpha(c.text, 0.08) }]}>
              <LinearGradient
                colors={g.colors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{
                  width: `${pct ?? 8}%`,
                  height: '100%',
                  borderRadius: 99,
                  opacity: pct === null ? 0.4 : 1,
                }}
              />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text variant="meta" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
                {x.progress?.stage ?? (x.moves ? `${x.moves} moves made` : 'Not started yet')}
              </Text>
              {x.progress?.score ? (
                <Text variant="meta" tone="muted">
                  {x.progress.score} pts so far
                </Text>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Button title="Resume" icon="play" onPress={() => resumeGame(x)} />
              </View>
              {!x.daily ? (
                <Button title="Restart" icon="refresh" kind="quiet" onPress={() => restart(x)} />
              ) : null}
              <Pressable
                accessibilityLabel={`End ${g.title}`}
                onPress={() => end(x)}
                hitSlop={8}
                style={{ padding: 6 }}
              >
                <Ionicons name="trash-outline" size={20} color={c.textSubtle} />
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: 10 },
  icon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  track: { height: 8, borderRadius: 99, overflow: 'hidden' },
});
