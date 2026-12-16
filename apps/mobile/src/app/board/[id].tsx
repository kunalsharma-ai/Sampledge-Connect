import { Ionicons } from '@expo/vector-icons';
import type { Board, Task } from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { ProgressBar } from '../../components/WorkHub';
import { BOARD_HEX, dueLabel, labelHue, Pill } from '../../components/WorkRows';
import type { LocalTask } from '../../db/work';
import { isOverdue, TASK_PRIORITY_LABEL } from '../../lib/work';
import { useWorkspace } from '../../state/AppProvider';
import { usePeople, useWorkList } from '../../state/hooks';
import { alpha, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { taskProgress } from '@sampledge/contracts';

/**
 * One board as Kanban lists you swipe through. Tap a card to open it, long-press (or tap the
 * arrows) to move it to another list, and add cards at the bottom of each list.
 */
function BoardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const nameOf = usePeople();
  const { width } = useWindowDimensions();
  const [showDone, setShowDone] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const board = useWorkList<Board>(async () => {
    const b = await engine.workLoad<Board>(`/v1/boards/${id}`);
    return b ? [b] : [];
  }, [id]);
  const cards = useWorkList<LocalTask>(async () => {
    const list =
      (await engine.workLoad<LocalTask[]>(
        `/v1/tasks?scope=board&boardId=${id}&status=any&limit=500`,
      )) ?? [];
    // Kept on this phone so ticking, moving and editing work offline like any task.
    if (list.length) await engine.store.work.upsert('task', list);
    const local = await engine.listTasks({ scope: 'all', status: 'any' });
    const byId = new Map(local.map((t) => [t.taskId, t]));
    return list
      .map((t) => byId.get(t.taskId) ?? t)
      .filter((t) => t.boardId === id && !t.archivedAt);
  }, [id]);
  const b = board.items?.[0];
  const hex = b ? (BOARD_HEX[b.color] ?? c.accent) : c.accent;
  const canEdit = b?.myRole === 'admin' || b?.myRole === 'editor';
  const colW = Math.min(340, width * 0.84);

  const move = async (t: Task, stackId: string) => {
    setMoving(null);
    setError(null);
    try {
      await engine.updateTask(t.taskId, { stackId });
      cards.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const add = async (stackId: string) => {
    const title = (drafts[stackId] ?? '').trim();
    if (!title) return;
    setDrafts((d) => ({ ...d, [stackId]: '' }));
    try {
      await engine.createTask({ title, boardId: id, stackId, assigneeIds: [] });
      cards.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  if (!b)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Board' }} />
        <View style={styles.center}>
          {board.error ? (
            <Text tone="muted">{board.error}</Text>
          ) : board.items ? (
            <Text tone="muted">This board needs a connection the first time.</Text>
          ) : (
            <ActivityIndicator color={c.accent} />
          )}
        </View>
      </Screen>
    );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: b.name }} />
      <View style={[styles.head, { borderBottomColor: c.border }]}>
        <View style={[styles.icon, { backgroundColor: alpha(hex, 0.18) }]}>
          {b.emoji ? <Text>{b.emoji}</Text> : <Ionicons name="albums" size={18} color={hex} />}
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {b.description || `${b.members.length} people`}
          </Text>
          <Text variant="meta" tone="muted">
            {b.openTasks} open · {b.doneTasks} done
            {b.overdueTasks ? ` · ${b.overdueTasks} overdue` : ''} · you are{' '}
            {b.myRole ?? 'a viewer'}
          </Text>
        </View>
        <Pressable
          onPress={() => setShowDone((x) => !x)}
          accessibilityRole="switch"
          accessibilityState={{ checked: showDone }}
          aria-checked={showDone}
          accessibilityLabel="Show finished cards"
          hitSlop={8}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
        >
          <Ionicons name={showDone ? 'checkbox' : 'square-outline'} size={18} color={c.accent} />
          <Text variant="meta" tone="muted">
            Done
          </Text>
        </Pressable>
      </View>
      {error ? (
        <Text
          variant="meta"
          tone="danger"
          style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}
        >
          {error}
        </Text>
      ) : null}
      <ScrollView
        horizontal
        snapToInterval={colW + space.md}
        decelerationRate="fast"
        contentContainerStyle={{ padding: space.lg, gap: space.md }}
        showsHorizontalScrollIndicator={false}
      >
        {b.stacks.map((s, si) => {
          const list = (cards.items ?? [])
            .filter((t) => (t.stackId ?? b.stacks[0]?.stackId) === s.stackId)
            .filter((t) => showDone || (t.status !== 'done' && t.status !== 'cancelled'))
            .sort((x, y) => x.position - y.position);
          return (
            <View
              key={s.stackId}
              style={[
                styles.column,
                { width: colW, backgroundColor: alpha(c.text, 0.04), borderColor: c.border },
              ]}
            >
              <View style={styles.colHead}>
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: si === b.stacks.length - 1 ? c.success : hex },
                  ]}
                />
                <Text
                  variant="bodyStrong"
                  style={{ flex: 1 }}
                  numberOfLines={1}
                  accessibilityRole="header"
                >
                  {s.name}
                </Text>
                <Text variant="meta" tone="muted">
                  {list.length}
                </Text>
              </View>
              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{ gap: space.sm, paddingBottom: space.md }}
                refreshControl={
                  <RefreshControl
                    refreshing={cards.loading && !!cards.items}
                    onRefresh={cards.reload}
                    tintColor={c.accent}
                  />
                }
              >
                {cards.items === null ? <ActivityIndicator color={c.accent} /> : null}
                {list.map((t) => {
                  const p = taskProgress(t);
                  const done = t.status === 'done';
                  return (
                    <Glass
                      key={t.taskId}
                      style={{
                        borderLeftWidth: 3,
                        borderLeftColor:
                          t.priority === 'urgent'
                            ? c.danger
                            : t.priority === 'high'
                              ? c.warning
                              : 'transparent',
                      }}
                    >
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/task/[id]', params: { id: t.taskId } })
                        }
                        onLongPress={() =>
                          canEdit && setMoving(moving === t.taskId ? null : t.taskId)
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`${t.title}. ${TASK_PRIORITY_LABEL[t.priority]} priority. Open card; long-press to move`}
                        style={{ padding: space.md, gap: 6 }}
                      >
                        {t.labels.length ? (
                          <View style={styles.pills}>
                            {t.labels.slice(0, 3).map((l) => (
                              <Pill key={l} label={l} color={labelHue(l)} />
                            ))}
                          </View>
                        ) : null}
                        <Text
                          variant="bodyStrong"
                          style={
                            done ? { textDecorationLine: 'line-through', opacity: 0.6 } : undefined
                          }
                        >
                          {t.title}
                        </Text>
                        {p > 0 && !done ? <ProgressBar value={p} color={hex} /> : null}
                        <View style={styles.pills}>
                          {t.dueAt ? (
                            <Text
                              variant="meta"
                              style={{ color: isOverdue(t) ? c.danger : c.textMuted }}
                            >
                              {dueLabel(t.dueAt)}
                            </Text>
                          ) : null}
                          {t.checklist.length ? (
                            <Text variant="meta" tone="muted">
                              ☑ {t.checklist.filter((i) => i.done).length}/{t.checklist.length}
                            </Text>
                          ) : null}
                          {t.commentCount ? (
                            <Text variant="meta" tone="muted">
                              💬 {t.commentCount}
                            </Text>
                          ) : null}
                          <View style={{ flex: 1 }} />
                          <Text variant="meta" tone="muted" numberOfLines={1}>
                            {t.assigneeIds
                              .map((u) => (u === selfId ? 'You' : nameOf(u).split(' ')[0]))
                              .join(', ')}
                          </Text>
                        </View>
                        {t.pending ? (
                          <Text variant="meta" style={{ color: c.warning }}>
                            Waiting to sync
                          </Text>
                        ) : null}
                      </Pressable>
                      {moving === t.taskId ? (
                        <View style={[styles.moveRow, { borderTopColor: c.border }]}>
                          <Text variant="meta" tone="muted">
                            Move to
                          </Text>
                          {b.stacks
                            .filter((x) => x.stackId !== s.stackId)
                            .map((x) => (
                              <Pressable
                                key={x.stackId}
                                onPress={() => void move(t, x.stackId)}
                                accessibilityRole="button"
                                style={[styles.moveChip, { borderColor: c.accent }]}
                              >
                                <Text variant="meta" style={{ color: c.accent }}>
                                  {x.name}
                                </Text>
                              </Pressable>
                            ))}
                        </View>
                      ) : null}
                    </Glass>
                  );
                })}
                {canEdit ? (
                  <View style={[styles.add, { borderColor: c.border }]}>
                    <Ionicons name="add" size={18} color={c.accent} />
                    <TextInput
                      value={drafts[s.stackId] ?? ''}
                      onChangeText={(v) => setDrafts((d) => ({ ...d, [s.stackId]: v }))}
                      onSubmitEditing={() => void add(s.stackId)}
                      placeholder="Add a card"
                      placeholderTextColor={c.textSubtle}
                      returnKeyType="done"
                      accessibilityLabel={`Add a card to ${s.name}`}
                      style={[typeScale.body, { flex: 1, color: c.text, paddingVertical: 4 }]}
                    />
                  </View>
                ) : null}
              </ScrollView>
            </View>
          );
        })}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  column: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.sm,
    maxHeight: '100%',
  },
  colHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.xs,
    paddingVertical: space.sm,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  moveRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    padding: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  moveChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
});

export default withSection('tasks', BoardScreen);
