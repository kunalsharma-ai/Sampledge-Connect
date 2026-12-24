import type { PersonActivity } from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { Glass } from '../../components/Glass';
import { OwnerOnly } from '../../components/OwnerOnly';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { fieldChanges } from '../../lib/admin';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/** Users → a person → Activity: what they did and what was changed on their account. */
function PersonActivityScreen() {
  const { userId, name } = useLocalSearchParams<{ userId: string; name?: string }>();
  const c = useTheme().theme.colors;
  const { engine } = useWorkspace();
  const [data, setData] = useState<PersonActivity | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    engine
      .adminLoad<PersonActivity>(`/v1/admin/people/${encodeURIComponent(userId)}/activity`)
      .then((d) => d && setData(d))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [engine, userId]);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: name ? `${name}’s activity` : 'Activity' }} />
      <FlatList
        data={data?.items ?? []}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: 80 }}
        renderItem={({ item: e }) => (
          <Glass style={{ padding: space.md, gap: 2 }}>
            <Text variant="bodyStrong">{e.label}</Text>
            <Text variant="meta" tone="muted">
              {e.actor?.name ?? 'SampConnect'} ·{' '}
              {new Date(e.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
            </Text>
            {fieldChanges(e.metadata).map((t) => (
              <Text key={t} variant="meta">
                {t}
              </Text>
            ))}
          </Glass>
        )}
        ListEmptyComponent={
          error ? (
            <Text tone="danger">{error}</Text>
          ) : data ? (
            <Text tone="muted">No recorded activity.</Text>
          ) : (
            <View>
              <ActivityIndicator color={c.accent} />
            </View>
          )
        }
      />
    </Screen>
  );
}

function PersonActivityPage() {
  return (
    <OwnerOnly needs={['members.manage']} teams>
      <PersonActivityScreen />
    </OwnerOnly>
  );
}

export default withSection('admin', PersonActivityPage);
