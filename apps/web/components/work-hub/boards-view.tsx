'use client';
import * as React from 'react';
import { Archive, KanbanSquare, Plus, Settings2, Trash2, Users } from 'lucide-react';
import {
  BOARD_COLORS,
  BOARD_ROLES,
  BOARD_TEMPLATES,
  TASK_STATUSES,
  type Board,
  type BoardColor,
  type BoardRole,
  type BoardStack,
  type BoardTemplate,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Textarea,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { useWorkApi } from '@/lib/work';
import { avatarOf, nameOf } from '../workspace/helpers';
import { PeoplePicker } from '../workspace/work-ui';
import { Avatars, BOARD_HEX, LabelChip, STATUS_META } from './hub-ui';

const EMOJIS = ['🚀', '📈', '🎯', '🧪', '🛠️', '📣', '💼', '🎨', '📦', '🗂️', '💡', '🤝'];
const TEMPLATE_LABEL: Record<BoardTemplate, string> = {
  kanban: 'Kanban: To do, In progress, Review, Done',
  simple: 'Simple: To do, Doing, Done',
  sprint: 'Sprint: Backlog to Done with Blocked',
  sales: 'Pipeline: Leads to Won',
  blank: 'Blank: one list, build your own',
};

export function BoardTile({
  b,
  directory,
  onOpen,
}: {
  b: Board;
  directory: Map<string, DirectoryEntry>;
  onOpen: () => void;
}) {
  const total = b.openTasks + b.doneTasks;
  const pct = total ? Math.round((b.doneTasks / total) * 100) : 0;
  const color = BOARD_HEX[b.color];
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="board-tile"
      className="group relative flex min-h-[148px] flex-col overflow-hidden rounded-2xl border border-border bg-surface p-4 text-left shadow-sm transition-all hover:-translate-y-1 hover:shadow-lg"
    >
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-16 opacity-90"
        style={{ background: `linear-gradient(135deg, ${color}, ${color}66)` }}
      />
      <span
        aria-hidden
        className="absolute -right-6 top-2 text-6xl opacity-25 transition-transform group-hover:scale-110"
      >
        {b.emoji ?? ''}
      </span>
      <span className="relative mt-6 flex size-12 items-center justify-center rounded-xl bg-surface text-2xl shadow-md ring-4 ring-surface">
        {b.emoji ?? <KanbanSquare className="size-6" style={{ color }} />}
      </span>
      <span className="relative mt-2 truncate font-display text-h3 text-text">{b.name}</span>
      <span className="relative mt-0.5 line-clamp-1 text-meta text-text-muted">
        {b.description || `${b.stacks.length} lists`}
      </span>
      <span className="relative mt-3 flex items-center gap-2">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-border/70">
          <span
            className="block h-full rounded-full"
            style={{ width: `${pct}%`, background: color }}
          />
        </span>
        <span className="text-[11px] font-semibold tabular-nums text-text-muted">{pct}%</span>
      </span>
      <span className="relative mt-2 flex items-center gap-2 text-[11px] text-text-subtle">
        <span>{b.openTasks} open</span>
        {b.overdueTasks ? (
          <span className="font-semibold text-danger">{b.overdueTasks} late</span>
        ) : null}
        <span className="flex-1" />
        <Avatars ids={b.members.map((m) => m.userId)} directory={directory} max={4} />
      </span>
    </button>
  );
}

export function BoardsGallery({
  boards,
  directory,
  onOpen,
  onNew,
}: {
  boards: Board[] | null;
  directory: Map<string, DirectoryEntry>;
  onOpen: (b: Board) => void;
  onNew: () => void;
}) {
  return (
    <div className="px-4 pb-8 pt-4 sm:px-6" data-testid="boards-gallery">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        <button
          type="button"
          onClick={onNew}
          className="flex min-h-[148px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border text-text-muted transition-colors hover:border-accent hover:text-accent"
        >
          <Plus className="size-7" />
          <span className="text-label font-semibold">New board</span>
          <span className="px-6 text-center text-meta">
            Kanban for a team, project, client or sprint
          </span>
        </button>
        {(boards ?? []).map((b) => (
          <BoardTile key={b.boardId} b={b} directory={directory} onOpen={() => onOpen(b)} />
        ))}
      </div>
    </div>
  );
}

export function NewBoardDialog({
  open,
  onOpenChange,
  me,
  directory,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onCreated: (b: Board) => void;
}) {
  const api = useWorkApi();
  const [name, setName] = React.useState('');
  const [desc, setDesc] = React.useState('');
  const [color, setColor] = React.useState<BoardColor>('emerald');
  const [emoji, setEmoji] = React.useState<string>('🚀');
  const [template, setTemplate] = React.useState<BoardTemplate>('kanban');
  const [members, setMembers] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const req = React.useRef('');
  React.useEffect(() => {
    if (!open) return;
    setName('');
    setDesc('');
    setMembers([]);
    setError(null);
    req.current = crypto.randomUUID();
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="New board"
        description="A shared Kanban space with its own lists, labels and people."
        className="w-[min(620px,calc(100vw-2rem))]"
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setPending(true);
            setError(null);
            try {
              const b = await api.createBoard({
                name: name.trim(),
                description: desc.trim(),
                color,
                emoji,
                template,
                memberIds: members,
                clientRequestId: req.current,
              });
              onCreated(b);
              onOpenChange(false);
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setPending(false);
            }
          }}
        >
          <div className="-mx-1 grid max-h-[min(62dvh,620px)] gap-3 overflow-y-auto px-1 pb-1">
            <div
              className="flex items-center gap-3 rounded-xl p-3 text-white"
              style={{
                background: `linear-gradient(135deg, ${BOARD_HEX[color]}, ${BOARD_HEX[color]}99)`,
              }}
            >
              <span className="flex size-12 items-center justify-center rounded-xl bg-white/25 text-2xl">
                {emoji}
              </span>
              <span className="min-w-0 truncate font-display text-h3">{name || 'Board name'}</span>
            </div>
            <Field label="Name" htmlFor="b-name">
              <Input
                id="b-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                required
                autoFocus
                placeholder="e.g. Website relaunch"
              />
            </Field>
            <Field label="Description (optional)" htmlFor="b-desc">
              <Textarea
                id="b-desc"
                rows={2}
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                maxLength={1000}
              />
            </Field>
            <div>
              <p className="mb-1.5 text-label text-text">Colour and icon</p>
              <div className="flex flex-wrap items-center gap-2">
                {BOARD_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    aria-pressed={color === c}
                    onClick={() => setColor(c)}
                    className={cn(
                      'size-7 rounded-full transition-transform',
                      color === c && 'scale-110 ring-2 ring-text ring-offset-2 ring-offset-bg',
                    )}
                    style={{ background: BOARD_HEX[c] }}
                  />
                ))}
                <span className="mx-1 h-6 w-px bg-border" />
                {EMOJIS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    aria-pressed={emoji === e}
                    onClick={() => setEmoji(e)}
                    className={cn(
                      'flex size-8 items-center justify-center rounded-lg text-lg',
                      emoji === e ? 'bg-accent-soft ring-1 ring-accent' : 'hover:bg-surface-raised',
                    )}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-label text-text">Lists</p>
              <div className="grid gap-1.5">
                {(Object.keys(BOARD_TEMPLATES) as BoardTemplate[]).map((t) => (
                  <label
                    key={t}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-label',
                      template === t ? 'border-accent bg-accent-soft' : 'border-border',
                    )}
                  >
                    <input
                      type="radio"
                      name="tpl"
                      checked={template === t}
                      onChange={() => setTemplate(t)}
                      className="accent-[var(--sc-color-accent)]"
                    />
                    {TEMPLATE_LABEL[t]}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-label text-text">People (editors; you are admin)</p>
              <PeoplePicker
                candidates={[...directory.keys()].filter((u) => u !== me)}
                picked={members}
                onChange={setMembers}
                directory={directory}
                label="Board people"
              />
            </div>
          </div>
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} disabled={!name.trim()}>
              Create board
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Board settings: name and look, lists, labels, people and roles, archive. */
export function BoardSettingsDialog({
  board,
  open,
  onOpenChange,
  me,
  directory,
  onChanged,
  onGone,
}: {
  board: Board;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onChanged: (b: Board) => void;
  onGone: () => void;
}) {
  const api = useWorkApi();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<'lists' | 'labels' | 'people' | 'general'>('lists');
  const [stacks, setStacks] = React.useState<BoardStack[]>(board.stacks);
  const [labels, setLabels] = React.useState(board.labels);
  const [name, setName] = React.useState(board.name);
  const [adding, setAdding] = React.useState<string[]>([]);
  React.useEffect(() => {
    if (!open) return;
    setStacks(board.stacks);
    setLabels(board.labels);
    setName(board.name);
  }, [open, board]);
  const canManage = board.myRole === 'admin';
  const run = async (fn: () => Promise<Board>, ok?: string) => {
    try {
      const b = await fn();
      onChanged(b);
      if (ok) toast({ title: ok, tone: 'success' });
    } catch (e) {
      toast({ title: 'Couldn’t save', description: (e as Error).message, tone: 'danger' });
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`${board.emoji ?? ''} ${board.name}`.trim()}
        description="Board settings"
        className="w-[min(640px,calc(100vw-2rem))]"
      >
        <div className="mb-3 flex gap-1 scroll-fade-x overflow-x-auto">
          {(['lists', 'labels', 'people', 'general'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn(
                'rounded-full px-3 py-1 text-label capitalize',
                tab === t ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
              )}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="max-h-[min(56dvh,560px)] overflow-y-auto pr-1">
          {tab === 'lists' ? (
            <div className="space-y-2">
              {stacks.map((s, i) => (
                <div
                  key={s.stackId}
                  className="flex items-center gap-2 rounded-lg border border-border p-2"
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: s.status ? STATUS_META[s.status].color : '#94A3B8' }}
                  />
                  <input
                    value={s.name}
                    disabled={!canManage}
                    onChange={(e) =>
                      setStacks(
                        stacks.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                      )
                    }
                    aria-label="List name"
                    maxLength={40}
                    className="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-label hover:border-border focus:border-accent focus:outline-none"
                  />
                  <select
                    value={s.status ?? ''}
                    disabled={!canManage}
                    onChange={(e) =>
                      setStacks(
                        stacks.map((x, j) =>
                          j === i
                            ? { ...x, status: (e.target.value || null) as BoardStack['status'] }
                            : x,
                        ),
                      )
                    }
                    aria-label="Status for cards in this list"
                    className="h-8 shrink-0 rounded-md border border-border bg-surface px-1.5 text-meta"
                  >
                    <option value="">Keeps status</option>
                    {TASK_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        Sets “{STATUS_META[st].label}”
                      </option>
                    ))}
                  </select>
                  {canManage ? (
                    <>
                      <button
                        type="button"
                        aria-label="Move up"
                        disabled={i === 0}
                        onClick={() => setStacks(swap(stacks, i, i - 1))}
                        className="rounded px-1 text-text-subtle disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label="Move down"
                        disabled={i === stacks.length - 1}
                        onClick={() => setStacks(swap(stacks, i, i + 1))}
                        className="rounded px-1 text-text-subtle disabled:opacity-30"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        aria-label="Delete list"
                        disabled={stacks.length < 2}
                        onClick={() => setStacks(stacks.filter((_, j) => j !== i))}
                        className="rounded p-1 text-text-subtle hover:text-danger disabled:opacity-30"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </>
                  ) : null}
                </div>
              ))}
              {canManage ? (
                <div className="flex justify-between">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setStacks([
                        ...stacks,
                        {
                          stackId: `list-${Date.now().toString(36)}`,
                          name: 'New list',
                          status: null,
                        },
                      ])
                    }
                  >
                    <Plus /> Add list
                  </Button>
                  <Button
                    size="sm"
                    onClick={() =>
                      void run(() => api.updateBoard(board.boardId, { stacks }), 'Lists saved')
                    }
                  >
                    Save lists
                  </Button>
                </div>
              ) : null}
            </div>
          ) : tab === 'labels' ? (
            <div className="space-y-2">
              {labels.map((l, i) => (
                <div key={i} className="flex items-center gap-2">
                  <LabelChip name={l.name || 'Label'} labels={[l]} />
                  <input
                    value={l.name}
                    disabled={!canManage}
                    onChange={(e) =>
                      setLabels(
                        labels.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                      )
                    }
                    aria-label="Label name"
                    maxLength={40}
                    className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2 text-label"
                  />
                  <span className="flex gap-1">
                    {BOARD_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        disabled={!canManage}
                        aria-label={c}
                        onClick={() =>
                          setLabels(labels.map((x, j) => (j === i ? { ...x, color: c } : x)))
                        }
                        className={cn(
                          'size-5 rounded-full',
                          l.color === c && 'ring-2 ring-text ring-offset-1 ring-offset-bg',
                        )}
                        style={{ background: BOARD_HEX[c] }}
                      />
                    ))}
                  </span>
                  {canManage ? (
                    <button
                      type="button"
                      aria-label="Delete label"
                      onClick={() => setLabels(labels.filter((_, j) => j !== i))}
                      className="rounded p-1 text-text-subtle hover:text-danger"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  ) : null}
                </div>
              ))}
              {canManage ? (
                <div className="flex justify-between">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setLabels([...labels, { name: 'New label', color: 'sky' }])}
                  >
                    <Plus /> Add label
                  </Button>
                  <Button
                    size="sm"
                    onClick={() =>
                      void run(
                        () =>
                          api.updateBoard(board.boardId, {
                            labels: labels.filter((l) => l.name.trim()),
                          }),
                        'Labels saved',
                      )
                    }
                  >
                    Save labels
                  </Button>
                </div>
              ) : null}
            </div>
          ) : tab === 'people' ? (
            <div>
              <ul className="space-y-1.5">
                {board.members.map((m) => (
                  <li key={m.userId} className="flex items-center gap-2 rounded-lg px-1 py-1">
                    <Avatar
                      name={nameOf(m.userId, directory)}
                      src={avatarOf(m.userId, directory)}
                      size="sm"
                      userId={m.userId}
                    />
                    <span className="min-w-0 flex-1 truncate text-label">
                      {m.userId === me ? (
                        'You'
                      ) : (
                        <PersonLink userId={m.userId} name={nameOf(m.userId, directory)} />
                      )}
                    </span>
                    <select
                      value={m.role}
                      disabled={!canManage}
                      onChange={(e) =>
                        void run(() =>
                          api.setBoardMember(board.boardId, m.userId, e.target.value as BoardRole),
                        )
                      }
                      aria-label={`Role of ${nameOf(m.userId, directory)}`}
                      className="h-8 rounded-md border border-border bg-surface px-2 text-meta capitalize"
                    >
                      {BOARD_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r === 'admin'
                            ? 'Admin'
                            : r === 'editor'
                              ? 'Editor'
                              : 'Viewer (read only)'}
                        </option>
                      ))}
                    </select>
                    {canManage || m.userId === me ? (
                      <button
                        type="button"
                        aria-label={m.userId === me ? 'Leave board' : 'Remove'}
                        onClick={() =>
                          void run(async () => {
                            const b = await api.removeBoardMember(board.boardId, m.userId);
                            if (m.userId === me) onGone();
                            return b;
                          })
                        }
                        className="rounded p-1 text-text-subtle hover:text-danger"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {canManage ? (
                <div className="mt-3 rounded-lg border border-border p-2">
                  <p className="mb-1.5 flex items-center gap-2 text-meta text-text-muted">
                    <Users className="size-3.5" /> Add people as editors
                  </p>
                  <PeoplePicker
                    candidates={[...directory.keys()].filter(
                      (u) => !board.members.some((m) => m.userId === u),
                    )}
                    picked={adding}
                    onChange={setAdding}
                    directory={directory}
                    label="Add to board"
                  />
                  <div className="mt-2 flex justify-end">
                    <Button
                      size="sm"
                      disabled={!adding.length}
                      onClick={async () => {
                        let b = board;
                        for (const u of adding)
                          b = await api.setBoardMember(board.boardId, u, 'editor');
                        onChanged(b);
                        setAdding([]);
                      }}
                    >
                      Add {adding.length || ''}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              <Field label="Name" htmlFor="bs-name">
                <Input
                  id="bs-name"
                  value={name}
                  disabled={!canManage}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                {BOARD_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={!canManage}
                    aria-label={c}
                    onClick={() => void run(() => api.updateBoard(board.boardId, { color: c }))}
                    className={cn(
                      'size-7 rounded-full',
                      board.color === c && 'ring-2 ring-text ring-offset-2 ring-offset-bg',
                    )}
                    style={{ background: BOARD_HEX[c] }}
                  />
                ))}
              </div>
              {canManage ? (
                <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-3">
                  <Button
                    size="sm"
                    onClick={() =>
                      void run(() => api.updateBoard(board.boardId, { name: name.trim() }), 'Saved')
                    }
                    disabled={!name.trim()}
                  >
                    Save name
                  </Button>
                  <span className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void run(
                          async () => {
                            const b = await api.updateBoard(board.boardId, {
                              archived: !board.archivedAt,
                            });
                            onGone();
                            return b;
                          },
                          board.archivedAt ? 'Board restored' : 'Board archived',
                        )
                      }
                    >
                      <Archive /> {board.archivedAt ? 'Restore board' : 'Archive board'}
                    </Button>
                  </span>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function swap<T>(a: T[], i: number, j: number) {
  const n = [...a];
  [n[i], n[j]] = [n[j]!, n[i]!];
  return n;
}

export { Settings2 };
