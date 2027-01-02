import { Ionicons } from '@expo/vector-icons';
import type { Approval, Board, Task, TaskStatus, WorkReport } from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import type { LocalApproval, LocalTask } from '../db/work';
import { withVoiceShortcut } from '../components/voice/VoiceShortcut';
import { Glass } from '../components/Glass';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { ProgressBar } from '../components/WorkHub';
import { ApprovalRow, BOARD_HEX, TaskRow, useStatusColor } from '../components/WorkRows';
import { APPROVAL_CATEGORY_LABEL, isMyTurn, isOverdue, TASK_STATUS_LABEL } from '../lib/work';
import { useApp, useWorkspace } from '../state/AppProvider';
import { conversationTitle, useConversations, usePeople, useWorkList } from '../state/hooks';
import { iconInk, alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { withSection } from '../ui/section';
import { AnimatedLogo, EmptyIcon, LogoLoader, useOwnBrand } from '../components/AnimatedLogo';
import { HeroCard } from '../components/home/HeroCard';

type Section = 'overview' | 'mine' | 'created' | 'watching' | 'approvals' | 'boards' | 'reports';
type ApprovalTab = 'waiting' | 'requested' | 'watching' | 'decided';
type Quick = 'all' | 'overdue' | 'today' | 'week' | 'high';

const SECTIONS: { key: Section; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'overview', label: 'Overview', icon: 'grid-outline' },
  { key: 'mine', label: 'My tasks', icon: 'checkbox-outline' },
  { key: 'created', label: 'Assigned by me', icon: 'paper-plane-outline' },
  { key: 'watching', label: 'Watching', icon: 'eye-outline' },
  { key: 'approvals', label: 'Approvals', icon: 'shield-checkmark-outline' },
  { key: 'boards', label: 'Boards', icon: 'albums-outline' },
  { key: 'reports', label: 'Reports', icon: 'bar-chart-outline' },
];
const STATUS_ORDER: TaskStatus[] = [
  'in_progress',
  'review',
  'open',
  'blocked',
  'done',
  'cancelled',
];
const DAY = 86_400_000;
const startOfToday = () => new Date(new Date().setHours(0, 0, 0, 0)).getTime();

/**
 * Tasks & Approvals hub on the phone (docs/work.md): an overview of your day, your tasks and
 * the ones you gave out, approvals step by step, boards and reports. Tasks and approvals come
 * from the copy on this phone and work offline; boards and reports need a connection once.
 */
export function Tasks({ mode = 'tasks' }: { mode?: 'tasks' | 'approvals' }) {
  const ownBrand = useOwnBrand();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const { engineState } = useApp();
  const offline = engineState?.connectivity === 'offline';
  const nameOf = usePeople();
  const { conversations } = useConversations();
  // Work menu (docs/navigation.md → "Work and Social"): Tasks and Approvals are two entries.
  // Tasks opens the Approvals screen instead of showing it inside.
  const [section, setSectionRaw] = useState<Section>(
    mode === 'approvals' ? 'approvals' : 'overview',
  );
  const setSection = (s: Section) => {
    if (mode === 'approvals') return;
    if (s === 'approvals') return router.push('/approvals');
    setSectionRaw(s);
  };
  const [approvalTab, setApprovalTab] = useState<ApprovalTab>('waiting');
  const [quick, setQuick] = useState<Quick>('all');
  const [showDone, setShowDone] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const blocked = engine.queueBlocker();

  const mine = useWorkList<LocalTask>(
    (fresh) => engine.listTasks({ scope: 'mine', status: 'any' }, { fresh }),
    [],
  );
  const created = useWorkList<LocalTask>(
    (fresh) => engine.listTasks({ scope: 'created', status: 'any' }, { fresh }),
    [],
  );
  const toDecide = useWorkList<LocalApproval>(
    (fresh) => engine.listApprovals({ scope: 'to_decide', status: 'any' }, { fresh }),
    [],
  );
  const requested = useWorkList<LocalApproval>(
    (fresh) => engine.listApprovals({ scope: 'requested', status: 'any' }, { fresh }),
    [],
  );
  const watching = useWorkList<LocalTask>(
    async () =>
      section === 'watching'
        ? ((await engine.workLoad<LocalTask[]>('/v1/tasks?scope=watching&status=any')) ?? [])
        : [],
    [section],
  );
  const approvalsMore = useWorkList<LocalApproval>(
    async () =>
      section === 'approvals' && (approvalTab === 'watching' || approvalTab === 'decided')
        ? ((await engine.workLoad<LocalApproval[]>(
            `/v1/approvals?scope=${approvalTab === 'watching' ? 'watching' : 'decided_by_me'}&status=any`,
          )) ?? [])
        : [],
    [section, approvalTab],
  );
  // Always loaded: task rows name the board they are on.
  const boards = useWorkList<Board>(
    async () => (await engine.workLoad<Board[]>('/v1/boards')) ?? [],
    [],
  );
  const report = useWorkList<WorkReport>(async () => {
    if (section !== 'reports') return [];
    const r = await engine.workLoad<WorkReport>('/v1/work/report?days=30&who=me');
    return r ? [r] : [];
  }, [section]);

  const where = (t: Task) => {
    const b = (boards.items ?? []).find((x) => x.boardId === t.boardId);
    if (b) return b.name;
    if (!t.conversationId) return 'Personal';
    const conv = conversations.find((x) => x.conversationId === t.conversationId);
    return conv ? conversationTitle(conv, nameOf, selfId) : 'A conversation';
  };
  const people = (ids: string[]) =>
    ids.length ? ids.map((u) => (u === selfId ? 'you' : nameOf(u))).join(', ') : 'Unassigned';

  const toggle = async (t: LocalTask) => {
    setBusy(t.taskId);
    setError(null);
    try {
      await engine.updateTask(t.taskId, { status: t.status === 'done' ? 'open' : 'done' });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const openTask = (t: Task) => router.push({ pathname: '/task/[id]', params: { id: t.taskId } });
  const openApproval = (a: Approval) =>
    router.push({ pathname: '/approval/[id]', params: { id: a.approvalId } });

  const today = startOfToday();
  const active = (t: Task) => t.status !== 'done' && t.status !== 'cancelled' && !t.archivedAt;
  const myActive = (mine.items ?? []).filter(active);
  const overdue = myActive.filter((t) => isOverdue(t) && Date.parse(t.dueAt!) < today);
  const dueToday = myActive.filter(
    (t) => t.dueAt && Date.parse(t.dueAt) >= today && Date.parse(t.dueAt) < today + DAY,
  );
  const waiting = (toDecide.items ?? []).filter((a) => isMyTurn(a, selfId));
  const doneWeek = (mine.items ?? []).filter(
    (t) => t.status === 'done' && t.completedAt && Date.parse(t.completedAt) >= today - 6 * DAY,
  ).length;

  const taskList =
    section === 'mine'
      ? mine
      : section === 'created'
        ? created
        : section === 'watching'
          ? watching
          : null;
  const tasks = useMemo(() => {
    const l = (taskList?.items ?? []).filter((t) => !t.archivedAt);
    return l.filter((t) => {
      if (!showDone && !active(t)) return false;
      const d = t.dueAt ? Date.parse(t.dueAt) : null;
      switch (quick) {
        case 'overdue':
          return d !== null && d < today && active(t);
        case 'today':
          return d !== null && d >= today && d < today + DAY;
        case 'week':
          return d !== null && d >= today && d < today + 7 * DAY;
        case 'high':
          return t.priority === 'high' || t.priority === 'urgent';
        default:
          return true;
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskList?.items, quick, showDone, today]);
  const groups = STATUS_ORDER.map((s) => ({
    status: s,
    items: tasks
      .filter((t) => t.status === s)
      .sort((a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9')),
  })).filter((g) => g.items.length);

  const approvals =
    approvalTab === 'waiting'
      ? (toDecide.items ?? []).filter(
          (a) => isMyTurn(a, selfId) || (showDone && a.status !== 'pending'),
        )
      : approvalTab === 'requested'
        ? (requested.items ?? []).filter(
            (a) => showDone || a.status === 'pending' || a.status === 'changes_requested',
          )
        : (approvalsMore.items ?? []);

  const reloadAll = () => {
    mine.reload();
    created.reload();
    toDecide.reload();
    requested.reload();
    watching.reload();
    approvalsMore.reload();
    boards.reload();
    report.reload();
  };
  const refreshing = mine.loading && !!mine.items;
  const note =
    error ??
    blocked ??
    (offline
      ? 'You are offline. This is the copy on this phone; changes are sent when you reconnect.'
      : null);

  const chip = (on: boolean) => [
    styles.chip,
    { backgroundColor: on ? c.accent : alpha(c.text, 0.06), borderColor: on ? c.accent : c.border },
  ];

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: mode === 'approvals' ? 'Approvals' : 'Tasks',
          headerRight: withVoiceShortcut(() => (
            <View style={{ flexDirection: 'row' }}>
              <Pressable
                onPress={() => router.push('/approval/new')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Request approval"
                style={{ paddingHorizontal: space.sm }}
              >
                <Ionicons name="shield-checkmark-outline" size={22} color={c.accent} />
              </Pressable>
              <Pressable
                onPress={() => router.push('/task/new')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="New task"
                style={{ paddingHorizontal: space.sm }}
              >
                <Ionicons name="add-circle" size={26} color={c.accent} />
              </Pressable>
            </View>
          )),
        }}
      />
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabs}
          accessibilityRole="tablist"
        >
          {(mode === 'approvals' ? [] : SECTIONS.filter((s) => s.key !== 'approvals')).map((s) => {
            const on = s.key === section;
            const count =
              s.key === 'mine' ? myActive.length : s.key === 'approvals' ? waiting.length : 0;
            return (
              <Pressable
                key={s.key}
                onPress={() => setSection(s.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={count ? `${s.label}, ${count}` : s.label}
                style={[...chip(on), styles.chipRow]}
              >
                <Ionicons name={s.icon} size={15} color={on ? c.onAccent : c.textMuted} />
                <Text variant="label" style={{ color: on ? c.onAccent : c.text }}>
                  {s.label}
                </Text>
                {count ? (
                  <View
                    style={[
                      styles.count,
                      {
                        backgroundColor:
                          s.key === 'approvals' && !on
                            ? c.danger
                            : alpha(on ? c.onAccent : c.text, 0.16),
                      },
                    ]}
                  >
                    <Text
                      variant="meta"
                      style={{
                        color: s.key === 'approvals' && !on ? '#fff' : on ? c.onAccent : c.text,
                      }}
                    >
                      {count}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <ScrollView
        contentContainerStyle={{
          padding: space.lg,
          paddingTop: space.xs,
          gap: space.md,
          paddingBottom: 110,
        }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={reloadAll} tintColor={c.accent} />
        }
      >
        {note ? (
          <View
            style={[styles.note, { backgroundColor: alpha(error ? c.danger : c.accent, 0.12) }]}
          >
            <Text variant="meta" style={{ color: error ? c.danger : c.accent }}>
              {note}
            </Text>
          </View>
        ) : null}

        {section === 'overview' ? (
          <>
            <HeroCard style={styles.hero}>
              <View style={styles.heroIcon}>
                <Ionicons name="sunny" size={26} color="#6B3206" />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="meta" style={{ color: 'rgba(255,255,255,0.9)' }}>
                  {new Date().toLocaleDateString([], {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  })}
                </Text>
                <Text variant="title" style={{ color: '#FFFFFF' }}>
                  {greeting()}!
                </Text>
                <View style={styles.heroSay}>
                  <Text variant="meta" style={{ color: '#12352A' }}>
                    {[
                      overdue.length ? `${overdue.length} overdue` : null,
                      dueToday.length ? `${dueToday.length} due today` : null,
                      waiting.length ? `${waiting.length} waiting on you` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'You’re all caught up. Great things happen together.'}
                  </Text>
                </View>
              </View>
              {ownBrand ? null : <AnimatedLogo size={44} mode="celebrate" />}
            </HeroCard>
            <View style={styles.kpis}>
              <Kpi
                icon="list"
                color="#63AB89"
                value={myActive.length}
                label="My open tasks"
                onPress={() => setSection('mine')}
              />
              <Kpi
                icon="calendar"
                color="#F59E0B"
                value={dueToday.length}
                label="Due today"
                onPress={() => {
                  setQuick('today');
                  setSection('mine');
                }}
              />
              <Kpi
                icon="alarm"
                color="#F43F5E"
                value={overdue.length}
                label="Overdue"
                onPress={() => {
                  setQuick('overdue');
                  setSection('mine');
                }}
              />
              <Kpi
                icon="shield-checkmark"
                color="#BD6236"
                value={waiting.length}
                label="Waiting on you"
                onPress={() => setSection('approvals')}
              />
              <Kpi
                icon="checkmark-done"
                color="#10B981"
                value={doneWeek}
                label="Done in 7 days"
                onPress={() => setSection('reports')}
                wide
              />
            </View>
            <Heading icon="flame-outline" color="#F43F5E" title="Focus: overdue and today" />
            {[...overdue, ...dueToday].slice(0, 6).map((t) => (
              <TaskRow
                key={t.taskId}
                task={t}
                context={t.createdBy === selfId ? where(t) : `From ${nameOf(t.createdBy)}`}
                busy={busy === t.taskId}
                onOpen={() => openTask(t)}
                onToggleDone={blocked ? undefined : () => void toggle(t)}
              />
            ))}
            {!overdue.length && !dueToday.length ? (
              <Empty icon="sunny-outline" text="Nothing overdue or due today." />
            ) : null}
            <Heading icon="shield-checkmark-outline" color="#BD6236" title="Needs your decision" />
            {waiting.slice(0, 4).map((a) => (
              <ApprovalRow
                key={a.approvalId}
                approval={a}
                selfId={selfId}
                context={`From ${nameOf(a.requesterId)}`}
                onOpen={() => openApproval(a)}
              />
            ))}
            {!waiting.length ? (
              <Empty icon="shield-checkmark-outline" text="No approvals are waiting on you." />
            ) : null}
            {(boards.items ?? []).length ? (
              <>
                <Heading icon="albums-outline" color="#10B981" title="Your boards" />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: space.md }}
                >
                  {(boards.items ?? []).map((b) => (
                    <BoardTile key={b.boardId} b={b} width={220} />
                  ))}
                </ScrollView>
              </>
            ) : null}
          </>
        ) : null}

        {taskList ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: space.sm }}
            >
              {(
                [
                  ['all', 'All'],
                  ['overdue', 'Overdue'],
                  ['today', 'Today'],
                  ['week', 'Next 7 days'],
                  ['high', 'High priority'],
                ] as [Quick, string][]
              ).map(([k, label]) => (
                <Pressable
                  key={k}
                  onPress={() => setQuick(k)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: quick === k }}
                  aria-checked={quick === k}
                  style={[
                    styles.filter,
                    {
                      borderColor: quick === k ? c.accent : c.border,
                      backgroundColor: quick === k ? alpha(c.accent, 0.14) : 'transparent',
                    },
                  ]}
                >
                  <Text variant="meta" style={{ color: quick === k ? c.accent : c.textMuted }}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <DoneToggle on={showDone} onChange={setShowDone} label="Show finished" />
            {taskList.items === null ? (
              <LogoLoader color={c.accent} style={{ marginTop: space.xl }} />
            ) : groups.length === 0 ? (
              <Empty
                icon="checkbox-outline"
                text={
                  section === 'mine'
                    ? 'Nothing here. Tap + to add a task, or long-press a message and choose Create task.'
                    : section === 'created'
                      ? 'Tasks you give to others show up here, so you can follow them.'
                      : 'Tap the eye on any task to follow its updates.'
                }
              />
            ) : (
              groups.map((g) => (
                <View key={g.status} style={{ gap: space.sm }}>
                  <GroupHeader status={g.status} count={g.items.length} />
                  {g.items.map((t) => (
                    <TaskRow
                      key={t.taskId}
                      task={t}
                      context={
                        section === 'created'
                          ? `For ${people(t.assigneeIds)} · ${where(t)}`
                          : t.createdBy !== selfId
                            ? `From ${nameOf(t.createdBy)} · ${where(t)}`
                            : where(t)
                      }
                      busy={busy === t.taskId}
                      onOpen={() => openTask(t)}
                      onToggleDone={
                        blocked || section === 'watching' ? undefined : () => void toggle(t)
                      }
                    />
                  ))}
                </View>
              ))
            )}
          </>
        ) : null}

        {section === 'approvals' ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: space.sm }}
            >
              {(
                [
                  [
                    'waiting',
                    waiting.length ? `Waiting on me (${waiting.length})` : 'Waiting on me',
                  ],
                  ['requested', 'My requests'],
                  ['watching', 'Watching'],
                  ['decided', 'Decided'],
                ] as [ApprovalTab, string][]
              ).map(([k, label]) => (
                <Pressable
                  key={k}
                  onPress={() => setApprovalTab(k)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: approvalTab === k }}
                  style={[
                    styles.filter,
                    {
                      borderColor: approvalTab === k ? c.accent : c.border,
                      backgroundColor: approvalTab === k ? alpha(c.accent, 0.14) : 'transparent',
                    },
                  ]}
                >
                  <Text
                    variant="meta"
                    style={{ color: approvalTab === k ? c.accent : c.textMuted }}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            {approvalTab === 'waiting' || approvalTab === 'requested' ? (
              <DoneToggle on={showDone} onChange={setShowDone} label="Show decided" />
            ) : null}
            {approvals.length === 0 ? (
              <Empty
                icon="shield-checkmark-outline"
                text={
                  approvalTab === 'waiting'
                    ? 'Nothing waiting for your decision.'
                    : approvalTab === 'requested'
                      ? 'Ask for sign-off on a purchase, budget, leave or anything else. Tap the shield above.'
                      : 'Nothing here yet.'
                }
              />
            ) : (
              approvals.map((a) => (
                <ApprovalRow
                  key={a.approvalId}
                  approval={a}
                  selfId={selfId}
                  context={
                    a.requesterId === selfId
                      ? `${APPROVAL_CATEGORY_LABEL[a.category]} · ${a.waitingOn?.length ? `waiting on ${people(a.waitingOn)}` : `asked ${people(a.approverIds)}`}`
                      : `${APPROVAL_CATEGORY_LABEL[a.category]} · from ${nameOf(a.requesterId)}`
                  }
                  onOpen={() => openApproval(a)}
                />
              ))
            )}
          </>
        ) : null}

        {section === 'boards' ? (
          boards.items === null ? (
            <LogoLoader color={c.accent} style={{ marginTop: space.xl }} />
          ) : boards.items.length === 0 ? (
            <Empty
              icon="albums-outline"
              text="No boards yet. Create one on the web: Tasks & Approvals → New board. It shows up here at once."
            />
          ) : (
            boards.items.map((b) => <BoardTile key={b.boardId} b={b} />)
          )
        ) : null}

        {section === 'reports' ? (
          <Reports r={report.items?.[0] ?? null} loading={report.items === null} />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function Kpi({
  icon,
  color,
  value,
  label,
  onPress,
  wide,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  value: number | string;
  label: string;
  onPress?: () => void;
  wide?: boolean;
}) {
  const c = useTheme().theme.colors;
  const ink = iconInk(color, c.surface, c.text);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      style={[styles.kpi, wide && { width: '100%' }]}
    >
      <Glass style={styles.kpiInner}>
        <View style={[styles.kpiIcon, { backgroundColor: alpha(ink, 0.16) }]}>
          <Ionicons name={icon} size={20} color={ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="title">{value}</Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {label}
          </Text>
        </View>
      </Glass>
    </Pressable>
  );
}

function Heading({
  icon,
  color,
  title,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  title: string;
}) {
  const c = useTheme().theme.colors;
  const ink = iconInk(color, c.background, c.text);
  return (
    <View style={styles.heading}>
      <View style={[styles.headingIcon, { backgroundColor: alpha(ink, 0.16) }]}>
        <Ionicons name={icon} size={15} color={ink} />
      </View>
      <Text variant="bodyStrong" accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
}

function GroupHeader({ status, count }: { status: TaskStatus; count: number }) {
  const color = useStatusColor();
  return (
    <View style={styles.heading}>
      <View style={[styles.dot, { backgroundColor: color(status) }]} />
      <Text variant="label" accessibilityRole="header">
        {TASK_STATUS_LABEL[status]}
      </Text>
      <Text variant="meta" tone="muted">
        {count}
      </Text>
    </View>
  );
}

function DoneToggle({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={() => onChange(!on)}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      aria-checked={on}
      accessibilityLabel={label}
      style={styles.toggle}
    >
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={18} color={theme.colors.accent} />
      <Text variant="label" tone="muted">
        {label}
      </Text>
    </Pressable>
  );
}

function Empty({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={styles.empty}>
      <EmptyIcon icon={icon} size={30} />
      <Text tone="muted" style={{ textAlign: 'center' }}>
        {text}
      </Text>
    </View>
  );
}

function BoardTile({ b, width }: { b: Board; width?: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const hex = BOARD_HEX[b.color] ?? c.accent;
  const total = b.openTasks + b.doneTasks;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/board/[id]', params: { id: b.boardId } })}
      accessibilityRole="button"
      accessibilityLabel={`${b.name} board, ${b.openTasks} open`}
      style={width ? { width } : undefined}
    >
      <Glass style={{ overflow: 'hidden' }}>
        <View style={{ height: 6, backgroundColor: hex }} />
        <View style={{ padding: space.md, gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <View style={[styles.boardIcon, { backgroundColor: alpha(hex, 0.18) }]}>
              {b.emoji ? <Text>{b.emoji}</Text> : <Ionicons name="albums" size={18} color={hex} />}
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {b.name}
              </Text>
              {b.description ? (
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {b.description}
                </Text>
              ) : null}
            </View>
          </View>
          <ProgressBar value={total ? (b.doneTasks / total) * 100 : 0} color={hex} />
          <Text variant="meta" tone="muted">
            {b.openTasks} open · {b.doneTasks} done
            {b.overdueTasks ? ` · ` : ''}
            {b.overdueTasks ? (
              <Text variant="meta" style={{ color: c.danger }}>
                {b.overdueTasks} overdue
              </Text>
            ) : null}
          </Text>
        </View>
      </Glass>
    </Pressable>
  );
}

function Reports({ r, loading }: { r: WorkReport | null; loading: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const color = useStatusColor();
  if (loading) return <LogoLoader color={c.accent} style={{ marginTop: space.xl }} />;
  if (!r)
    return <Empty icon="cloud-offline-outline" text="Reports need a connection the first time." />;
  const byStatus = STATUS_ORDER.map((s) => ({ s, n: r.tasks.byStatus[s] ?? 0 }));
  const max = Math.max(1, ...byStatus.map((x) => x.n));
  return (
    <>
      <Text variant="meta" tone="muted">
        Last 30 days, your tasks and approvals
      </Text>
      <View style={styles.kpis}>
        <Kpi icon="list" color="#63AB89" value={r.tasks.open} label="Open" />
        <Kpi
          icon="checkmark-done"
          color="#10B981"
          value={r.tasks.completedInRange}
          label="Completed"
        />
        <Kpi icon="alarm" color="#F43F5E" value={r.tasks.overdue} label="Overdue" />
        <Kpi
          icon="speedometer"
          color="#BD6236"
          value={r.tasks.onTimeRate === null ? '—' : `${Math.round(r.tasks.onTimeRate)}%`}
          label="On time"
        />
        <Kpi
          icon="time"
          color="#14B8A6"
          value={`${Math.round(r.tasks.timeLoggedMinutes / 6) / 10}h`}
          label="Time logged"
        />
        <Kpi
          icon="shield-checkmark"
          color="#189060"
          value={r.approvals.pending}
          label="Approvals pending"
        />
      </View>
      <Heading icon="pie-chart-outline" color="#63AB89" title="By status" />
      <Glass style={{ padding: space.md, gap: space.sm }}>
        {byStatus.map(({ s, n }) => (
          <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="meta" tone="muted" style={{ width: 84 }}>
              {TASK_STATUS_LABEL[s]}
            </Text>
            <View style={{ flex: 1 }}>
              <ProgressBar value={(n / max) * 100} color={color(s)} />
            </View>
            <Text variant="label" style={{ width: 28, textAlign: 'right' }}>
              {n}
            </Text>
          </View>
        ))}
      </Glass>
      <Heading icon="shield-checkmark-outline" color="#BD6236" title="Approvals" />
      <Glass style={{ padding: space.md, gap: 6 }}>
        <Row label="Approved" value={r.approvals.approved} color={c.success} />
        <Row label="Changes asked" value={r.approvals.changesRequested} color={c.warning} />
        <Row label="Rejected" value={r.approvals.rejected} color={c.danger} />
        <Row label="Waiting on you" value={r.approvals.waitingOnMe} color={c.accent} />
      </Glass>
      {r.people.length ? (
        <>
          <Heading icon="people-outline" color="#10B981" title="People" />
          <Glass style={{ padding: space.md, gap: 6 }}>
            {r.people.slice(0, 8).map((p) => (
              <PersonLine
                key={p.userId}
                id={p.userId}
                open={p.open}
                done={p.done}
                overdue={p.overdue}
              />
            ))}
          </Glass>
        </>
      ) : null}
    </>
  );
}

function Row({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={{ flex: 1 }}>{label}</Text>
      <Text variant="bodyStrong">{value}</Text>
    </View>
  );
}

function PersonLine({
  id,
  open,
  done,
  overdue,
}: {
  id: string;
  open: number;
  done: number;
  overdue: number;
}) {
  const nameOf = usePeople();
  const { selfId } = useWorkspace();
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Text style={{ flex: 1 }} numberOfLines={1}>
        {id === selfId ? 'You' : nameOf(id)}
      </Text>
      <Text variant="meta" tone="muted">
        {open} open · {done} done
      </Text>
      {overdue ? (
        <Text variant="meta" style={{ color: theme.colors.danger }}>
          {overdue} late
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  count: { minWidth: 20, paddingHorizontal: 6, borderRadius: radius.pill, alignItems: 'center' },
  filter: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1 },
  note: { padding: space.md, borderRadius: radius.md },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
  },
  heroSay: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderTopLeftRadius: 5,
    backgroundColor: '#FFFFFF',
  },
  heroIcon: {
    backgroundColor: '#FFCB45',
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  kpi: { width: '48.5%' },
  kpiInner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  kpiIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  headingIcon: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  boardIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  empty: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.xl,
    paddingHorizontal: space.lg,
  },
});

export default withSection('tasks', Tasks);
