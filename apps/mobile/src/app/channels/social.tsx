import type { HubHome } from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { CompanySocial } from '../../components/community/CompanySocial';
import { Screen } from '../../components/Screen';
import { useHubRead } from '../../state/useCommunityHub';
import { withSection } from '../../ui/section';

/** The company's social media on its own page, opened by a notification or after writing. */
function Social() {
  const { data: home } = useHubRead<HubHome>('');
  const title = home?.menu.find((m) => m.id === 'social')?.label ?? 'Social media';
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title }} />
      <CompanySocial departments={home?.departments ?? []} />
    </Screen>
  );
}
export default withSection('channels', Social);
