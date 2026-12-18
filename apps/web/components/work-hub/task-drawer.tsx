'use client';
import * as React from 'react';
import {
  Archive,
  ArchiveRestore,
  AtSign,
  Bell,
  CalendarRange,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Hourglass,
  Link2,
  ListChecks,
  MessageSquare,
  Paperclip,
  Plus,
  Repeat,
  Send,
  Tag,
  Timer,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  TASK_KINDS,
  TASK_PRIORITIES,
  TASK_RECURRENCE_FREQS,
  TASK_STATUSES,
  type Board,
  type ChecklistItem,
  type Task,
  type UpdateTaskRequest,
  type WorkActivity,
  type WorkComment,
} from '@sampledge/contracts';
import { Avatar, Button, cn, useToast, PersonLink } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { isActiveTask, useWorkApi, useWorkThread } from '@/lib/work';
import { avatarOf, nameOf, relativeShort } from '../workspace/helpers';
import { KIND_LABEL, PeoplePicker } from '../workspace/work-ui';
import {
  Avatars,
  BOARD_HEX,
  LabelChip,
  PRIORITY_META,
  ProgressBar,
  STATUS_META,
  minutesLabel,
  progressOf,
} from './hub-ui';

const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

export const REMINDERS: { v: number | null; label: string }[] = [
  { v: null, label: 'No reminder' },
  { v: 0, label: 'At due time' },
  { v: 15, label: '15 min before' },
  { v: 60, label: '1 hour before' },
  { v: 1440, label: '1 day before' },
  { v: 2880, label: '2 days before' },
  { v: 10080, label: '1 week before' },
];
export const FREQ_LABEL: Record<(typeof TASK_RECURRENCE_FREQS)[number], string> = {
  daily: 'Every day',
  weekdays: 'Every weekday',
  weekly: 'Every week',
  monthly: 'Every month',
  yearly: 'Every year',
};

/** A right-hand sheet (full screen on phones). */
export function Sheet({
  open,
  onClose,
  label,
  children,
  width = 640,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
  width?: number;
}) {
  React.useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[45] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-black/35 backdrop-blur-[2px] animate-[sc-fade-in_var(--sc-duration-base)_var(--sc-ease-standard)]"
      />
      <div
        className="relative flex h-full w-full flex-col border-l border-border bg-bg shadow-2xl animate-[sc-slide-in-right_260ms_cubic-bezier(.2,.8,.2,1)]"
        style={{ maxWidth: width }}
      >
        {children}
      </div>
    </div>
  );
}

const selectCls =
  'h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 text-label text-text hover:border-border focus-visible:border-accent focus-visible:outline-none disabled:opacity-60';

function Prop({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-9 grid-cols-[132px_minmax(0,1fr)] items-center gap-2">
      <span className="flex items-center gap-2 text-meta text-text-muted">
        <Icon className="size-4 shrink-0 text-text-subtle" />
        <span className="truncate">{label}</span>
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function PeopleField({
  ids,
  candidates,
  directory,
  onChange,
  label,
  disabled,
}: {
  ids: string[];
  candidates: string[];
  directory: Map<string, DirectoryEntry>;
  onChange: (ids: string[]) => void;
  label: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(ids);
  return (
    <div className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setDraft(ids);
          setOpen((o) => !o);
        }}
        className="flex min-h-8 w-full min-w-0 flex-wrap items-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-left hover:border-border disabled:opacity-60"
        aria-label={`Change ${label}`}
      >
        {ids.length ? (
          ids.map((id) => (
            <span
              key={id}
              className="inline-flex max-w-[180px] items-center gap-1.5 rounded-full bg-surface-raised py-0.5 pl-0.5 pr-2 text-meta text-text ring-1 ring-border"
            >
              <Avatar
                name={nameOf(id, directory)}
                src={avatarOf(id, directory)}
                size="xs"
                userId={id}
              />
              <span className="truncate">
                <PersonLink userId={id} name={nameOf(id, directory)} />
              </span>
            </span>
          ))
        ) : (
          <span className="text-label text-text-subtle">Nobody yet</span>
        )}
      </button>
      {open ? (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 rounded-xl border border-border bg-surface p-3 shadow-xl">
          <PeoplePicker
            candidates={candidates}
            picked={draft}
            onChange={setDraft}
            directory={directory}
            label={label}
          />
          <div className="mt-3 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                onChange(draft);
                setOpen(false);
              }}
            >
              Save
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function TaskDrawer({
  taskId,
  initial,
  me,
  directory,
  boards,
  allTasks,
  candidates,
  onClose,
  onChanged,
  onOpenConversation,
  conversationName,
}: {
  taskId: string;
  initial: Task | null;
  me: string;
  directory: Map<string, DirectoryEntry>;
  boards: Board[];
  allTasks: Task[];
  candidates: (t: Task) => string[];
  onClose: () => void;
  onChanged: (t: Task) => void;
  onOpenConversation: (id: string) => void;
  conversationName: (id: string | null) => string | null;
}) {
  const api = useWorkApi();
  const { toast } = useToast();
  const [task, setTask] = React.useState<Task | null>(initial);
  const [tab, setTab] = React.useState<'comments' | 'activity'>('comments');
  const thread = useWorkThread('task', taskId);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    api
      .task(taskId)
      .then((t) => live && setTask(t))
      .catch((e) =>
        toast({
          title: 'Couldn’t open the task',
          description: (e as Error).message,
          tone: 'danger',
        }),
      );
    return () => {
      live = false;
    };
  }, [api, taskId, toast]);
  // Live changes from others (keep our signed file links).
  React.useEffect(() => {
    if (!initial || !task) return;
    if (initial.updatedAt > task.updatedAt)
      setTask((cur) =>
        cur
          ? {
              ...initial,
              attachments: initial.attachments.map((a) => ({
                ...a,
                url: cur.attachments.find((x) => x.attachmentId === a.attachmentId)?.url ?? a.url,
              })),
            }
          : initial,
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial?.updatedAt]);

  const save = async (patch: UpdateTaskRequest) => {
    if (!task) return;
    const before = task;
    setTask({ ...task, ...(patch as Partial<Task>) });
    try {
      const t = await api.updateTask(task.taskId, patch);
      setTask(t);
      onChanged(t);
    } catch (e) {
      setTask(before);
      toast({ title: 'Couldn’t save', description: (e as Error).message, tone: 'danger' });
    }
  };

  if (!task)
    return (
      <Sheet open onClose={onClose} label="Task">
        <div className="flex flex-1 items-center justify-center text-label text-text-muted">
          Loading…
        </div>
      </Sheet>
    );

  const board = boards.find((b) => b.boardId === task.boardId) ?? null;
  const canEdit =
    task.createdBy === me ||
    task.assigneeIds.includes(me) ||
    board?.myRole === 'admin' ||
    board?.myRole === 'editor';
  const watching = task.watcherIds.includes(me);
  const progress = progressOf(task);
  const conv = conversationName(task.conversationId);
  const cands = candidates(task);

  const setChecklist = (list: ChecklistItem[]) => void save({ checklist: list });

  return (
    <Sheet open onClose={onClose} label={task.title}>
      <header
        className="relative shrink-0 overflow-hidden border-b border-border px-5 pb-3 pt-4"
        style={
          board
            ? {
                background: `linear-gradient(135deg, ${BOARD_HEX[board.color]}1c, transparent 60%)`,
              }
            : undefined
        }
      >
        <div className="flex items-center gap-2">
          <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-meta text-text-muted">
            {board ? (
              <>
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: BOARD_HEX[board.color] }}
                />
                <span className="truncate">
                  {board.emoji ? `${board.emoji} ` : ''}
                  {board.name}
                  {task.stackId
                    ? ` › ${board.stacks.find((s) => s.stackId === task.stackId)?.name ?? ''}`
                    : ''}
                </span>
              </>
            ) : (
              <span>{KIND_LABEL[task.kind]}</span>
            )}
          </span>
          <Button
            size="sm"
            variant={watching ? 'secondary' : 'ghost'}
            onClick={() =>
              void save({
                watcherIds: watching
                  ? task.watcherIds.filter((u) => u !== me)
                  : [...task.watcherIds, me],
              })
            }
            aria-pressed={watching}
          >
            {watching ? <EyeOff /> : <Eye />}{' '}
            <span className="hidden sm:inline">{watching ? 'Unwatch' : 'Watch'}</span>
          </Button>
          {canEdit ? (
            <>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Duplicate"
                title="Duplicate"
                onClick={async () => {
                  try {
                    const t = await api.duplicateTask(task.taskId);
                    onChanged(t);
                    toast({ title: 'Task duplicated', tone: 'success' });
                  } catch (e) {
                    toast({
                      title: 'Couldn’t duplicate',
                      description: (e as Error).message,
                      tone: 'danger',
                    });
                  }
                }}
              >
                <Copy />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={task.archivedAt ? 'Restore' : 'Archive'}
                title={task.archivedAt ? 'Restore' : 'Archive'}
                onClick={() => void save({ archived: !task.archivedAt })}
              >
                {task.archivedAt ? <ArchiveRestore /> : <Archive />}
              </Button>
            </>
          ) : null}
          <Button size="icon-sm" variant="ghost" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>
        <textarea
          key={task.taskId + task.title}
          defaultValue={task.title}
          disabled={!canEdit}
          rows={1}
          maxLength={200}
          aria-label="Title"
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== task.title) void save({ title: v });
          }}
          onKeyDown={(e) =>
            e.key === 'Enter' && (e.preventDefault(), (e.target as HTMLTextAreaElement).blur())
          }
          className="mt-2 w-full resize-none bg-transparent font-display text-h2 leading-tight text-text [field-sizing:content] focus:outline-none"
        />
        <div className="mt-2 flex items-center gap-3">
          <ProgressBar value={progress} className="flex-1" />
          <span className="text-meta font-semibold tabular-nums text-text-muted">{progress}%</span>
        </div>
        {task.archivedAt ? (
          <p className="mt-2 rounded-md bg-warning/15 px-2 py-1 text-meta text-warning">
            Archived. Restore it to see it in lists again.
          </p>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <section className="space-y-0.5 px-5 py-3" aria-label="Details">
          <Prop icon={Flag} label="Status">
            <select
              value={task.status}
              disabled={!canEdit}
              onChange={(e) => void save({ status: e.target.value as Task['status'] })}
              className={selectCls}
              style={{ color: STATUS_META[task.status].color, fontWeight: 600 }}
              aria-label="Status"
            >
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </select>
          </Prop>
          <Prop icon={Flag} label="Priority">
            <select
              value={task.priority}
              disabled={!canEdit}
              onChange={(e) => void save({ priority: e.target.value as Task['priority'] })}
              className={selectCls}
              style={{ color: PRIORITY_META[task.priority].color, fontWeight: 600 }}
              aria-label="Priority"
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </select>
          </Prop>
          <Prop icon={Users} label="Assigned to">
            <PeopleField
              ids={task.assigneeIds}
              candidates={cands}
              directory={directory}
              label="Assignees"
              disabled={!canEdit}
              onChange={(ids) => void save({ assigneeIds: ids })}
            />
          </Prop>
          <Prop icon={Eye} label="Watchers">
            <PeopleField
              ids={task.watcherIds}
              candidates={cands}
              directory={directory}
              label="Watchers"
              disabled={!canEdit}
              onChange={(ids) => void save({ watcherIds: ids })}
            />
          </Prop>
          <Prop icon={CalendarRange} label="Start">
            <input
              type="datetime-local"
              value={toLocalInput(task.startAt)}
              disabled={!canEdit}
              onChange={(e) => void save({ startAt: fromLocalInput(e.target.value) })}
              className={selectCls}
              aria-label="Start"
            />
          </Prop>
          <Prop icon={CalendarRange} label="Due">
            <input
              type="datetime-local"
              value={toLocalInput(task.dueAt)}
              disabled={!canEdit}
              onChange={(e) => void save({ dueAt: fromLocalInput(e.target.value) })}
              className={cn(
                selectCls,
                task.dueAt &&
                  isActiveTask(task) &&
                  Date.parse(task.dueAt) < Date.now() &&
                  'text-danger',
              )}
              aria-label="Due"
            />
          </Prop>
          <Prop icon={Bell} label="Reminder">
            <select
              value={task.reminderMinutes ?? ''}
              disabled={!canEdit || !task.dueAt}
              onChange={(e) =>
                void save({
                  reminderMinutes: e.target.value === '' ? null : Number(e.target.value),
                })
              }
              className={selectCls}
              aria-label="Reminder"
              title={task.dueAt ? undefined : 'Set a due date first'}
            >
              {REMINDERS.map((r) => (
                <option key={String(r.v)} value={r.v ?? ''}>
                  {r.label}
                </option>
              ))}
            </select>
          </Prop>
          <Prop icon={Repeat} label="Repeat">
            <select
              value={task.recurrence ? `${task.recurrence.freq}:${task.recurrence.interval}` : ''}
              disabled={!canEdit}
              onChange={(e) => {
                const [freq, n] = e.target.value.split(':');
                void save({
                  recurrence: freq
                    ? {
                        freq: freq as (typeof TASK_RECURRENCE_FREQS)[number],
                        interval: Number(n) || 1,
                      }
                    : null,
                });
              }}
              className={selectCls}
              aria-label="Repeat"
            >
              <option value="">Doesn’t repeat</option>
              {TASK_RECURRENCE_FREQS.map((f) => (
                <option key={f} value={`${f}:1`}>
                  {FREQ_LABEL[f]}
                </option>
              ))}
              <option value="weekly:2">Every 2 weeks</option>
              <option value="monthly:3">Every quarter</option>
            </select>
          </Prop>
          <Prop icon={Tag} label="Labels">
            <LabelsField
              labels={task.labels}
              board={board}
              disabled={!canEdit}
              onChange={(labels) => void save({ labels })}
            />
          </Prop>
          <Prop icon={FileText} label="Board">
            <select
              value={task.boardId ? `${task.boardId}|${task.stackId ?? ''}` : ''}
              disabled={!canEdit}
              onChange={(e) => {
                const [b, s] = e.target.value.split('|');
                void save(b ? { boardId: b, stackId: s || null } : { boardId: null });
              }}
              className={selectCls}
              aria-label="Board and list"
            >
              <option value="">Not on a board</option>
              {boards
                .filter(
                  (b) =>
                    b.myRole === 'admin' || b.myRole === 'editor' || b.boardId === task.boardId,
                )
                .map((b) => (
                  <optgroup key={b.boardId} label={`${b.emoji ?? ''} ${b.name}`.trim()}>
                    {b.stacks.map((s) => (
                      <option key={s.stackId} value={`${b.boardId}|${s.stackId}`}>
                        {b.name} › {s.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </select>
          </Prop>
          <Prop icon={Hourglass} label="Type">
            <select
              value={task.kind}
              disabled={!canEdit || task.origin === 'module'}
              onChange={(e) => void save({ kind: e.target.value as Task['kind'] })}
              className={selectCls}
              aria-label="Type"
            >
              {TASK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </Prop>
          <Prop icon={Timer} label="Time">
            <TimeField
              task={task}
              disabled={!canEdit}
              onLogged={(t) => (setTask(t), onChanged(t))}
              onEstimate={(m) => void save({ estimateMinutes: m })}
            />
          </Prop>
          {conv ? (
            <Prop icon={MessageSquare} label="Conversation">
              <button
                type="button"
                onClick={() => onOpenConversation(task.conversationId!)}
                className="truncate px-2 text-label text-accent hover:underline"
              >
                {conv}
              </button>
            </Prop>
          ) : null}
          <p className="pt-1 text-[11px] text-text-subtle">
            Created by{' '}
            {task.createdBy === me ? (
              'you'
            ) : (
              <PersonLink userId={task.createdBy} name={nameOf(task.createdBy, directory)} />
            )}{' '}
            · {new Date(task.createdAt).toLocaleString()}
            {task.completedAt ? ` · Done ${new Date(task.completedAt).toLocaleString()}` : ''}
          </p>
        </section>

        <section className="border-t border-border px-5 py-4" aria-label="Description">
          <h3 className="mb-2 text-overline uppercase text-text-subtle">Description</h3>
          <textarea
            key={task.taskId + task.description.length}
            defaultValue={task.description}
            disabled={!canEdit}
            placeholder={canEdit ? 'Add details, links, acceptance criteria…' : 'No description'}
            onBlur={(e) =>
              e.target.value.trim() !== task.description &&
              void save({ description: e.target.value.trim() })
            }
            maxLength={4000}
            className="min-h-[88px] w-full resize-y rounded-lg border border-border bg-surface px-3 py-2 text-label leading-relaxed text-text focus-visible:border-accent focus-visible:outline-none"
          />
          {task.sourceExcerpt ? (
            <blockquote className="mt-2 rounded-md border-l-2 border-accent bg-surface-raised px-3 py-2 text-meta text-text-muted">
              From chat: {task.sourceExcerpt}
            </blockquote>
          ) : null}
        </section>

        <ChecklistSection
          items={task.checklist}
          canEdit={canEdit}
          directory={directory}
          candidates={cands}
          onChange={setChecklist}
        />

        <DependsSection
          task={task}
          allTasks={allTasks}
          canEdit={canEdit}
          onChange={(ids) => void save({ dependsOn: ids })}
        />

        <section className="border-t border-border px-5 py-4" aria-label="Files">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-overline uppercase text-text-subtle">
              <Paperclip className="size-3.5" /> Files ({task.attachments.length})
            </h3>
            {canEdit ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={uploading}
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload /> Add file
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  className="hidden"
                  aria-label="Add a file"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    setUploading(true);
                    try {
                      const t = await api.attachFile<Task>('task', task.taskId, f);
                      setTask(t);
                      onChanged(t);
                    } catch (err) {
                      toast({
                        title: 'Upload failed',
                        description: (err as Error).message,
                        tone: 'danger',
                      });
                    } finally {
                      setUploading(false);
                    }
                  }}
                />
              </>
            ) : null}
          </div>
          {task.attachments.length ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {task.attachments.map((a) => (
                <li
                  key={a.attachmentId}
                  className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-surface p-2"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
                    <FileText className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    {a.url ? (
                      <a
                        href={a.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block truncate text-label text-text hover:text-accent"
                      >
                        {a.fileName}
                      </a>
                    ) : (
                      <span className="block truncate text-label text-text">{a.fileName}</span>
                    )}
                    <span className="block truncate text-[11px] text-text-subtle">
                      {Math.max(1, Math.round(a.sizeBytes / 1024))} KB ·{' '}
                      <PersonLink userId={a.uploaderId} name={nameOf(a.uploaderId, directory)} />
                    </span>
                  </span>
                  {canEdit ? (
                    <button
                      type="button"
                      aria-label={`Remove ${a.fileName}`}
                      onClick={async () => {
                        const t = await api.removeFile<Task>('task', task.taskId, a.attachmentId);
                        setTask(t);
                        onChanged(t);
                      }}
                      className="rounded p-1 text-text-subtle hover:bg-surface-raised hover:text-danger"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-meta text-text-subtle">
              Briefs, quotes, screenshots: anything the work needs.
            </p>
          )}
        </section>

        <section
          className="border-t border-border px-5 pb-6 pt-3"
          aria-label="Comments and activity"
        >
          <div className="mb-3 flex gap-1">
            {(['comments', 'activity'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={cn(
                  'rounded-full px-3 py-1 text-label font-medium transition-colors',
                  tab === k ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
                )}
              >
                {k === 'comments'
                  ? `Comments${thread.comments?.filter((c) => !c.deletedAt).length ? ` (${thread.comments.filter((c) => !c.deletedAt).length})` : ''}`
                  : 'Activity'}
              </button>
            ))}
          </div>
          {tab === 'comments' ? (
            <Comments
              kind="task"
              id={task.taskId}
              me={me}
              directory={directory}
              candidates={cands}
              thread={thread}
            />
          ) : (
            <ActivityList items={thread.activity} me={me} directory={directory} />
          )}
        </section>
      </div>
    </Sheet>
  );
}

function LabelsField({
  labels,
  board,
  disabled,
  onChange,
}: {
  labels: string[];
  board: Board | null;
  disabled?: boolean;
  onChange: (l: string[]) => void;
}) {
  const [v, setV] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const suggestions = (board?.labels ?? []).map((l) => l.name).filter((n) => !labels.includes(n));
  const add = (name: string) => {
    const n = name.trim().slice(0, 40);
    if (n && !labels.includes(n)) onChange([...labels, n]);
    setV('');
  };
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-1 px-2 py-1">
      {labels.map((l) => (
        <LabelChip
          key={l}
          name={l}
          labels={board?.labels}
          onRemove={disabled ? undefined : () => onChange(labels.filter((x) => x !== l))}
        />
      ))}
      {!disabled ? (
        <span className="relative">
          <input
            value={v}
            onChange={(e) => setV(e.target.value)}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add(v);
              }
            }}
            placeholder="+ Label"
            aria-label="Add a label"
            className="h-6 w-24 rounded-full bg-transparent px-2 text-meta text-text placeholder:text-text-subtle focus:w-36 focus:bg-surface-raised focus:outline-none"
          />
          {open && suggestions.length ? (
            <span className="absolute left-0 top-full z-20 mt-1 flex w-48 flex-col rounded-lg border border-border bg-surface p-1 shadow-lg">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onMouseDown={() => add(s)}
                  className="rounded px-1.5 py-1 text-left hover:bg-surface-raised"
                >
                  <LabelChip name={s} labels={board?.labels} />
                </button>
              ))}
            </span>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}

function TimeField({
  task,
  disabled,
  onLogged,
  onEstimate,
}: {
  task: Task;
  disabled?: boolean;
  onLogged: (t: Task) => void;
  onEstimate: (m: number | null) => void;
}) {
  const api = useWorkApi();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [mins, setMins] = React.useState('30');
  const [note, setNote] = React.useState('');
  const pct = task.estimateMinutes
    ? Math.round((task.timeSpentMinutes / task.estimateMinutes) * 100)
    : null;
  return (
    <div className="px-2">
      <div className="flex flex-wrap items-center gap-2 text-label">
        <span className="font-semibold tabular-nums text-text">
          {minutesLabel(task.timeSpentMinutes)}
        </span>
        <span className="text-text-subtle">of</span>
        <select
          value={task.estimateMinutes ?? ''}
          disabled={disabled}
          onChange={(e) => onEstimate(e.target.value === '' ? null : Number(e.target.value))}
          className="h-7 rounded-md border border-border bg-surface px-1.5 text-meta text-text"
          aria-label="Estimate"
        >
          <option value="">no estimate</option>
          {[15, 30, 60, 120, 240, 480, 960, 2400].map((m) => (
            <option key={m} value={m}>
              {minutesLabel(m)}
            </option>
          ))}
          {task.estimateMinutes &&
          ![15, 30, 60, 120, 240, 480, 960, 2400].includes(task.estimateMinutes) ? (
            <option value={task.estimateMinutes}>{minutesLabel(task.estimateMinutes)}</option>
          ) : null}
        </select>
        {pct !== null ? (
          <span
            className={cn('text-meta font-semibold', pct > 100 ? 'text-danger' : 'text-text-muted')}
          >
            {pct}%
          </span>
        ) : null}
        {!disabled ? (
          <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)}>
            <Plus /> Log time
          </Button>
        ) : null}
      </div>
      {open ? (
        <form
          className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface-raised/60 p-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const m = Math.round(Number(mins));
            if (!m || m < 1) return;
            try {
              onLogged(await api.logTime(task.taskId, { minutes: m, note }));
              setOpen(false);
              setNote('');
            } catch (err) {
              toast({
                title: 'Couldn’t log time',
                description: (err as Error).message,
                tone: 'danger',
              });
            }
          }}
        >
          {[15, 30, 60, 120].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMins(String(m))}
              className={cn(
                'rounded-full px-2.5 py-1 text-meta',
                mins === String(m) ? 'bg-accent text-accent-fg' : 'bg-surface ring-1 ring-border',
              )}
            >
              {minutesLabel(m)}
            </button>
          ))}
          <input
            type="number"
            min={1}
            max={1440}
            value={mins}
            onChange={(e) => setMins(e.target.value)}
            aria-label="Minutes"
            className="h-7 w-20 rounded-md border border-border bg-surface px-2 text-meta"
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What did you do? (optional)"
            aria-label="Note"
            maxLength={300}
            className="h-7 min-w-0 flex-1 rounded-md border border-border bg-surface px-2 text-meta"
          />
          <Button size="sm" type="submit">
            Log
          </Button>
        </form>
      ) : null}
    </div>
  );
}

function ChecklistSection({
  items,
  canEdit,
  directory,
  candidates,
  onChange,
}: {
  items: ChecklistItem[];
  canEdit: boolean;
  directory: Map<string, DirectoryEntry>;
  candidates: string[];
  onChange: (l: ChecklistItem[]) => void;
}) {
  const [v, setV] = React.useState('');
  const done = items.filter((i) => i.done).length;
  return (
    <section className="border-t border-border px-5 py-4" aria-label="Checklist">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="flex flex-1 items-center gap-2 text-overline uppercase text-text-subtle">
          <ListChecks className="size-3.5" /> Checklist & subtasks
        </h3>
        {items.length ? (
          <span className="text-meta font-semibold tabular-nums text-text-muted">
            {done}/{items.length}
          </span>
        ) : null}
      </div>
      {items.length ? (
        <ProgressBar value={Math.round((done / items.length) * 100)} className="mb-2" />
      ) : null}
      <ul className="space-y-1">
        {items.map((i) => (
          <li
            key={i.itemId}
            className="group flex min-w-0 items-center gap-2 rounded-lg px-1 py-1 hover:bg-surface-raised/60"
          >
            <input
              type="checkbox"
              checked={i.done}
              disabled={!canEdit}
              onChange={() =>
                onChange(items.map((x) => (x.itemId === i.itemId ? { ...x, done: !x.done } : x)))
              }
              aria-label={i.text}
              className="size-4 shrink-0 accent-[var(--sc-color-success)]"
            />
            <span
              className={cn(
                'min-w-0 flex-1 break-words text-label text-text',
                i.done && 'text-text-subtle line-through',
              )}
            >
              {i.text}
            </span>
            <select
              value={i.assigneeId ?? ''}
              disabled={!canEdit}
              onChange={(e) =>
                onChange(
                  items.map((x) =>
                    x.itemId === i.itemId ? { ...x, assigneeId: e.target.value || null } : x,
                  ),
                )
              }
              aria-label={`Who does “${i.text}”`}
              className="h-7 max-w-[120px] shrink-0 truncate rounded-md border border-transparent bg-transparent text-meta text-text-muted hover:border-border"
            >
              <option value="">Anyone</option>
              {candidates.slice(0, 200).map((u) => (
                <option key={u} value={u}>
                  <PersonLink userId={u} name={nameOf(u, directory)} />
                </option>
              ))}
            </select>
            {canEdit ? (
              <button
                type="button"
                aria-label={`Delete “${i.text}”`}
                onClick={() => onChange(items.filter((x) => x.itemId !== i.itemId))}
                className="rounded p-1 text-text-subtle opacity-0 hover:text-danger group-hover:opacity-100 focus:opacity-100"
              >
                <Trash2 className="size-3.5" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {canEdit ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!v.trim()) return;
            onChange([
              ...items,
              {
                itemId: crypto.randomUUID().slice(0, 12),
                text: v.trim().slice(0, 300),
                done: false,
                assigneeId: null,
                dueAt: null,
              },
            ]);
            setV('');
          }}
        >
          <input
            value={v}
            onChange={(e) => setV(e.target.value)}
            placeholder="Add an item"
            aria-label="Add a checklist item"
            className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-label focus-visible:border-accent focus-visible:outline-none"
          />
          <Button size="sm" type="submit" variant="secondary" disabled={!v.trim()}>
            <Plus /> Add
          </Button>
        </form>
      ) : null}
    </section>
  );
}

function DependsSection({
  task,
  allTasks,
  canEdit,
  onChange,
}: {
  task: Task;
  allTasks: Task[];
  canEdit: boolean;
  onChange: (ids: string[]) => void;
}) {
  const deps = task.dependsOn.map((id) => allTasks.find((t) => t.taskId === id) ?? null);
  const options = allTasks.filter(
    (t) => t.taskId !== task.taskId && !task.dependsOn.includes(t.taskId) && isActiveTask(t),
  );
  if (!deps.length && !canEdit) return null;
  return (
    <section className="border-t border-border px-5 py-4" aria-label="Blocked by">
      <h3 className="mb-2 flex items-center gap-2 text-overline uppercase text-text-subtle">
        <Link2 className="size-3.5" /> Blocked by
      </h3>
      <ul className="space-y-1">
        {deps.map((d, i) => (
          <li key={task.dependsOn[i]} className="flex items-center gap-2 text-label">
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ background: d ? STATUS_META[d.status].color : '#94A3B8' }}
            />
            <span
              className={cn(
                'min-w-0 flex-1 truncate',
                d?.status === 'done' && 'line-through text-text-subtle',
              )}
            >
              {d?.title ?? 'A task you can’t see'}
            </span>
            {canEdit ? (
              <button
                type="button"
                aria-label="Remove dependency"
                onClick={() => onChange(task.dependsOn.filter((x) => x !== task.dependsOn[i]))}
                className="rounded p-1 text-text-subtle hover:text-danger"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {canEdit && options.length ? (
        <select
          value=""
          onChange={(e) => e.target.value && onChange([...task.dependsOn, e.target.value])}
          aria-label="Add a task this one waits for"
          className="mt-2 h-8 w-full rounded-md border border-dashed border-border bg-transparent px-2 text-meta text-text-muted"
        >
          <option value="">+ Waits for another task…</option>
          {options.slice(0, 200).map((t) => (
            <option key={t.taskId} value={t.taskId}>
              {t.title}
            </option>
          ))}
        </select>
      ) : null}
    </section>
  );
}

/** Comments with @mentions; shared by tasks and approvals. */
export function Comments({
  kind,
  id,
  me,
  directory,
  candidates,
  thread,
}: {
  kind: 'task' | 'approval';
  id: string;
  me: string;
  directory: Map<string, DirectoryEntry>;
  candidates: string[];
  thread: ReturnType<typeof useWorkThread>;
}) {
  const api = useWorkApi();
  const { toast } = useToast();
  const [text, setText] = React.useState('');
  const [mentions, setMentions] = React.useState<string[]>([]);
  const [sending, setSending] = React.useState(false);
  const [editing, setEditing] = React.useState<string | null>(null);
  const query = /(?:^|\s)@([\p{L}\p{N}._-]*)$/u.exec(text)?.[1];
  const matches =
    query !== undefined
      ? candidates
          .filter((u) => u !== me)
          .map((u) => ({ u, n: nameOf(u, directory) }))
          .filter((x) => x.n.toLowerCase().includes(query.toLowerCase()))
          .slice(0, 6)
      : [];
  const list = thread.comments;
  const send = async () => {
    if (!text.trim()) return;
    setSending(true);
    try {
      const c = await api.addComment(kind, id, {
        text: text.trim(),
        mentionIds: mentions.filter((u) => text.includes(`@${nameOf(u, directory)}`)),
        clientRequestId: crypto.randomUUID(),
      });
      thread.setComments((cur) => [...(cur ?? []).filter((x) => x.commentId !== c.commentId), c]);
      setText('');
      setMentions([]);
    } catch (e) {
      toast({
        title: 'Couldn’t post the comment',
        description: (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setSending(false);
    }
  };
  return (
    <div>
      {list === null ? (
        <p className="py-4 text-center text-meta text-text-subtle">Loading…</p>
      ) : list.length === 0 ? (
        <p className="rounded-lg bg-surface-raised/60 px-3 py-4 text-center text-meta text-text-subtle">
          No comments yet. Ask a question, share an update, or @mention someone.
        </p>
      ) : (
        <ul className="space-y-3">
          {list.map((c) => (
            <CommentItem
              key={c.commentId}
              c={c}
              me={me}
              directory={directory}
              editing={editing === c.commentId}
              onEdit={() => setEditing(c.commentId)}
              onDone={() => setEditing(null)}
              onSave={async (t) => {
                const n = await api.editComment(kind, id, c.commentId, t);
                thread.setComments((cur) =>
                  (cur ?? []).map((x) => (x.commentId === n.commentId ? n : x)),
                );
                setEditing(null);
              }}
              onDelete={async () => {
                const n = await api.deleteComment(kind, id, c.commentId);
                thread.setComments((cur) =>
                  (cur ?? []).map((x) => (x.commentId === n.commentId ? n : x)),
                );
              }}
            />
          ))}
        </ul>
      )}
      <form
        className="relative mt-3 rounded-xl border border-border bg-surface p-2 focus-within:border-accent"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {matches.length ? (
          <div
            className="absolute bottom-full left-2 z-20 mb-1 w-64 rounded-lg border border-border bg-surface p-1 shadow-xl"
            role="listbox"
            aria-label="Mention someone"
          >
            {matches.map((m) => (
              <button
                key={m.u}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setText((t) => t.replace(/@([\p{L}\p{N}._-]*)$/u, `@${m.n} `));
                  setMentions((ms) => [...new Set([...ms, m.u])]);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-label hover:bg-surface-raised"
              >
                <Avatar name={m.n} src={avatarOf(m.u, directory)} size="xs" userId={m.u} />
                <span className="truncate">{m.n}</span>
              </button>
            ))}
          </div>
        ) : null}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void send();
            }
          }}
          rows={2}
          maxLength={4000}
          placeholder="Write a comment… type @ to mention"
          aria-label="Write a comment"
          className="w-full resize-none bg-transparent px-1 text-label text-text focus:outline-none"
        />
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1 text-[11px] text-text-subtle">
            <AtSign className="size-3" /> Mentions notify people · Ctrl+Enter sends
          </span>
          <Button size="sm" type="submit" loading={sending} disabled={!text.trim()}>
            <Send /> Comment
          </Button>
        </div>
      </form>
    </div>
  );
}

function CommentItem({
  c,
  me,
  directory,
  editing,
  onEdit,
  onDone,
  onSave,
  onDelete,
}: {
  c: WorkComment;
  me: string;
  directory: Map<string, DirectoryEntry>;
  editing: boolean;
  onEdit: () => void;
  onDone: () => void;
  onSave: (t: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [v, setV] = React.useState(c.text);
  const name = nameOf(c.authorId, directory);
  return (
    <li className="group flex gap-2.5">
      <Avatar name={name} src={avatarOf(c.authorId, directory)} size="sm" userId={c.authorId} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-label font-semibold text-text">
            {c.authorId === me ? 'You' : <PersonLink userId={c.authorId} name={name} />}
          </span>
          <span
            className="shrink-0 text-[11px] text-text-subtle"
            title={new Date(c.createdAt).toLocaleString()}
          >
            {relativeShort(c.createdAt)}
            {c.editedAt ? ' · edited' : ''}
          </span>
          {c.authorId === me && !c.deletedAt && !editing ? (
            <span className="ml-auto flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
              <button
                type="button"
                onClick={onEdit}
                className="text-[11px] text-text-subtle hover:text-text"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => void onDelete()}
                className="text-[11px] text-text-subtle hover:text-danger"
              >
                Delete
              </button>
            </span>
          ) : null}
        </div>
        {c.deletedAt ? (
          <p className="text-meta italic text-text-subtle">This comment was deleted.</p>
        ) : editing ? (
          <div className="mt-1">
            <textarea
              value={v}
              onChange={(e) => setV(e.target.value)}
              className="w-full rounded-md border border-accent bg-surface p-2 text-label"
              rows={2}
              aria-label="Edit comment"
            />
            <div className="mt-1 flex gap-2">
              <Button size="sm" onClick={() => void onSave(v.trim())} disabled={!v.trim()}>
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={onDone}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-0.5 whitespace-pre-wrap break-words rounded-lg rounded-tl-none bg-surface-raised/70 px-3 py-2 text-label text-text">
            {c.text.split(/(@[\p{L}\p{N}._-]+(?:\s[\p{Lu}][\p{L}.-]*)?)/u).map((part, i) =>
              part.startsWith('@') ? (
                <span key={i} className="font-semibold text-accent">
                  {part}
                </span>
              ) : (
                part
              ),
            )}
          </p>
        )}
      </div>
    </li>
  );
}

const ACTION_COLOR: Partial<Record<WorkActivity['action'], string>> = {
  created: '#10B981',
  status: '#0EA5E9',
  decided: '#10B981',
  changes_requested: '#F59E0B',
  cancelled: '#94A3B8',
  time_logged: '#8B5CF6',
  commented: '#6366F1',
  delegated: '#F59E0B',
  stage_advanced: '#14B8A6',
  archived: '#94A3B8',
};
const ACTION_WORD: Record<WorkActivity['action'], string> = {
  created: 'created this',
  updated: 'changed',
  status: 'moved it',
  assigned: 'assigned',
  unassigned: 'unassigned',
  moved: 'moved it',
  commented: 'commented',
  checklist: 'updated the checklist',
  time_logged: 'logged',
  attachment_added: 'added a file',
  attachment_removed: 'removed a file',
  archived: 'archived this',
  restored: 'restored this',
  recurred: 'finished a repeat',
  decided: 'decided',
  stage_advanced: 'moved it to the next step',
  changes_requested: 'asked for changes',
  resubmitted: 'resubmitted',
  delegated: 'handed the decision on',
  reminded: 'sent a reminder',
  cancelled: 'cancelled this',
};

export function ActivityList({
  items,
  me,
  directory,
}: {
  items: WorkActivity[] | null;
  me: string;
  directory: Map<string, DirectoryEntry>;
}) {
  if (items === null)
    return <p className="py-4 text-center text-meta text-text-subtle">Loading…</p>;
  if (!items.length)
    return <p className="py-4 text-center text-meta text-text-subtle">Nothing yet.</p>;
  return (
    <ol className="relative ml-2 space-y-3 border-l border-border pl-4" data-testid="activity">
      {[...items].reverse().map((a) => (
        <li key={a.activityId} className="relative">
          <span
            className="absolute -left-[21px] top-1 size-2.5 rounded-full ring-4 ring-bg"
            style={{ background: ACTION_COLOR[a.action] ?? '#64748B' }}
          />
          <p className="text-label text-text">
            <span className="font-semibold">
              {a.actorId === me ? (
                'You'
              ) : (
                <PersonLink userId={a.actorId} name={nameOf(a.actorId, directory)} />
              )}
            </span>{' '}
            <span className="text-text-muted">
              {ACTION_WORD[a.action]}
              {a.action === 'time_logged' && a.minutes ? ` ${minutesLabel(a.minutes)}` : ''}
            </span>
          </p>
          {a.detail ? <p className="break-words text-meta text-text-muted">{a.detail}</p> : null}
          <p className="text-[11px] text-text-subtle" title={new Date(a.at).toLocaleString()}>
            {new Date(a.at).toLocaleString(undefined, {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
        </li>
      ))}
    </ol>
  );
}
