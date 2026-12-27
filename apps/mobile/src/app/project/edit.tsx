import { PROJECT_STATUSES, type Project, type UpdateProjectRequest } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { PROJECT_STATUS_LABEL } from '../../lib/projects';
import { dueChoices } from '../../lib/work';
import { useWorkspace } from '../../state/AppProvider';
import { usePeopleChoices } from '../../state/hooks';
import { projectPath, useProjects } from '../../state/useProjects';
import { radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/** New project, or edit one (`?id=`). The project gets its own channel. */
function EditProject() {
  const t = useT();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { theme } = useTheme();
  const { items } = useProjects();
  const project = id ? items?.find((p) => p.projectId === id) : undefined;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: id ? t('Edit project') : t('New project') }} />
      {id && !project ? (
        items ? (
          <Text tone="muted" style={{ padding: space.xl, textAlign: 'center' }}>
            {t('This project is not available to you.')}
          </Text>
        ) : (
          <ActivityIndicator color={theme.colors.accent} style={{ marginTop: 60 }} />
        )
      ) : (
        <Form key={project?.projectId ?? 'new'} project={project} />
      )}
    </Screen>
  );
}

function Form({ project }: { project?: Project }) {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const people = usePeopleChoices().filter((p) => p.key !== selfId);
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [status, setStatus] = useState<Project['status']>(project?.status ?? 'active');
  const [members, setMembers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blocked = engine.serverActionBlocker();
  const due = useMemo(() => {
    const now = new Date();
    const months = (n: number) => {
      const d = new Date(now);
      d.setMonth(d.getMonth() + n);
      d.setHours(17, 0, 0, 0);
      return d;
    };
    const keep = project?.dueAt ? new Date(project.dueAt) : null;
    return [
      ...(keep
        ? [
            {
              key: 'keep',
              label: keep.toLocaleDateString([], {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }),
              at: keep,
            },
          ]
        : []),
      ...dueChoices(now).filter((d) => ['none', 'friday', 'week'].includes(d.key)),
      { key: 'm1', label: t('In a month'), at: months(1) },
      { key: 'm3', label: t('In 3 months'), at: months(3) },
      { key: 'm6', label: t('In 6 months'), at: months(6) },
    ];
  }, [project, t]);
  const [dueKey, setDueKey] = useState(project?.dueAt ? 'keep' : 'none');
  const input = [
    typeScale.body,
    styles.input,
    { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
  ];

  const save = async () => {
    if (!name.trim()) return setError(t('Give the project a name.'));
    const dueAt = due.find((d) => d.key === dueKey)?.at?.toISOString() ?? null;
    setBusy(true);
    setError(null);
    try {
      if (!project) {
        const p = await engine.workServer<Project>('POST', '/v1/projects', {
          name: name.trim(),
          description: description.trim(),
          dueAt,
          memberIds: members,
        });
        engine.events.emit('project', { projectId: p.projectId });
        return router.replace({ pathname: '/project/[id]', params: { id: p.projectId } });
      }
      const patch: UpdateProjectRequest = {
        ...(name.trim() !== project.name ? { name: name.trim() } : {}),
        ...(description.trim() !== project.description ? { description: description.trim() } : {}),
        ...(status !== project.status ? { status } : {}),
        ...(dueKey !== (project.dueAt ? 'keep' : 'none') ? { dueAt } : {}),
      };
      if (Object.keys(patch).length) {
        await engine.workServer<Project>('PATCH', projectPath(project.projectId), patch);
        engine.events.emit('project', { projectId: project.projectId });
      }
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
      >
        <Field label={t('Project name')}>
          <TextInput
            value={name}
            onChangeText={(x) => {
              setName(x);
              setError(null);
            }}
            placeholder={t('e.g. Brand tracker, first quarter')}
            placeholderTextColor={c.textSubtle}
            maxLength={80}
            accessibilityLabel={t('Project name')}
            testID="project-name"
            style={input}
          />
          {project ? (
            <Text variant="meta" tone="subtle">
              {t('A new name also renames the project channel.')}
            </Text>
          ) : null}
        </Field>
        <Field label={t('Description (optional)')}>
          <TextInput
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={2000}
            accessibilityLabel={t('Description (optional)')}
            style={[input, { minHeight: 80, textAlignVertical: 'top' }]}
          />
        </Field>
        {project ? (
          <Field label={t('Status')}>
            <Chips
              label={t('Status')}
              options={PROJECT_STATUSES.map((s) => ({
                key: s,
                label: t(PROJECT_STATUS_LABEL[s]),
              }))}
              selected={[status]}
              onToggle={setStatus}
            />
          </Field>
        ) : null}
        <Field label={t('Due')}>
          <Chips
            label={t('Due')}
            options={due.map((d) => ({ key: d.key, label: t(d.label) }))}
            selected={[dueKey]}
            onToggle={setDueKey}
          />
        </Field>
        {!project && people.length ? (
          <Field label={t('People')}>
            <Chips
              label={t('People')}
              multi
              options={people}
              selected={members}
              onToggle={(u) =>
                setMembers((all) => (all.includes(u) ? all.filter((x) => x !== u) : [...all, u]))
              }
            />
          </Field>
        ) : null}
        {error || blocked ? (
          <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
            {error ?? blocked}
          </Text>
        ) : null}
        <Button
          title={project ? t('Save') : t('Create project')}
          busy={busy}
          disabled={!!blocked || !name.trim()}
          onPress={() => void save()}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});

export default withSection('projects', EditProject);
