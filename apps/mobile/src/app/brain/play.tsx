import { BRAIN_GAME_BY_ID, DIFFICULTIES, type Difficulty } from '@sampledge/contracts';
import { useSoloPresence } from '../../lib/matchFinder';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { phoneBoardFor } from '../../components/brain/boards';
import { ComputerContext, usePackLoaded } from '../../lib/brain';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { space } from '../../theme/themes';
import { withSection } from '../../ui/section';

/** One arena round on the phone: the game's own board, or its scene for games without one. */
function BrainPlay() {
  const p = useLocalSearchParams<{
    id: string;
    level?: string;
    variant?: string;
    computer?: string;
  }>();
  const g = BRAIN_GAME_BY_ID[p.id ?? ''];
  const level: Difficulty = (DIFFICULTIES as readonly string[]).includes(p.level ?? '')
    ? (p.level as Difficulty)
    : 'medium';
  // Somebody waiting for this game can be offered while you play it alone.
  useSoloPresence(g?.id ?? null);
  const packReady = usePackLoaded(p.variant || null);
  const exit = () => (router.canGoBack() ? router.back() : router.replace('/brain'));
  if (!g)
    return (
      <Screen>
        <View style={{ padding: space.xl }}>
          <Text variant="bodyStrong">This game isn’t available.</Text>
        </View>
      </Screen>
    );
  const props = { game: g, difficulty: level, variant: p.variant || null, onExit: exit };
  const Board = phoneBoardFor(g.id);
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {packReady ? (
          <ComputerContext.Provider value={p.computer === '1'}>
            <Board {...props} />
          </ComputerContext.Provider>
        ) : (
          <Text tone="muted" style={{ padding: space.xl }}>
            Loading the pack…
          </Text>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}
export default withSection('games', BrainPlay);
