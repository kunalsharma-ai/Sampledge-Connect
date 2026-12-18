import {
  BRAIN_GAMES,
  BRAIN_GAME_BY_ID,
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  INVITE_REASON_LABEL,
  arenaHiddenGames,
  arenaPackChoices,
  type BrainOverview,
  type Difficulty,
  type InvitablePeople,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Chip, GradientButton } from '../../components/brain/BrainBits';
import { PeoplePicker } from '../../components/PeoplePicker';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useBrainOverview } from '../../lib/brain';
import { useGamesApi } from '../../lib/gamesHub';
import type { DirectoryEntry } from '../../state/hooks';
import { space } from '../../theme/themes';
import { withSection } from '../../ui/section';

function defaultVariant(id: string, data: BrainOverview | null): string | null {
  const packs = data ? arenaPackChoices(data, id) : null;
  if (packs) return packs[0]?.variant ?? null;
  const g = BRAIN_GAME_BY_ID[id];
  return g?.defaultVariant ?? g?.variants?.[0]?.id ?? null;
}

/**
 * Start a brain battle on the phone (docs/brain-arena.md → Brain battles): pick the game, level
 * and people; everyone plays the same round once and the best checked score wins.
 */
function BrainBattleCompose() {
  const p = useLocalSearchParams<{ game?: string; level?: string; variant?: string }>();
  const api = useGamesApi();
  const { data } = useBrainOverview();
  const [pool, setPool] = useState<InvitablePeople | null>(null);
  const [poolError, setPoolError] = useState(false);
  useEffect(() => {
    void api
      .invitable()
      .then(setPool)
      .catch(() => setPoolError(true));
  }, [api]);
  const people = useMemo<DirectoryEntry[]>(
    () =>
      (pool?.people ?? []).map((x) => ({
        userId: x.userId,
        displayName: x.displayName,
        email: x.handle ? `@${x.handle}` : '',
        role: 'member',
        title: [INVITE_REASON_LABEL[x.reason], x.title].filter(Boolean).join(' · '),
        avatarUrl: x.avatarUrl,
      })),
    [pool],
  );
  const [gameId, setGameId] = useState(
    p.game && BRAIN_GAME_BY_ID[p.game] ? p.game : 'brain-quickcalc',
  );
  const [level, setLevel] = useState<Difficulty>(
    (DIFFICULTIES as readonly string[]).includes(p.level ?? '')
      ? (p.level as Difficulty)
      : 'medium',
  );
  const [variant, setVariant] = useState<string | null>(p.variant || null);
  const [invite, setInvite] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const g = BRAIN_GAME_BY_ID[gameId]!;
  const hidden = data ? arenaHiddenGames(data) : new Set<string>();
  const packs = data ? arenaPackChoices(data, gameId) : null;
  const v = variant ?? defaultVariant(gameId, data);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.createRoom({
        game: g.id,
        mode: invite.length === 1 ? 'two' : 'group',
        visibility: 'private',
        invite,
        settings: { game: g.id, difficulty: level, ...(v ? { variant: v } : {}) },
      });
      router.replace({ pathname: '/games/room/[id]', params: { id: r.roomId } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      {!p.game ? (
        <View style={{ gap: space.sm }}>
          <Text variant="heading">Game</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {BRAIN_GAMES.filter((x) => !hidden.has(x.id)).map((x) => (
                <Chip
                  key={x.id}
                  on={gameId === x.id}
                  onPress={() => {
                    setGameId(x.id);
                    setVariant(null);
                  }}
                >
                  {x.emoji} {x.title}
                </Chip>
              ))}
            </View>
          </ScrollView>
        </View>
      ) : (
        <Text variant="title">
          {g.emoji} {g.title}
        </Text>
      )}
      <View style={{ gap: space.sm }}>
        <Text variant="heading">Level</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {DIFFICULTIES.map((d) => (
            <Chip key={d} on={level === d} onPress={() => setLevel(d)}>
              {DIFFICULTY_LABELS[d]}
            </Chip>
          ))}
        </View>
      </View>
      {packs ? (
        <View style={{ gap: space.sm }}>
          <Text variant="heading">Pack</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {packs.map((x) => (
              <Chip key={x.id} on={v === x.variant} onPress={() => setVariant(x.variant)}>
                {x.title}
              </Chip>
            ))}
          </View>
        </View>
      ) : g.variants?.length && !p.variant ? (
        <View style={{ gap: space.sm }}>
          <Text variant="heading">Way to play</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {g.variants.map((x) => (
              <Chip key={x.id} on={v === x.id} onPress={() => setVariant(x.id)}>
                {x.emoji} {x.title}
              </Chip>
            ))}
          </View>
        </View>
      ) : null}
      <Text tone="muted">
        Everyone gets the same round and plays once within 15 minutes. The server checks every run
        and the best score wins. Pick up to 7 people.
      </Text>
    </View>
  );
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Brain battle' }} />
      <View style={{ flex: 1, padding: space.lg }}>
        <PeoplePicker
          people={people}
          selected={invite}
          onChange={(ids) => setInvite(ids.slice(0, 7))}
          header={header}
          emptyText={poolError ? 'Couldn’t load people. Check your connection.' : 'Loading…'}
          footer={
            <View style={{ gap: space.sm, paddingVertical: space.md }}>
              {error ? <Text tone="danger">{error}</Text> : null}
              <GradientButton
                title={invite.length ? `Challenge ${invite.length}` : 'Pick who plays'}
                icon="flash"
                colors={['#E11D48', '#F97316']}
                disabled={!invite.length || busy}
                onPress={() => void send()}
                testID="brain-challenge-send"
              />
            </View>
          }
        />
      </View>
    </Screen>
  );
}
export default withSection('games', BrainBattleCompose);
