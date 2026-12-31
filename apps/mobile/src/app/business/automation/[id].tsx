import {
  ENROLLMENT_LABELS,
  WORKFLOW_STATUS_LABELS,
  workflowStepText,
  workflowTriggerText,
  STEP_LABELS,
  type AutomationNames,
  type Workflow,
  type WorkflowLogEntry,
  type WorkflowRun,
  type WorkflowTestResult,
  type WorkflowVersion,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, View } from 'react-native';
import { Button } from '../../../components/Button';
import {
  Card,
  FieldInput,
  Pill,
  PillRow,
  businessStyles as bs,
  shortWhen,
} from '../../../components/BusinessBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { namesOf, useAutomationOptions } from '../../../state/automationNames';
import { useBusinessAct, useBusinessMe, useBusinessPath } from '../../../state/useBusiness';
import { space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';

const A = '/v1/business/automation';

/** The steps as an indented outline: If steps show their Yes and No branches. */
function Steps({
  w,
  from,
  depth,
  names,
}: {
  w: Workflow;
  from: string | null;
  depth: number;
  names: AutomationNames;
}) {
  const byId = new Map(w.steps.map((s) => [s.id, s]));
  const out = [];
  let cur = from;
  for (let guard = 0; cur && guard < 100; guard++) {
    const s = byId.get(cur);
    if (!s) break;
    const st = w.stepStats[s.id];
    out.push(
      <View key={s.id} style={{ paddingLeft: depth * 14, paddingVertical: 4 }}>
        <Text variant="label">
          {w.steps.indexOf(s) + 1}. {STEP_LABELS[s.type].label}
        </Text>
        <Text variant="meta" tone="muted">
          {workflowStepText(s, names)}
        </Text>
        {st ? (
          <Text variant="meta" tone="subtle">
            {s.type === 'send'
              ? `${st.sent} sent · ${st.skipped} skipped · ${st.failed} failed`
              : `${st.done} passed`}
          </Text>
        ) : null}
        {s.type === 'if'
          ? (['yes', 'no'] as const).map((b) => (
              <View key={b} style={{ paddingLeft: 10, paddingTop: 2 }}>
                <Text variant="meta" tone={b === 'yes' ? 'accent' : 'danger'}>
                  {b === 'yes' ? 'Yes' : 'No'}
                </Text>
                {s[b] ? (
                  <Steps w={w} from={s[b]} depth={depth + 1} names={names} />
                ) : (
                  <Text variant="meta" tone="subtle">
                    {' '}
                    carry on
                  </Text>
                )}
              </View>
            ))
          : null}
      </View>,
    );
    cur = s.next;
  }
  return <>{out}</>;
}

/** One workflow on the phone: on/off, its steps, a test run, people in it and the log. */
export default function WorkflowScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const act = useBusinessAct();
  const me = useBusinessMe();
  const w = useBusinessPath<Workflow>(`${A}/workflows/${id}`, ['workflows']);
  const names = namesOf(useAutomationOptions().data);
  const [rf, setRf] = useState('inside');
  const runs = useBusinessPath<{ items: WorkflowRun[]; total: number }>(
    `${A}/workflows/${id}/runs?status=${rf}`,
    ['workflows'],
  );
  const [problems, setProblems] = useState(false);
  const log = useBusinessPath<WorkflowLogEntry[]>(
    `${A}/workflows/${id}/log?${problems ? 'outcome=problems' : ''}`,
    ['workflows'],
  );
  const [q, setQ] = useState('');
  const found = useBusinessPath<{ id: string; name: string; detail: string }[]>(
    q.trim() ? `${A}/contacts?q=${encodeURIComponent(q.trim())}` : null,
    [],
  );
  const [test, setTest] = useState<{ name: string; r: WorkflowTestResult } | null>(null);
  const [pretend, setPretend] = useState({
    assumeReplied: false,
    assumeClicked: false,
    assumeFinished: false,
  });
  const versions = useBusinessPath<WorkflowVersion[]>(`${A}/workflows/${id}/versions`, [
    'workflows',
  ]);
  const [busy, setBusy] = useState(false);
  const run = (method: 'POST', path: string, body?: unknown) => {
    setBusy(true);
    return act<unknown>(method, `${A}${path}`, body)
      .then((r) => {
        w.reload();
        runs.reload();
        return r;
      })
      .catch((e: Error) => {
        Alert.alert('Couldn’t do that', e.message);
        return null;
      })
      .finally(() => setBusy(false));
  };
  const x = w.data;
  if (!x)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Workflow' }} />
        <View style={bs.empty}>
          <Text tone={w.error ? 'danger' : 'muted'}>{w.error ?? 'Loading…'}</Text>
        </View>
      </Screen>
    );
  const stepNo = new Map(x.steps.map((s, i) => [s.id, i + 1]));
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Workflow' }} />
      <ScrollView contentContainerStyle={bs.body}>
        <View style={{ gap: 4 }}>
          <Text variant="title">{x.name}</Text>
          <Text variant="meta" tone="muted">
            {WORKFLOW_STATUS_LABELS[x.status]} · {workflowTriggerText(x.trigger, names)}
            {x.createdBy ? ` · by ${x.createdBy.displayName}` : ''}
          </Text>
          {x.description ? <Text variant="meta">{x.description}</Text> : null}
          {x.nextFireAt ? (
            <Text variant="meta" tone="accent">
              Starts next {shortWhen(x.nextFireAt)}
            </Text>
          ) : null}
        </View>
        {x.status !== 'active' && x.problems.length ? (
          <Card title="Fix before turning it on">
            {x.problems.map((p) => (
              <Text key={p} variant="meta" tone="danger">
                {p}
              </Text>
            ))}
          </Card>
        ) : null}
        <Card title="People">
          <Text>
            {x.counts.inside} in it now · {x.counts.entered} entered · {x.counts.completed} finished
          </Text>
          <Text variant="meta" tone="subtle">
            {x.counts.exited} left early · {x.counts.failed} failed
          </Text>
        </Card>
        <View style={{ gap: space.sm }}>
          {x.status === 'active' ? (
            <Button
              kind="quiet"
              icon="pause"
              title="Pause"
              busy={busy}
              onPress={() => run('POST', `/workflows/${id}/pause`)}
            />
          ) : x.can.activate ? (
            <Button
              icon="play"
              title="Turn on"
              busy={busy}
              disabled={x.problems.length > 0}
              onPress={() => run('POST', `/workflows/${id}/activate`)}
            />
          ) : (
            <Text variant="meta" tone="subtle">
              {x.steps.some((s) => s.type === 'webhook')
                ? 'A Business manager turns on workflows that tell another system.'
                : 'A Business manager turns workflows on while broadcasts need approval.'}
            </Text>
          )}
          <Button
            kind="quiet"
            icon="copy-outline"
            title="Duplicate as a draft"
            onPress={() =>
              run('POST', `/workflows/${id}/duplicate`).then(
                (r) => r && router.replace(`/business/automation/${(r as Workflow).id}`),
              )
            }
          />
        </View>
        <Card title="Steps">
          <Steps w={x} from={x.start} depth={0} names={names} />
          <Text variant="meta" tone="subtle">
            Build or change steps on a computer: Business → Automation.
          </Text>
        </Card>
        {versions.data?.length ? (
          <Card title="Versions">
            {versions.data.slice(0, 10).map((v) => (
              <View key={v.version} style={bs.rowItem}>
                <View style={{ flex: 1 }}>
                  <Text variant="label">
                    {v.version}. {v.name}
                  </Text>
                  <Text variant="meta" tone="subtle">
                    {v.steps} step{v.steps === 1 ? '' : 's'} · {v.byName} · {shortWhen(v.at)}
                  </Text>
                </View>
                {x.can.edit ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() =>
                      Alert.alert(
                        `Bring back version ${v.version}?`,
                        'It replaces the steps now.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Bring back',
                            onPress: () =>
                              void run('POST', `/workflows/${id}/versions/${v.version}/restore`),
                          },
                        ],
                      )
                    }
                  >
                    <Text variant="label" tone="accent">
                      Bring back
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
            {x.status === 'active' ? (
              <Text variant="meta" tone="subtle">
                Pause the workflow to bring an earlier version back.
              </Text>
            ) : null}
          </Card>
        ) : null}
        <Card title="Test run">
          <Text variant="meta" tone="subtle">
            What would happen to one contact. Nothing is sent or changed.
          </Text>
          <FieldInput
            label="Find a contact"
            value={q}
            onChangeText={setQ}
            placeholder="Name, email or phone"
          />
          {(
            [
              ['assumeReplied', 'Pretend they replied'],
              ['assumeClicked', 'Pretend they clicked a link'],
              ['assumeFinished', 'Pretend they finished'],
            ] as const
          ).map(([k, label]) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Switch
                value={pretend[k]}
                onValueChange={(v) => setPretend({ ...pretend, [k]: v })}
                accessibilityLabel={label}
              />
              <Text variant="meta">{label}</Text>
            </View>
          ))}
          {(found.data ?? []).slice(0, 6).map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              onPress={() =>
                act<WorkflowTestResult>('POST', `${A}/workflows/${id}/test`, {
                  contactId: c.id,
                  ...pretend,
                })
                  .then((r) => setTest({ name: c.name, r }))
                  .catch((e: Error) => Alert.alert('Couldn’t test', e.message))
              }
              style={{ paddingVertical: 6 }}
            >
              <Text variant="label" style={{ color: theme.colors.accent }}>
                Test with {c.name}
              </Text>
              <Text variant="meta" tone="subtle">
                {c.detail}
              </Text>
            </Pressable>
          ))}
          {test ? (
            <View style={{ gap: 2, paddingTop: 4 }}>
              <Text variant="label">For {test.name}</Text>
              {test.r.enterNote ? (
                <Text variant="meta" tone="danger">
                  Would not enter now: {test.r.enterNote}
                </Text>
              ) : null}
              {test.r.lines.map((l, i) => (
                <Text
                  key={i}
                  variant="meta"
                  tone={l.outcome === 'skipped' || l.outcome === 'failed' ? 'danger' : undefined}
                >
                  {l.stepId ? `${stepNo.get(l.stepId)}. ` : ''}
                  {l.detail}
                </Text>
              ))}
            </View>
          ) : null}
        </Card>
        <Card title={`People (${runs.data?.total ?? 0})`}>
          <PillRow label="Show">
            {[
              ['inside', 'In it now'],
              ['completed', 'Finished'],
              ['exited', 'Left early'],
              ['', 'All'],
            ].map(([k, label]) => (
              <Pill key={k} label={label!} on={rf === k} onPress={() => setRf(k!)} />
            ))}
          </PillRow>
          {(runs.data?.items ?? []).map((r) => (
            <View key={r.id} style={{ paddingVertical: 6, gap: 2 }}>
              <Pressable
                accessibilityRole="button"
                disabled={!r.contact?.inCrm || !me.modules.includes('crm')}
                onPress={() => r.contact && router.push(`/business/contact/${r.contact.id}`)}
              >
                <Text variant="label">{r.contact?.name ?? 'Deleted contact'}</Text>
              </Pressable>
              <Text variant="meta" tone="muted">
                {ENROLLMENT_LABELS[r.status]} · {r.reason} · {shortWhen(r.startedAt)}
                {r.status === 'waiting' && r.stepId && r.nextAt
                  ? ` · step ${stepNo.get(r.stepId)} ${shortWhen(r.nextAt)}`
                  : ''}
                {r.note ? ` · ${r.note}` : ''}
              </Text>
              {['running', 'waiting', 'paused'].includes(r.status) ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => run('POST', `/workflows/${id}/runs/${r.id}/stop`)}
                >
                  <Text variant="meta" tone="danger">
                    Take out
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </Card>
        <Card title="Log">
          <PillRow label="Show">
            <Pill label="Everything" on={!problems} onPress={() => setProblems(false)} />
            <Pill label="Skipped & failed" on={problems} onPress={() => setProblems(true)} />
          </PillRow>
          {(log.data ?? []).slice(0, 60).map((l) => (
            <Text
              key={l.id}
              variant="meta"
              tone={l.outcome === 'failed' || l.outcome === 'skipped' ? 'danger' : 'muted'}
            >
              {shortWhen(l.at)} · {l.contact?.name ?? 'Deleted contact'} ·{' '}
              {l.stepId ? `${stepNo.get(l.stepId) ?? '?'}. ` : ''}
              {l.detail}
            </Text>
          ))}
          {log.data && !log.data.length ? (
            <Text variant="meta" tone="subtle">
              Nothing logged yet.
            </Text>
          ) : null}
        </Card>
      </ScrollView>
    </Screen>
  );
}
