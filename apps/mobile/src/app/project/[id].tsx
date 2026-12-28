import { Ionicons } from '@expo/vector-icons';
import { PROJECT_ROLES, type Project, type ProjectRole } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { PersonAvatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { SectionTitle } from '../../components/WorkHub';
import { dueLabel, Pill, TaskRow } from '../../components/WorkRows';
import type { LocalTask } from '../../db/work';
import { confirmThen } from '../../lib/confirm';
import {
  canEditProject,
  isClosed,
  isLastAdmin,
  MILESTONE_LABEL,
  PROJECT_ROLE_HINT,
  PROJECT_ROLE_LABEL,
  PROJECT_STATUS_LABEL,
} from '../../lib/projects';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { usePeople, useWorkList } from '../../state/hooks';
import { projectPath, useProjects } from '../../state/useProjects';
import { canAdmin, useWorkspaceAccess } from '../../state/useWorkspaceAccess';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { useProjectColor } from '../projects';
import { openAddress } from '../../lib/openAddress';

/** One project: how it stands, its channel, open tasks, milestones and people. */
function ProjectScreen() {
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const nameOf = usePeople();
  const color = useProjectColor();
  const access = useWorkspaceAccess();
  const { sessions } = useApp();
  const isAdmin = canAdmin(access, sessions.primary?.user.role);
  const { items, error, loading, reload } = useProjects();
  const p = items?.find((x) => x.projectId === id);
  const chat = p?.conversationId ?? null;
  const inIt = !!p && (!!p.myRole || p.source !== 'connect');
  const tasks = useWorkList<LocalTask>(
    async () =>
      chat && inIt
        ? ((await engine.workLoad<LocalTask[]>(
            `/v1/tasks?scope=conversation&conversationId=${chat}&status=open`,
          )) ?? [])
        : [],
    [chat, inIt],
  );
  const [roleOf, setRoleOf] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  if (!p)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: t('Project') }} />
        {items || error ? (
          <Text tone="muted" style={{ padding: space.xl, textAlign: 'center' }}>
            {error ?? t('This project is not available to you.')}
          </Text>
        ) : (
          <ActivityIndicator color={c.accent} style={{ marginTop: 60 }} />
        )}
      </Screen>
    );

  const change = async (key: string, method: 'PUT' | 'DELETE', user: string, body?: object) => {
    setBusy(key);
    setFailed(null);
    try {
      await engine.workServer<Project>(method, projectPath(p.projectId, user), body);
      engine.events.emit('project', { projectId: p.projectId });
      setRoleOf(null);
      return true;
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(null);
    }
  };
  const openChat = () =>
    chat && router.push({ pathname: '/conversation/[id]', params: { id: chat } });
  const members = [...p.members].sort(
    (a, b) =>
      PROJECT_ROLES.indexOf(a.role) - PROJECT_ROLES.indexOf(b.role) ||
      nameOf(a.userId).localeCompare(nameOf(b.userId)),
  );
  const msColor = { upcoming: c.textMuted, due: c.warning, reached: c.success, missed: c.danger };
  const stats: [string, number, string][] = [
    [t('Open tasks'), p.openTasks, c.text],
    [t('Overdue'), p.overdueTasks, c.danger],
    [t('Approvals'), p.pendingApprovals, c.warning],
  ];

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: t('Project'),
          headerRight: canEditProject(p, selfId, isAdmin)
            ? () => (
                <Pressable
                  onPress={() =>
                    router.push({ pathname: '/project/edit', params: { id: p.projectId } })
                  }
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={t('Edit project')}
                  style={{ padding: 8 }}
                >
                  <Ionicons name="create-outline" size={22} color={c.accent} />
                </Pressable>
              )
            : undefined,
        }}
      />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => {
              reload();
              tasks.reload();
            }}
            tintColor={c.accent}
          />
        }
      >
        <View style={{ gap: space.sm }}>
          <Text variant="title">{p.name}</Text>
          <View style={styles.pills}>
            <Pill label={t(PROJECT_STATUS_LABEL[p.status])} color={color(p.status)} />
            {p.dueAt && !isClosed(p) ? (
              <Pill
                label={dueLabel(p.dueAt)}
                color={new Date(p.dueAt).getTime() < Date.now() ? c.danger : c.textMuted}
              />
            ) : null}
            {p.source === 'samptrek' ? <Pill label="Samptrek" color={c.textMuted} /> : null}
          </View>
          {p.description ? <Text tone="muted">{p.description}</Text> : null}
        </View>
        <Glass>
          <View style={styles.stats}>
            {stats.map(([label, n, col]) => (
              <View key={label} style={styles.stat} accessible>
                <Text variant="title" style={{ color: n ? col : c.textSubtle }}>
                  {n}
                </Text>
                <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                  {label}
                </Text>
              </View>
            ))}
          </View>
        </Glass>
        {inIt && chat ? (
          <Button title={t('Open channel')} icon="chatbubbles-outline" onPress={openChat} />
        ) : p.canManage ? (
          <Button
            title={t('Join as admin')}
            icon="log-in-outline"
            busy={busy === 'join'}
            onPress={() =>
              void change('join', 'PUT', selfId, { role: 'admin' }).then((ok) => ok && openChat())
            }
          />
        ) : null}
        {p.url ? (
          <Button
            title={t('Open in Samptrek')}
            icon="open-outline"
            kind="quiet"
            onPress={() => void openAddress(p.url!)}
          />
        ) : null}
        {failed ? (
          <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
            {failed}
          </Text>
        ) : null}

        {inIt && chat ? (
          <View style={{ gap: space.sm }}>
            <SectionTitle icon="checkbox-outline" title={t('Open tasks')} />
            {tasks.items?.map((x) => (
              <TaskRow
                key={x.taskId}
                task={x}
                context={x.assigneeIds.map((u) => nameOf(u)).join(', ')}
                onOpen={() => router.push({ pathname: '/task/[id]', params: { id: x.taskId } })}
              />
            ))}
            {tasks.items && !tasks.items.length ? (
              <Text variant="meta" tone="muted">
                {t('No open tasks in this project.')}
              </Text>
            ) : null}
            {p.myRole !== 'guest' && !isClosed(p) ? (
              <Button
                title={t('Add a task')}
                icon="add"
                kind="quiet"
                onPress={() =>
                  router.push({ pathname: '/task/new', params: { conversationId: chat } })
                }
              />
            ) : null}
          </View>
        ) : null}

        {p.milestones.length ? (
          <View style={{ gap: space.sm }}>
            <SectionTitle icon="flag-outline" title={t('Milestones')} />
            <Glass>
              {p.milestones.map((m) => (
                <View key={m.milestoneId} style={styles.row}>
                  <Ionicons
                    name={m.status === 'reached' ? 'checkmark-circle' : 'ellipse-outline'}
                    size={20}
                    color={msColor[m.status]}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="label">{m.title}</Text>
                    {m.dueAt ? (
                      <Text variant="meta" tone="muted">
                        {dueLabel(m.dueAt)}
                      </Text>
                    ) : null}
                  </View>
                  <Pill label={t(MILESTONE_LABEL[m.status])} color={msColor[m.status]} />
                </View>
              ))}
            </Glass>
          </View>
        ) : null}

        {members.length ? (
          <View style={{ gap: space.sm }}>
            <SectionTitle icon="people-outline" title={t('People')} />
            <Glass>
              {members.map((m) => {
                const me = m.userId === selfId;
                const last = isLastAdmin(p, m.userId);
                const can = (p.canManage || me) && !last;
                const open = roleOf === m.userId;
                return (
                  <View key={m.userId} style={styles.member}>
                    <Pressable
                      onPress={() => setRoleOf(open ? null : m.userId)}
                      disabled={!can}
                      accessibilityRole={can ? 'button' : undefined}
                      accessibilityState={can ? { expanded: open } : undefined}
                      accessibilityLabel={`${nameOf(m.userId)}, ${t(PROJECT_ROLE_LABEL[m.role])}`}
                      style={styles.person}
                    >
                      <PersonAvatar userId={m.userId} name={nameOf(m.userId)} size={36} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text variant="label" numberOfLines={1}>
                          {nameOf(m.userId, { asWritten: true })}
                          {me ? ` (${t('you')})` : ''}
                        </Text>
                        <Text variant="meta" tone="muted" numberOfLines={2}>
                          {t(PROJECT_ROLE_HINT[m.role])}
                        </Text>
                      </View>
                      <Text variant="meta" tone={can ? 'accent' : 'muted'}>
                        {t(PROJECT_ROLE_LABEL[m.role])}
                      </Text>
                    </Pressable>
                    {open ? (
                      <View style={{ gap: space.sm, paddingBottom: space.sm }}>
                        {p.canManage ? (
                          <Chips<ProjectRole>
                            label={t('Role')}
                            options={PROJECT_ROLES.map((r) => ({
                              key: r,
                              label: t(PROJECT_ROLE_LABEL[r]),
                            }))}
                            selected={[m.role]}
                            onToggle={(r) =>
                              r !== m.role && void change(m.userId, 'PUT', m.userId, { role: r })
                            }
                          />
                        ) : null}
                        <Button
                          title={me ? t('Leave project') : t('Remove from project')}
                          kind="danger"
                          busy={busy === `rm-${m.userId}`}
                          onPress={() =>
                            confirmThen(
                              me ? t('Leave project') : t('Remove from project'),
                              me
                                ? t('You will no longer see this project or its channel.')
                                : t('{name} will no longer see this project or its channel.', {
                                    name: nameOf(m.userId),
                                  }),
                              me ? t('Leave') : t('Remove'),
                              () => void change(`rm-${m.userId}`, 'DELETE', m.userId),
                            )
                          }
                        />
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </Glass>
            {p.canManage ? (
              <Button
                title={t('Add people')}
                icon="person-add-outline"
                kind="quiet"
                onPress={() =>
                  router.push({ pathname: '/project/add', params: { id: p.projectId } })
                }
              />
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stats: { flexDirection: 'row', paddingVertical: space.md },
  stat: { flex: 1, minWidth: 0, alignItems: 'center', paddingHorizontal: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  member: { paddingHorizontal: space.md },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56 },
});

export default withSection('projects', ProjectScreen);
