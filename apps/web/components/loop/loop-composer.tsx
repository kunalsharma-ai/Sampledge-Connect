'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  LayoutTemplate,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  SendHorizontal,
  Settings2,
  Trash2,
} from 'lucide-react';
import {
  LOOP_COMPONENTS,
  LOOP_MAIN_TYPES,
  LOOP_MAX_TITLE,
  LOOP_MORE_TYPES,
  LOOP_TEMPLATES,
  applyLoopOps,
  loopDraftFromText,
  loopId,
  loopRecordFromDraft,
  newLoopDraft,
  publicLoop,
  type LoopDraft,
  type LoopOp,
  type LoopRecord,
  type LoopType,
} from '@sampledge/contracts';
import { Tooltip, cn } from '@sampledge/ui';
import { loadLoopDraft, saveLoopDraft } from '@/lib/loop';
import { LoopEditor, type LoopPerson } from './loop-editor';
import { LoopMark, LoopMenu, LoopTypeIcon, MenuItem } from './loop-parts';
import { LoopSettings } from './loop-settings';

function toRecord(d: LoopDraft, me: string): LoopRecord {
  return loopRecordFromDraft(d, { componentId: 'draft', userId: me, now: new Date() });
}

export function recordToDraft(r: LoopRecord): LoopDraft {
  return {
    type: r.type,
    title: r.title,
    columns: r.columns,
    items: r.items.map((i) => ({ id: i.id, cells: i.cells, indent: i.indent })),
    bullet: r.bullet,
    permissions: r.permissions,
    ...(r.voting
      ? {
          voting: {
            multiple: r.voting.multiple,
            anonymous: r.voting.anonymous,
            allowChange: r.voting.allowChange,
            showResults: r.voting.showResults,
            addOptions: r.voting.addOptions,
            deadline: r.voting.deadline,
          },
        }
      : {}),
    ...(r.form
      ? {
          form: {
            results: r.form.results,
            allowChange: r.form.allowChange,
            deadline: r.form.deadline,
          },
        }
      : {}),
  };
}

/** Is there anything in it worth keeping? */
function hasContent(r: LoopRecord): boolean {
  if (r.title.trim()) return true;
  return r.items.some((i) =>
    Object.entries(i.cells).some(
      ([k, v]) =>
        typeof v === 'string' &&
        v.trim() &&
        k !== 'kind' &&
        k !== 'status' &&
        k !== 'priority' &&
        k !== 'state',
    ),
  );
}

/** Lines typed before picking a type become the new component's items. */
function draftFromLines(type: LoopType, text: string, title: string): LoopDraft {
  const d = newLoopDraft(type);
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return { ...d, title: title || d.title };
  const key = LOOP_COMPONENTS[type].fields.find((f) => f.primary)?.key ?? 'text';
  const first = d.items[0]?.cells ?? {};
  const items =
    type === 'table'
      ? lines.map((l) => ({
          id: loopId(),
          indent: 0,
          cells: Object.fromEntries(d.columns.map((c, i) => [c.id, i === 0 ? l : ''])),
        }))
      : lines.map((l) => ({ id: loopId(), indent: 0, cells: { ...first, [key]: l } }));
  return { ...d, title: title || d.title, items };
}

/**
 * The Loop editor inside the message box: pick a component (or start typing), shape it, set who
 * can edit, and send it as its own message. The draft is kept per chat on this device.
 */
export function LoopComposer({
  conversationId,
  me,
  people,
  offline,
  initialType,
  onSend,
  onClose,
  avatarSrc,
}: {
  conversationId: string;
  me: string;
  people: LoopPerson[];
  offline: boolean;
  initialType?: LoopType | null;
  onSend: (draft: LoopDraft) => Promise<void>;
  onClose: () => void;
  avatarSrc?: (userId: string) => string | undefined;
}) {
  const [record, setRecord] = React.useState<LoopRecord | null>(() => {
    const saved = loadLoopDraft(conversationId);
    try {
      if (saved) return toRecord(saved, me);
      if (initialType) return toRecord(newLoopDraft(initialType), me);
    } catch {
      /* a broken saved draft starts fresh */
    }
    return null;
  });
  const [title, setTitle] = React.useState(record?.title ?? '');
  const [freeText, setFreeText] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [settings, setSettings] = React.useState(false);
  const [open, setOpen] = React.useState(true);
  const [big, setBig] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [switchTo, setSwitchTo] = React.useState<{ type: LoopType; draft?: LoopDraft } | null>(
    null,
  );
  const titleRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    saveLoopDraft(conversationId, record ? recordToDraft({ ...record, title }) : null);
  }, [record, title, conversationId]);

  // Always from the latest draft: a text box saving on blur must not undo a change made since.
  const latest = React.useRef(record);
  latest.current = record;
  const apply = (ops: LoopOp[]) => {
    const cur = latest.current;
    if (!cur) return;
    try {
      const next = applyLoopOps(cur, ops, me, new Date()).record;
      latest.current = next;
      setRecord(next);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const start = (d: LoopDraft) => {
    setRecord(toRecord(d, me));
    if (!title && d.title) setTitle(d.title);
    setFreeText('');
    setSwitchTo(null);
    setError(null);
  };

  /** Inserting a component: straight in when the box is free, a friendly choice when it isn't. */
  const insert = (type: LoopType, draft?: LoopDraft) => {
    if (record && hasContent({ ...record, title }) && (record.type !== type || draft)) {
      setSwitchTo({ type, draft });
      return;
    }
    start(draft ?? draftFromLines(type, freeText, title));
  };

  const send = async (then?: { type: LoopType; draft?: LoopDraft }) => {
    if (busy) return;
    const d = record
      ? recordToDraft({ ...record, title: title.trim().slice(0, LOOP_MAX_TITLE) })
      : freeText.trim()
        ? { ...loopDraftFromText(freeText), title: title.trim() }
        : null;
    if (!d) return;
    setBusy(true);
    try {
      await onSend(d);
      saveLoopDraft(conversationId, null);
      setTitle('');
      setFreeText('');
      setSwitchTo(null);
      if (then) setRecord(toRecord(then.draft ?? newLoopDraft(then.type), me));
      else {
        setRecord(null);
        onClose();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const discard = () => {
    saveLoopDraft(conversationId, null);
    setRecord(null);
    onClose();
  };

  const view = record ? publicLoop({ ...record, title }) : null;
  const info = record ? LOOP_COMPONENTS[record.type] : null;
  const canSend = !busy && (!!record || !!freeText.trim());

  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.18 }}
      className="sc-loop-composer rounded-xl border-2 border-accent/50 bg-surface-raised shadow-lg"
      data-testid="loop-composer"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void send();
        }
      }}
    >
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <LoopMark />
        <div className="min-w-0 flex-1">
          <div className="text-meta font-semibold uppercase tracking-wide text-accent">
            Loop component
          </div>
          <div className="truncate text-meta text-text-subtle">
            {info
              ? `${info.title} · everyone in this chat edits it live`
              : 'Live content everyone in this chat can edit'}
          </div>
        </div>
        {record ? (
          <Tooltip content="Who can edit and rules" side="top">
            <button
              type="button"
              aria-label="Component settings"
              aria-expanded={settings}
              onClick={() => setSettings((x) => !x)}
              className={cn(
                'flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface hover:text-text',
                settings && 'bg-surface text-text',
              )}
            >
              <Settings2 className="size-4" />
            </button>
          </Tooltip>
        ) : null}
        <Tooltip content={big ? 'Smaller' : 'Expand'} side="top">
          <button
            type="button"
            aria-label={big ? 'Make the editor smaller' : 'Expand the editor'}
            onClick={() => {
              setBig((b) => !b);
              setOpen(true);
            }}
            className="hidden size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface hover:text-text sm:flex"
          >
            {big ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </button>
        </Tooltip>
        <Tooltip content={open ? 'Collapse' : 'Show'} side="top">
          <button
            type="button"
            aria-label={open ? 'Collapse the editor' : 'Show the editor'}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface hover:text-text"
          >
            <ChevronDown className={cn('size-4 transition-transform', !open && '-rotate-90')} />
          </button>
        </Tooltip>
        <Tooltip content="Delete component" side="top">
          <button
            type="button"
            aria-label="Delete component"
            onClick={discard}
            className="flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-danger/10 hover:text-danger"
            data-testid="loop-discard"
          >
            <Trash2 className="size-4" />
          </button>
        </Tooltip>
      </div>
      <div className="px-3 pt-2">
        <input
          ref={titleRef}
          value={title}
          maxLength={LOOP_MAX_TITLE}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={record?.type === 'voting' ? 'Ask a question' : 'Title'}
          aria-label="Title"
          className="w-full bg-transparent text-title font-semibold text-text outline-none placeholder:text-text-subtle"
          data-testid="loop-title"
        />
      </div>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className={cn('overflow-y-auto px-3 py-2', big ? 'max-h-[65vh]' : 'max-h-[38vh]')}>
              {settings && view ? (
                <div className="mb-2">
                  <LoopSettings
                    view={view}
                    me={me}
                    people={people}
                    onOps={apply}
                    avatarSrc={avatarSrc}
                  />
                </div>
              ) : null}
              {switchTo ? (
                <div
                  className="mb-2 rounded-lg border border-accent/40 bg-accent-soft p-3"
                  role="status"
                  data-testid="loop-occupied"
                >
                  <p className="text-label text-text">
                    This message already holds a {info?.title.toLowerCase()}. Each message carries
                    one component, and you can send as many component messages as you like.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void send(switchTo)}
                      disabled={busy}
                      className="min-h-9 rounded-md bg-accent px-3 text-label text-accent-fg hover:bg-accent-hover"
                    >
                      Send this, then start a {LOOP_COMPONENTS[switchTo.type].title.toLowerCase()}
                    </button>
                    <button
                      type="button"
                      onClick={() => start(switchTo.draft ?? newLoopDraft(switchTo.type))}
                      className="min-h-9 rounded-md border border-border bg-surface px-3 text-label text-text hover:border-border-strong"
                    >
                      Replace it
                    </button>
                    <button
                      type="button"
                      onClick={() => setSwitchTo(null)}
                      className="min-h-9 rounded-md px-3 text-label text-text-muted hover:bg-surface"
                    >
                      Keep editing
                    </button>
                  </div>
                </div>
              ) : null}
              {view ? (
                <LoopEditor
                  view={view}
                  me={me}
                  people={people}
                  onOps={apply}
                  mode="draft"
                  avatarSrc={avatarSrc}
                />
              ) : (
                <textarea
                  value={freeText}
                  onChange={(e) => setFreeText(e.target.value)}
                  rows={3}
                  autoFocus
                  aria-label="Loop content"
                  placeholder="Share your ideas. Start typing or insert a template."
                  className="block w-full resize-none bg-transparent text-message text-text outline-none placeholder:text-text-subtle"
                  data-testid="loop-free-text"
                />
              )}
              {error ? (
                <p className="mt-1 text-meta text-danger" role="alert">
                  {error}
                </p>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <div className="flex flex-wrap items-center gap-1 border-t border-border px-2 py-1.5">
        <div
          className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5"
          role="toolbar"
          aria-label="Insert a component"
        >
          {LOOP_MAIN_TYPES.map((t) => (
            <Tooltip
              key={t}
              content={`${LOOP_COMPONENTS[t].title}: ${LOOP_COMPONENTS[t].description}`}
              side="top"
            >
              <button
                type="button"
                aria-label={`Insert ${LOOP_COMPONENTS[t].title}`}
                aria-pressed={record?.type === t}
                onClick={() => insert(t)}
                className={cn(
                  'flex min-h-9 items-center gap-1.5 rounded-md px-2 text-label text-text-muted hover:bg-surface hover:text-text',
                  record?.type === t && 'bg-accent-soft text-text',
                )}
                data-testid={`loop-insert-${t}`}
              >
                <LoopTypeIcon icon={LOOP_COMPONENTS[t].icon} />
                <span className="hidden lg:inline">{LOOP_COMPONENTS[t].title}</span>
              </button>
            </Tooltip>
          ))}
          <LoopMenu
            label="More components"
            align="left"
            testId="loop-more"
            trigger={<MoreHorizontal className="size-4" />}
          >
            {(close) => (
              <div className="max-h-80 overflow-y-auto">
                {LOOP_MORE_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      insert(t);
                      close();
                    }}
                    className="flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-surface-raised"
                  >
                    <LoopTypeIcon icon={LOOP_COMPONENTS[t].icon} className="mt-0.5 text-accent" />
                    <span>
                      <span className="block text-label text-text">{LOOP_COMPONENTS[t].title}</span>
                      <span className="block text-meta text-text-subtle">
                        {LOOP_COMPONENTS[t].description}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </LoopMenu>
          <LoopMenu
            label="Templates"
            align="left"
            testId="loop-templates"
            trigger={<LayoutTemplate className="size-4" />}
          >
            {(close) => (
              <div className="max-h-80 w-72 overflow-y-auto">
                <div className="px-2.5 pb-1 pt-1.5 text-meta font-semibold uppercase tracking-wide text-text-subtle">
                  Templates
                </div>
                {LOOP_TEMPLATES.map((tpl) => (
                  <MenuItem
                    key={tpl.id}
                    onClick={() => {
                      insert(tpl.type, tpl.build());
                      close();
                    }}
                  >
                    <span className="flex items-start gap-2.5">
                      <LoopTypeIcon
                        icon={LOOP_COMPONENTS[tpl.type].icon}
                        className="mt-0.5 text-accent"
                      />
                      <span>
                        <span className="block">{tpl.title}</span>
                        <span className="block text-meta text-text-subtle">{tpl.description}</span>
                      </span>
                    </span>
                  </MenuItem>
                ))}
              </div>
            )}
          </LoopMenu>
        </div>
        <span className="hidden text-meta text-text-subtle md:inline">
          {offline ? 'Offline · sends on reconnect' : 'Ctrl+Enter to send'}
        </span>
        <button
          type="button"
          onClick={() => void send()}
          disabled={!canSend}
          aria-label={offline ? 'Queue component' : 'Send component'}
          className="flex h-9 items-center gap-2 rounded-md bg-accent px-3.5 text-label text-accent-fg shadow-sm hover:bg-accent-hover disabled:opacity-40"
          data-testid="loop-send"
        >
          <SendHorizontal className="size-4" />
          <span className="hidden sm:inline">{offline ? 'Queue' : 'Send'}</span>
        </button>
      </div>
    </motion.div>
  );
}
