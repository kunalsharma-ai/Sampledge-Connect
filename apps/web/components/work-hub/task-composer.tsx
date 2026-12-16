'use client';
import * as React from 'react';
import { ListChecks, Plus, X } from 'lucide-react';
import {
  TASK_KINDS,
  TASK_PRIORITIES,
  TASK_RECURRENCE_FREQS,
  TASK_STATUSES,
  type Board,
  type ChecklistItem,
  type Task,
  type TaskPriority,
  type TaskStatus,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Field, Input, Textarea, cn, useToast } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { useWorkApi } from '@/lib/work';
import { KIND_LABEL, PeoplePicker, selectClass } from '../workspace/work-ui';
import { FREQ_LABEL, REMINDERS } from './task-drawer';
import { LabelChip, PRIORITY_META, STATUS_META } from './hub-ui';

export interface ComposePrefill {
  boardId?: string | null;
  stackId?: string;
  status?: TaskStatus;
  dueAt?: string;
  assigneeIds?: string[];
}

const toDate = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const dayIso = (d: string, hour: number) =>
  d ? new Date(`${d}T${String(hour).padStart(2, '0')}:00:00`).toISOString() : null;

/**
 * The full new-task form: board and list, people (assignees, watchers), dates, reminder,
 * repeat, labels, a checklist and an estimate. Assigning someone else sends them a
 * notification; assigning yourself makes a personal task.
 */
export function TaskComposer({
  open,
  onOpenChange,
  me,
  directory,
  boards,
  prefill,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  me: string;
  directory: Map<string, DirectoryEntry>;
  boards: Board[];
  prefill: ComposePrefill | null;
  onCreated: (t: Task) => void;
}) {
  const api = useWorkApi();
  const { toast } = useToast();
  const editable = boards.filter((b) => b.myRole === 'admin' || b.myRole === 'editor');
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [kind, setKind] = React.useState<Task['kind']>('task');
  const [priority, setPriority] = React.useState<TaskPriority>('normal');
  const [status, setStatus] = React.useState<TaskStatus>('open');
  const [boardId, setBoardId] = React.useState<string>('');
  const [stackId, setStackId] = React.useState<string>('');
  const [assignees, setAssignees] = React.useState<string[]>([]);
  const [watchers, setWatchers] = React.useState<string[]>([]);
  const [start, setStart] = React.useState('');
  const [due, setDue] = React.useState('');
  const [reminder, setReminder] = React.useState<string>('');
  const [freq, setFreq] = React.useState<string>('');
  const [labels, setLabels] = React.useState<string[]>([]);
  const [labelDraft, setLabelDraft] = React.useState('');
  const [checklist, setChecklist] = React.useState<ChecklistItem[]>([]);
  const [itemDraft, setItemDraft] = React.useState('');
  const [estimate, setEstimate] = React.useState('');
  const [more, setMore] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const requestId = React.useRef('');

  React.useEffect(() => {
    if (!open) return;
    setTitle('');
    setDescription('');
    setKind('task');
    setPriority('normal');
    setStatus(prefill?.status ?? 'open');
    setBoardId(prefill?.boardId ?? '');
    setStackId(prefill?.stackId ?? '');
    setAssignees(prefill?.assigneeIds ?? [me]);
    setWatchers([]);
    setStart('');
    setDue(toDate(prefill?.dueAt));
    setReminder('');
    setFreq('');
    setLabels([]);
    setLabelDraft('');
    setChecklist([]);
    setItemDraft('');
    setEstimate('');
    setMore(false);
    setError(null);
    requestId.current = crypto.randomUUID();
  }, [open, prefill, me]);

  const board = editable.find((b) => b.boardId === boardId) ?? null;
  const people = board ? board.members.map((m) => m.userId) : [...directory.keys()];
  const boardLabels = board?.labels ?? [];

  const addItem = () => {
    const v = itemDraft.trim();
    if (!v) return;
    setChecklist((c) => [
      ...c,
      {
        itemId: crypto.randomUUID().slice(0, 12),
        text: v.slice(0, 300),
        done: false,
        assigneeId: null,
        dueAt: null,
      },
    ]);
    setItemDraft('');
  };
  const addLabel = (v: string) => {
    const l = v.trim().slice(0, 40);
    if (l && !labels.includes(l)) setLabels((x) => [...x, l]);
    setLabelDraft('');
  };

  const create = async () => {
    setPending(true);
    setError(null);
    try {
      const t = await api.createTask({
        title: title.trim(),
        description: description.trim(),
        kind,
        priority,
        status,
        assigneeIds: assignees,
        watcherIds: watchers.filter((w) => !assignees.includes(w)),
        boardId: board?.boardId ?? null,
        stackId: board && stackId ? stackId : null,
        startAt: dayIso(start, 9),
        dueAt: dayIso(due, 17),
        reminderMinutes: reminder === '' ? null : Number(reminder),
        recurrence: freq
          ? { freq: freq as (typeof TASK_RECURRENCE_FREQS)[number], interval: 1 }
          : null,
        labels,
        checklist,
        estimateMinutes: estimate ? Math.round(Number(estimate) * 60) : null,
        clientRequestId: requestId.current,
      });
      const others = assignees.filter((u) => u !== me).length;
      toast({
        title: 'Task created',
        description: others
          ? `${others === 1 ? 'The assignee was' : `${others} people were`} notified.`
          : undefined,
        tone: 'success',
      });
      onCreated(t);
      onOpenChange(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="New task"
        description="Give it to yourself, or assign it to someone and they’re notified."
        className="w-[min(640px,calc(100vw-2rem))]"
      >
        <form
          className="flex flex-col gap-3"
          data-testid="task-composer"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <div className="-mx-1 grid max-h-[min(64dvh,640px)] gap-3 overflow-y-auto px-1 pb-1">
            <Field label="Title" htmlFor="tc-title">
              <Input
                id="tc-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                required
                autoFocus
                placeholder="What needs doing?"
              />
            </Field>
            <Field label="Details (optional)" htmlFor="tc-desc">
              <Textarea
                id="tc-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={4000}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Board" htmlFor="tc-board">
                <select
                  id="tc-board"
                  className={selectClass}
                  value={boardId}
                  onChange={(e) => {
                    setBoardId(e.target.value);
                    setStackId('');
                  }}
                >
                  <option value="">No board (personal list)</option>
                  {editable.map((b) => (
                    <option key={b.boardId} value={b.boardId}>
                      {b.emoji ? `${b.emoji} ` : ''}
                      {b.name}
                    </option>
                  ))}
                </select>
              </Field>
              {board ? (
                <Field label="List" htmlFor="tc-stack">
                  <select
                    id="tc-stack"
                    className={selectClass}
                    value={stackId}
                    onChange={(e) => setStackId(e.target.value)}
                  >
                    <option value="">First list</option>
                    {board.stacks.map((s) => (
                      <option key={s.stackId} value={s.stackId}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : (
                <Field label="Status" htmlFor="tc-status">
                  <select
                    id="tc-status"
                    className={selectClass}
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TaskStatus)}
                  >
                    {TASK_STATUSES.filter((s) => s !== 'cancelled').map((s) => (
                      <option key={s} value={s}>
                        {STATUS_META[s].label}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="Priority" htmlFor="tc-priority">
                <select
                  id="tc-priority"
                  className={selectClass}
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                >
                  {TASK_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_META[p].label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Type" htmlFor="tc-kind">
                <select
                  id="tc-kind"
                  className={selectClass}
                  value={kind}
                  onChange={(e) => setKind(e.target.value as Task['kind'])}
                >
                  {TASK_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Start" htmlFor="tc-start">
                <Input
                  id="tc-start"
                  type="date"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </Field>
              <Field label="Due" htmlFor="tc-due">
                <Input
                  id="tc-due"
                  type="date"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </Field>
            </div>
            <Field label="Assign to" htmlFor="tc-assignees">
              <PeoplePicker
                label="Assign to"
                candidates={people}
                picked={assignees}
                onChange={setAssignees}
                directory={directory}
              />
            </Field>
            <button
              type="button"
              onClick={() => setMore((m) => !m)}
              aria-expanded={more}
              className="justify-self-start text-label font-semibold text-accent hover:underline"
            >
              {more
                ? 'Fewer options'
                : 'More options: watchers, labels, checklist, reminder, repeat, estimate'}
            </button>
            {more ? (
              <>
                <Field label="Keep informed (watchers)" htmlFor="tc-watchers">
                  <PeoplePicker
                    label="Watchers"
                    candidates={people.filter((u) => !assignees.includes(u))}
                    picked={watchers}
                    onChange={setWatchers}
                    directory={directory}
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Reminder" htmlFor="tc-reminder">
                    <select
                      id="tc-reminder"
                      className={selectClass}
                      value={reminder}
                      onChange={(e) => setReminder(e.target.value)}
                      disabled={!due}
                    >
                      {REMINDERS.map((r) => (
                        <option key={r.label} value={r.v ?? ''}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Repeat" htmlFor="tc-repeat">
                    <select
                      id="tc-repeat"
                      className={selectClass}
                      value={freq}
                      onChange={(e) => setFreq(e.target.value)}
                    >
                      <option value="">Doesn’t repeat</option>
                      {TASK_RECURRENCE_FREQS.map((f) => (
                        <option key={f} value={f}>
                          {FREQ_LABEL[f]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Estimate (hours)" htmlFor="tc-estimate">
                    <Input
                      id="tc-estimate"
                      type="number"
                      min={0}
                      step={0.25}
                      value={estimate}
                      onChange={(e) => setEstimate(e.target.value)}
                    />
                  </Field>
                </div>
                <div>
                  <p className="mb-1.5 text-label font-medium text-text">Labels</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {labels.map((l) => (
                      <LabelChip
                        key={l}
                        name={l}
                        labels={boardLabels}
                        onRemove={() => setLabels((x) => x.filter((y) => y !== l))}
                      />
                    ))}
                    {boardLabels
                      .filter((l) => !labels.includes(l.name))
                      .map((l) => (
                        <button
                          key={l.name}
                          type="button"
                          onClick={() => addLabel(l.name)}
                          className="rounded-full border border-dashed border-border px-2 py-0.5 text-meta text-text-muted hover:border-accent hover:text-accent"
                        >
                          + {l.name}
                        </button>
                      ))}
                    <Input
                      aria-label="New label"
                      value={labelDraft}
                      onChange={(e) => setLabelDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addLabel(labelDraft);
                        }
                      }}
                      placeholder="Add a label…"
                      className="h-8 w-36"
                    />
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 text-label font-medium text-text">
                    <ListChecks className="size-4 text-accent" /> Checklist
                  </p>
                  <ul className="mb-2 grid gap-1">
                    {checklist.map((c) => (
                      <li
                        key={c.itemId}
                        className="flex items-center gap-2 rounded-md bg-surface-raised px-2 py-1.5 text-label"
                      >
                        <span className="size-3.5 shrink-0 rounded border border-border" />
                        <span className="min-w-0 flex-1 truncate">{c.text}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${c.text}`}
                          onClick={() =>
                            setChecklist((x) => x.filter((y) => y.itemId !== c.itemId))
                          }
                          className="text-text-subtle hover:text-danger"
                        >
                          <X className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <Input
                      aria-label="Checklist item"
                      value={itemDraft}
                      onChange={(e) => setItemDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addItem();
                        }
                      }}
                      placeholder="Add a step and press Enter"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={addItem}
                      disabled={!itemDraft.trim()}
                    >
                      <Plus /> Add
                    </Button>
                  </div>
                </div>
              </>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <div className={cn('flex items-center justify-end gap-2 pt-1')}>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!title.trim() || pending} loading={pending}>
              Create task
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
