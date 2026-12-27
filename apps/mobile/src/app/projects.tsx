import { Ionicons } from '@expo/vector-icons';
import type { Project } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../components/Button';
import { Chips } from '../components/Chips';
import { Glass } from '../components/Glass';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { ProgressBar } from '../components/WorkHub';
import { dueLabel, Pill } from '../components/WorkRows';
import {
  filterProjects,
  isClosed,
  PROJECT_FILTERS,
  PROJECT_STATUS_LABEL,
  type ProjectFilter,
} from '../lib/projects';
import { useApp } from '../state/AppProvider';
import { useProjects } from '../state/useProjects';
import { alpha, radius, space, type as typeScale } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { EmptyState } from '../ui/EmptyState';
import { withSection } from '../ui/section';

export function useProjectColor() {
  const { theme } = useTheme();
  const c = theme.colors;
  return (status: Project['status']) =>
    status === 'active'
      ? c.success
      : status === 'at_risk'
        ? c.danger
        : status === 'completed'
          ? c.accent
          : c.textMuted;
}

/** Projects (docs/work.md): Samptrek projects and those made here, each with its own channel. */
function Projects() {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engineState } = useApp();
  const offline = engineState?.connectivity === 'offline';
  const { items, error, loading, reload } = useProjects();
  const [filter, setFilter] = useState<ProjectFilter>('open');
  const [q, setQ] = useState('');
  const shown = useMemo(() => filterProjects(items ?? [], filter, q), [items, filter, q]);
  const sum = (f: (p: Project) => number) => (items ?? []).reduce((n, p) => n + f(p), 0);
  const stats = [
    { label: t('Open tasks'), value: sum((p) => p.openTasks), color: c.text },
    { label: t('Overdue'), value: sum((p) => p.overdueTasks), color: c.danger },
    { label: t('Approvals'), value: sum((p) => p.pendingApprovals), color: c.warning },
    { label: t('At risk'), value: sum((p) => Number(p.status === 'at_risk')), color: c.danger },
  ];
  const create = () => router.push('/project/edit');
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: t('Projects'),
          headerRight: () => (
            <Pressable
              onPress={create}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('New project')}
              testID="project-new"
              style={{ padding: 8 }}
            >
              <Ionicons name="add" size={26} color={c.accent} />
            </Pressable>
          ),
        }}
      />
      <FlatList
        data={shown}
        keyExtractor={(p) => p.projectId}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 96 }}
        initialNumToRender={8}
        refreshControl={
          <RefreshControl refreshing={loading && !!items} onRefresh={reload} tintColor={c.accent} />
        }
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            {offline ? (
              <Text variant="meta" tone="muted">
                {t('Offline. Showing what was saved on this device.')}
              </Text>
            ) : null}
            {items?.length ? (
              <Glass>
                <View style={styles.stats}>
                  {stats.map((s) => (
                    <View key={s.label} style={styles.stat} accessible>
                      <Text variant="title" style={{ color: s.value ? s.color : c.textSubtle }}>
                        {s.value}
                      </Text>
                      <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                        {s.label}
                      </Text>
                    </View>
                  ))}
                </View>
              </Glass>
            ) : null}
            {items?.length ? (
              <>
                <View
                  style={[
                    styles.search,
                    { backgroundColor: c.surfaceSunken, borderColor: c.border },
                  ]}
                >
                  <Ionicons name="search" size={16} color={c.textSubtle} />
                  <TextInput
                    value={q}
                    onChangeText={setQ}
                    placeholder={t('Search projects')}
                    placeholderTextColor={c.textSubtle}
                    accessibilityLabel={t('Search projects')}
                    style={[typeScale.body, { flex: 1, minWidth: 0, color: c.text }]}
                  />
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <Chips<ProjectFilter>
                    label={t('Filter')}
                    selected={[filter]}
                    onToggle={setFilter}
                    options={PROJECT_FILTERS.map((f) => ({ key: f.key, label: t(f.label) }))}
                  />
                </ScrollView>
              </>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          items === null && !error ? (
            <ActivityIndicator color={c.accent} style={{ marginTop: 60 }} />
          ) : error ? (
            <EmptyState icon="alert-circle-outline" title={t('Projects did not load')} body={error}>
              <Button title={t('Try again')} kind="quiet" onPress={reload} />
            </EmptyState>
          ) : items?.length ? (
            <Text tone="muted" style={{ textAlign: 'center', padding: space.xl }}>
              {t('No matching projects')}
            </Text>
          ) : (
            <EmptyState
              icon="folder-open-outline"
              title={t('No projects yet')}
              body={t('A project groups the people, tasks and channel of one piece of work.')}
            >
              <Button title={t('New project')} icon="add" disabled={offline} onPress={create} />
            </EmptyState>
          )
        }
        renderItem={({ item }) => <ProjectCard project={item} />}
      />
    </Screen>
  );
}

function ProjectCard({ project: p }: { project: Project }) {
  const t = useT();
  const { theme } = useTheme();
  const c = theme.colors;
  const color = useProjectColor();
  const reached = p.milestones.filter((m) => m.status === 'reached').length;
  const overdue = !!p.dueAt && !isClosed(p) && new Date(p.dueAt).getTime() < Date.now();
  return (
    <Glass>
      <Pressable
        onPress={() => router.push({ pathname: '/project/[id]', params: { id: p.projectId } })}
        accessibilityRole="button"
        accessibilityLabel={`${p.name}. ${t(PROJECT_STATUS_LABEL[p.status])}`}
        testID="project-card"
        style={({ pressed }) => [
          styles.card,
          pressed && { backgroundColor: alpha(c.accent, 0.06) },
        ]}
      >
        <View style={styles.top}>
          <Text variant="heading" numberOfLines={2} style={{ flex: 1 }}>
            {p.name}
          </Text>
          <Pill label={t(PROJECT_STATUS_LABEL[p.status])} color={color(p.status)} />
        </View>
        {p.description ? (
          <Text variant="meta" tone="muted" numberOfLines={2}>
            {p.description}
          </Text>
        ) : null}
        {p.milestones.length ? (
          <View style={{ gap: 4 }}>
            <ProgressBar value={reached / p.milestones.length} color={color(p.status)} />
            <Text variant="meta" tone="subtle">
              {t('{reached} of {total} milestones reached', {
                reached,
                total: p.milestones.length,
              })}
            </Text>
          </View>
        ) : null}
        <View style={styles.foot}>
          <Text variant="meta" tone="muted">
            {t('{count, plural, one {# open task} other {# open tasks}}', { count: p.openTasks })}
          </Text>
          {p.overdueTasks ? (
            <Text variant="meta" style={{ color: c.danger }}>
              {t('{count} overdue', { count: p.overdueTasks })}
            </Text>
          ) : null}
          {p.dueAt && !isClosed(p) ? (
            <Text variant="meta" style={{ color: overdue ? c.danger : c.textMuted }}>
              {dueLabel(p.dueAt)}
            </Text>
          ) : null}
          {p.source === 'samptrek' ? (
            <Text variant="meta" tone="subtle">
              Samptrek
            </Text>
          ) : p.myRole ? null : (
            <Text variant="meta" style={{ color: c.warning }}>
              {t('Not in it')}
            </Text>
          )}
        </View>
      </Pressable>
    </Glass>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', paddingVertical: space.md },
  stat: { flex: 1, minWidth: 0, alignItems: 'center', paddingHorizontal: 2 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    minHeight: 44,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  card: { padding: space.lg, gap: space.sm },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  foot: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: 2 },
});

export default withSection('projects', Projects);
