import type { BirthdayCelebration } from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { BirthdayView } from '../../components/Celebrations';
import { HeaderTitleWithHelp } from '../../components/FeatureHelp';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useCelebrations } from '../../state/useCelebrations';
import { space } from '../../theme/themes';

/** Someone's birthday page (or yours): hero, ways to celebrate and the wishes wall. */
export default function BirthdayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading } = useCelebrations<BirthdayCelebration>(
    `/v1/celebrations/birthdays/${id}`,
    ['wishes', 'birthdays'],
    id,
  );
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'Birthday',
          headerTitle: () => <HeaderTitleWithHelp title="Birthday" id="celebrations" />,
        }}
      />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 80 }}>
        {data ? (
          <BirthdayView data={data} />
        ) : loading ? (
          <View style={{ padding: space.xxl, alignItems: 'center' }}>
            <ActivityIndicator />
          </View>
        ) : (
          <Text variant="body" tone="muted">
            This birthday isn’t shared with you, or you’re offline and haven’t opened it before.
          </Text>
        )}
      </ScrollView>
    </Screen>
  );
}
