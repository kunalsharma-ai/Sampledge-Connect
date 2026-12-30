'use client';
import * as React from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  Archive,
  CloudAlert,
  CloudCheck,
  CloudOff,
  CloudUpload,
  Copy,
  Download,
  Expand,
  Eye,
  FileOutput,
  Focus,
  FolderInput,
  History,
  LayoutTemplate,
  Lock,
  MessageSquareText,
  MoreHorizontal,
  Pin,
  Printer,
  RotateCcw,
  Save,
  Settings2,
  Share2,
  Shrink,
  Star,
  Trash2,
  Unlock,
  UsersRound,
  X,
} from 'lucide-react';
import {
  KH_COLORS,
  KH_EXPORT_FORMATS,
  KH_ROLE_LABEL,
  khFileAllowed,
  khPaper,
  khPersonColor,
  khRoleAtLeast,
  type KhDoc,
  type KhExportFormat,
  type KhFile,
  type KhItem,
  type KhLayout,
  type KhPolicy,
  type KhPresent,
} from '@sampledge/contracts';
import { Avatar, Button, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useEngine } from '@/lib/engine';
import {
  relativeTime,
  useKh,
  useKhApi,
  useKhCache,
  useKhPresence,
  useKhSaveState,
  useKhSaver,
} from '@/lib/knowledge';
import { useFeatureShown } from '@/lib/features';
import { KH_FORMAT_LABEL, downloadNote, printNote } from '@/lib/knowledge-export';
import type { KhSaveState } from '@/lib/knowledge-saver';
import { avatarUrl } from '../workspace/helpers';
import { CommentsPanel } from './kh-comments';
import { MoveDialog } from './kh-dialogs';
import { KhFilesContext, khExtensions } from './kh-extensions';
import { setFind } from './kh-find';
import { FindBar } from './kh-find-bar';
import { applyRemote, isRemote, keepCursors, showCursor } from './kh-live';
import { createKh } from './kh-items';
import { MenuRow, Pop, type KhMenuItem } from './kh-pop';
import { ShareDialog } from './kh-share';
import { SaveTemplateDialog } from './kh-templates';
import { KhToolbar } from './kh-toolbar';
import { VoiceDialog } from './kh-voice';
import { VersionsDialog } from './kh-versions';

const sentence = (m: string | null) => (!m || /[.!?]$/.test(m) ? m : `${m}.`);

type Mode = 'edit' | 'read' | 'focus';

/**
 * One page or note: title, formatting bar, the text, and a status line with word and character
 * counts and save state. Saving is KhSaver's job (lib/knowledge-saver.ts): it says "Saved" only
 * once the server confirmed it, keeps a draft on this device until then, and merges what others
 * write at the same time. Ctrl+S saves now and keeps a version.
 */
export function KhPage({
  itemId,
  policy,
  breadcrumb,
  onGone,
  onOpen,
}: {
  itemId: string;
  policy: KhPolicy | undefined;
  breadcrumb?: React.ReactNode;
  onGone?: () => void;
  /** Another item was made from this one (a copy). */
  onOpen?: (it: Pick<KhItem, 'itemId' | 'kind' | 'notebookId' | 'sectionId'>) => void;
}) {
  const path = `/v1/knowledge/items/${itemId}`;
  const { data: item, loading, error } = useKh<KhItem>(path, { itemId });
  if (!item)
    return (
      <div className="grid flex-1 place-items-center p-8 text-center text-label text-text-muted">
        <div>
          <p>{loading ? 'Opening…' : (error ?? 'This page isn’t available offline yet.')}</p>
          {!loading && onGone ? (
            <Button variant="secondary" size="sm" className="mt-3" onClick={onGone}>
              Back
            </Button>
          ) : null}
        </div>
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
      onOpen={onOpen}
    />
  );
}

function KhPageLoaded({
  item,
  path,
  policy,
  breadcrumb,
  onGone,
  onOpen,
}: {
  item: KhItem;
  path: string;
  policy: KhPolicy | undefined;
  breadcrumb?: React.ReactNode;
  onGone?: () => void;
  onOpen?: (it: Pick<KhItem, 'itemId' | 'kind' | 'notebookId' | 'sectionId'>) => void;
}) {
  const api = useKhApi();
  const cache = useKhCache();
  const saver = useKhSaver();
  const { toast } = useToast();
  const { state } = useEngine();
  const online = state.online;
  const id = item.itemId;
  const save = useKhSaveState(id);
  const [start] = React.useState(() => saver.open(item));
  const [recovered, setRecovered] = React.useState(start.recovered);
  const [title, setTitle] = React.useState(start.title);
  const [layout, setLayout] = React.useState<KhLayout>(start.layout);
  const [mode, setMode] = React.useState<Mode>('edit');
  const [full, setFull] = React.useState(false);
  const [dialog, setDialog] = React.useState<
    'versions' | 'share' | 'template' | 'move' | 'voice' | null
  >(null);
  const [menu, setMenu] = React.useState<'more' | 'export' | 'layout' | null>(null);
  const [comments, setComments] = React.useState(false);
  const [quote, setQuote] = React.useState<string | null>(null);
  const [find, setFindOpen] = React.useState(false);
  const [counts, setCounts] = React.useState({ words: item.words, chars: item.chars });
  const [busy, setBusy] = React.useState<string | null>(null);
  const shell = React.useRef<HTMLDivElement>(null);
  const moreRef = React.useRef<HTMLDivElement>(null);
  const exportRef = React.useRef<HTMLDivElement>(null);
  const titleRef = React.useRef<HTMLInputElement>(null);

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

  const role = item.role ?? 'owner';
  const isOwner = role === 'owner';
  // What the console gave this person. Existing sharing stays visible, so it can be taken back.
  const canShare = useFeatureShown('knowledge.sharing') || item.shared || !isOwner;
  const canExport = useFeatureShown('knowledge.export');
  const canTemplate = useFeatureShown('knowledge.templates');
  const canWrite = khRoleAtLeast(role, 'editor');
  const locked = item.locked;
  const on = policy?.enabled !== false;
  const editable = mode !== 'read' && canWrite && !locked && on;
  const editableRef = React.useRef(editable);
  editableRef.current = editable;
  const canAttach = online && !!policy;

  // ── The editor ──

  const countsTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Places files are being added at; they move along while people go on typing. */
  const spots = React.useRef(new Set<{ pos: number }>());
  const editor = useEditor({
    extensions: khExtensions(
      item.kind === 'note' ? 'Write a note…' : 'Start writing on this page…',
    ),
    content: start.content,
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
      transformPastedHTML: tidyPasted,
      handleDrop: (view, event, _slice, moved) => {
        const list = [...((event as DragEvent).dataTransfer?.files ?? [])];
        if (moved || !list.length || !editableRef.current) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        void addFiles.current(list, at?.pos);
        return true;
      },
      handlePaste: (view, event) => {
        const data = event.clipboardData;
        if (!data || !editableRef.current) return false;
        const list = [...data.files];
        const html = data.getData('text/html');
        const body = html ? new DOMParser().parseFromString(html, 'text/html').body : null;
        // Word and Excel also put a picture of the text on the clipboard: the text is what counts.
        if (list.length && !body?.textContent?.trim()) {
          void addFiles.current(list);
          return true;
        }
        // Pictures inside pasted text (Word online, email): stored like any other picture.
        const inline = [
          ...(body?.querySelectorAll<HTMLImageElement>('img[src^="data:image/"]') ?? []),
        ];
        if (inline.length) {
          void pasteWithPictures.current(body!, inline, view.state.selection.from);
          return true;
        }
        return false;
      },
    },
    onTransaction: ({ transaction }) => {
      if (transaction.docChanged)
        for (const s of spots.current) s.pos = transaction.mapping.map(s.pos);
    },
    onUpdate: ({ editor: e, transaction }) => {
      const cc = e.storage.characterCount as { words: () => number; characters: () => number };
      if (countsTimer.current) clearTimeout(countsTimer.current);
      countsTimer.current = setTimeout(
        () => setCounts({ words: cc.words(), chars: cc.characters() }),
        250,
      );
      if (editableRef.current && !isRemote(transaction)) saver.touch(id);
    },
  });
  React.useEffect(() => () => void (countsTimer.current && clearTimeout(countsTimer.current)), []);
  React.useEffect(() => {
    editor?.setEditable(editable, false);
  }, [editor, editable]);
  React.useEffect(() => {
    if (!editor) return;
    return saver.attach(
      id,
      () => editor.getJSON() as KhDoc,
      (doc) => {
        if (!editor.isDestroyed) applyRemote(editor, doc);
      },
    );
  }, [editor, saver, id]);
  // What other people and devices saved.
  React.useEffect(() => {
    saver.receive(item);
    if (saver.draft(id)?.title === undefined && document.activeElement !== titleRef.current)
      setTitle(item.title);
    if (saver.draft(id)?.layout === undefined) setLayout(item.layout);
  }, [saver, item, id]);

  // ── Working together ──

  const { people, onCursor, me } = useKhPresence(id, editable);
  const others = people.filter((p) => p.key !== me);
  const company = others.length > 0;
  React.useEffect(() => saver.setLive(id, company), [saver, id, company]);
  const { engine } = useEngine();
  React.useEffect(() => {
    if (!editor || !company) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tell = () => {
      timer ??= setTimeout(() => {
        timer = null;
        if (editor.isDestroyed || !editor.isEditable) return;
        const { anchor, head } = editor.state.selection;
        engine.noteCursor(id, anchor, head);
      }, 120);
    };
    tell();
    editor.on('selectionUpdate', tell);
    editor.on('update', tell);
    return () => {
      if (timer) clearTimeout(timer);
      editor.off('selectionUpdate', tell);
      editor.off('update', tell);
      engine.noteCursor(id, null, null);
    };
  }, [editor, company, engine, id]);
  React.useEffect(() => {
    if (editor) return onCursor((e) => e.key !== me && showCursor(editor, e));
  }, [editor, onCursor, me]);
  const present = others.map((p) => p.key).join();
  React.useEffect(() => {
    if (editor && !editor.isDestroyed) keepCursors(editor, new Set(present.split(',')));
  }, [editor, present]);

  // ── Saving ──

  const saveNow = React.useCallback(async () => {
    const ok = await saver.flush(id, { manual: true });
    if (ok)
      toast({
        title: 'Saved',
        description: 'A version was kept in history.',
        tone: 'success',
      });
    else
      toast({
        title: 'Not saved yet',
        description: 'It is kept on this device and goes on trying.',
        tone: 'danger',
      });
  }, [saver, id, toast]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The other account's hidden page is still mounted.
      if (!shell.current?.offsetParent && !full && mode !== 'focus') return;
      const over = document.querySelector('[role="dialog"][data-state="open"]');
      const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
      if (ctrl && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (editableRef.current) void saveNow();
      } else if (ctrl && !e.shiftKey && ['f', 'h'].includes(e.key.toLowerCase()) && !over) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setFindOpen(true);
      } else if (e.key === 'Escape' && !over && !e.defaultPrevented) {
        setFull(false);
        setMode((m) => (m === 'focus' ? 'edit' : m));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [saveNow, full, mode]);

  const act = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      if (done) toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    }
  };
  /** Before something the server does with the note (copy, move, export): it needs the latest text. */
  const upToDate = async () => {
    if (!(await saver.flush(id)))
      throw new Error('The latest changes are not saved yet. Try again.');
  };

  // ── Files ──

  const imageInput = React.useRef<HTMLInputElement>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const uploadOne = async (f: File): Promise<KhFile | null> => {
    const why = policy ? khFileAllowed(policy, f.name, f.size) : null;
    // Pictures in formats that get converted on the way (webp, bmp...) are checked by the server.
    if (why && !f.type.startsWith('image/')) {
      toast({ title: `Can’t attach ${f.name}`, description: why, tone: 'danger' });
      return null;
    }
    try {
      setBusy(`Uploading ${f.name}…`);
      const kf = await api.attach(id, f, (n) =>
        setBusy(`Uploading ${f.name}… ${Math.round(n * 100)}%`),
      );
      setFiles((prev) => [...prev.filter((x) => x.fileId !== kf.fileId), kf]);
      return kf;
    } catch (e) {
      toast({
        title: `Couldn’t attach ${f.name}`,
        description: (e as Error).message,
        tone: 'danger',
      });
      return null;
    } finally {
      setBusy(null);
    }
  };
  const mayAttach = async () => {
    if (!online) {
      toast({
        title: 'Files need a connection',
        description: 'Try again when you are online.',
        tone: 'danger',
      });
      return false;
    }
    try {
      await saver.ready(id);
      return true;
    } catch (e) {
      toast({ title: 'Couldn’t attach', description: (e as Error).message, tone: 'danger' });
      return false;
    }
  };
  const addFiles = React.useRef<(list: File[], pos?: number) => Promise<void>>(async () => {});
  addFiles.current = async (list, pos) => {
    if (!editor || !(await mayAttach())) return;
    const spot = { pos: pos ?? editor.state.selection.to };
    spots.current.add(spot);
    try {
      for (const f of list) {
        const kf = await uploadOne(f);
        if (!kf || editor.isDestroyed) continue;
        const picture = kf.mimeType.startsWith('image/') && kf.mimeType !== 'image/svg+xml';
        const at = Math.min(spot.pos, editor.state.doc.content.size);
        editor.commands.insertContentAt(
          at,
          picture
            ? { type: 'image', attrs: { fileId: kf.fileId, alt: f.name } }
            : {
                type: 'fileAttachment',
                attrs: {
                  fileId: kf.fileId,
                  name: kf.fileName,
                  size: kf.sizeBytes,
                  mime: kf.mimeType,
                },
              },
        );
        // The next one goes after it.
        spot.pos = Math.max(spot.pos, Math.min(at + 1, editor.state.doc.content.size));
      }
    } finally {
      spots.current.delete(spot);
    }
  };
  const pasteWithPictures = React.useRef<
    (body: HTMLElement, imgs: HTMLImageElement[], pos: number) => Promise<void>
  >(async () => {});
  pasteWithPictures.current = async (body, imgs, pos) => {
    if (!editor) return;
    const spot = { pos };
    spots.current.add(spot);
    const upload = await mayAttach();
    for (const [i, img] of imgs.entries()) {
      const kf = upload ? await uploadOne(dataUrlFile(img.src, `Picture ${i + 1}`)) : null;
      if (kf) {
        img.removeAttribute('src');
        img.setAttribute('data-file-id', kf.fileId);
      } else img.remove();
    }
    spots.current.delete(spot);
    if (!editor.isDestroyed)
      editor.commands.insertContentAt(
        Math.min(spot.pos, editor.state.doc.content.size),
        tidyPasted(body.innerHTML),
      );
  };

  /** Dictated text goes where the cursor was; an empty paragraph there makes way for it. */
  const addSpoken = (spoken: KhDoc) => {
    if (!editor || !editableRef.current) throw new Error('This note can’t be changed right now.');
    const { $to, to } = editor.state.selection;
    const empty = $to.parent.isTextblock && !$to.parent.content.size;
    editor.commands.insertContentAt(
      empty && $to.depth === 1 ? { from: $to.before(), to: $to.after() } : to,
      spoken.content ?? [],
    );
  };

  // ── What can be done with it ──

  const doc = () => (editor ? (editor.getJSON() as KhDoc) : (item.content ?? start.content));
  const download = (format: KhExportFormat) =>
    void act(async () => {
      setBusy(`Making the ${KH_FORMAT_LABEL[format].name} file…`);
      try {
        if (format !== 'png' && format !== 'jpg' && canWrite) await upToDate();
        await downloadNote({ title: title || 'Untitled', doc: doc(), files: urls }, format, () =>
          api.export(id, format),
        );
      } finally {
        setBusy(null);
      }
    });
  const print = () => void act(() => printNote(title || 'Untitled', doc(), urls, layout));
  const changeLayout = (patch: Partial<KhLayout>) => {
    const next = { ...layout, ...patch };
    setLayout(next);
    saver.setFields(id, { layout: next });
  };
  const setLocked = (v: boolean) =>
    void act(async () => {
      await upToDate();
      await cache<KhItem>(path, (p) => (p ? { ...p, locked: v } : p));
      await api.update(id, item.kind, { locked: v }, v ? 'Lock' : 'Unlock');
    });
  const mark = (m: { pinned?: boolean; favorite?: boolean }) =>
    void act(async () => {
      await cache<KhItem>(path, (p) => (p ? { ...p, ...m } : p));
      await api.mark(id, m);
    });
  const keepCopy = () =>
    void act(async () => {
      const d = saver.draft(id);
      const copy = await createKh(api, cache, 'note', {
        title: `${title || 'Untitled'} (my copy)`,
        content: d?.content ?? doc(),
      });
      await saver.discard(id);
      onOpen?.({ itemId: copy, kind: 'note', notebookId: null, sectionId: null });
    }, 'Kept as your own note');

  const more: (KhMenuItem | null)[] = [
    editable ? { label: 'Save now (Ctrl+S)', icon: Save, run: () => void saveNow() } : null,
    canWrite ? { label: 'Version history', icon: History, run: () => setDialog('versions') } : null,
    canShare ? { label: 'Share and access', icon: Share2, run: () => setDialog('share') } : null,
    { label: 'Comments', icon: MessageSquareText, run: () => setComments(true) },
    { label: 'Find and replace (Ctrl+F)', icon: FileOutput, run: () => setFindOpen(true) },
    { label: 'Print', icon: Printer, run: print },
    canExport
      ? { label: 'Download as…', icon: Download, run: () => setTimeout(() => setMenu('export')) }
      : null,
    canWrite && !locked
      ? {
          label: 'Page layout…',
          icon: Settings2,
          run: () => setTimeout(() => setMenu('layout')),
        }
      : null,
    {
      label: mode === 'read' ? 'Back to editing' : 'Reading mode',
      icon: Eye,
      run: () => setMode((m) => (m === 'read' ? 'edit' : 'read')),
    },
    canWrite
      ? { label: 'Distraction-free writing', icon: Focus, run: () => setMode('focus') }
      : null,
    canTemplate
      ? { label: 'Save as a template', icon: LayoutTemplate, run: () => setDialog('template') }
      : null,
    {
      label: 'Make a copy',
      icon: Copy,
      run: () =>
        void act(async () => {
          if (canWrite) await upToDate();
          onOpen?.(await api.duplicate(id));
        }, 'Copy made'),
    },
    isOwner ? { label: 'Move to…', icon: FolderInput, run: () => setDialog('move') } : null,
    isOwner
      ? {
          label: locked ? 'Unlock' : 'Lock against changes',
          icon: locked ? Unlock : Lock,
          run: () => setLocked(!locked),
        }
      : null,
    isOwner
      ? {
          label: item.archivedAt ? 'Unarchive' : 'Archive',
          icon: Archive,
          run: () =>
            void act(
              async () => {
                await upToDate();
                await api.archive(id, !item.archivedAt);
                if (!item.archivedAt) onGone?.();
              },
              item.archivedAt ? 'Back from the archive' : 'Archived',
            ),
        }
      : null,
    isOwner
      ? {
          label: 'Move to Recently deleted',
          icon: Trash2,
          danger: true,
          run: () =>
            void act(async () => {
              await saver.flush(id);
              await api.remove(id);
              onGone?.();
            }, 'Moved to Recently deleted'),
        }
      : null,
  ];

  const focus = mode === 'focus';
  const over = full || focus;
  const paper = layout.page !== 'web' && layout.page !== 'wide' ? khPaper(layout) : null;
  const toolbar =
    editor && editable ? (
      <KhToolbar
        editor={editor}
        canAttach={canAttach}
        onFind={() => setFindOpen(true)}
        onVoice={() => setDialog('voice')}
        onPickImage={() => imageInput.current?.click()}
        onPickFile={() => fileInput.current?.click()}
      />
    ) : null;

  return (
    <div
      ref={shell}
      className={cn(
        'flex min-h-0 min-w-0 flex-1 flex-col bg-surface',
        over && 'kh-full fixed inset-0 z-[45]',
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
            ref={titleRef}
            aria-label="Title"
            value={title}
            readOnly={!editable}
            onChange={(e) => {
              setTitle(e.target.value);
              saver.setFields(id, { title: e.target.value });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                editor?.commands.focus('start');
              }
            }}
            maxLength={200}
            placeholder="Untitled"
            className="w-full truncate rounded bg-transparent font-display text-h2 font-extrabold text-text placeholder:text-text-subtle focus:outline-none"
            data-testid="kh-title"
          />
          {!focus ? (
            <p className="truncate text-meta text-text-subtle" data-testid="kh-byline">
              {item.updatedByName && item.updatedByName !== 'You'
                ? `Edited by ${item.updatedByName} ${relativeTime(save?.savedAt ?? item.updatedAt)}`
                : `Edited ${relativeTime(save?.savedAt ?? item.updatedAt)}`}
              {item.createdByName && item.createdByName !== 'You'
                ? ` · Created by ${item.createdByName}`
                : ''}
              {!isOwner ? ` · Owned by ${item.ownerName}` : ''}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
          <People list={others} />
          {!isOwner ? (
            <span
              className="hidden rounded-full bg-accent/12 px-2.5 py-1 text-meta font-semibold text-accent sm:inline"
              title={KH_ROLE_LABEL[role].can}
              data-testid="kh-role"
            >
              {KH_ROLE_LABEL[role].name}
            </span>
          ) : null}
          {!focus && canShare ? (
            <Button
              size="sm"
              variant={item.shared ? 'secondary' : 'primary'}
              onClick={() => setDialog('share')}
              data-testid="kh-share"
              className="mx-1 max-sm:hidden"
            >
              {item.shared ? <UsersRound /> : <Share2 />}
              {item.shared ? 'Shared' : 'Share'}
            </Button>
          ) : null}
          <IconBtn
            label={
              item.commentCount
                ? `${item.commentCount} ${item.commentCount === 1 ? 'comment' : 'comments'}`
                : 'Comments'
            }
            active={comments}
            onClick={() => setComments((v) => !v)}
            className="relative max-md:hidden"
            testId="kh-comments-open"
          >
            <MessageSquareText className="size-4" />
            {item.commentCount ? (
              <span
                aria-hidden
                className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-fg"
              >
                {item.commentCount}
              </span>
            ) : null}
          </IconBtn>
          <IconBtn
            label={item.pinned ? 'Unpin' : 'Pin'}
            active={item.pinned}
            onClick={() => mark({ pinned: !item.pinned })}
            className="max-md:hidden"
          >
            <Pin className="size-4" />
          </IconBtn>
          <IconBtn
            label={item.favorite ? 'Remove from favourites' : 'Add to favourites'}
            active={item.favorite}
            onClick={() => mark({ favorite: !item.favorite })}
          >
            <Star className={cn('size-4', item.favorite && 'fill-current')} />
          </IconBtn>
          <div ref={exportRef} className={cn('max-md:hidden', !canExport && 'hidden')}>
            <IconBtn
              label="Download"
              active={menu === 'export'}
              onClick={() => setMenu((m) => (m === 'export' ? null : 'export'))}
              testId="kh-export"
            >
              <Download className="size-4" />
            </IconBtn>
          </div>
          <IconBtn
            label={over ? 'Exit full screen (Esc)' : 'Full screen'}
            onClick={() => {
              setFull(!over);
              setMode((m) => (m === 'focus' ? 'edit' : m));
            }}
            testId="kh-full"
          >
            {over ? <Shrink className="size-4" /> : <Expand className="size-4" />}
          </IconBtn>
          <div ref={moreRef}>
            <IconBtn
              label="More"
              active={menu === 'more'}
              onClick={() => setMenu((m) => (m === 'more' ? null : 'more'))}
              testId="kh-page-more"
            >
              <MoreHorizontal className="size-4" />
            </IconBtn>
          </div>
        </div>
      </div>

      {menu === 'more' ? (
        <Pop
          anchor={moreRef}
          role="menu"
          label="Note options"
          align="end"
          className="w-64 p-1.5"
          onClose={() => setMenu(null)}
        >
          {more.map((it) =>
            it ? <MenuRow key={it.label} it={it} onDone={() => setMenu(null)} /> : null,
          )}
          {editable ? (
            <Colours
              value={item.color}
              onPick={(color) => {
                setMenu(null);
                void act(async () => {
                  await cache<KhItem>(path, (p) => (p ? { ...p, color } : p));
                  await api.update(id, item.kind, { color }, 'Colour');
                });
              }}
            />
          ) : null}
        </Pop>
      ) : menu === 'export' ? (
        <Pop
          anchor={exportRef.current?.offsetParent ? exportRef : moreRef}
          role="menu"
          label="Download"
          align="end"
          className="w-64 p-1.5"
          onClose={() => setMenu(null)}
          testId="kh-export-menu"
        >
          {KH_EXPORT_FORMATS.map((f) => {
            const local = f === 'png' || f === 'jpg';
            return (
              <MenuRow
                key={f}
                onDone={() => setMenu(null)}
                it={{
                  label: KH_FORMAT_LABEL[f].name,
                  hint: local || online ? KH_FORMAT_LABEL[f].hint : 'Needs a connection',
                  icon: Download,
                  disabled: !local && !online,
                  run: () => download(f),
                }}
              />
            );
          })}
          <div className="my-1 h-px bg-border" />
          <MenuRow
            onDone={() => setMenu(null)}
            it={{ label: 'Print', icon: Printer, run: print }}
          />
        </Pop>
      ) : menu === 'layout' ? (
        <Pop
          anchor={moreRef}
          label="Page layout"
          align="end"
          className="w-72 p-3"
          onClose={() => setMenu(null)}
        >
          <LayoutForm value={layout} onChange={changeLayout} />
        </Pop>
      ) : null}

      {/* What to know about it */}
      {locked ? (
        <Banner tone="info">
          <Lock className="size-4 shrink-0" /> This {item.kind} is locked against changes.
          {isOwner ? <BannerBtn onClick={() => setLocked(false)}>Unlock</BannerBtn> : null}
        </Banner>
      ) : null}
      {!on ? (
        <Banner tone="warn">
          Knowledge Hub is turned off in this workspace. You can still read, download and delete
          your notes.
        </Banner>
      ) : null}
      {recovered ? (
        <Banner tone="info">
          <RotateCcw className="size-4 shrink-0" /> Changes from before the app closed are back.
          <button
            type="button"
            aria-label="Dismiss"
            className="ms-auto"
            onClick={() => setRecovered(false)}
          >
            <X className="size-4" />
          </button>
        </Banner>
      ) : null}
      {save?.status === 'refused' ? (
        <Banner tone="warn" testId="kh-refused">
          <CloudAlert className="size-4 shrink-0 text-danger" />
          <span className="min-w-0 flex-1">
            Your latest changes are not saved: {sentence(save.message)} They are kept on this
            device.
          </span>
          <BannerBtn onClick={keepCopy}>Keep as my own note</BannerBtn>
          <BannerBtn
            onClick={() =>
              void act(() => navigator.clipboard.writeText(editor?.getText() ?? ''), 'Text copied')
            }
          >
            Copy text
          </BannerBtn>
          <BannerBtn onClick={() => saver.retry(id)}>Try again</BannerBtn>
        </Banner>
      ) : save?.status === 'retrying' ? (
        <Banner tone="warn" testId="kh-retrying">
          <CloudAlert className="size-4 shrink-0 text-warning" />
          <span className="min-w-0 flex-1">
            Not saved yet: {sentence(save.message)} Your text is kept on this device and saving is
            tried again by itself.
          </span>
          <BannerBtn onClick={() => saver.retry(id)}>Try now</BannerBtn>
        </Banner>
      ) : null}

      {!focus ? (
        toolbar
      ) : (
        // Distraction-free: the tools come when the pointer or keyboard goes to the top, over the
        // page, so the text never jumps.
        <div className="relative z-10 h-0 shrink-0">
          <div className="absolute inset-x-0 top-0 pb-6 opacity-0 transition-opacity focus-within:opacity-100 hover:opacity-100">
            {toolbar}
          </div>
        </div>
      )}
      {find && editor ? (
        <FindBar editor={editor} canReplace={editable} onClose={() => setFindOpen(false)} />
      ) : null}
      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="kh-image-input"
        onChange={(e) => {
          void addFiles.current([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        data-testid="kh-file-input"
        accept={policy?.fileTypes.map((t) => `.${t}`).join(',')}
        onChange={(e) => {
          void addFiles.current([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />

      <div className="relative flex min-h-0 min-w-0 flex-1">
        <div
          className={cn(
            'min-h-0 min-w-0 flex-1 overflow-y-auto kh-paper',
            mode === 'read' && 'kh-reading',
            paper && 'kh-desk',
          )}
          onClick={(e) => {
            if (e.target === e.currentTarget && editable) editor?.commands.focus('end');
          }}
          data-testid="kh-scroll"
        >
          <div
            className={cn(
              'mx-auto w-full',
              paper
                ? 'kh-sheet my-4 sm:my-6'
                : cn(
                    'px-4 py-6 sm:px-8',
                    focus && 'pt-12',
                    layout.page === 'wide'
                      ? 'max-w-none'
                      : mode === 'read'
                        ? 'max-w-[46rem]'
                        : 'max-w-[58rem]',
                  ),
            )}
            style={
              paper
                ? {
                    maxWidth: `${paper.width}pt`,
                    minHeight: `${paper.height}pt`,
                    padding: `${Math.min(paper.margin, 72)}pt clamp(16px, 6%, ${paper.margin}pt)`,
                  }
                : undefined
            }
          >
            <KhFilesContext.Provider value={{ urls, refresh: refreshFiles }}>
              <EditorContent editor={editor} />
            </KhFilesContext.Provider>
          </div>
        </div>
        {comments ? (
          <CommentsPanel
            itemId={id}
            canComment={khRoleAtLeast(role, 'commenter')}
            isOwner={isOwner}
            quote={quote}
            onQuoteUsed={() => setQuote(null)}
            onClose={() => setComments(false)}
            onShowQuote={(q) => {
              if (!editor) return;
              setFindOpen(true);
              setFind(editor, { query: q.split('\n')[0]!, matchCase: true, wholeWord: false });
            }}
          />
        ) : null}
        {editor && khRoleAtLeast(role, 'commenter') ? (
          <CommentButton
            editor={editor}
            onPick={(q) => {
              setQuote(q);
              setComments(true);
            }}
          />
        ) : null}
      </div>

      {/* Status line */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-border bg-surface px-4 py-1.5 text-meta text-text-muted sm:px-6 kh-no-print">
        {busy ? (
          <span className="min-w-0 truncate" role="status">
            {busy}
          </span>
        ) : canWrite ? (
          <SaveStatus state={save} online={online} />
        ) : (
          <span data-testid="kh-status">{KH_ROLE_LABEL[role].can}</span>
        )}
        <span className="ms-auto tabular-nums" data-testid="kh-counts">
          {counts.words.toLocaleString()} words · {counts.chars.toLocaleString()} characters
        </span>
        {files.length ? (
          <span>
            {files.length} {files.length === 1 ? 'file' : 'files'}
          </span>
        ) : null}
      </div>

      <VersionsDialog
        open={dialog === 'versions'}
        onOpenChange={(o) => setDialog(o ? 'versions' : null)}
        item={item}
        canRestore={editable}
        beforeRestore={upToDate}
        onRestored={(it) => {
          saver.receive(it);
          setTitle(it.title);
          void cache<KhItem>(path, () => it);
        }}
      />
      <ShareDialog
        open={dialog === 'share'}
        onOpenChange={(o) => setDialog(o ? 'share' : null)}
        item={item}
        allowEveryone={policy?.shareEveryone !== false}
        onLeft={onGone}
      />
      <VoiceDialog
        open={dialog === 'voice'}
        onOpenChange={(o) => setDialog(o ? 'voice' : null)}
        onInsert={addSpoken}
      />
      <SaveTemplateDialog
        open={dialog === 'template'}
        onOpenChange={(o) => setDialog(o ? 'template' : null)}
        initial={{ name: title, color: item.color, content: doc }}
      />
      <MoveDialog
        open={dialog === 'move'}
        onOpenChange={(o) => setDialog(o ? 'move' : null)}
        item={item}
        before={upToDate}
        onMoved={onOpen}
      />
    </div>
  );
}

/** Google Docs wraps everything in a bold tag that isn't bold; Word leaves local picture links. */
function tidyPasted(html: string): string {
  if (!/docs-internal-guid|file:\/\/|<img/i.test(html)) return html;
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  for (const b of body.querySelectorAll('b[id^="docs-internal-guid"]'))
    b.replaceWith(...b.childNodes);
  for (const i of body.querySelectorAll('img:not([data-file-id])'))
    if (!/^https:/i.test(i.getAttribute('src') ?? '')) i.remove();
  return body.innerHTML;
}

function dataUrlFile(url: string, name: string): File {
  const [head = '', data = ''] = url.split(',', 2);
  const type = /^data:([^;,]+)/.exec(head)?.[1] ?? 'image/png';
  const raw = /;base64/i.test(head) ? atob(data) : decodeURIComponent(data);
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  return new File([bytes], `${name}.${type.split('/')[1]!.replace(/\+.*$/, '')}`, { type });
}

/** "Saved" only ever means that the server has it. */
function SaveStatus({ state, online }: { state: KhSaveState | null; online: boolean }) {
  const s = state?.status ?? 'saved';
  const [Icon, text] =
    s === 'refused'
      ? ([CloudAlert, 'Not saved · kept on this device'] as const)
      : s === 'local' || (s !== 'saved' && !online)
        ? ([CloudOff, 'Kept on this device · saves when you’re online'] as const)
        : s === 'retrying'
          ? ([CloudAlert, 'Not saved yet · trying again'] as const)
          : s === 'saving'
            ? ([CloudUpload, 'Saving…'] as const)
            : ([CloudCheck, `Saved ${relativeTime(state?.savedAt)}`] as const);
  return (
    <span
      role="status"
      data-testid="kh-status"
      data-status={s}
      className={cn(
        'flex min-w-0 items-center gap-1.5 truncate',
        s === 'refused' && 'text-danger',
        s === 'retrying' && 'text-warning',
      )}
    >
      <Icon className={cn('size-3.5 shrink-0', s === 'saved' && 'text-success')} aria-hidden />
      {text}
    </span>
  );
}

function People({ list }: { list: KhPresent[] }) {
  // One face per person, whatever number of devices they have it open on.
  const by = new Map<string, KhPresent>();
  for (const p of list) if (!by.has(p.userId) || p.editing) by.set(p.userId, p);
  const people = [...by.values()];
  if (!people.length) return null;
  return (
    <ul className="me-1.5 flex -space-x-2" aria-label="People here now" data-testid="kh-people">
      {people.slice(0, 4).map((p) => (
        <li
          key={p.userId}
          title={`${p.name} is ${p.editing ? 'editing' : 'reading'}`}
          className="rounded-full p-0.5"
          style={{ background: khPersonColor(p.userId) }}
        >
          <Avatar
            name={p.name}
            who={p.userId}
            src={avatarUrl(p.avatarUrl) ?? undefined}
            size="xs"
            profile={false}
          />
          <span className="sr-only">
            {p.name} is {p.editing ? 'editing' : 'reading'}
          </span>
        </li>
      ))}
      {people.length > 4 ? (
        <li className="grid size-7 place-items-center rounded-full border border-border bg-surface-raised text-[11px] font-bold text-text">
          +{people.length - 4}
        </li>
      ) : null}
    </ul>
  );
}

/** Appears beside selected text. */
function CommentButton({
  editor,
  onPick,
}: {
  editor: NonNullable<ReturnType<typeof useEditor>>;
  onPick: (quote: string) => void;
}) {
  const [at, setAt] = React.useState<{ left: number; top: number } | null>(null);
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const look = () => {
      if (timer) clearTimeout(timer);
      setAt(null);
      timer = setTimeout(() => {
        if (editor.isDestroyed) return;
        const { from, to, empty } = editor.state.selection;
        const text = empty ? '' : editor.state.doc.textBetween(from, to, '\n').trim();
        if (!text || text.length > 500 || editor.isActive('image')) return;
        const c = editor.view.coordsAtPos(to);
        const pane = editor.view.dom.closest('.kh-paper')?.getBoundingClientRect();
        if (!pane || c.bottom < pane.top || c.bottom > pane.bottom - 40) return;
        setAt({
          left: Math.max(pane.left + 8, Math.min(c.left, pane.right - 120)),
          top: c.bottom + 6,
        });
      }, 350);
    };
    const hide = () => setAt(null);
    editor.on('selectionUpdate', look);
    editor.on('blur', hide);
    const pane = editor.view.dom.closest('.kh-paper');
    pane?.addEventListener('scroll', hide);
    // Full screen, the comments panel, a smaller window: the text moved.
    const size = pane ? new ResizeObserver(look) : null;
    if (pane) size?.observe(pane);
    return () => {
      size?.disconnect();
      if (timer) clearTimeout(timer);
      editor.off('selectionUpdate', look);
      editor.off('blur', hide);
      pane?.removeEventListener('scroll', hide);
    };
  }, [editor]);
  if (!at) return null;
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        const { from, to } = editor.state.selection;
        onPick(editor.state.doc.textBetween(from, to, '\n').trim());
        setAt(null);
      }}
      style={at}
      className="fixed z-30 inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-meta font-semibold text-text shadow-lg hover:border-accent"
      data-testid="kh-comment-selection"
    >
      <MessageSquareText className="size-3.5 text-accent" /> Comment
    </button>
  );
}

function LayoutForm({
  value,
  onChange,
}: {
  value: KhLayout;
  onChange: (p: Partial<KhLayout>) => void;
}) {
  const paper = value.page !== 'web' && value.page !== 'wide';
  const group = <K extends keyof KhLayout>(
    label: string,
    key: K,
    options: [KhLayout[K], string][],
  ) => (
    <fieldset className="mb-3 last:mb-0">
      <legend className="mb-1.5 text-meta font-semibold text-text-muted">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, name]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value[key] === v}
            onClick={() => onChange({ [key]: v } as Partial<KhLayout>)}
            className={cn(
              'rounded-lg border px-2.5 py-1.5 text-meta font-semibold',
              value[key] === v
                ? 'border-accent bg-accent/12 text-accent'
                : 'border-border text-text-muted hover:text-text',
            )}
          >
            {name}
          </button>
        ))}
      </div>
    </fieldset>
  );
  return (
    <>
      {group('Page', 'page', [
        ['web', 'Standard'],
        ['wide', 'Full width'],
        ['a4', 'A4 paper'],
        ['letter', 'Letter paper'],
        ['legal', 'Legal paper'],
      ])}
      {paper
        ? group('Direction', 'orientation', [
            ['portrait', 'Portrait'],
            ['landscape', 'Landscape'],
          ])
        : null}
      {paper
        ? group('Margins', 'margin', [
            ['narrow', 'Narrow'],
            ['normal', 'Normal'],
            ['wide', 'Wide'],
          ])
        : null}
      <p className="text-[11px] text-text-subtle">
        Paper size and margins also apply to PDF, Word and printing.
      </p>
    </>
  );
}

function Colours({ value, onPick }: { value: string | null; onPick: (c: string | null) => void }) {
  return (
    <>
      <div className="px-2.5 pb-1 pt-2 text-meta font-semibold text-text-muted">Colour</div>
      <div className="flex flex-wrap gap-1.5 px-2.5 pb-2">
        {[null, ...KH_COLORS].map((c) => (
          <button
            key={c ?? 'none'}
            type="button"
            aria-label={c ? `Colour ${c}` : 'No colour'}
            aria-pressed={value === c}
            onClick={() => onPick(c)}
            className={cn(
              'size-6 rounded-full',
              !c && 'border-2 border-dashed border-border',
              value === c && 'ring-2 ring-accent ring-offset-1 ring-offset-surface',
            )}
            style={{ background: c ?? undefined }}
          />
        ))}
      </div>
    </>
  );
}

function BannerBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      className="ms-auto shrink-0 rounded-md px-2 py-1 font-semibold text-accent hover:bg-surface"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Banner({
  tone,
  children,
  testId,
}: {
  tone: 'info' | 'warn';
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <div
      role="status"
      data-testid={testId}
      className={cn(
        'flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2 text-meta sm:px-6',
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
