'use client';
import * as React from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  ListChecks,
  MessageSquare,
  Paperclip,
  Plus,
  Repeat,
  Timer,
} from 'lucide-react';
import {
  ACTIVE_TASK_STATUSES,
  type Board,
  type Task,
  type TaskStatus,
  type UpdateTaskRequest,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { isActiveTask } from '@/lib/work';
import { nameOf } from '../workspace/helpers';
import {
  Avatars,
  DueChip,
  LabelChip,
  PRIORITY_META,
  PriorityIcon,
  ProgressBar,
  ProgressRing,
  STATUS_META,
  StatusPill,
  dayStart,
  minutesLabel,
  progressOf,
} from './hub-ui';

export interface ViewProps {
  tasks: Task[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  board: Board | null;
  boards: Board[];
  onOpen: (t: Task) => void;
  onPatch: (t: Task, patch: UpdateTaskRequest) => void;
  onQuickAdd: (
    title: string,
    place: { status?: TaskStatus; stackId?: string; dueAt?: string },
  ) => void;
  canAdd: boolean;
  /** Opens the full new-task form with these fields filled in. */
  onCompose: (prefill: { dueAt?: string; status?: TaskStatus; stackId?: string }) => void;
}

const boardOf = (t: Task, boards: Board[]) => boards.find((b) => b.boardId === t.boardId) ?? null;

/** Round tick: done / not done. */
export function DoneTick({ task, onToggle }: { task: Task; onToggle: () => void }) {
  const done = task.status === 'done';
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Reopen ${task.title}` : `Mark ${task.title} done`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      disabled={task.status === 'cancelled'}
      className={cn(
        'sc-tick flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-all disabled:opacity-40',
        done
          ? 'border-success bg-success text-white'
          : 'border-border-strong hover:border-success hover:bg-success/10',
      )}
      data-done={done ? '' : undefined}
    >
      {done ? <Check className="size-3" strokeWidth={3} /> : null}
    </button>
  );
}

function MetaIcons({ t }: { t: Task }) {
  const done = t.checklist.filter((i) => i.done).length;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-text-subtle">
      {t.checklist.length ? (
        <span
          className={cn(
            'inline-flex items-center gap-1',
            done === t.checklist.length && 'text-success',
          )}
        >
          <ListChecks className="size-3.5" />
          {done}/{t.checklist.length}
        </span>
      ) : null}
      {t.commentCount ? (
        <span className="inline-flex items-center gap-1">
          <MessageSquare className="size-3.5" />
          {t.commentCount}
        </span>
      ) : null}
      {t.attachments.length ? (
        <span className="inline-flex items-center gap-1">
          <Paperclip className="size-3.5" />
          {t.attachments.length}
        </span>
      ) : null}
      {t.timeSpentMinutes ? (
        <span className="inline-flex items-center gap-1">
          <Timer className="size-3.5" />
          {minutesLabel(t.timeSpentMinutes)}
        </span>
      ) : null}
      {t.recurrence ? <Repeat className="size-3.5" aria-label="Repeats" /> : null}
    </span>
  );
}

/** A Kanban card. */
export function TaskCard({
  t,
  directory,
  board,
  onOpen,
  onToggle,
  dragging,
  onDragStart,
  onDragEnd,
}: {
  t: Task;
  directory: Map<string, DirectoryEntry>;
  board: Board | null;
  onOpen: () => void;
  onToggle: () => void;
  dragging?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragEnd?: () => void;
}) {
  const p = progressOf(t);
  const pr = PRIORITY_META[t.priority];
  return (
    <article
      draggable={!!onDragStart}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      tabIndex={0}
      aria-label={t.title}
      data-testid="task-card"
      className={cn(
        'group relative cursor-pointer overflow-hidden rounded-xl border border-border bg-surface p-3 shadow-sm transition-all hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
        dragging && 'rotate-1 opacity-50',
        !isActiveTask(t) && 'opacity-75',
      )}
    >
      {t.priority === 'urgent' || t.priority === 'high' ? (
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 w-1"
          style={{ background: pr.color }}
        />
      ) : null}
      {t.labels.length ? (
        <div className="mb-2 flex flex-wrap gap-1">
          {t.labels.slice(0, 3).map((l) => (
            <LabelChip key={l} name={l} labels={board?.labels} />
          ))}
          {t.labels.length > 3 ? (
            <span className="text-[11px] text-text-subtle">+{t.labels.length - 3}</span>
          ) : null}
        </div>
      ) : null}
      <div className="flex items-start gap-2">
        <span className="mt-0.5">
          <DoneTick task={t} onToggle={onToggle} />
        </span>
        <h3
          className={cn(
            'min-w-0 flex-1 break-words text-label font-semibold leading-snug text-text',
            t.status === 'done' && 'text-text-muted line-through decoration-text-subtle',
          )}
        >
          {t.title}
        </h3>
        {onDragStart ? (
          <GripVertical className="size-4 shrink-0 text-text-subtle opacity-0 transition-opacity group-hover:opacity-100" />
        ) : null}
      </div>
      {t.checklist.length || t.progress !== null ? (
        <ProgressBar value={p} className="mt-2.5" />
      ) : null}
      <div className="mt-2.5 flex items-center gap-2">
        <PriorityIcon priority={t.priority} />
        <DueChip iso={t.dueAt} done={!isActiveTask(t)} compact />
        <span className="min-w-0 flex-1">
          <MetaIcons t={t} />
        </span>
        <Avatars ids={t.assigneeIds} directory={directory} max={3} />
      </div>
    </article>
  );
}

// ─────────────────────────────── Board (Kanban) ───────────────────────────────

interface Column {
  id: string;
  name: string;
  color: string;
  status: TaskStatus | null;
  stackId: string | null;
}

export function BoardView(p: ViewProps & { showDone: boolean }) {
  const { board } = p;
  const columns: Column[] = board
    ? board.stacks.map((s) => ({
        id: s.stackId,
        name: s.name,
        status: s.status,
        stackId: s.stackId,
        color: s.status ? STATUS_META[s.status].color : '#94A3B8',
      }))
    : (['open', 'in_progress', 'review', 'blocked', 'done'] as TaskStatus[]).map((s) => ({
        id: s,
        name: STATUS_META[s].label,
        status: s,
        stackId: null,
        color: STATUS_META[s].color,
      }));
  const [drag, setDrag] = React.useState<string | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const colTasks = (c: Column) =>
    p.tasks
      .filter((t) =>
        board
          ? (t.stackId ?? board.stacks[0]?.stackId) === c.stackId
          : t.status === c.status || (c.status === 'done' && t.status === 'cancelled'),
      )
      .sort((a, b) =>
        board
          ? a.position - b.position
          : Date.parse(a.dueAt ?? '9999') - Date.parse(b.dueAt ?? '9999'),
      );

  const drop = (c: Column, before: Task | null) => {
    const t = p.tasks.find((x) => x.taskId === drag);
    setDrag(null);
    setOver(null);
    if (!t) return;
    const list = colTasks(c).filter((x) => x.taskId !== t.taskId);
    const idx = before ? list.findIndex((x) => x.taskId === before.taskId) : list.length;
    const prev = list[idx - 1]?.position;
    const next = list[idx]?.position;
    const position =
      prev === undefined && next === undefined
        ? Date.now()
        : prev === undefined
          ? next! - 1000
          : next === undefined
            ? prev + 1000
            : (prev + next) / 2;
    if (board) p.onPatch(t, { stackId: c.stackId, position });
    else if (c.status && c.status !== t.status) p.onPatch(t, { status: c.status });
  };

  return (
    <div
      className="flex h-full min-h-0 gap-3 overflow-x-auto px-4 pb-4 pt-3 sm:px-6"
      data-testid="board-view"
    >
      {columns.map((c) => {
        const list = colTasks(c);
        const done = c.status === 'done';
        const shown = done && !p.showDone ? list.slice(0, 8) : list;
        return (
          <section
            key={c.id}
            aria-label={c.name}
            onDragOver={(e) => {
              if (!drag) return;
              e.preventDefault();
              setOver(c.id);
            }}
            onDragLeave={() => setOver((o) => (o === c.id ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              drop(c, null);
            }}
            className={cn(
              'flex h-full w-[290px] shrink-0 flex-col rounded-2xl border border-border bg-surface-raised/50 transition-colors',
              over === c.id && 'border-accent bg-accent-soft/40',
            )}
          >
            <header className="flex items-center gap-2 px-3 pb-2 pt-3">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
              <h2 className="min-w-0 flex-1 truncate text-label font-semibold text-text">
                {c.name}
              </h2>
              <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold tabular-nums text-text-muted ring-1 ring-border">
                {list.length}
              </span>
            </header>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-2">
              {shown.map((t) => (
                <div
                  key={t.taskId}
                  onDragOver={(e) => {
                    if (!drag) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setOver(c.id);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    drop(c, t);
                  }}
                >
                  <TaskCard
                    t={t}
                    directory={p.directory}
                    board={board ?? boardOf(t, p.boards)}
                    onOpen={() => p.onOpen(t)}
                    onToggle={() => p.onPatch(t, { status: t.status === 'done' ? 'open' : 'done' })}
                    dragging={drag === t.taskId}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', t.taskId);
                      setDrag(t.taskId);
                    }}
                    onDragEnd={() => {
                      setDrag(null);
                      setOver(null);
                    }}
                  />
                </div>
              ))}
              {shown.length < list.length ? (
                <p className="px-1 text-center text-[11px] text-text-subtle">
                  {list.length - shown.length} more finished. Turn on “Show finished”.
                </p>
              ) : null}
              {list.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-meta text-text-subtle">
                  Drop cards here
                </p>
              ) : null}
            </div>
            {p.canAdd ? (
              <QuickAdd
                placeholder="Add a card"
                onAdd={(title) =>
                  p.onQuickAdd(
                    title,
                    board ? { stackId: c.stackId! } : { status: c.status ?? 'open' },
                  )
                }
              />
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

export function QuickAdd({
  placeholder,
  onAdd,
}: {
  placeholder: string;
  onAdd: (title: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [v, setV] = React.useState('');
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="m-2 mt-0 flex items-center gap-1.5 rounded-lg px-2 py-2 text-label text-text-muted transition-colors hover:bg-surface hover:text-text"
      >
        <Plus className="size-4" /> {placeholder}
      </button>
    );
  return (
    <form
      className="m-2 mt-0"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onAdd(v.trim());
        setV('');
      }}
    >
      <input
        autoFocus
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => !v && setOpen(false)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        placeholder="Card title, then Enter"
        aria-label={placeholder}
        maxLength={200}
        className="h-9 w-full rounded-lg border border-accent bg-surface px-3 text-label text-text shadow-sm focus-visible:outline-none"
      />
    </form>
  );
}

// ─────────────────────────────── List ───────────────────────────────

export type GroupBy = 'status' | 'due' | 'priority' | 'assignee' | 'board' | 'none';

function dueBucket(t: Task): { key: string; label: string; order: number } {
  if (!t.dueAt) return { key: 'none', label: 'No date', order: 6 };
  const d = dayStart(new Date(t.dueAt)).getTime();
  const today = dayStart(new Date()).getTime();
  const diff = Math.round((d - today) / 86_400_000);
  if (diff < 0 && isActiveTask(t)) return { key: 'late', label: 'Overdue', order: 0 };
  if (diff <= 0) return { key: 'today', label: 'Today', order: 1 };
  if (diff === 1) return { key: 'tomorrow', label: 'Tomorrow', order: 2 };
  if (diff <= 7) return { key: 'week', label: 'Next 7 days', order: 3 };
  if (diff <= 31) return { key: 'month', label: 'Later this month', order: 4 };
  return { key: 'later', label: 'Later', order: 5 };
}

export function ListView(
  p: ViewProps & {
    groupBy: GroupBy;
    selected: Set<string>;
    onSelect: (ids: Set<string>) => void;
  },
) {
  const groups = React.useMemo(() => {
    const m = new Map<string, { label: string; order: number; color?: string; tasks: Task[] }>();
    const add = (key: string, label: string, order: number, t: Task, color?: string) => {
      const g = m.get(key) ?? { label, order, color, tasks: [] };
      g.tasks.push(t);
      m.set(key, g);
    };
    for (const t of p.tasks) {
      switch (p.groupBy) {
        case 'status': {
          const order = [...ACTIVE_TASK_STATUSES, 'done', 'cancelled'].indexOf(t.status);
          add(t.status, STATUS_META[t.status].label, order, t, STATUS_META[t.status].color);
          break;
        }
        case 'due': {
          const b = dueBucket(t);
          add(b.key, b.label, b.order, t, b.key === 'late' ? '#EF4444' : undefined);
          break;
        }
        case 'priority': {
          const order = ['urgent', 'high', 'normal', 'low'].indexOf(t.priority);
          add(
            t.priority,
            PRIORITY_META[t.priority].label,
            order,
            t,
            PRIORITY_META[t.priority].color,
          );
          break;
        }
        case 'assignee':
          if (!t.assigneeIds.length) add('_none', 'Unassigned', 1e9, t);
          for (const u of t.assigneeIds)
            add(u, u === p.me ? 'You' : nameOf(u, p.directory), u === p.me ? -1 : 0, t);
          break;
        case 'board': {
          const b = boardOf(t, p.boards);
          add(b?.boardId ?? '_none', b?.name ?? 'Not on a board', b ? 0 : 1, t);
          break;
        }
        default:
          add('all', 'All tasks', 0, t);
      }
    }
    return [...m.entries()].sort(
      (a, b) => a[1].order - b[1].order || a[1].label.localeCompare(b[1].label),
    );
  }, [p.tasks, p.groupBy, p.me, p.directory, p.boards]);
  const [collapsed, setCollapsed] = React.useState<Set<string>>(new Set());
  const toggleSel = (id: string) => {
    const n = new Set(p.selected);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    p.onSelect(n);
  };

  return (
    <div className="px-2 pb-6 pt-2 sm:px-4" data-testid="task-list">
      {groups.map(([key, g]) => {
        const closed = collapsed.has(key);
        return (
          <section key={key} className="mt-2" aria-label={g.label}>
            <button
              type="button"
              onClick={() => {
                const n = new Set(collapsed);
                if (closed) n.delete(key);
                else n.add(key);
                setCollapsed(n);
              }}
              className="sticky top-0 z-10 flex w-full items-center gap-2 rounded-lg bg-bg/80 px-2 py-2 text-left backdrop-blur"
              aria-expanded={!closed}
            >
              <ChevronDown
                className={cn(
                  'size-4 text-text-subtle transition-transform',
                  closed && '-rotate-90',
                )}
              />
              {g.color ? (
                <span className="size-2.5 rounded-full" style={{ background: g.color }} />
              ) : null}
              <span className="text-label font-semibold text-text">{g.label}</span>
              <span className="rounded-full bg-surface-raised px-2 text-[11px] font-semibold tabular-nums text-text-muted">
                {g.tasks.length}
              </span>
            </button>
            {!closed ? (
              <ul className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
                {g.tasks.map((t, i) => (
                  <TaskRow
                    key={`${key}-${t.taskId}`}
                    {...p}
                    t={t}
                    first={i === 0}
                    selected={p.selected.has(t.taskId)}
                    onSelect={() => toggleSel(t.taskId)}
                  />
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function TaskRow({
  t,
  first,
  selected,
  onSelect,
  directory,
  boards,
  onOpen,
  onPatch,
}: Omit<ViewProps, 'tasks'> & {
  t: Task;
  first: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const b = boardOf(t, boards);
  const p = progressOf(t);
  return (
    <li
      className={cn(
        'sc-row-in group flex min-w-0 cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors hover:bg-surface-raised/60 sm:px-4',
        !first && 'border-t border-border',
        selected && 'bg-accent-soft/50',
      )}
      onClick={() => onOpen(t)}
    >
      <input
        type="checkbox"
        checked={selected}
        onChange={onSelect}
        onClick={(e) => e.stopPropagation()}
        aria-label={`Select ${t.title}`}
        className={cn(
          'size-4 shrink-0 accent-[var(--sc-color-accent)] transition-opacity',
          selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100',
        )}
      />
      <DoneTick
        task={t}
        onToggle={() => onPatch(t, { status: t.status === 'done' ? 'open' : 'done' })}
      />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'min-w-0 truncate text-label font-medium text-text',
              !isActiveTask(t) && 'text-text-muted line-through decoration-text-subtle',
            )}
          >
            {t.title}
          </span>
          {t.labels.slice(0, 2).map((l) => (
            <LabelChip key={l} name={l} labels={b?.labels} className="hidden md:inline-flex" />
          ))}
        </div>
        <div className="mt-0.5 flex min-w-0 items-center gap-2">
          {b ? (
            <span className="inline-flex min-w-0 items-center gap-1 truncate text-[11px] text-text-subtle">
              {b.emoji ? <span>{b.emoji}</span> : null}
              <span className="truncate">{b.name}</span>
            </span>
          ) : null}
          <MetaIcons t={t} />
        </div>
      </div>
      <StatusPill status={t.status} className="hidden sm:inline-flex" />
      <span className="hidden w-[52px] justify-center md:flex">
        <PriorityIcon priority={t.priority} />
      </span>
      <span className="hidden w-[96px] justify-end sm:flex">
        <DueChip iso={t.dueAt} done={!isActiveTask(t)} compact />
      </span>
      <span className="hidden w-[28px] lg:flex">
        {t.checklist.length || t.progress !== null ? <ProgressRing value={p} /> : null}
      </span>
      <span className="flex w-[64px] justify-end">
        <Avatars ids={t.assigneeIds} directory={directory} max={2} />
      </span>
    </li>
  );
}

// ─────────────────────────────── Calendar ───────────────────────────────

export function CalendarView(p: ViewProps) {
  const [month, setMonth] = React.useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const first = new Date(month);
  const startOffset = (first.getDay() + 6) % 7; // Monday first
  const gridStart = new Date(first.getFullYear(), first.getMonth(), 1 - startOffset);
  const days = Array.from(
    { length: 42 },
    (_, i) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i),
  );
  const byDay = new Map<string, Task[]>();
  for (const t of p.tasks) {
    if (!t.dueAt) continue;
    const k = dayStart(new Date(t.dueAt)).toDateString();
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }
  const today = new Date().toDateString();
  const undated = p.tasks.filter((t) => !t.dueAt && isActiveTask(t));
  const [drag, setDrag] = React.useState<string | null>(null);
  return (
    <div className="flex min-h-0 flex-col gap-3 px-4 pb-6 pt-3 sm:px-6" data-testid="calendar-view">
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 font-display text-h3 text-text">
          {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </h2>
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          className="flex size-8 items-center justify-center rounded-md border border-border hover:bg-surface-raised"
        >
          <ChevronLeft className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            const d = new Date();
            setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
          }}
          className="h-8 rounded-md border border-border px-3 text-label hover:bg-surface-raised"
        >
          Today
        </button>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          className="flex size-8 items-center justify-center rounded-md border border-border hover:bg-surface-raised"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[720px] grid-cols-7 overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <div
              key={d}
              className="border-b border-border bg-surface-raised/60 px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-subtle"
            >
              {d}
            </div>
          ))}
          {days.map((d, i) => {
            const list = byDay.get(d.toDateString()) ?? [];
            const inMonth = d.getMonth() === month.getMonth();
            const isToday = d.toDateString() === today;
            return (
              <div
                key={i}
                onDragOver={(e) => drag && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const t = p.tasks.find((x) => x.taskId === drag);
                  setDrag(null);
                  if (!t) return;
                  const keep = t.dueAt ? new Date(t.dueAt) : null;
                  const nd = new Date(
                    d.getFullYear(),
                    d.getMonth(),
                    d.getDate(),
                    keep?.getHours() ?? 17,
                    keep?.getMinutes() ?? 0,
                  );
                  p.onPatch(t, { dueAt: nd.toISOString() });
                }}
                className={cn(
                  'group/day min-h-[108px] border-b border-r border-border p-1.5 [&:nth-child(7n)]:border-r-0',
                  !inMonth && 'bg-surface-raised/30',
                )}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span
                    className={cn(
                      'flex size-6 items-center justify-center rounded-full text-[11px] font-semibold',
                      isToday
                        ? 'bg-accent text-accent-fg'
                        : inMonth
                          ? 'text-text'
                          : 'text-text-subtle',
                    )}
                  >
                    {d.getDate()}
                  </span>
                  {p.canAdd ? (
                    <button
                      type="button"
                      aria-label={`Add a task on ${d.toDateString()}`}
                      onClick={() =>
                        p.onCompose({
                          dueAt: new Date(
                            d.getFullYear(),
                            d.getMonth(),
                            d.getDate(),
                            17,
                          ).toISOString(),
                        })
                      }
                      className="rounded p-0.5 text-text-subtle opacity-0 hover:bg-surface-raised hover:text-text group-hover/day:opacity-100"
                    >
                      <Plus className="size-3.5" />
                    </button>
                  ) : null}
                </div>
                <div className="space-y-1">
                  {list.slice(0, 3).map((t) => (
                    <button
                      key={t.taskId}
                      type="button"
                      draggable
                      onDragStart={() => setDrag(t.taskId)}
                      onClick={() => p.onOpen(t)}
                      className={cn(
                        'flex w-full min-w-0 items-center gap-1 rounded-md px-1.5 py-1 text-left text-[11px] font-medium leading-tight transition-transform hover:scale-[1.02]',
                        !isActiveTask(t) && 'line-through opacity-60',
                      )}
                      style={{
                        background: `${STATUS_META[t.status].color}1f`,
                        color: STATUS_META[t.status].color,
                      }}
                      title={t.title}
                    >
                      <span className="truncate">{t.title}</span>
                    </button>
                  ))}
                  {list.length > 3 ? (
                    <span className="block px-1 text-[11px] text-text-subtle">
                      +{list.length - 3} more
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {undated.length ? (
        <div className="rounded-xl border border-dashed border-border p-3">
          <p className="mb-2 text-meta font-semibold text-text-muted">
            No due date ({undated.length}): drag onto a day to schedule
          </p>
          <div className="flex flex-wrap gap-1.5">
            {undated.slice(0, 30).map((t) => (
              <button
                key={t.taskId}
                type="button"
                draggable
                onDragStart={() => setDrag(t.taskId)}
                onClick={() => p.onOpen(t)}
                className="max-w-[220px] truncate rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-text hover:border-border-strong"
              >
                {t.title}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ─────────────────────────────── Timeline (Gantt) ───────────────────────────────

export function TimelineView(p: ViewProps) {
  const DAY = 86_400_000;
  const DAY_W = 36;
  const [start, setStart] = React.useState(() => {
    const d = dayStart(new Date());
    return new Date(d.getTime() - 3 * DAY);
  });
  const span = 35;
  const days = Array.from({ length: span }, (_, i) => new Date(start.getTime() + i * DAY));
  const rows = p.tasks
    .filter((t) => t.dueAt || t.startAt)
    .sort((a, b) => Date.parse(a.startAt ?? a.dueAt!) - Date.parse(b.startAt ?? b.dueAt!));
  const today = dayStart(new Date()).getTime();
  return (
    <div className="flex min-h-0 flex-col gap-3 px-4 pb-6 pt-3 sm:px-6" data-testid="timeline-view">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-meta text-text-muted">
          Bars run from start to due date. Tasks without dates are left out.
        </p>
        <button
          type="button"
          aria-label="Earlier"
          onClick={() => setStart(new Date(start.getTime() - 14 * DAY))}
          className="flex size-8 items-center justify-center rounded-md border border-border hover:bg-surface-raised"
        >
          <ChevronLeft className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setStart(new Date(dayStart(new Date()).getTime() - 3 * DAY))}
          className="h-8 rounded-md border border-border px-3 text-label hover:bg-surface-raised"
        >
          Today
        </button>
        <button
          type="button"
          aria-label="Later"
          onClick={() => setStart(new Date(start.getTime() + 14 * DAY))}
          className="flex size-8 items-center justify-center rounded-md border border-border hover:bg-surface-raised"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow-sm">
        <div style={{ width: 240 + span * DAY_W }} className="relative">
          <div className="sticky top-0 z-10 flex border-b border-border bg-surface-raised/80 backdrop-blur">
            <div className="sticky left-0 z-20 w-[240px] shrink-0 border-r border-border bg-surface-raised px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
              Task
            </div>
            {days.map((d) => (
              <div
                key={d.getTime()}
                style={{ width: DAY_W }}
                className={cn(
                  'shrink-0 py-1 text-center text-[10px] leading-tight text-text-subtle',
                  (d.getDay() === 0 || d.getDay() === 6) && 'bg-surface-raised',
                  d.getTime() === today && 'font-bold text-accent',
                )}
              >
                <div>{d.toLocaleDateString(undefined, { weekday: 'narrow' })}</div>
                <div className="font-semibold">{d.getDate()}</div>
              </div>
            ))}
          </div>
          {rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-label text-text-subtle">
              Give tasks a start or due date to see them here.
            </p>
          ) : null}
          {rows.map((t) => {
            const s = dayStart(new Date(t.startAt ?? t.dueAt!)).getTime();
            const e = dayStart(new Date(t.dueAt ?? t.startAt!)).getTime();
            const from = Math.max(0, (s - start.getTime()) / DAY);
            const to = Math.min(span, (e - start.getTime()) / DAY + 1);
            const visible = to > 0 && from < span && to > from;
            const color = STATUS_META[t.status].color;
            return (
              <div
                key={t.taskId}
                className="flex h-10 items-center border-b border-border last:border-b-0"
              >
                <button
                  type="button"
                  onClick={() => p.onOpen(t)}
                  className="sticky left-0 z-[5] flex h-full w-[240px] shrink-0 items-center gap-2 border-r border-border bg-surface px-3 text-left hover:bg-surface-raised"
                >
                  <PriorityIcon priority={t.priority} />
                  <span className="min-w-0 flex-1 truncate text-label text-text">{t.title}</span>
                  <Avatars ids={t.assigneeIds} directory={p.directory} max={1} />
                </button>
                <div className="relative h-full flex-1">
                  {days.map((d, i) =>
                    d.getTime() === today ? (
                      <span
                        key={i}
                        className="absolute inset-y-0 w-px bg-accent/70"
                        style={{ left: i * DAY_W + DAY_W / 2 }}
                      />
                    ) : null,
                  )}
                  {visible ? (
                    <button
                      type="button"
                      onClick={() => p.onOpen(t)}
                      className="absolute top-2 flex h-6 items-center overflow-hidden rounded-md px-2 text-[11px] font-semibold text-white shadow-sm transition-transform hover:scale-y-110"
                      style={{
                        left: from * DAY_W + 2,
                        width: Math.max(DAY_W - 4, (to - from) * DAY_W - 4),
                        background: `linear-gradient(90deg, ${color}, ${color}cc)`,
                      }}
                      title={`${t.title} · ${progressOf(t)}%`}
                    >
                      <span
                        aria-hidden
                        className="absolute inset-y-0 left-0 bg-white/20"
                        style={{ width: `${progressOf(t)}%` }}
                      />
                      <span className="relative truncate">{t.title}</span>
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
