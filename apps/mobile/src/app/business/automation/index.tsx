import { WORKFLOW_STATUS_LABELS, workflowTriggerText, type Workflow } from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Card, Pill, PillRow, businessStyles as bs } from '../../../components/BusinessBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useBusinessPath } from '../../../state/useBusiness';
import { radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { namesOf, useAutomationOptions } from '../../../state/automationNames';

const FILTERS = [
  ['', 'All'],
  ['active', 'On'],
  ['paused', 'Paused'],
  ['draft', 'Drafts'],
] as const;

/** Business → Automation on the phone (docs/automation.md): workflows, on/off, people, log. */
export default function AutomationScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [filter, setFilter] = useState('');
  const l = useBusinessPath<Workflow[]>(`/v1/business/automation/workflows?status=${filter}`, [
    'workflows',
  ]);
  const names = namesOf(useAutomationOptions().data);
  const all = l.data ?? [];
  const totals = all.reduce(
    (a, w) => ({ on: a.on + (w.status === 'active' ? 1 : 0), inside: a.inside + w.counts.inside }),
    { on: 0, inside: 0 },
  );
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Automation' }} />
      <ScrollView
        contentContainerStyle={bs.body}
        refreshControl={<RefreshControl refreshing={false} onRefresh={l.reload} />}
      >
        {!filter && all.length ? (
          <Card title="Now">
            <Text>
              {totals.on} workflow{totals.on === 1 ? '' : 's'} on · {totals.inside} people in them
            </Text>
          </Card>
        ) : null}
        <PillRow label="Show">
          {FILTERS.map(([id, label]) => (
            <Pill key={id} label={label} on={filter === id} onPress={() => setFilter(id)} />
          ))}
        </PillRow>
        {l.error ? <Text tone="danger">{l.error}</Text> : null}
        {all.map((w) => (
          <Pressable
            key={w.id}
            accessibilityRole="button"
            onPress={() => router.push(`/business/automation/${w.id}`)}
            style={{
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.surface,
              borderRadius: radius.lg,
              padding: space.md,
              gap: 4,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
              <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
                {w.name}
              </Text>
              <Text variant="meta" tone={w.status === 'active' ? 'accent' : 'muted'}>
                {WORKFLOW_STATUS_LABELS[w.status]}
              </Text>
            </View>
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {workflowTriggerText(w.trigger, names)} · {w.steps.length} steps
            </Text>
            <Text variant="meta" tone="subtle">
              {w.counts.inside} in it now · {w.counts.entered} entered · {w.counts.completed}{' '}
              finished
              {w.status !== 'active' && w.problems.length ? ` · ${w.problems.length} to fix` : ''}
            </Text>
          </Pressable>
        ))}
        {l.data && !all.length ? (
          <Text tone="muted" style={{ textAlign: 'center' }}>
            No workflows yet. Build them on a computer: Business → Automation.
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
