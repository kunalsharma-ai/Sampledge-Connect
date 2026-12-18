import {
  BRAIN_GAME_BY_ID,
  DIFFICULTIES,
  MATH_BRAIN_GAMES,
  type Difficulty,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { MathBoard } from '../../components/brain/MathBoard';
import { SceneBrainBoard } from '../../components/brain/SceneBrainBoard';
import { TypingBoard } from '../../components/brain/TypingBoard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { space } from '../../theme/themes';
import { withSection } from '../../ui/section';

const MATH_IDS = new Set(MATH_BRAIN_GAMES.map((g) => g.id));

/** One arena round on the phone: the game's own board, or its scene for games without one. */
function BrainPlay() {
  const p = useLocalSearchParams<{ id: string; level?: string; variant?: string }>();
  const g = BRAIN_GAME_BY_ID[p.id ?? ''];
  const level: Difficulty = (DIFFICULTIES as readonly string[]).includes(p.level ?? '')
    ? (p.level as Difficulty)
    : 'medium';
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
  const Board =
    g.id === 'brain-typing' ? TypingBoard : MATH_IDS.has(g.id) ? MathBoard : SceneBrainBoard;
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Board {...props} />
      </KeyboardAvoidingView>
    </Screen>
  );
}
export default withSection('games', BrainPlay);
