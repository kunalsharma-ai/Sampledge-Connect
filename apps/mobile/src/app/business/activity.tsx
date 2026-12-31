import {
  BUSINESS_ACTIVITY_DAYS,
  BUSINESS_MODULES,
  type BusinessActivityPage,
} from '@sampledge/contracts';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { Card, businessStyles as bs, shortWhen } from '../../components/BusinessBits';
import { SmallButton } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useBusinessAct, useBusinessPath } from '../../state/useBusiness';

const A = '/v1/business/activity';

/** Who changed what in Business, for managers (docs/business-roles.md). */
export default function BusinessActivityScreen() {
  const first = useBusinessPath<BusinessActivityPage>(A, ['activity']);
  const [before, setBefore] = useState<string | null>(null);
  const older = useBusinessPath<BusinessActivityPage>(
    before ? `${A}?before=${encodeURIComponent(before)}` : null,
    [],
  );
  const [rows, setRows] = useState<BusinessActivityPage['rows']>([]);
  const page = before ? older.data : first.data;
  useEffect(() => {
    if (first.data) {
      setRows(first.data.rows);
      setBefore(null);
    }
  }, [first.data]);
  useEffect(() => {
    if (older.data)
      setRows((r) => [...r, ...older.data!.rows.filter((x) => !r.some((y) => y.id === x.id))]);
  }, [older.data]);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Business activity' }} />
      <ScrollView
        contentContainerStyle={bs.body}
        refreshControl={<RefreshControl refreshing={false} onRefresh={first.reload} />}
      >
        <Text variant="meta" tone="muted">
          What your team changed, kept for {BUSINESS_ACTIVITY_DAYS} days. Names of customers are not
          in it.
        </Text>
        {!first.data ? (
          <Text tone={first.error ? 'danger' : 'muted'}>{first.error ?? 'Loading…'}</Text>
        ) : !rows.length ? (
          <Text tone="muted">Nothing written down yet.</Text>
        ) : null}
        {rows.map((r) => (
          <Card key={r.id}>
            <Text>
              {r.who.name} {r.words}
              {r.about ? ` (${r.about})` : ''}
            </Text>
            <Text variant="meta" tone="subtle">
              {BUSINESS_MODULES.find((m) => m.key === r.module)?.label ?? 'Business access'},{' '}
              {shortWhen(r.at)}
            </Text>
          </Card>
        ))}
        {page?.next ? <SmallButton title="Show more" onPress={() => setBefore(page.next)} /> : null}
      </ScrollView>
    </Screen>
  );
}
