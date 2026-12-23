'use client';
import * as React from 'react';
import {
  ArrowDown,
  ArrowDownAZ,
  ArrowUp,
  ArrowUpAZ,
  Check,
  ChevronDown,
  ChevronRight,
  Columns3,
  Copy,
  GripVertical,
  Lock,
  Plus,
  Rows3,
  Trash2,
} from 'lucide-react';
import {
  LOOP_BULLETS,
  LOOP_BULLET_GLYPHS,
  LOOP_COMPONENTS,
  LOOP_MAX_INDENT,
  canDoLoopOp,
  loopChoices,
  loopFields,
  loopId,
  loopProgress,
  loopTableToText,
  parsePastedGrid,
  type LoopCell,
  type LoopField,
  type LoopItem,
  type LoopOp,
  type LoopView,
} from '@sampledge/contracts';
import { Avatar, cn } from '@sampledge/ui';
import { LoopMenu, LoopText, MenuItem, TONE } from './loop-parts';

export interface LoopPerson {
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface LoopEditorProps {
  view: LoopView;
  me: string;
  people: LoopPerson[];
  onOps: (ops: LoopOp[]) => void;
  /** draft: in the composer (everything allowed, no votes); live: a sent component. */
  mode: 'draft' | 'live';
  /** My vote when the vote is anonymous (the shared view can't say). */
  myVote?: string[];
  /** My answers to a form. */
  myAnswers?: Record<string, string> | null;
  /** Everyone's answers (a creator-only form, fetched on demand). */
  answers?: { userId: string; answers: Record<string, string> }[] | null;
  avatarSrc?: (userId: string) => string | undefined;
}

const str = (v: LoopCell | undefined) => (v == null ? '' : String(v));

/** Numbering per nesting level: 1. a. i. */
function listNumbers(items: LoopItem[]): string[] {
  const counters: number[] = [];
  return items.map((it) => {
    counters.length = it.indent + 1;
    counters[it.indent] = (counters[it.indent] ?? 0) + 1;
    const n = counters[it.indent]!;
    if (it.indent % 3 === 1) return `${String.fromCharCode(96 + ((n - 1) % 26) + 1)}.`;
    if (it.indent % 3 === 2)
      return `${['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'][(n - 1) % 10]}.`;
    return `${n}.`;
  });
}

export function LoopEditor(props: LoopEditorProps) {
  const { view, me, mode, onOps } = props;
  const info = LOOP_COMPONENTS[view.type];
  const can = React.useCallback(
    (op: LoopOp) => mode === 'draft' || canDoLoopOp(view, me, op),
    [mode, view, me],
  );
  // Focus a newly added item once it appears.
  const refs = React.useRef(new Map<string, HTMLTextAreaElement>());
  const [focusId, setFocusId] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!focusId) return;
    const el = refs.current.get(focusId);
    if (el) {
      el.focus();
      setFocusId(null);
    }
  });
  const reg = (id: string) => (el: HTMLTextAreaElement | null) => {
    if (el) refs.current.set(id, el);
    else refs.current.delete(id);
  };
  const add = (
    after: string | null | undefined,
    cells: Record<string, LoopCell> = {},
    indent = 0,
  ) => {
    const id = loopId();
    const base: Record<string, LoopCell> =
      view.type === 'checklist' || view.type === 'actions'
        ? { done: false }
        : view.type === 'tasks'
          ? { status: 'not_started', priority: 'medium', done: false }
          : view.type === 'form'
            ? { kind: 'short', required: false }
            : view.type === 'project' || view.type === 'status'
              ? { status: 'green' }
              : view.type === 'decisions'
                ? { state: 'proposed' }
                : {};
    onOps([
      {
        op: 'insert',
        item: id,
        after: after === undefined ? (view.items.at(-1)?.id ?? null) : after,
        cells: { ...base, ...cells },
        indent,
      },
    ]);
    setFocusId(id);
  };
  const shared = { ...props, can, reg, add, setFocusId };
  const canAdd = can({ op: 'insert', item: 'x', after: null });
  let body: React.ReactNode;
  switch (info.layout) {
    case 'table':
      body = <TableBody {...shared} />;
      break;
    case 'list':
    case 'checklist':
    case 'blocks':
      body = <ListBody {...shared} />;
      break;
    case 'cards':
      body = <CardsBody {...shared} />;
      break;
    case 'voting':
      body = <VotingBody {...shared} />;
      break;
    case 'form':
      body = <FormBody {...shared} />;
      break;
  }
  const progress = loopProgress(view);
  return (
    <div className="flex flex-col gap-2" data-testid={`loop-body-${view.type}`}>
      {progress && progress.total > 0 ? (
        <div
          className="flex items-center gap-2"
          aria-label={`${progress.done} of ${progress.total} done`}
        >
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface">
            <div
              className="h-full rounded-full bg-success transition-[width] duration-500 motion-reduce:transition-none"
              style={{ width: `${(progress.done / progress.total) * 100}%` }}
            />
          </div>
          <span className="shrink-0 text-meta text-text-muted" data-testid="loop-progress">
            {progress.done} of {progress.total} done
          </span>
        </div>
      ) : null}
      {body}
      {canAdd && info.layout !== 'table' && info.layout !== 'voting' ? (
        <button
          type="button"
          onClick={() => add(undefined)}
          className="flex min-h-9 items-center gap-1.5 self-start rounded-md px-2 text-label text-text-muted hover:bg-surface hover:text-text"
          data-testid="loop-add"
        >
          <Plus className="size-4" /> {info.addLabel}
        </button>
      ) : null}
    </div>
  );
}

type Shared = LoopEditorProps & {
  can: (op: LoopOp) => boolean;
  reg: (id: string) => (el: HTMLTextAreaElement | null) => void;
  add: (
    after: string | null | undefined,
    cells?: Record<string, LoopCell>,
    indent?: number,
  ) => void;
  setFocusId: (id: string | null) => void;
};

function setOp(item: LoopItem, key: string, value: LoopCell, base?: number): LoopOp {
  return { op: 'set', item: item.id, key, value, ...(base !== undefined ? { base } : {}) };
}

/** Move up / down / insert / delete for one item. */
function ItemMenu({
  s,
  item,
  index,
  label,
}: {
  s: Shared;
  item: LoopItem;
  index: number;
  label: string;
}) {
  const { view, onOps, can } = s;
  if (!can({ op: 'delete', item: item.id })) return null;
  const items = view.items;
  return (
    <LoopMenu
      label={`${label} options`}
      className="[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-within:opacity-100 [@media(hover:hover)]:group-hover/item:opacity-100"
      trigger={<GripVertical className="size-4" />}
    >
      {(close) => (
        <>
          <MenuItem
            icon={ArrowUp}
            disabled={index === 0}
            onClick={() => {
              onOps([
                { op: 'move', item: item.id, after: index >= 2 ? items[index - 2]!.id : null },
              ]);
              close();
            }}
          >
            Move up
          </MenuItem>
          <MenuItem
            icon={ArrowDown}
            disabled={index === items.length - 1}
            onClick={() => {
              onOps([{ op: 'move', item: item.id, after: items[index + 1]!.id }]);
              close();
            }}
          >
            Move down
          </MenuItem>
          <MenuItem
            icon={Plus}
            onClick={() => {
              s.add(index === 0 ? null : items[index - 1]!.id, {}, item.indent);
              close();
            }}
          >
            Insert above
          </MenuItem>
          <MenuItem
            icon={Plus}
            onClick={() => {
              s.add(item.id, {}, item.indent);
              close();
            }}
          >
            Insert below
          </MenuItem>
          <MenuItem
            icon={Trash2}
            danger
            onClick={() => {
              onOps([{ op: 'delete', item: item.id }]);
              close();
            }}
          >
            Delete
          </MenuItem>
        </>
      )}
    </LoopMenu>
  );
}

// ---------------------------------------------------------------- lists, checklists, blocks

function ListBody(s: Shared) {
  const { view, onOps, can, reg } = s;
  const info = LOOP_COMPONENTS[view.type];
  const numbers = view.type === 'numbered' ? listNumbers(view.items) : [];
  const editable = can({ op: 'insert', item: 'x', after: null });
  const primary = info.fields.find((f) => f.primary) ?? info.fields[0]!;
  const extra = info.fields.filter(
    (f) =>
      f !== primary &&
      f.key !== 'done' &&
      (f.kind === 'user' || f.kind === 'date' || f.key === 'cite'),
  );
  return (
    <div className="flex flex-col">
      {view.type === 'bulleted' && editable && s.mode === 'draft' ? (
        <div className="mb-1 flex items-center gap-1" role="radiogroup" aria-label="Bullet style">
          {LOOP_BULLETS.map((b) => (
            <button
              key={b}
              type="button"
              role="radio"
              aria-checked={view.bullet === b}
              aria-label={`Bullet ${b}`}
              onClick={() => onOps([{ op: 'bullet', value: b }])}
              className={cn(
                'flex size-7 items-center justify-center rounded-md text-label',
                view.bullet === b ? 'bg-accent-soft text-text' : 'text-text-muted hover:bg-surface',
              )}
            >
              {LOOP_BULLET_GLYPHS[b]}
            </button>
          ))}
        </div>
      ) : null}
      <ul className="flex flex-col">
        {view.items.map((it, i) => {
          const checkable = info.layout === 'checklist';
          const done = it.cells.done === true;
          const canTick = can(setOp(it, 'done', !done));
          const canText = can(setOp(it, primary.key, ''));
          const quote = view.type === 'quote';
          return (
            <li
              key={it.id}
              className="group/item sc-loop-row flex items-start gap-1.5 rounded-md py-0.5 pr-1 hover:bg-surface/60"
              style={{ paddingLeft: `${it.indent * 1.25}rem` }}
              title={it.by ? undefined : undefined}
            >
              {checkable ? (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={done}
                  aria-label={`Mark “${str(it.cells[primary.key]) || 'item'}” ${done ? 'not done' : 'done'}`}
                  disabled={!canTick}
                  onClick={() => onOps([setOp(it, 'done', !done)])}
                  className={cn(
                    'mt-1 flex size-5 shrink-0 items-center justify-center rounded border transition-colors',
                    done
                      ? 'border-success bg-success text-white'
                      : 'border-border-strong hover:border-accent',
                  )}
                  data-testid="loop-check"
                >
                  {done ? <Check className="size-3.5" strokeWidth={3} /> : null}
                </button>
              ) : view.type === 'bulleted' ? (
                <span className="mt-[3px] w-4 shrink-0 text-center text-text-muted" aria-hidden>
                  {LOOP_BULLET_GLYPHS[view.bullet]}
                </span>
              ) : view.type === 'numbered' ? (
                <span
                  className="mt-[3px] min-w-5 shrink-0 text-right text-text-muted tabular-nums"
                  aria-hidden
                >
                  {numbers[i]}
                </span>
              ) : quote ? (
                <span className="w-1 self-stretch rounded-full bg-accent/60" aria-hidden />
              ) : null}
              <div className="min-w-0 flex-1">
                <LoopText
                  label={primary.label}
                  testId="loop-item-text"
                  inputRef={reg(it.id)}
                  value={str(it.cells[primary.key])}
                  version={it.v[primary.key] ?? 0}
                  readOnly={!canText}
                  multiline={primary.kind === 'longtext'}
                  placeholder={primary.placeholder}
                  className={cn(
                    'py-0.5',
                    done && 'text-text-subtle line-through',
                    quote && 'italic',
                    info.layout === 'blocks' && 'min-h-12',
                  )}
                  onCommit={(v, base) => onOps([setOp(it, primary.key, v, base)])}
                  onKeyDown={(e, cur) => {
                    if (!editable) return;
                    if (e.key === 'Enter' && !e.shiftKey && primary.kind !== 'longtext') {
                      e.preventDefault();
                      s.add(it.id, {}, it.indent);
                    } else if (e.key === 'Backspace' && cur === '' && view.items.length > 1) {
                      e.preventDefault();
                      onOps([{ op: 'delete', item: it.id }]);
                      if (i > 0) s.setFocusId(view.items[i - 1]!.id);
                    } else if (e.key === 'Tab' && info.nesting) {
                      e.preventDefault();
                      const next = Math.max(
                        0,
                        Math.min(LOOP_MAX_INDENT, it.indent + (e.shiftKey ? -1 : 1)),
                      );
                      if (next !== it.indent) onOps([{ op: 'indent', item: it.id, indent: next }]);
                    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                      e.preventDefault();
                      const up = e.key === 'ArrowUp';
                      if (up && i > 0)
                        onOps([
                          { op: 'move', item: it.id, after: i >= 2 ? view.items[i - 2]!.id : null },
                        ]);
                      if (!up && i < view.items.length - 1)
                        onOps([{ op: 'move', item: it.id, after: view.items[i + 1]!.id }]);
                    }
                  }}
                />
                {extra.length ? (
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    {extra.map((f) => (
                      <FieldInput key={f.key} s={s} item={it} field={f} compact />
                    ))}
                  </div>
                ) : null}
              </div>
              {info.nesting && editable ? (
                <span className="hidden shrink-0 gap-0.5 group-hover/item:flex">
                  <button
                    type="button"
                    aria-label="Outdent"
                    disabled={it.indent === 0}
                    onClick={() => onOps([{ op: 'indent', item: it.id, indent: it.indent - 1 }])}
                    className="flex size-7 items-center justify-center rounded text-text-muted hover:bg-surface disabled:opacity-30"
                  >
                    <ChevronRight className="size-3.5 rotate-180" />
                  </button>
                  <button
                    type="button"
                    aria-label="Indent"
                    disabled={i === 0 || it.indent >= LOOP_MAX_INDENT}
                    onClick={() => onOps([{ op: 'indent', item: it.id, indent: it.indent + 1 }])}
                    className="flex size-7 items-center justify-center rounded text-text-muted hover:bg-surface disabled:opacity-30"
                  >
                    <ChevronRight className="size-3.5" />
                  </button>
                </span>
              ) : null}
              <ItemMenu s={s} item={it} index={i} label="Item" />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- fields

function PersonChip({ s, userId }: { s: Shared; userId: string }) {
  const p = s.people.find((x) => x.userId === userId);
  const name = p?.displayName ?? (userId === s.me ? 'You' : 'Someone');
  return (
    <span className="inline-flex items-center gap-1">
      <Avatar name={name} src={s.avatarSrc?.(userId)} size="xs" />
      <span className="max-w-28 truncate">{userId === s.me ? 'You' : name.split(' ')[0]}</span>
    </span>
  );
}

function FieldInput({
  s,
  item,
  field,
  compact,
}: {
  s: Shared;
  item: LoopItem;
  field: LoopField;
  compact?: boolean;
}) {
  const v = item.cells[field.key];
  const allowed = s.can(setOp(item, field.key, v ?? null));
  const chip =
    'inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-meta outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-70';
  switch (field.kind) {
    case 'user': {
      return (
        <label className={cn(chip, TONE.neutral, 'relative pr-6')}>
          <span className="sr-only">{field.label}</span>
          {typeof v === 'string' && v ? (
            <PersonChip s={s} userId={v} />
          ) : (
            <span className="text-text-subtle">{field.label}</span>
          )}
          <ChevronDown className="pointer-events-none absolute right-1.5 size-3.5 text-text-subtle" />
          <select
            aria-label={field.label}
            disabled={!allowed}
            value={typeof v === 'string' ? v : ''}
            onChange={(e) => s.onOps([setOp(item, field.key, e.target.value || null)])}
            className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default"
          >
            <option value="">Nobody</option>
            {s.people.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.userId === s.me ? `${p.displayName} (you)` : p.displayName}
              </option>
            ))}
          </select>
        </label>
      );
    }
    case 'date': {
      const today = new Date().toISOString().slice(0, 10);
      const late = typeof v === 'string' && v && v < today && item.cells.done !== true;
      return (
        <label className={cn(chip, late ? TONE.danger : TONE.neutral)}>
          <span className="text-text-subtle">{field.label}</span>
          <input
            type="date"
            aria-label={field.label}
            disabled={!allowed}
            value={typeof v === 'string' ? v : ''}
            onChange={(e) => s.onOps([setOp(item, field.key, e.target.value || null)])}
            className="bg-transparent text-meta text-text outline-none [color-scheme:light] dark:[color-scheme:dark]"
          />
        </label>
      );
    }
    case 'enum': {
      const opt = field.options?.find((o) => o.value === v);
      return (
        <label className={cn(chip, TONE[opt?.tone ?? 'neutral'], 'relative pr-6')}>
          <span>{opt?.label ?? field.label}</span>
          <ChevronDown className="pointer-events-none absolute right-1.5 size-3.5 text-text-subtle" />
          <select
            aria-label={field.label}
            disabled={!allowed}
            value={typeof v === 'string' ? v : ''}
            onChange={(e) => s.onOps([setOp(item, field.key, e.target.value)])}
            className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default"
          >
            {!opt ? <option value="">{field.label}</option> : null}
            {field.options?.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      );
    }
    case 'bool':
      return (
        <label className={cn(chip, TONE.neutral, 'cursor-pointer')}>
          <input
            type="checkbox"
            disabled={!allowed}
            checked={v === true}
            onChange={(e) => s.onOps([setOp(item, field.key, e.target.checked)])}
            className="accent-[var(--sc-accent)]"
          />
          {field.label}
        </label>
      );
    case 'text':
    case 'longtext':
    case 'number':
      return (
        <div className={cn(!compact && 'rounded-md border border-border bg-surface px-2.5 py-1.5')}>
          <LoopText
            label={field.label}
            value={str(v)}
            version={item.v[field.key] ?? 0}
            readOnly={!allowed}
            multiline={field.kind === 'longtext'}
            placeholder={field.placeholder ?? field.label}
            className="text-label"
            onCommit={(val, base) => s.onOps([setOp(item, field.key, val, base)])}
          />
        </div>
      );
  }
}

// ---------------------------------------------------------------- cards (tasks, Q&A, notes…)

function CardsBody(s: Shared) {
  const { view, onOps, can, reg } = s;
  const info = LOOP_COMPONENTS[view.type];
  const [open, setOpen] = React.useState<Set<string>>(new Set());
  const primary = info.fields.find((f) => f.primary) ?? info.fields[0]!;
  const chips = info.fields.filter(
    (f) => f.kind === 'user' || f.kind === 'date' || f.kind === 'enum',
  );
  const longs = info.fields.filter((f) => f.kind === 'longtext');
  const hasDone = info.fields.some((f) => f.key === 'done');
  const tasks = view.type === 'tasks';
  return (
    <ul className="flex flex-col gap-1.5">
      {view.items.map((it, i) => {
        const done = it.cells.done === true;
        const expanded = open.has(it.id);
        // A task keeps its notes under Details (the button says how many are filled in).
        const shownLongs = longs.filter(() => !tasks || expanded);
        const filled = tasks ? longs.filter((f) => str(it.cells[f.key])).length : 0;
        return (
          <li
            key={it.id}
            className="group/item sc-loop-row rounded-lg border border-border bg-surface/50 p-2.5"
            data-testid="loop-card-item"
          >
            <div className="flex items-start gap-2">
              {hasDone ? (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={done}
                  aria-label={`Mark “${str(it.cells[primary.key]) || 'task'}” ${done ? 'not done' : 'done'}`}
                  disabled={!can(setOp(it, 'done', !done))}
                  onClick={() => onOps([setOp(it, 'done', !done)])}
                  className={cn(
                    'mt-1 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                    done
                      ? 'border-success bg-success text-white'
                      : 'border-border-strong hover:border-accent',
                  )}
                  data-testid="loop-check"
                >
                  {done ? <Check className="size-3.5" strokeWidth={3} /> : null}
                </button>
              ) : null}
              <div className="min-w-0 flex-1">
                <LoopText
                  label={primary.label}
                  inputRef={reg(it.id)}
                  value={str(it.cells[primary.key])}
                  version={it.v[primary.key] ?? 0}
                  readOnly={!can(setOp(it, primary.key, ''))}
                  placeholder={primary.placeholder}
                  className={cn('font-semibold', done && 'text-text-subtle line-through')}
                  onCommit={(v, base) => onOps([setOp(it, primary.key, v, base)])}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      !e.shiftKey &&
                      can({ op: 'insert', item: 'x', after: null })
                    ) {
                      e.preventDefault();
                      s.add(it.id);
                    }
                  }}
                />
                {chips.length ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {chips.map((f) => (
                      <FieldInput key={f.key} s={s} item={it} field={f} compact />
                    ))}
                    {tasks ? (
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() =>
                          setOpen((o) => {
                            const n = new Set(o);
                            if (n.has(it.id)) n.delete(it.id);
                            else n.add(it.id);
                            return n;
                          })
                        }
                        className="inline-flex min-h-8 items-center gap-1 rounded-full px-2 text-meta text-text-muted hover:bg-surface hover:text-text"
                      >
                        <ChevronRight
                          className={cn('size-3.5 transition-transform', expanded && 'rotate-90')}
                        />
                        Details{filled && !expanded ? ` · ${filled}` : ''}
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {shownLongs.length ? (
                  <div className="mt-2 flex flex-col gap-1.5">
                    {shownLongs.map((f) => (
                      <FieldInput key={f.key} s={s} item={it} field={f} />
                    ))}
                  </div>
                ) : null}
              </div>
              <ItemMenu s={s} item={it} index={i} label={info.addLabel.replace(/^Add /, '')} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------- tables

function TableBody(s: Shared) {
  const { view, onOps, can } = s;
  const fields = loopFields(view);
  const real = view.type === 'table';
  const editable = can({ op: 'insert', item: 'x', after: null });
  const canCols = real && can({ op: 'col_add', col: 'x', name: '', after: null });
  const [widths, setWidths] = React.useState<Record<string, number>>({});
  const [copied, setCopied] = React.useState(false);

  const paste =
    (rowIndex: number, colIndex: number) => (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const text = e.clipboardData.getData('text/plain');
      if (!editable || (!text.includes('\t') && !text.includes('\n'))) return;
      e.preventDefault();
      const grid = parsePastedGrid(text).slice(0, 200);
      const ops: LoopOp[] = [];
      const cols = [...fields];
      const need = colIndex + Math.max(...grid.map((r) => r.length)) - cols.length;
      if (real)
        for (let k = 0; k < need && cols.length < 20; k++) {
          const id = loopId();
          ops.push({
            op: 'col_add',
            col: id,
            name: `Column ${cols.length + 1}`,
            after: cols.at(-1)?.key ?? null,
          });
          cols.push({ key: id, label: '', kind: 'text' });
        }
      let after = view.items[rowIndex - 1]?.id ?? null;
      grid.forEach((row, r) => {
        const target = view.items[rowIndex + r];
        const cells: Record<string, LoopCell> = {};
        row.forEach((val, c) => {
          const f = cols[colIndex + c];
          if (f && (f.kind === 'text' || f.kind === 'number' || f.kind === 'longtext'))
            cells[f.key] = val;
        });
        if (target) {
          for (const [k, v] of Object.entries(cells))
            ops.push({ op: 'set', item: target.id, key: k, value: v });
          after = target.id;
        } else {
          const id = loopId();
          ops.push({ op: 'insert', item: id, after, cells });
          after = id;
        }
      });
      onOps(ops.slice(0, 100));
    };

  const resize = (colId: string, start: number) => (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    let w = start;
    const move = (ev: PointerEvent) => {
      w = Math.max(60, Math.min(600, Math.round(start + ev.clientX - x0)));
      setWidths((m) => ({ ...m, [colId]: w }));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      onOps([{ op: 'col_set', col: colId, width: w }]);
      setWidths((m) => {
        const n = { ...m };
        delete n[colId];
        return n;
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="sc-loop-table scroll-fade-x max-w-full overflow-x-auto rounded-lg border border-border">
        <table className="w-max min-w-full border-collapse text-label">
          <thead>
            <tr className="bg-surface">
              <th className="w-8 border-b border-border" aria-label="Row" />
              {fields.map((f, ci) => {
                const col = view.columns.find((c) => c.id === f.key);
                const w = widths[f.key] ?? col?.width ?? (f.kind === 'longtext' ? 240 : 160);
                return (
                  <th
                    key={f.key}
                    scope="col"
                    style={{ width: w, minWidth: w, maxWidth: w }}
                    className="relative border-b border-l border-border p-0 text-left font-semibold"
                  >
                    <div className="flex items-start gap-0.5 px-2 py-1.5">
                      {real ? (
                        <LoopText
                          label={`Column ${ci + 1} name`}
                          value={f.label}
                          version={0}
                          readOnly={!canCols}
                          placeholder={`Column ${ci + 1}`}
                          className="font-semibold"
                          onCommit={(v) => onOps([{ op: 'col_set', col: f.key, name: v }])}
                        />
                      ) : (
                        <span className="flex-1 py-0.5">{f.label}</span>
                      )}
                      {editable ? (
                        <LoopMenu
                          label={`${f.label || `Column ${ci + 1}`} options`}
                          trigger={<ChevronDown className="size-3.5" />}
                        >
                          {(close) => (
                            <>
                              <MenuItem
                                icon={ArrowDownAZ}
                                onClick={() => (
                                  onOps([{ op: 'sort', key: f.key, dir: 'asc' }]),
                                  close()
                                )}
                              >
                                Sort A to Z
                              </MenuItem>
                              <MenuItem
                                icon={ArrowUpAZ}
                                onClick={() => (
                                  onOps([{ op: 'sort', key: f.key, dir: 'desc' }]),
                                  close()
                                )}
                              >
                                Sort Z to A
                              </MenuItem>
                              {canCols ? (
                                <>
                                  <MenuItem
                                    icon={Plus}
                                    onClick={() => {
                                      onOps([
                                        {
                                          op: 'col_add',
                                          col: loopId(),
                                          name: '',
                                          after: ci === 0 ? null : fields[ci - 1]!.key,
                                        },
                                      ]);
                                      close();
                                    }}
                                  >
                                    Insert column left
                                  </MenuItem>
                                  <MenuItem
                                    icon={Plus}
                                    onClick={() => {
                                      onOps([
                                        { op: 'col_add', col: loopId(), name: '', after: f.key },
                                      ]);
                                      close();
                                    }}
                                  >
                                    Insert column right
                                  </MenuItem>
                                  <MenuItem
                                    icon={Columns3}
                                    onClick={() => {
                                      onOps([
                                        {
                                          op: 'col_set',
                                          col: f.key,
                                          kind: col?.kind === 'number' ? 'text' : 'number',
                                        },
                                      ]);
                                      close();
                                    }}
                                  >
                                    {col?.kind === 'number'
                                      ? 'Make it a text column'
                                      : 'Make it a number column'}
                                  </MenuItem>
                                  <MenuItem
                                    icon={ArrowUp}
                                    disabled={ci === 0}
                                    onClick={() => {
                                      onOps([
                                        {
                                          op: 'col_move',
                                          col: f.key,
                                          after: ci >= 2 ? fields[ci - 2]!.key : null,
                                        },
                                      ]);
                                      close();
                                    }}
                                  >
                                    Move left
                                  </MenuItem>
                                  <MenuItem
                                    icon={ArrowDown}
                                    disabled={ci === fields.length - 1}
                                    onClick={() => {
                                      onOps([
                                        { op: 'col_move', col: f.key, after: fields[ci + 1]!.key },
                                      ]);
                                      close();
                                    }}
                                  >
                                    Move right
                                  </MenuItem>
                                  <MenuItem
                                    icon={Trash2}
                                    danger
                                    disabled={fields.length === 1}
                                    onClick={() => {
                                      onOps([{ op: 'col_delete', col: f.key }]);
                                      close();
                                    }}
                                  >
                                    Delete column
                                  </MenuItem>
                                </>
                              ) : null}
                            </>
                          )}
                        </LoopMenu>
                      ) : null}
                    </div>
                    {canCols ? (
                      <span
                        role="separator"
                        aria-label={`Resize ${f.label || `column ${ci + 1}`}`}
                        onPointerDown={resize(f.key, w)}
                        className="absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize touch-none hover:bg-accent/30"
                      />
                    ) : null}
                  </th>
                );
              })}
              {canCols ? (
                <th className="w-10 border-b border-l border-border">
                  <button
                    type="button"
                    aria-label="Add column"
                    onClick={() =>
                      onOps([
                        {
                          op: 'col_add',
                          col: loopId(),
                          name: '',
                          after: fields.at(-1)?.key ?? null,
                        },
                      ])
                    }
                    className="flex size-9 items-center justify-center text-text-muted hover:bg-surface-raised hover:text-text"
                  >
                    <Plus className="size-4" />
                  </button>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {view.items.map((it, ri) => (
              <tr key={it.id} className="group/item sc-loop-row hover:bg-surface/50">
                <td className="border-t border-border p-0 text-center align-top text-meta text-text-subtle">
                  <div className="flex items-center justify-center">
                    <span className="py-2 group-hover/item:hidden">{ri + 1}</span>
                    <span className="hidden group-hover/item:block focus-within:block">
                      <ItemMenu s={s} item={it} index={ri} label={`Row ${ri + 1}`} />
                    </span>
                  </div>
                </td>
                {fields.map((f, ci) => (
                  <td key={f.key} className="border-l border-t border-border px-2 py-1.5 align-top">
                    {f.kind === 'text' || f.kind === 'number' || f.kind === 'longtext' ? (
                      <LoopText
                        label={`${f.label || `Column ${ci + 1}`}, row ${ri + 1}`}
                        testId="loop-cell"
                        value={str(it.cells[f.key])}
                        version={it.v[f.key] ?? 0}
                        readOnly={!can(setOp(it, f.key, ''))}
                        multiline={f.kind === 'longtext'}
                        className={cn(f.kind === 'number' && 'text-right tabular-nums')}
                        onPaste={paste(ri, ci)}
                        onCommit={(v, base) => onOps([setOp(it, f.key, v, base)])}
                        onKeyDown={(e) => {
                          if (
                            e.key === 'Enter' &&
                            !e.shiftKey &&
                            ri === view.items.length - 1 &&
                            editable
                          ) {
                            e.preventDefault();
                            s.add(it.id);
                          }
                        }}
                      />
                    ) : (
                      <FieldInput s={s} item={it} field={f} compact />
                    )}
                  </td>
                ))}
                {canCols ? <td className="border-l border-t border-border" /> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {editable ? (
          <button
            type="button"
            onClick={() => s.add(undefined, view.type === 'status' ? { status: 'green' } : {})}
            className="flex min-h-9 items-center gap-1.5 rounded-md px-2 text-label text-text-muted hover:bg-surface hover:text-text"
            data-testid="loop-add-row"
          >
            <Rows3 className="size-4" /> Add row
          </button>
        ) : null}
        {real ? (
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(loopTableToText(view)).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
            className="flex min-h-9 items-center gap-1.5 rounded-md px-2 text-label text-text-muted hover:bg-surface hover:text-text"
          >
            {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
            {copied ? 'Copied' : 'Copy table'}
          </button>
        ) : null}
        {editable && real ? (
          <span className="text-meta text-text-subtle">
            Paste rows from a spreadsheet into any cell
          </span>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- voting

function VotingBody(s: Shared) {
  const { view, me, onOps, can, mode } = s;
  const v = view.voting!;
  const closed = !!v.closedAt;
  const mine =
    s.myVote ??
    Object.entries(v.voters)
      .filter(([, users]) => users.includes(me))
      .map(([o]) => o);
  const voted = mine.length > 0;
  const showCounts =
    mode === 'live' &&
    v.counts !== null &&
    (v.showResults === 'always' || closed || (v.showResults === 'after_vote' && voted));
  const counts = v.counts ?? {};
  const max = Math.max(1, ...Object.values(counts));
  const top = Math.max(0, ...Object.values(counts));
  const canVote =
    mode === 'live' && !closed && can({ op: 'vote', options: [] }) && (!voted || v.allowChange);
  const canAddOption = can({ op: 'insert', item: 'x', after: null }) && !closed;
  const pick = (id: string) => {
    if (!canVote) return;
    const next = v.multiple
      ? mine.includes(id)
        ? mine.filter((x) => x !== id)
        : [...mine, id]
      : mine.includes(id)
        ? []
        : [id];
    onOps([{ op: 'vote', options: next }]);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <ul
        className="flex flex-col gap-1.5"
        role={v.multiple ? 'group' : 'radiogroup'}
        aria-label="Options"
      >
        {view.items.map((it, i) => {
          const picked = mine.includes(it.id);
          const n = counts[it.id] ?? 0;
          const winner = closed && showCounts && top > 0 && n === top;
          const voters = v.voters[it.id] ?? [];
          return (
            <li
              key={it.id}
              className={cn(
                'group/item sc-loop-row relative flex items-center gap-2 overflow-hidden rounded-lg border px-2.5 py-1.5',
                picked ? 'border-accent' : 'border-border',
                winner && 'border-success',
              )}
              data-testid="loop-option"
            >
              {showCounts ? (
                <span
                  aria-hidden
                  className={cn(
                    'absolute inset-y-0 left-0 transition-[width] duration-500 motion-reduce:transition-none',
                    winner ? 'bg-success/15' : picked ? 'bg-accent-soft' : 'bg-surface',
                  )}
                  style={{ width: `${(n / max) * 100}%` }}
                />
              ) : null}
              <button
                type="button"
                role={v.multiple ? 'checkbox' : 'radio'}
                aria-checked={picked}
                aria-label={`Vote for “${str(it.cells.text) || `option ${i + 1}`}”`}
                disabled={!canVote}
                onClick={() => pick(it.id)}
                className={cn(
                  'relative flex size-5 shrink-0 items-center justify-center border transition-colors',
                  v.multiple ? 'rounded' : 'rounded-full',
                  picked ? 'border-accent bg-accent text-accent-fg' : 'border-border-strong',
                  canVote && 'hover:border-accent',
                )}
                data-testid="loop-vote"
              >
                {picked ? <Check className="size-3.5" strokeWidth={3} /> : null}
              </button>
              <div className="relative min-w-0 flex-1">
                <LoopText
                  label={`Option ${i + 1}`}
                  inputRef={s.reg(it.id)}
                  value={str(it.cells.text)}
                  version={it.v.text ?? 0}
                  readOnly={!can(setOp(it, 'text', '')) || closed}
                  placeholder={`Option ${i + 1}`}
                  onCommit={(val, base) => onOps([setOp(it, 'text', val, base)])}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && canAddOption) {
                      e.preventDefault();
                      s.add(it.id);
                    }
                  }}
                />
              </div>
              {showCounts ? (
                <span className="relative flex shrink-0 items-center gap-1.5 text-meta text-text-muted">
                  {!v.anonymous && voters.length ? (
                    <span className="flex -space-x-1.5">
                      {voters.slice(0, 3).map((u) => (
                        <Avatar
                          key={u}
                          name={s.people.find((p) => p.userId === u)?.displayName ?? 'Someone'}
                          src={s.avatarSrc?.(u)}
                          size="xs"
                        />
                      ))}
                    </span>
                  ) : null}
                  <span className="tabular-nums" data-testid="loop-vote-count">
                    {n}
                  </span>
                  {winner ? <span className="font-semibold text-success">Winner</span> : null}
                </span>
              ) : null}
              <span className="relative">
                <ItemMenu s={s} item={it} index={i} label="Option" />
              </span>
            </li>
          );
        })}
      </ul>
      {canAddOption ? (
        <button
          type="button"
          onClick={() => s.add(undefined, { text: '' })}
          className="flex min-h-9 items-center gap-1.5 self-start rounded-md px-2 text-label text-text-muted hover:bg-surface hover:text-text"
          data-testid="loop-add"
        >
          <Plus className="size-4" /> Add option
        </button>
      ) : null}
      <p className="flex flex-wrap items-center gap-x-2 text-meta text-text-subtle">
        <span>{v.multiple ? 'Choose any' : 'Choose one'}</span>
        {v.anonymous ? (
          <span className="inline-flex items-center gap-1">
            <Lock className="size-3" /> Anonymous
          </span>
        ) : null}
        {!v.allowChange ? <span>Votes are final</span> : null}
        {mode === 'live' ? (
          <span data-testid="loop-total-votes">
            {v.totalVoters} vote{v.totalVoters === 1 ? '' : 's'}
          </span>
        ) : null}
        {mode === 'live' && !showCounts && !closed ? (
          <span>
            {v.showResults === 'after_close'
              ? 'Results show when voting closes'
              : 'Vote to see the results'}
          </span>
        ) : null}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- forms

function FormBody(s: Shared) {
  const { view, me, onOps, can, mode } = s;
  const f = view.form!;
  const closed = !!f.closedAt;
  const editor = can({ op: 'insert', item: 'x', after: null });
  const [editing, setEditing] = React.useState(mode === 'draft');
  const [answers, setAnswers] = React.useState<Record<string, string>>(s.myAnswers ?? {});
  React.useEffect(() => {
    if (s.myAnswers) setAnswers(s.myAnswers);
  }, [s.myAnswers]);
  const answered = f.respondents.includes(me);
  const all = f.responses ?? s.answers ?? null;
  if (editing && editor)
    return (
      <div className="flex flex-col gap-2">
        <CardsBody {...s} />
        {mode === 'live' ? (
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="self-start text-label text-accent hover:underline"
          >
            Done editing questions
          </button>
        ) : null}
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      {view.items.map((q) => {
        const kind = str(q.cells.kind) || 'short';
        const label = str(q.cells.question) || 'Question';
        const val = answers[q.id] ?? '';
        const disabled =
          closed || (answered && !f.allowChange) || !can({ op: 'respond', answers: {} });
        const set = (x: string) => setAnswers((a) => ({ ...a, [q.id]: x }));
        return (
          <div key={q.id} className="flex flex-col gap-1">
            <span className="text-label font-semibold text-text">
              {label}
              {q.cells.required === true ? <span className="text-danger"> *</span> : null}
            </span>
            {kind === 'choice' || kind === 'yes_no' ? (
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
                {(kind === 'yes_no' ? ['yes', 'no'] : loopChoices(q)).map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={val === c}
                    disabled={disabled}
                    onClick={() => set(val === c ? '' : c)}
                    className={cn(
                      'min-h-8 rounded-full border px-3 text-label',
                      val === c
                        ? 'border-accent bg-accent-soft'
                        : 'border-border hover:border-border-strong',
                    )}
                  >
                    {kind === 'yes_no' ? (c === 'yes' ? 'Yes' : 'No') : c}
                  </button>
                ))}
              </div>
            ) : (
              <input
                type={kind === 'number' ? 'number' : kind === 'date' ? 'date' : 'text'}
                aria-label={label}
                disabled={disabled}
                value={val}
                onChange={(e) => set(e.target.value)}
                className="min-h-9 rounded-md border border-border bg-surface px-2.5 text-label text-text outline-none focus:border-accent"
              />
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-2">
        {!closed && can({ op: 'respond', answers: {} }) && (!answered || f.allowChange) ? (
          <button
            type="button"
            onClick={() => onOps([{ op: 'respond', answers }])}
            className="min-h-9 rounded-md bg-accent px-3.5 text-label text-accent-fg hover:bg-accent-hover"
            data-testid="loop-form-submit"
          >
            {answered ? 'Update my answers' : 'Submit'}
          </button>
        ) : null}
        {answered ? <span className="text-meta text-success">You answered</span> : null}
        <span className="text-meta text-text-subtle">
          {f.respondents.length} answer{f.respondents.length === 1 ? '' : 's'}
          {closed ? ' · Closed' : ''}
        </span>
        {editor && !closed ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-label text-accent hover:underline"
          >
            Edit questions
          </button>
        ) : null}
      </div>
      {all && all.length ? (
        <details className="rounded-lg border border-border p-2.5">
          <summary className="cursor-pointer text-label font-semibold">
            See answers ({all.length})
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            {view.items.map((q) => {
              const kind = str(q.cells.kind);
              const vals = all.map((r) => r.answers[q.id]).filter(Boolean) as string[];
              const tally = kind === 'choice' || kind === 'yes_no';
              const counts = vals.reduce<Record<string, number>>(
                (m, x) => ((m[x] = (m[x] ?? 0) + 1), m),
                {},
              );
              return (
                <div key={q.id}>
                  <div className="text-label font-semibold">{str(q.cells.question)}</div>
                  {tally ? (
                    <ul className="text-meta text-text-muted">
                      {Object.entries(counts).map(([k, n]) => (
                        <li key={k}>
                          {k}: {n}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <ul className="list-disc pl-5 text-meta text-text-muted">
                      {all.map((r) =>
                        r.answers[q.id] ? (
                          <li key={r.userId}>
                            {s.people.find((p) => p.userId === r.userId)?.displayName ?? 'Someone'}:{' '}
                            {r.answers[q.id]}
                          </li>
                        ) : null,
                      )}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </details>
      ) : null}
    </div>
  );
}
