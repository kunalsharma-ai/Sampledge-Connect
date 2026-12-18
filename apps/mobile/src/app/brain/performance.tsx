import { Stack, router } from 'expo-router';
import { PerformanceCenter } from '../../components/brain/performance/PerformanceCenter';
import { Screen } from '../../components/Screen';
import { withSection } from '../../ui/section';

/** Brain Performance Center (docs/brain-performance.md), Work side of the Brain & Skills Arena. */
function Performance() {
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Brain Performance Center' }} />
      <PerformanceCenter
        onPractise={(category, mode) =>
          router.push({ pathname: '/brain', params: { category, mode } } as never)
        }
      />
    </Screen>
  );
}
export default withSection('games', Performance);
