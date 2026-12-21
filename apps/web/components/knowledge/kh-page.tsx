'use client';
import * as React from 'react';
import { toApiUrl } from '@/lib/config';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  Archive,
  BookOpenText,
  Copy,
  Expand,
  Eye,
  Focus,
  History,
  Lock,
  MoreHorizontal,
  Pin,
  Save,
  Shrink,
  Star,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  KH_COLORS,
  khFileAllowed,
  type KhDoc,
  type KhFile,
  type KhItem,
  type KhPolicy,
} from '@sampledge/contracts';
import { cn, useToast } from '@sampledge/ui';
import { useEngine } from '@/lib/engine';
import {
  relativeTime,
  useKh,
  useKhApi,
  useKhCache,
  useKhPending,
  useKhSaveResults,
} from '@/lib/knowledge';
import { KhFilesContext, khExtensions } from './kh-extensions';
import { KhToolbar } from './kh-toolbar';
import { VersionsDialog } from './kh-versions';

const AUTOSAVE_MS = 1200;
type Mode = 'edit' | 'read' | 'focus';

/**
 * One page or note: title, formatting bar, the text, and a status line with word and character
 * counts and save state. Autosaves 1.2 s after typing stops (queued, so it works offline);
 * Ctrl+S saves now and keeps a version. Full screen, reading mode and distraction-free writing.
 */
export function KhPage({
  itemId,
  policy,
  breadcrumb,
  onGone,
  onDuplicated,
}: {
  itemId: string;
  policy: KhPolicy | undefined;
  breadcrumb?: React.ReactNode;
  onGone?: () => void;
  onDuplicated?: (it: KhItem) => void;
}) {
  const path = `/v1/knowledge/items/${itemId}`;
  const { data: item, loading, error } = useKh<KhItem>(path, { itemId });
  if (!item)
    return (
      <div className="grid flex-1 place-items-center p-8 text-center text-label text-text-muted">
        {loading ? 'Opening…' : (error ?? 'This page isn’t available offline yet.')}
      </div>
    );
  return (
    <KhPageLoaded
      key={itemId}
      item={item}
      path={path}
      policy={policy}
      breadcrumb={breadcrumb}
      onGone={onGone}
      onDuplicated={onDuplicated}
    />
  );
}

function KhPageLoaded({
  item,
  path,
  policy,
  breadcrumb,
  onGone,
  onDuplicated,
}: {
  item: KhItem;
  path: string;
  policy: KhPolicy | undefined;
  breadcrumb?: React.ReactNode;
  onGone?: () => void;
  onDuplicated?: (it: KhItem) => void;
}) {
  const api = useKhApi();
  const cache = useKhCache();
  const { toast } = useToast();
  const { state } = useEngine();
  const online = state.online;
  const id = item.itemId;
  const pending = useKhPending(id);
  const [title, setTitle] = React.useState(item.title);
  const [mode, setMode] = React.useState<Mode>('edit');
  const [full, setFull] = React.useState(false);
  const [versionsOpen, setVersionsOpen] = React.useState(false);
  const [menu, setMenu] = React.useState(false);
  const [conflict, setConflict] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [counts, setCounts] = React.useState({ words: item.words, chars: item.chars });
  const [savedAt, setSavedAt] = React.useState(item.updatedAt);
  const [uploading, setUploading] = React.useState<string | null>(null);
  const baseRev = React.useRef(item.rev);
  const dirty = React.useRef(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const titleTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [files, setFiles] = React.useState<KhFile[]>(item.files);
  React.useEffect(() => setFiles(item.files), [item.files]);
  const urls = React.useMemo(
    () => Object.fromEntries(files.map((f) => [f.fileId, f.url ? toApiUrl(f.url) : null])),
    [files],
  );
  const refreshFiles = React.useCallback(() => {
    void api.files(id).then(setFiles, () => undefined);
  }, [api, id]);
  // Links to pictures last a few minutes: renew them while the page is open.
  React.useEffect(() => {
    if (!files.length || !online) return;
    const t = setInterval(refreshFiles, 8 * 60_000);
    return () => clearInterval(t);
  }, [files.length, online, refreshFiles]);

  const locked = item.locked;
  const editable = mode !== 'read' && !locked && policy?.enabled !== false;

  const editor = useEditor({
    extensions: khExtensions(
      item.kind === 'note' ? 'Write a note…' : 'Start writing on this page…',
    ),
    content: item.content ?? undefined,
    editable,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: 'kh-prose',
        'aria-label': `${item.kind === 'note' ? 'Note' : 'Page'} text`,
        'data-testid': 'kh-editor',
        spellcheck: 'true',
      },
      handleDrop: (_view, event) => {
        const fl = (event as DragEvent).dataTransfer?.files;
        if (!fl?.length) return false;
        event.preventDefault();
        void uploadFiles([...fl]);
        return true;
      },
      handlePaste: (_view, event) => {
        const fl = event.clipboardData?.files;
        if (!fl?.length) return false;
        void uploadFiles([...fl]);
        return true;
      },
    },
    onUpdate: ({ editor: e }) => {
      dirty.current = true;
      scheduleSave();
      scheduleCounts(e.storage.characterCount);
    },
  });

  const countsTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleCounts = (cc: { words: () => number; characters: () => number }) => {
    if (countsTimer.current) clearTimeout(countsTimer.current);
    countsTimer.current = setTimeout(
      () => setCounts({ words: cc.words(), chars: cc.characters() }),
      250,
    );
  };

  React.useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  const flush = React.useCallback(
    async (manual = false) => {
      if (!editor) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (!dirty.current && !manual) return;
      dirty.current = false;
      const content = editor.getJSON() as KhDoc;
      // Show it at once in this device's copy (offline too).
      await cache<KhItem>(path, (prev) => (prev ? { ...prev, content } : prev));
      await api.save(
        id,
        { kind: item.kind, content, baseRev: baseRev.current, ...(manual ? { manual: true } : {}) },
        manual ? 'Save page (keep a version)' : 'Save page',
      );
    },
    [editor, api, id, item.kind, cache, path],
  );
  const flushRef = React.useRef(flush);
  flushRef.current = flush;
  const scheduleSave = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), AUTOSAVE_MS);
  };
  // Save what is typed when leaving the page or closing the tab.
  React.useEffect(() => {
    const before = () => void flushRef.current();
    window.addEventListener('beforeunload', before);
    return () => {
      window.removeEventListener('beforeunload', before);
      void flushRef.current();
    };
  }, []);

  useKhSaveResults(id, (r) => {
    if (r.ok && r.result?.item) {
      baseRev.current = Math.max(baseRev.current, r.result.item.rev);
      setSavedAt(r.result.item.updatedAt);
      setSaveError(null);
      if (r.result.conflict) setConflict(true);
    } else if (!r.ok && r.error) {
      setSaveError(r.error.message);
    }
  });

  // Changes from another device: take them when nothing is waiting to be saved here.
  React.useEffect(() => {
    if (!editor || item.rev <= baseRev.current) return;
    if (dirty.current || pending) return;
    const mine = JSON.stringify(editor.getJSON());
    baseRev.current = item.rev;
    if (item.content && JSON.stringify(item.content) !== mine) {
      editor.commands.setContent(item.content, { emitUpdate: false });
      setCounts({ words: item.words, chars: item.chars });
    }
    setTitle(item.title);
    setSavedAt(item.updatedAt);
  }, [editor, item, pending]);

  // Ctrl+S: save now and keep a version.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushRef.current(true).then(() =>
          toast({
            title: 'Saved',
            description: 'A version was kept in history.',
            tone: 'success',
          }),
        );
      }
      if (e.key === 'Escape' && full) setFull(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toast, full]);

  const saveTitle = (t: string) => {
    setTitle(t);
    if (titleTimer.current) clearTimeout(titleTimer.current);
    titleTimer.current = setTimeout(() => {
      void cache<KhItem>(path, (prev) => (prev ? { ...prev, title: t } : prev));
      void api.update(id, item.kind, { title: t }, 'Rename');
    }, 600);
  };

  const fileInput = React.useRef<HTMLInputElement>(null);
  const imageInput = React.useRef<HTMLInputElement>(null);
  const uploadFiles = async (list: File[]) => {
    if (!editor) return;
    if (!online) {
      toast({
        title: 'Files need a connection',
        description: 'Try again when you are online.',
        tone: 'danger',
      });
      return;
    }
    await flushRef.current();
    for (const f of list) {
      const why = policy ? khFileAllowed(policy, f.name, f.size) : null;
      if (why) {
        toast({ title: `Can’t attach ${f.name}`, description: why, tone: 'danger' });
        continue;
      }
      try {
        setUploading(f.name);
        const kf = await api.attach(id, f);
        setFiles((prev) => [...prev.filter((x) => x.fileId !== kf.fileId), kf]);
        if (f.type.startsWith('image/') && f.type !== 'image/svg+xml')
          editor
            .chain()
            .focus()
            .insertContent({ type: 'image', attrs: { fileId: kf.fileId, alt: f.name } })
            .run();
        else
          editor
            .chain()
            .focus()
            .insertKhFile({
              fileId: kf.fileId,
              name: kf.fileName,
              size: kf.sizeBytes,
              mime: kf.mimeType,
            })
            .run();
      } catch (e) {
        toast({
          title: `Couldn’t attach ${f.name}`,
          description: (e as Error).message,
          tone: 'danger',
        });
      } finally {
        setUploading(null);
      }
    }
  };

  const act = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      if (done) toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    }
  };

  const status = !online
    ? pending
      ? 'Saved on this device · syncs when you’re online'
      : 'Offline'
    : pending
      ? 'Saving…'
      : `Saved ${relativeTime(savedAt)}`;

  const focus = mode === 'focus';
  const shell = (
    <div
      className={cn(
        'flex min-h-0 min-w-0 flex-1 flex-col bg-surface',
        (full || focus) && 'fixed inset-0 z-[45]',
      )}
      data-testid="kh-page"
    >
      {/* Header */}
      <div
        className={cn(
          'flex shrink-0 items-start gap-2 border-b border-border px-4 pb-2 pt-3 sm:px-6 kh-no-print',
          focus && 'border-transparent',
        )}
      >
        <div className="min-w-0 flex-1">
          {breadcrumb && !focus ? (
            <div className="mb-1 truncate text-meta text-text-muted">{breadcrumb}</div>
          ) : null}
          <input
            aria-label="Title"
            value={title}
            disabled={!editable}
            onChange={(e) => saveTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                editor?.commands.focus('start');
              }
            }}
            maxLength={200}
            placeholder="Untitled"
            className="w-full truncate bg-transparent font-display text-h2 font-bold text-text placeholder:text-text-subtle focus:outline-none disabled:opacity-100"
            data-testid="kh-title"
          />
        </div>
        <div className="flex shrink-0 items-center gap-0.5 pt-1">
          <IconBtn
            label={item.pinned ? 'Unpin' : 'Pin'}
            active={item.pinned}
            onClick={() => void act(() => api.mark(id, { pinned: !item.pinned }))}
          >
            <Pin className="size-4" />
          </IconBtn>
          <IconBtn
            label={item.favorite ? 'Remove from favourites' : 'Add to favourites'}
            active={item.favorite}
            onClick={() => void act(() => api.mark(id, { favorite: !item.favorite }))}
          >
            <Star className={cn('size-4', item.favorite && 'fill-current')} />
          </IconBtn>
          <IconBtn
            label={mode === 'read' ? 'Back to editing' : 'Reading mode'}
            active={mode === 'read'}
            onClick={() => setMode((m) => (m === 'read' ? 'edit' : 'read'))}
            className="hidden sm:grid"
          >
            {mode === 'read' ? <BookOpenText className="size-4" /> : <Eye className="size-4" />}
          </IconBtn>
          <IconBtn
            label={focus ? 'Leave distraction-free writing' : 'Distraction-free writing'}
            active={focus}
            onClick={() => setMode((m) => (m === 'focus' ? 'edit' : 'focus'))}
            className="hidden sm:grid"
          >
            <Focus className="size-4" />
          </IconBtn>
          <IconBtn
            label={full ? 'Exit full screen' : 'Full screen'}
            onClick={() => setFull((f) => !f)}
          >
            {full ? <Shrink className="size-4" /> : <Expand className="size-4" />}
          </IconBtn>
          <div className="relative">
            <IconBtn
              label="More"
              active={menu}
              onClick={() => setMenu((m) => !m)}
              testId="kh-page-more"
            >
              <MoreHorizontal className="size-4" />
            </IconBtn>
            {menu ? (
              <PageMenu
                item={item}
                onClose={() => setMenu(false)}
                onSaveNow={() =>
                  void flushRef.current(true).then(() =>
                    toast({
                      title: 'Saved',
                      description: 'A version was kept in history.',
                      tone: 'success',
                    }),
                  )
                }
                onVersions={() => setVersionsOpen(true)}
                onReading={() => setMode('read')}
                onFocus={() => setMode('focus')}
                onLock={() =>
                  void act(async () => {
                    await flushRef.current();
                    await cache<KhItem>(path, (p) => (p ? { ...p, locked: !item.locked } : p));
                    await api.update(
                      id,
                      item.kind,
                      { locked: !item.locked },
                      item.locked ? 'Unlock' : 'Lock',
                    );
                  })
                }
                onColor={(color) =>
                  void act(async () => {
                    await cache<KhItem>(path, (p) => (p ? { ...p, color } : p));
                    await api.update(id, item.kind, { color }, 'Colour');
                  })
                }
                onDuplicate={() =>
                  void act(async () => {
                    await flushRef.current();
                    const copy = await api.duplicate(id);
                    onDuplicated?.(copy);
                  }, 'Copy made')
                }
                onArchive={() =>
                  void act(
                    async () => {
                      await flushRef.current();
                      await api.archive(id, !item.archivedAt);
                      if (!item.archivedAt) onGone?.();
                    },
                    item.archivedAt ? 'Back from the archive' : 'Archived',
                  )
                }
                onDelete={() =>
                  void act(async () => {
                    await flushRef.current();
                    await api.remove(id);
                    onGone?.();
                  }, 'Moved to Recently deleted')
                }
              />
            ) : null}
          </div>
          {full || focus ? (
            <IconBtn
              label="Close"
              onClick={() => {
                setFull(false);
                setMode('edit');
              }}
            >
              <X className="size-4" />
            </IconBtn>
          ) : null}
        </div>
      </div>

      {locked ? (
        <Banner tone="info">
          <Lock className="size-4 shrink-0" /> This {item.kind} is locked against changes.
          <button
            type="button"
            className="ms-auto shrink-0 font-semibold text-accent hover:underline"
            onClick={() =>
              void act(async () => {
                await cache<KhItem>(path, (p) => (p ? { ...p, locked: false } : p));
                await api.update(id, item.kind, { locked: false }, 'Unlock');
              })
            }
          >
            <Unlock className="me-1 inline size-3.5" />
            Unlock
          </button>
        </Banner>
      ) : null}
      {policy?.enabled === false ? (
        <Banner tone="warn">
          Knowledge Hub is turned off in this workspace. You can still read, download and delete
          your notes.
        </Banner>
      ) : null}
      {conflict ? (
        <Banner tone="warn">
          This page was also changed on another device. Both versions are kept: the other one is in
          version history.
          <button
            type="button"
            className="ms-auto shrink-0 font-semibold text-accent hover:underline"
            onClick={() => setVersionsOpen(true)}
          >
            Open history
          </button>
          <button type="button" aria-label="Dismiss" onClick={() => setConflict(false)}>
            <X className="size-4" />
          </button>
        </Banner>
      ) : null}
      {saveError ? <Banner tone="warn">Not saved: {saveError}</Banner> : null}

      {editor && editable && !focus ? (
        <KhToolbar
          editor={editor}
          canAttach={online && !!policy}
          onPickImage={() => imageInput.current?.click()}
          onPickFile={() => fileInput.current?.click()}
        />
      ) : null}
      {editor && focus ? (
        <div className="group/tb h-2 shrink-0 hover:h-auto">
          <div className="hidden group-hover/tb:block">
            <KhToolbar
              editor={editor}
              canAttach={online && !!policy}
              onPickImage={() => imageInput.current?.click()}
              onPickFile={() => fileInput.current?.click()}
            />
          </div>
        </div>
      ) : null}
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        multiple
        hidden
        onChange={(e) => {
          void uploadFiles([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        accept={policy?.fileTypes.map((t) => `.${t}`).join(',')}
        onChange={(e) => {
          void uploadFiles([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />

      <div
        className={cn('min-h-0 flex-1 overflow-y-auto kh-paper', mode === 'read' && 'kh-reading')}
        onClick={(e) => {
          if (e.target === e.currentTarget && editable) editor?.commands.focus('end');
        }}
      >
        <div
          className={cn(
            'mx-auto w-full px-4 py-6 sm:px-8',
            focus ? 'max-w-[44rem] pt-12' : mode === 'read' ? 'max-w-[46rem]' : 'max-w-[58rem]',
          )}
        >
          <KhFilesContext.Provider value={{ urls, refresh: refreshFiles }}>
            <EditorContent editor={editor} />
          </KhFilesContext.Provider>
        </div>
      </div>

      {/* Status line */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-border bg-surface px-4 py-1.5 text-meta text-text-muted sm:px-6 kh-no-print">
        <span data-testid="kh-status" className="min-w-0 truncate">
          {uploading ? `Uploading ${uploading}…` : status}
        </span>
        <span className="ms-auto tabular-nums" data-testid="kh-counts">
          {counts.words.toLocaleString()} words · {counts.chars.toLocaleString()} characters
        </span>
        {files.length ? <span>{files.length} files</span> : null}
      </div>
      <VersionsDialog
        open={versionsOpen}
        onOpenChange={setVersionsOpen}
        item={item}
        canRestore={editable}
        onRestored={(it) => {
          baseRev.current = it.rev;
          dirty.current = false;
          if (it.content) editor?.commands.setContent(it.content, { emitUpdate: false });
          setCounts({ words: it.words, chars: it.chars });
          void cache<KhItem>(path, () => it);
        }}
      />
    </div>
  );
  return shell;
}

function Banner({ tone, children }: { tone: 'info' | 'warn'; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className={cn(
        'flex shrink-0 items-center gap-2 border-b px-4 py-2 text-meta sm:px-6',
        tone === 'warn'
          ? 'border-warning/30 bg-warning/10 text-text'
          : 'border-accent/20 bg-accent/10 text-text',
      )}
    >
      {children}
    </div>
  );
}

export function IconBtn({
  label,
  active,
  onClick,
  children,
  className,
  testId,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        'grid size-9 place-items-center rounded-md text-text-muted transition-colors hover:bg-surface-raised hover:text-text',
        active && 'text-accent',
        className,
      )}
    >
      {children}
    </button>
  );
}

function PageMenu({
  item,
  onClose,
  onSaveNow,
  onVersions,
  onReading,
  onFocus,
  onLock,
  onColor,
  onDuplicate,
  onArchive,
  onDelete,
}: {
  item: KhItem;
  onClose: () => void;
  onSaveNow: () => void;
  onVersions: () => void;
  onReading: () => void;
  onFocus: () => void;
  onLock: () => void;
  onColor: (c: string | null) => void;
  onDuplicate: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [onClose]);
  const row = (label: string, icon: React.ReactNode, fn: () => void, danger = false) => (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        fn();
        onClose();
      }}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-start text-label hover:bg-surface-raised',
        danger ? 'text-danger' : 'text-text',
      )}
    >
      {icon}
      {label}
    </button>
  );
  return (
    <div
      ref={ref}
      role="menu"
      className="absolute right-0 top-10 z-40 w-64 max-w-[calc(100vw-1rem)] rounded-xl border border-border bg-surface p-1.5 shadow-xl"
    >
      {row('Save now (Ctrl+S)', <Save className="size-4" />, onSaveNow)}
      {row('Version history', <History className="size-4" />, onVersions)}
      {row('Reading mode', <Eye className="size-4" />, onReading)}
      {row('Distraction-free writing', <Focus className="size-4" />, onFocus)}
      {row(
        item.locked ? 'Unlock' : 'Lock against changes',
        item.locked ? <Unlock className="size-4" /> : <Lock className="size-4" />,
        onLock,
      )}
      {row('Duplicate', <Copy className="size-4" />, onDuplicate)}
      <div className="px-2.5 pb-1 pt-2 text-meta font-semibold text-text-muted">Colour</div>
      <div className="flex flex-wrap gap-1.5 px-2.5 pb-2">
        <button
          type="button"
          aria-label="No colour"
          onClick={() => {
            onColor(null);
            onClose();
          }}
          className={cn(
            'size-6 rounded-full border-2 border-dashed border-border',
            !item.color && 'ring-2 ring-accent ring-offset-1 ring-offset-surface',
          )}
        />
        {KH_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Colour ${c}`}
            onClick={() => {
              onColor(c);
              onClose();
            }}
            className={cn(
              'size-6 rounded-full',
              item.color === c && 'ring-2 ring-accent ring-offset-1 ring-offset-surface',
            )}
            style={{ background: c }}
          />
        ))}
      </div>
      <div className="my-1 h-px bg-border" />
      {row(item.archivedAt ? 'Unarchive' : 'Archive', <Archive className="size-4" />, onArchive)}
      {row('Move to Recently deleted', <Trash2 className="size-4" />, onDelete, true)}
    </div>
  );
}
