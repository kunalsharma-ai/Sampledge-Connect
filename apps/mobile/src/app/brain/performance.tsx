import { Stack, router } from 'expo-router';
import { PerformanceCenter } from '../../components/brain/performance/PerformanceCenter';
import { Screen } from '../../components/Screen';
import { withSection } from '../../ui/section';

/** Brain Performance Center (docs/brain-performance.md), inside the Brain & Skills Arena. */
function Performance() {
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Brain Performance Center' }} />
      <PerformanceCenter
        onPractise={(category) =>
          router.push({ pathname: '/brain', params: { category } } as never)
        }
        onGame={(id) => router.push({ pathname: '/brain/game', params: { id } } as never)}
      />
    </Screen>
  );
}
export default withSection('games', Performance);
