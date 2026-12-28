import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { HubFeed } from '../../components/community/HubFeed';
import { Screen } from '../../components/Screen';
import { space } from '../../theme/themes';
import { withSection } from '../../ui/section';

/** Every post you can see with one #topic. */
function Tag() {
  const { tag = '' } = useLocalSearchParams<{ tag: string }>();
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: `#${tag}` }} />
      <HubFeed
        query={{ view: 'latest', tag }}
        header={<View style={{ height: space.md }} />}
        empty={{
          icon: 'pricetag',
          title: 'No posts',
          body: `Nobody has used #${tag} in a post you can see.`,
        }}
      />
    </Screen>
  );
}
export default withSection('channels', Tag);
