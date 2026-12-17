import { hubGameTitle } from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';
import { CompanyBoard } from '../../components/games/CompanyBoard';
import { Screen } from '../../components/Screen';
import { space } from '../../theme/themes';
import { withSection } from '../../ui/section';

/** Company leaderboard, for all games or one (from a game's page or a rank notification). */
function Ranks() {
  const { game } = useLocalSearchParams<{ game?: string }>();
  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{ title: game ? `${hubGameTitle(game)} leaderboard` : 'Company leaderboard' }}
      />
      <ScrollView contentContainerStyle={{ padding: space.lg }}>
        <CompanyBoard game={game || undefined} />
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', Ranks);
