'use client';
import * as React from 'react';
import {
  Archive,
  BarChart3,
  CalendarDays,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  Columns3,
  Eye,
  GanttChart,
  LayoutDashboard,
  LayoutGrid,
  List,
  ListTodo,
  Plus,
  Search,
  Send,
  Settings2,
  Stamp,
  X,
} from 'lucide-react';
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Approval,
  type Board,
  type Conversation,
  type Task,
  type TaskPriority,
  type TaskStatus,
  type UpdateTaskRequest,
} from '@sampledge/contracts';
import { Button, Input, cn, useToast, ZonePanel } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import {
  isActiveTask,
  useApprovals,
  useBoards,
  useTasks,
  useWorkApi,
  useWorkOpenRequests,
} from '@/lib/work';
import { conversationTitle, nameOf } from './helpers';
import { candidatesFor } from './work-dialogs';
import { selectClass } from './work-ui';
import { FeatureHelp } from '../feature-help';
import { SectionIcon } from '../section/section-identity';
import {
  Avatars,
  BOARD_HEX,
  PRIORITY_META,
  STATUS_META,
  Segmented,
  dayStart,
} from '../work-hub/hub-ui';
import {
  BoardView,
  CalendarView,
  ListView,
  TimelineView,
  type GroupBy,
  type ViewProps,
} from '../work-hub/task-views';
import { TaskDrawer } from '../work-hub/task-drawer';
import {
  ApprovalDrawer,
  ApprovalsView,
  NewApprovalDialog,
  type ApprovalTab,
} from '../work-hub/approvals-view';
import { BoardSettingsDialog, BoardsGallery, NewBoardDialog } from '../work-hub/boards-view';
import { ReportsView } from '../work-hub/reports-view';
import { Overview } from '../work-hub/overview';
import { TaskComposer, type ComposePrefill } from '../work-hub/task-composer';

type Section =
  'overview' | 'mine' | 'created' | 'watching' | 'approvals' | 'boards' | 'board' | 'reports';
type View = 'list' | 'board' | 'calendar' | 'timeline';
type DueFilter = 'any' | 'overdue' | 'today' | 'week' | 'none';

const LS_KEY = 'sampledge.work.hub';
const SECTION_TITLE: Record<Exclude<Section, 'board'>, { title: string; sub: string }> = {
  overview: { title: 'Overview', sub: 'Your day at a glance' },
  mine: { title: 'My tasks', sub: 'Everything assigned to you, by you or by others' },
  created: { title: 'Assigned by me', sub: 'Track the tasks you gave out' },
  watching: { title: 'Watching', sub: 'Tasks you follow for updates' },
  approvals: { title: 'Approvals', sub: 'Sign-offs in one or several steps' },
  boards: { title: 'Boards', sub: 'Kanban boards for teams, projects and clients' },
  reports: { title: 'Reports', sub: 'Track every task and approval' },
};

interface Saved {
  section: Section;
  boardId: string | null;
  views: Partial<Record<string, View>>;
  groupBy: GroupBy;
  approvalTab: ApprovalTab;
}
const DEFAULTS: Saved = {
  section: 'overview',
  boardId: null,
  views: {},
  groupBy: 'status',
  approvalTab: 'waiting',
};

function useSaved() {
  const [s, setS] = React.useState<Saved>(DEFAULTS);
  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) setS({ ...DEFAULTS, ...(JSON.parse(raw) as Partial<Saved>) });
    } catch {
      /* storage unavailable */
    }
  }, []);
  const update = React.useCallback((p: Partial<Saved>) => {
    setS((prev) => {
      const next = { ...prev, ...p };
      try {
        localStorage.setItem(LS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);
  return [s, update] as const;
}

/**
 * The Tasks and Approvals hub (docs/work.md). The Work menu lists them as two entries
 * (docs/navigation.md → "Work and Social"): `mode` picks which one this screen is.
 */
export function TasksScreen({
  me,
  directory,
  conversations,
  onOpenConversation,
  mode = 'tasks',
  onOpenApprovals,
}: {
  me: string;
  directory: Map<string, DirectoryEntry>;
  conversations: Conversation[];
  onOpenConversation: (id: string) => void;
  /** Tasks (overview, lists, boards, reports) or Approvals on its own. */
  mode?: 'tasks' | 'approvals';
  /** From Tasks: open the Approvals entry (its own menu item). */
  onOpenApprovals?: () => void;
}) {
  const api = useWorkApi();
  const { toast } = useToast();
  const [saved, saveRaw] = useSaved();
  const { boardId, groupBy, approvalTab } = saved;
  const section: Section =
    mode === 'approvals' ? 'approvals' : saved.section === 'approvals' ? 'overview' : saved.section;
  const save = React.useCallback(
    (p: Partial<Saved>) => {
      // Approvals is its own entry: Tasks never shows it inside, it opens Approvals instead.
      if (mode === 'tasks' && p.section === 'approvals') {
        saveRaw({ ...p, section: saved.section === 'approvals' ? 'overview' : saved.section });
        onOpenApprovals?.();
        return;
      }
      if (mode === 'approvals' && p.section && p.section !== 'approvals') return saveRaw(p);
      saveRaw(mode === 'approvals' ? { ...p, section: saved.section } : p);
    },
    [mode, saveRaw, onOpenApprovals, saved.section],
  );

  const mine = useTasks('mine', me);
  const created = useTasks('created', me);
  const watching = useTasks('watching', me);
  const boardTasks = useTasks(
    'board',
    me,
    undefined,
    section === 'board' ? (boardId ?? undefined) : undefined,
  );
  const toDecide = useApprovals('to_decide', me);
  const requested = useApprovals('requested', me);
  const watchingA = useApprovals('watching', me);
  const decided = useApprovals('decided_by_me', me);
  const boardsList = useBoards();
  const boards = boardsList.items ?? [];
  const board = section === 'board' ? (boards.find((b) => b.boardId === boardId) ?? null) : null;

  const [search, setSearch] = React.useState('');
  const [priority, setPriority] = React.useState<TaskPriority | 'any'>('any');
  const [label, setLabel] = React.useState('');
  const [person, setPerson] = React.useState('');
  const [due, setDue] = React.useState<DueFilter>('any');
  const [status, setStatus] = React.useState<TaskStatus | 'any'>('any');
  const [showDone, setShowDone] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [openTask, setOpenTask] = React.useState<{ id: string; initial: Task | null } | null>(null);
  const [openApproval, setOpenApproval] = React.useState<{
    id: string;
    initial: Approval | null;
  } | null>(null);
  const [compose, setCompose] = React.useState<ComposePrefill | null>(null);
  const [newApproval, setNewApproval] = React.useState(false);
  const [newBoard, setNewBoard] = React.useState(false);
  const [boardSettings, setBoardSettings] = React.useState(false);

  useWorkOpenRequests((o) => {
    if (o.taskId) setOpenTask({ id: o.taskId, initial: null });
    if (o.approvalId) setOpenApproval({ id: o.approvalId, initial: null });
    // You may have just been added to it: fetch first, or it looks like a board that is gone.
    if (o.boardId)
      void boardsList
        .refresh()
        .finally(() => save({ section: 'board', boardId: o.boardId ?? null }));
  });

  // A board that is gone (deleted, or I was removed) falls back to the gallery.
  React.useEffect(() => {
    if (section === 'board' && boardsList.items && !board)
      save({ section: 'boards', boardId: null });
  }, [section, board, boardsList.items, save]);

  const go = (s: Section, b?: Board) => {
    setSelected(new Set());
    setStatus('any');
    save({ section: s, boardId: b ? b.boardId : s === 'board' ? boardId : null });
  };

  const listFor = (s: Section) =>
    s === 'mine'
      ? mine
      : s === 'created'
        ? created
        : s === 'watching'
          ? watching
          : s === 'board'
            ? boardTasks
            : null;
  const current = listFor(section);
  const all = [mine, created, watching, boardTasks];

  /** Put a changed task into every list that shows it. */
  const upsert = React.useCallback(
    (t: Task) => {
      for (const l of [mine, created, watching, boardTasks])
        l.setItems((prev) =>
          prev?.some((x) => x.taskId === t.taskId)
            ? prev.map((x) => (x.taskId === t.taskId ? t : x))
            : prev,
        );
    },
    [mine, created, watching, boardTasks],
  );
  const addLocal = (t: Task) => {
    if (t.assigneeIds.includes(me))
      mine.setItems((p) => (p && !p.some((x) => x.taskId === t.taskId) ? [t, ...p] : p));
    if (t.createdBy === me)
      created.setItems((p) => (p && !p.some((x) => x.taskId === t.taskId) ? [t, ...p] : p));
    if (t.boardId && t.boardId === boardId)
      boardTasks.setItems((p) => (p && !p.some((x) => x.taskId === t.taskId) ? [t, ...p] : p));
  };

  const onPatch = async (t: Task, patch: UpdateTaskRequest) => {
    try {
      upsert(await api.queueTaskUpdate(t, patch));
    } catch (e) {
      toast({
        title: 'Couldn’t update the task',
        description: (e as Error).message,
        tone: 'danger',
      });
    }
  };
  const onQuickAdd: ViewProps['onQuickAdd'] = async (title, place) => {
    try {
      const t = await api.createTask({
        title,
        assigneeIds: section === 'board' ? [] : [me],
        boardId: board?.boardId ?? null,
        stackId: place.stackId ?? null,
        status: place.status ?? 'open',
        dueAt: place.dueAt ?? null,
        clientRequestId: crypto.randomUUID(),
      });
      addLocal(t);
    } catch (e) {
      toast({ title: 'Couldn’t add the task', description: (e as Error).message, tone: 'danger' });
    }
  };

  const allKnownTasks = React.useMemo(() => {
    const m = new Map<string, Task>();
    for (const l of all) for (const t of l.items ?? []) m.set(t.taskId, t);
    return [...m.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine.items, created.items, watching.items, boardTasks.items]);

  const labelsInView = React.useMemo(
    () => [...new Set((current?.items ?? []).flatMap((t) => t.labels))].sort(),
    [current?.items],
  );
  const peopleInView = React.useMemo(
    () => [...new Set((current?.items ?? []).flatMap((t) => t.assigneeIds))],
    [current?.items],
  );

  const viewKey = section === 'board' ? `board:${boardId}` : section;
  const view: View = saved.views[viewKey] ?? (section === 'board' ? 'board' : 'list');
  const setView = (v: View) => save({ views: { ...saved.views, [viewKey]: v } });

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const today = dayStart(new Date()).getTime();
    return (current?.items ?? []).filter((t) => {
      if (t.archivedAt) return false;
      if (!showDone && !isActiveTask(t) && view !== 'calendar') return false;
      if (status !== 'any' && t.status !== status) return false;
      if (priority !== 'any' && t.priority !== priority) return false;
      if (label && !t.labels.includes(label)) return false;
      if (person && !t.assigneeIds.includes(person)) return false;
      if (due !== 'any') {
        const d = t.dueAt ? new Date(t.dueAt).getTime() : null;
        if (due === 'none' ? d !== null : d === null) return false;
        if (d !== null) {
          if (due === 'overdue' && !(d < today && isActiveTask(t))) return false;
          if (due === 'today' && !(d >= today && d < today + 86_400_000)) return false;
          if (due === 'week' && !(d >= today && d < today + 7 * 86_400_000)) return false;
        }
      }
      if (q && !`${t.title} ${t.description} ${t.labels.join(' ')}`.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [current?.items, search, showDone, status, priority, label, person, due, view]);

  const filtersOn = priority !== 'any' || !!label || !!person || due !== 'any' || status !== 'any';
  const clearFilters = () => {
    setPriority('any');
    setLabel('');
    setPerson('');
    setDue('any');
    setStatus('any');
  };

  const candidates = (t: Task) => {
    const b = boards.find((x) => x.boardId === t.boardId);
    if (b) return b.members.map((m) => m.userId);
    const conv = t.conversationId
      ? (conversations.find((c) => c.conversationId === t.conversationId) ?? null)
      : null;
    return candidatesFor(conv, directory);
  };
  const conversationName = (id: string | null) => {
    if (!id) return null;
    const c = conversations.find((x) => x.conversationId === id);
    return c ? conversationTitle(c, me, directory) : null;
  };

  const bulk = async (patch: Parameters<typeof api.bulkTasks>[0]['patch'], word: string) => {
    const ids = [...selected];
    try {
      const r = await api.bulkTasks({ taskIds: ids, patch });
      r.updated.forEach(upsert);
      if (patch.archived)
        for (const l of all) l.setItems((p) => p?.filter((x) => !ids.includes(x.taskId)) ?? p);
      setSelected(new Set());
      toast({
        title: `${r.updated.length} task${r.updated.length === 1 ? '' : 's'} ${word}`,
        description: r.failed.length
          ? `${r.failed.length} couldn’t be changed (no permission).`
          : undefined,
        tone: r.failed.length ? 'info' : 'success',
      });
    } catch (e) {
      toast({
        title: 'Couldn’t update the tasks',
        description: (e as Error).message,
        tone: 'danger',
      });
    }
  };

  const approvalLists: Record<ApprovalTab, Approval[] | null> = {
    waiting: toDecide.items,
    requested: requested.items,
    watching: watchingA.items,
    decided: decided.items,
  };
  const waitingCount = (toDecide.items ?? []).filter((a) => a.waitingOn.includes(me)).length;
  const mineOpen = (mine.items ?? []).filter((t) => isActiveTask(t) && !t.archivedAt).length;
  const createdOpen = (created.items ?? []).filter(
    (t) => isActiveTask(t) && !t.archivedAt && t.assigneeIds.some((u) => u !== me),
  ).length;
  const onApprovalChanged = (a: Approval) => {
    for (const l of [toDecide, requested, watchingA, decided])
      l.setItems((p) => p?.map((x) => (x.approvalId === a.approvalId ? a : x)) ?? p);
  };

  const nav: {
    id: Section;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
    alert?: boolean;
  }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'mine', label: 'My tasks', icon: ListTodo, count: mineOpen },
    { id: 'created', label: 'Assigned by me', icon: Send, count: createdOpen },
    { id: 'watching', label: 'Watching', icon: Eye },
    {
      id: 'approvals',
      label: 'Approvals',
      icon: Stamp,
      count: waitingCount,
      alert: waitingCount > 0,
    },
    { id: 'boards', label: 'Boards', icon: LayoutGrid, count: boards.length || undefined },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
  ];
  const sectionNav = mode === 'approvals' ? [] : nav.filter((n) => n.id !== 'approvals');
  const isTaskSection =
    section === 'mine' || section === 'created' || section === 'watching' || section === 'board';
  const head = section === 'board' ? null : SECTION_TITLE[section];
  const canAddHere = section !== 'board' || board?.myRole === 'admin' || board?.myRole === 'editor';

  const viewProps: ViewProps = {
    tasks: filtered,
    me,
    directory,
    board,
    boards,
    onOpen: (t) => setOpenTask({ id: t.taskId, initial: t }),
    onPatch: (t, p) => void onPatch(t, p),
    onQuickAdd: (title, place) => void onQuickAdd(title, place),
    canAdd: canAddHere,
    onCompose: (prefill) => setCompose({ ...prefill, boardId: board?.boardId ?? null }),
  };

  return (
    <div
      className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-bg"
      data-testid="work-hub"
    >
      {/* Header */}
      <header className="relative z-20 flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-surface/80 px-4 py-3 backdrop-blur sm:px-6">
        <SectionIcon
          section={mode === 'approvals' ? 'approvals' : 'tasks'}
          icon={mode === 'approvals' ? Stamp : CheckSquare}
          size={34}
          interactive
        />
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate font-display text-h3 text-text">
            {mode === 'approvals' ? 'Approvals' : 'Tasks'}
          </h1>
          <FeatureHelp id="tasks" />
        </div>
        <div className="relative order-last w-full sm:order-none sm:ml-auto sm:w-64 lg:w-80">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <Input
            aria-label="Search tasks and approvals"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks and approvals"
            data-shortcut="app.findHere"
            className="h-9 pl-8"
          />
          {search ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-text-subtle hover:text-text"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:ml-0">
          {mode === 'tasks' ? (
            <Button
              size="sm"
              onClick={() => setCompose({ boardId: board?.boardId ?? null })}
              data-testid="hub-new-task"
              aria-label="New task"
              data-shortcut="app.newHere"
            >
              <Plus /> <span className="hidden sm:inline">New task</span>
            </Button>
          ) : null}
          <Button
            size="sm"
            variant={mode === 'approvals' ? 'primary' : 'secondary'}
            onClick={() => setNewApproval(true)}
            aria-label="Request approval"
          >
            <Stamp /> <span className="hidden lg:inline">Request approval</span>
          </Button>
          {mode === 'tasks' ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setNewBoard(true)}
              aria-label="New board"
              className="hidden md:inline-flex"
            >
              <Columns3 /> <span className="hidden xl:inline">New board</span>
            </Button>
          ) : null}
        </div>
      </header>

      {/* Phone/tablet section chips */}
      <nav
        hidden={mode === 'approvals'}
        aria-label="Work sections"
        className="scroll-fade-x flex shrink-0 gap-1.5 overflow-x-auto border-b border-border px-4 py-2 lg:hidden"
      >
        {sectionNav.map((n) => {
          const on = section === n.id || (n.id === 'boards' && section === 'board');
          return (
            <button
              key={n.id}
              type="button"
              onClick={() => go(n.id)}
              aria-current={on ? 'page' : undefined}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-meta font-semibold transition-colors',
                on
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-surface text-text-muted',
              )}
            >
              <n.icon className="size-3.5" />
              {n.label}
              {n.count ? (
                <span
                  className={cn(
                    'rounded-full px-1.5 text-[10px] tabular-nums',
                    on ? 'bg-white/25' : n.alert ? 'bg-danger text-white' : 'bg-surface-raised',
                  )}
                >
                  {n.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1">
        {/* Desktop rail */}
        <ZonePanel
          as="aside"
          zone="list"
          hidden={mode === 'approvals'}
          className="hidden w-60 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border bg-surface/50 p-3 lg:flex"
          aria-label="Work sections"
        >
          {sectionNav.map((n) => {
            const on = section === n.id || (n.id === 'boards' && section === 'board' && !board);
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => go(n.id)}
                aria-current={on ? 'page' : undefined}
                className={cn(
                  'flex min-w-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-label font-medium transition-colors',
                  on
                    ? 'bg-accent-soft text-text [&>svg]:text-accent'
                    : 'text-text-muted hover:bg-surface-raised hover:text-text',
                )}
              >
                <n.icon className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{n.label}</span>
                {n.count ? (
                  <span
                    className={cn(
                      'min-w-[1.25rem] rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums',
                      n.alert
                        ? 'animate-pulse bg-danger text-white'
                        : 'bg-surface-raised text-text-muted',
                    )}
                  >
                    {n.count}
                  </span>
                ) : null}
              </button>
            );
          })}
          {boards.length ? (
            <>
              <p className="mt-4 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
                Boards
              </p>
              {boards.map((b) => {
                const on = section === 'board' && boardId === b.boardId;
                return (
                  <button
                    key={b.boardId}
                    type="button"
                    onClick={() => go('board', b)}
                    aria-current={on ? 'page' : undefined}
                    className={cn(
                      'flex min-w-0 items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-label transition-colors',
                      on
                        ? 'bg-accent-soft font-semibold text-text'
                        : 'text-text-muted hover:bg-surface-raised hover:text-text',
                    )}
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: BOARD_HEX[b.color] }}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {b.emoji ? `${b.emoji} ` : ''}
                      {b.name}
                    </span>
                    {b.overdueTasks ? (
                      <span className="text-[11px] font-semibold text-danger tabular-nums">
                        {b.overdueTasks}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </>
          ) : null}
          <button
            type="button"
            onClick={() => setNewBoard(true)}
            className="mt-1 flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-label text-text-subtle hover:bg-surface-raised hover:text-accent"
          >
            <Plus className="size-4" /> New board
          </button>
        </ZonePanel>

        {/* Main */}
        <main className="min-w-0 flex-1 overflow-y-auto" data-testid="work-main">
          <div className="flex flex-wrap items-center gap-3 px-4 pb-1 pt-4 sm:px-6">
            {board ? (
              <>
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl text-lg shadow-sm"
                  style={{
                    background: `${BOARD_HEX[board.color]}26`,
                    color: BOARD_HEX[board.color],
                  }}
                >
                  {board.emoji ?? <Columns3 className="size-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-display text-h2 text-text">{board.name}</h2>
                  <p className="truncate text-meta text-text-muted">
                    {board.description ||
                      `${board.openTasks} open · ${board.doneTasks} done${board.overdueTasks ? ` · ${board.overdueTasks} overdue` : ''}`}
                  </p>
                </div>
                <Avatars ids={board.members.map((m) => m.userId)} directory={directory} max={5} />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setBoardSettings(true)}
                  aria-label="Board settings"
                >
                  <Settings2 />{' '}
                  <span className="hidden sm:inline">
                    {board.myRole === 'admin' ? 'Settings' : 'Details'}
                  </span>
                </Button>
              </>
            ) : head ? (
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-display text-h2 text-text">{head.title}</h2>
                <p className="truncate text-meta text-text-muted">{head.sub}</p>
              </div>
            ) : null}
            {isTaskSection ? (
              <Segmented<View>
                label="View"
                value={view}
                onChange={(v) => {
                  setView(v);
                  setSelected(new Set());
                }}
                options={[
                  { id: 'list', label: 'List', icon: List },
                  { id: 'board', label: 'Board', icon: Columns3 },
                  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
                  { id: 'timeline', label: 'Timeline', icon: GanttChart },
                ]}
              />
            ) : null}
            {section === 'approvals' ? (
              <div className="scroll-fade-x max-w-full overflow-x-auto">
                <Segmented<ApprovalTab>
                  label="Approvals"
                  value={approvalTab}
                  onChange={(t) => save({ approvalTab: t })}
                  options={[
                    {
                      id: 'waiting',
                      label: waitingCount ? `Waiting on me (${waitingCount})` : 'Waiting on me',
                    },
                    { id: 'requested', label: 'My requests' },
                    { id: 'watching', label: 'Watching' },
                    { id: 'decided', label: 'Decided' },
                  ]}
                />
              </div>
            ) : null}
          </div>

          {isTaskSection ? (
            <div
              className="flex flex-wrap items-center gap-2 px-4 pb-1 pt-2 sm:px-6"
              data-testid="work-filters"
            >
              <FilterSelect
                label="Status"
                value={status}
                onChange={(v) => setStatus(v as TaskStatus | 'any')}
              >
                <option value="any">Any status</option>
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_META[s].label}
                  </option>
                ))}
              </FilterSelect>
              <FilterSelect
                label="Priority"
                value={priority}
                onChange={(v) => setPriority(v as TaskPriority | 'any')}
              >
                <option value="any">Any priority</option>
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_META[p].label}
                  </option>
                ))}
              </FilterSelect>
              <FilterSelect label="Due" value={due} onChange={(v) => setDue(v as DueFilter)}>
                <option value="any">Any due date</option>
                <option value="overdue">Overdue</option>
                <option value="today">Due today</option>
                <option value="week">Next 7 days</option>
                <option value="none">No due date</option>
              </FilterSelect>
              {peopleInView.length ? (
                <FilterSelect label="Assignee" value={person} onChange={setPerson}>
                  <option value="">Anyone</option>
                  {peopleInView.map((u) => (
                    <option key={u} value={u}>
                      {u === me ? 'Me' : nameOf(u, directory)}
                    </option>
                  ))}
                </FilterSelect>
              ) : null}
              {labelsInView.length ? (
                <FilterSelect label="Label" value={label} onChange={setLabel}>
                  <option value="">Any label</option>
                  {labelsInView.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </FilterSelect>
              ) : null}
              {view === 'list' ? (
                <FilterSelect
                  label="Group by"
                  value={groupBy}
                  onChange={(v) => save({ groupBy: v as GroupBy })}
                >
                  <option value="status">Group: status</option>
                  <option value="due">Group: due date</option>
                  <option value="priority">Group: priority</option>
                  <option value="assignee">Group: assignee</option>
                  <option value="board">Group: board</option>
                  <option value="none">No grouping</option>
                </FilterSelect>
              ) : null}
              {view !== 'calendar' ? (
                <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-meta font-medium text-text-muted">
                  <input
                    type="checkbox"
                    className="accent-[var(--color-accent)]"
                    checked={showDone}
                    onChange={(e) => setShowDone(e.target.checked)}
                  />
                  Show finished
                </label>
              ) : null}
              {filtersOn ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-meta font-semibold text-accent hover:underline"
                >
                  <X className="size-3.5" /> Clear filters
                </button>
              ) : null}
              <span className="ml-auto text-meta tabular-nums text-text-subtle">
                {current?.items ? `${filtered.length} task${filtered.length === 1 ? '' : 's'}` : ''}
              </span>
            </div>
          ) : null}

          {section === 'overview' ? (
            <Overview
              me={me}
              directory={directory}
              mine={mine.items}
              created={created.items}
              waiting={toDecide.items}
              requested={requested.items}
              boards={boardsList.items}
              onOpenTask={(t) => setOpenTask({ id: t.taskId, initial: t })}
              onOpenApproval={(a) => setOpenApproval({ id: a.approvalId, initial: a })}
              onToggle={(t) => void onPatch(t, { status: t.status === 'done' ? 'open' : 'done' })}
              onGo={(s) => go(s)}
              onNewTask={() => setCompose({})}
              onNewApproval={() => setNewApproval(true)}
              onOpenBoard={(b) => go('board', b)}
            />
          ) : section === 'approvals' ? (
            <ApprovalsView
              tab={approvalTab}
              lists={approvalLists}
              me={me}
              directory={directory}
              onOpen={(a) => setOpenApproval({ id: a.approvalId, initial: a })}
              onChanged={onApprovalChanged}
              search={search}
              onNew={() => setNewApproval(true)}
            />
          ) : section === 'boards' ? (
            <BoardsGallery
              boards={boardsList.items}
              directory={directory}
              onOpen={(b) => go('board', b)}
              onNew={() => setNewBoard(true)}
            />
          ) : section === 'reports' ? (
            <ReportsView me={me} directory={directory} boards={boards} />
          ) : current?.items === null ? (
            <p className="py-16 text-center text-label text-text-subtle">Loading…</p>
          ) : view === 'board' ? (
            <div className="pt-2">
              <BoardView {...viewProps} showDone={showDone} />
            </div>
          ) : view === 'calendar' ? (
            <CalendarView {...viewProps} />
          ) : view === 'timeline' ? (
            <TimelineView {...viewProps} />
          ) : filtered.length === 0 && !filtersOn && !search ? (
            <EmptyTasks
              section={section}
              onNew={() => setCompose({ boardId: board?.boardId ?? null })}
              canAdd={canAddHere}
            />
          ) : (
            <ListView {...viewProps} groupBy={groupBy} selected={selected} onSelect={setSelected} />
          )}
        </main>
      </div>

      {/* Bulk actions */}
      {selected.size && isTaskSection && view === 'list' ? (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4"
          data-testid="bulk-bar"
        >
          <div
            className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface-raised px-3 py-2 shadow-xl"
            style={{ animation: 'sc-slide-in-right 180ms ease-out' }}
          >
            <span className="px-1 text-label font-semibold tabular-nums text-text">
              {selected.size} selected
            </span>
            <Button size="sm" onClick={() => void bulk({ status: 'done' }, 'marked done')}>
              <CheckCheck /> Done
            </Button>
            <BulkSelect
              label="Set status"
              onPick={(v) => void bulk({ status: v as TaskStatus }, 'moved')}
            >
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </BulkSelect>
            <BulkSelect
              label="Set priority"
              onPick={(v) => void bulk({ priority: v as TaskPriority }, 'updated')}
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </BulkSelect>
            <input
              type="date"
              aria-label="Set due date"
              className="h-8 rounded-lg border border-border bg-surface px-2 text-meta text-text"
              onChange={(e) =>
                e.target.value &&
                void bulk(
                  { dueAt: new Date(`${e.target.value}T17:00:00`).toISOString() },
                  'rescheduled',
                )
              }
            />
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void bulk({ addAssigneeId: me }, 'assigned to you')}
            >
              Assign to me
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void bulk({ archived: true }, 'archived')}
            >
              <Archive /> Archive
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Clear selection"
              onClick={() => setSelected(new Set())}
            >
              <X />
            </Button>
          </div>
        </div>
      ) : null}

      {openTask ? (
        <TaskDrawer
          key={openTask.id}
          taskId={openTask.id}
          initial={openTask.initial}
          me={me}
          directory={directory}
          boards={boards}
          allTasks={allKnownTasks}
          candidates={candidates}
          onClose={() => setOpenTask(null)}
          onChanged={(t) => {
            upsert(t);
            if (t.archivedAt)
              for (const l of all) l.setItems((p) => p?.filter((x) => x.taskId !== t.taskId) ?? p);
            if (!allKnownTasks.some((x) => x.taskId === t.taskId)) addLocal(t);
          }}
          onOpenConversation={(id) => {
            setOpenTask(null);
            onOpenConversation(id);
          }}
          conversationName={conversationName}
        />
      ) : null}
      {openApproval ? (
        <ApprovalDrawer
          key={openApproval.id}
          approvalId={openApproval.id}
          initial={openApproval.initial}
          me={me}
          directory={directory}
          candidates={[...directory.keys()]}
          onClose={() => setOpenApproval(null)}
          onChanged={onApprovalChanged}
        />
      ) : null}
      <TaskComposer
        open={compose !== null}
        onOpenChange={(o) => !o && setCompose(null)}
        me={me}
        directory={directory}
        boards={boards}
        prefill={compose}
        onCreated={addLocal}
      />
      <NewApprovalDialog
        open={newApproval}
        onOpenChange={setNewApproval}
        me={me}
        directory={directory}
        onCreated={(a) => {
          requested.setItems((p) =>
            p ? [a, ...p.filter((x) => x.approvalId !== a.approvalId)] : p,
          );
          save({ section: 'approvals', approvalTab: 'requested' });
        }}
      />
      <NewBoardDialog
        open={newBoard}
        onOpenChange={setNewBoard}
        me={me}
        directory={directory}
        onCreated={(b) => {
          boardsList.setItems((p) => (p ? [b, ...p.filter((x) => x.boardId !== b.boardId)] : [b]));
          go('board', b);
        }}
      />
      {board ? (
        <BoardSettingsDialog
          board={board}
          open={boardSettings}
          onOpenChange={setBoardSettings}
          me={me}
          directory={directory}
          onChanged={(b) =>
            boardsList.setItems((p) => p?.map((x) => (x.boardId === b.boardId ? b : x)) ?? p)
          }
          onGone={() => {
            setBoardSettings(false);
            boardsList.setItems((p) => p?.filter((x) => x.boardId !== board.boardId) ?? p);
            go('boards');
          }}
        />
      ) : null}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  const on = value !== 'any' && value !== '' && label !== 'Group by';
  return (
    <span className="relative inline-flex">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          selectClass,
          'h-8 w-auto max-w-[180px] appearance-none pr-7 text-meta font-medium',
          on && 'border-accent bg-accent-soft text-text',
        )}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-text-subtle" />
    </span>
  );
}

function BulkSelect({
  label,
  onPick,
  children,
}: {
  label: string;
  onPick: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <select
      aria-label={label}
      value=""
      onChange={(e) => e.target.value && onPick(e.target.value)}
      className="h-8 rounded-lg border border-border bg-surface px-2 text-meta font-medium text-text"
    >
      <option value="">{label}</option>
      {children}
    </select>
  );
}

function EmptyTasks({
  section,
  onNew,
  canAdd,
}: {
  section: Section;
  onNew: () => void;
  canAdd: boolean;
}) {
  const copy =
    section === 'mine'
      ? {
          t: 'No tasks on your plate',
          d: 'Make a personal task, or anything someone assigns to you lands here with a notification.',
        }
      : section === 'created'
        ? {
            t: 'You haven’t assigned anything yet',
            d: 'Give a task to a colleague and follow its progress, comments and files here.',
          }
        : section === 'watching'
          ? {
              t: 'Not watching anything',
              d: 'Press Watch on any task to get its updates without being assigned.',
            }
          : { t: 'This board is empty', d: 'Add the first card to get the team going.' };
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center">
      <span className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-accent-soft text-accent shadow-sm">
        <ListTodo className="size-8" />
      </span>
      <p className="font-display text-h3 text-text">{copy.t}</p>
      <p className="mt-1 text-label text-text-muted">{copy.d}</p>
      {canAdd && section !== 'watching' ? (
        <Button className="mt-5" onClick={onNew}>
          <Plus /> New task
        </Button>
      ) : null}
    </div>
  );
}
