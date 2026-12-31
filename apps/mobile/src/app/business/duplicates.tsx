import { Ionicons } from '@expo/vector-icons';
import type { CrmDuplicateGroup } from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Button } from '../../components/Button';
import { Card, businessStyles as bs } from '../../components/BusinessBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useBusinessAct, useBusinessPath } from '../../state/useBusiness';
import { useTheme } from '../../theme/ThemeProvider';

const WHY = { email: 'Same email', phone: 'Same phone number', name: 'Same name' } as const;

/** CRM contacts that may be the same: pick the one that stays, the others move into it. */
export default function DuplicatesScreen() {
  const { theme } = useTheme();
  const act = useBusinessAct();
  const d = useBusinessPath<CrmDuplicateGroup[]>('/v1/business/crm/duplicates', ['contacts']);
  const [keep, setKeep] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const merge = (g: CrmDuplicateGroup, keepId: string) => {
    const kept = g.contacts.find((x) => x.id === keepId)!;
    const others = g.contacts.filter((x) => x.id !== keepId);
    const go = async () => {
      setBusy(true);
      try {
        for (const x of others)
          await act('POST', '/v1/business/crm/contacts/merge', { keepId, mergeId: x.id });
      } catch (e) {
        Alert.alert('Couldn’t merge', (e as Error).message);
      } finally {
        setBusy(false);
        d.reload();
      }
    };
    Alert.alert(
      `Merge into “${kept.name}”?`,
      `Everything of ${others.map((x) => `“${x.name}”`).join(', ')} moves there. This can’t be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Merge', style: 'destructive', onPress: () => void go() },
      ],
    );
  };
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Possible duplicates' }} />
      <ScrollView contentContainerStyle={bs.body}>
        <Text variant="meta" tone="muted">
          Pick the one that stays. If one of them said no to messages, it stays a no.
        </Text>
        {!d.data ? (
          <Text tone={d.error ? 'danger' : 'muted'}>{d.error ?? 'Looking…'}</Text>
        ) : d.data.length ? (
          d.data.map((g) => {
            const key = `${g.why}:${g.contacts.map((x) => x.id).join()}`;
            const keepId = keep[key] ?? g.contacts[0]!.id;
            return (
              <Card key={key} title={`${WHY[g.why]} · ${g.value}`}>
                {g.contacts.map((x) => (
                  <Pressable
                    key={x.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: keepId === x.id }}
                    onPress={() => setKeep({ ...keep, [key]: x.id })}
                    style={bs.rowItem}
                  >
                    <Ionicons
                      name={keepId === x.id ? 'radio-button-on' : 'radio-button-off'}
                      size={20}
                      color={theme.colors.accent}
                    />
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyStrong">{x.name}</Text>
                      <Text variant="meta" tone="muted">
                        {[x.companyName, ...x.emails, ...x.phones].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                  </Pressable>
                ))}
                <Button
                  title="Merge"
                  icon="git-merge-outline"
                  busy={busy}
                  onPress={() => merge(g, keepId)}
                />
              </Card>
            );
          })
        ) : (
          <Text tone="muted">
            No two contacts share an email, a phone number or their full name.
          </Text>
        )}
      </ScrollView>
    </Screen>
  );
}
