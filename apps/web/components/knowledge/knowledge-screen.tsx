'use client';
import * as React from 'react';
import { toApiUrl } from '@/lib/config';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  CheckSquare,
  Clock,
  FilePlus2,
  FileText,
  Files,
  LayoutDashboard,
  Library,
  NotebookPen,
  Paperclip,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Star,
  StickyNote,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_KH_POLICY,
  KH_DEFAULT_FILE_TYPES,
  khFileAllowed,
  type KhItem,
  type KhItemSummary,
  type KhOverview,
  type KhPolicy,
  type KhSearchHit,
  type KhTree,
  type KhView,
} from '@sampledge/contracts';
import { Avatar, Button, Input, Switch, cn, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useEngine } from '@/lib/engine';
import { canAny, useWorkspaceAccess } from '@/lib/workspace-access';
import { relativeTime, useKh, useKhApi, useKhCache } from '@/lib/knowledge';
import { formatBytes } from '@/lib/uploads';
import { avatarUrl } from '../workspace/helpers';
import { SectionIcon, useSectionStyle } from '../section/section-identity';
import { FeatureHelp } from '../feature-help';
import { KhPage } from './kh-page';
import { EmptyState, NotebooksView, createKh, type NotebookNav } from './kh-notebooks';
import { NotebookDialog, TemplateDialog } from './kh-dialogs';
import { KnowledgePolicyPanel } from './kh-policy';
import './knowledge.css';

interface Nav extends NotebookNav {
  view: KhView;
  noteId: string | null;
}
const NAV_KEY = 'sampconnect.kh.nav';
const START: Nav = {
  view: 'overview',
  notebookId: null,
  sectionId: null,
  pageId: null,
  noteId: null,
};

function useNav(): [Nav, (n: Partial<Nav>) => void] {
  const [nav, setNav] = React.useState<Nav>(START);
  React.useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(NAV_KEY) ?? 'null') as Nav | null;
      if (v && typeof v.view === 'string') setNav({ ...START, ...v });
    } catch {
      /* first visit */
    }
  }, []);
  const set = React.useCallback((n: Partial<Nav>) => {
    setNav((prev) => {
      const next = { ...prev, ...n };
      try {
        localStorage.setItem(NAV_KEY, JSON.stringify(next));
      } catch {
        /* private mode */
      }
      return next;
    });
  }, []);
  return [nav, set];
}

const VIEWS: { id: KhView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'notebooks', label: 'My Notebooks', icon: Library },
  { id: 'notes', label: 'My Notes', icon: StickyNote },
  { id: 'favorites', label: 'Favourites', icon: Star },
  { id: 'archive', label: 'Archive', icon: Archive },
  { id: 'trash', label: 'Recently deleted', icon: Trash2 },
  { id: 'settings', label: 'Settings', icon: Settings2 },
];

/**
 * SampConnect Knowledge Hub (docs/knowledge-hub.md): a private place to write, organise and find
 * notes. Its own navigation (Overview, My Notebooks, My Notes, Favourites, Archive, Recently
 * deleted, Settings) and its own look; later stages add Docs, the vault, meeting notes, the
 * journal, collections and the document library.
 */
export function KnowledgeScreen() {
  const [nav, setNavRaw] = useNav();
  const style = useSectionStyle('knowledge');
  const overview = useKh<KhOverview>('/v1/knowledge/overview');
  const tree = useKh<KhTree>('/v1/knowledge/tree');
  const policy = overview.data?.policy;
  const setNav = React.useCallback((n: Partial<Nav>) => setNavRaw(n), [setNavRaw]);
  const go = (view: KhView) => setNav({ view });

  const openItem = (it: Pick<KhItemSummary, 'itemId' | 'kind' | 'notebookId' | 'sectionId'>) => {
    if (it.kind === 'note') setNav({ view: 'notes', noteId: it.itemId });
    else if (it.kind === 'page')
      setNav({
        view: 'notebooks',
        notebookId: it.notebookId,
        sectionId: it.sectionId,
        pageId: it.itemId,
      });
    else if (it.kind === 'section')
      setNav({ view: 'notebooks', notebookId: it.notebookId, sectionId: it.itemId, pageId: null });
    else setNav({ view: 'notebooks', notebookId: it.itemId, sectionId: null, pageId: null });
  };

  return (
    <div
      className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-bg"
      style={style}
      data-testid="knowledge-hub"
    >
      <header className="relative z-20 flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-surface/80 px-4 py-3 backdrop-blur sm:px-6">
        <SectionIcon section="knowledge" icon={BookOpen} size={34} interactive />
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate font-display text-h3 text-text">Knowledge Hub</h1>
          <FeatureHelp id="knowledge" />
        </div>
        <KhSearch onOpen={openItem} />
      </header>

      {/* Narrow screens: chips */}
      <nav
        aria-label="Knowledge Hub sections"
        className="scroll-fade-x flex shrink-0 gap-1.5 overflow-x-auto border-b border-border px-4 py-2 lg:hidden"
      >
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => go(v.id)}
            aria-current={nav.view === v.id ? 'page' : undefined}
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-meta font-semibold transition-colors',
              nav.view === v.id
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border bg-surface text-text-muted',
            )}
          >
            <v.icon className="size-3.5" />
            {v.label}
          </button>
        ))}
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1">
        <aside
          className="hidden w-56 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border bg-surface/50 p-3 lg:flex"
          aria-label="Knowledge Hub sections"
        >
          {VIEWS.map((v) => {
            const on = nav.view === v.id;
            const count =
              v.id === 'favorites'
                ? overview.data?.counts.favorites
                : v.id === 'trash'
                  ? overview.data?.counts.trash
                  : v.id === 'notes'
                    ? overview.data?.counts.notes
                    : v.id === 'notebooks'
                      ? overview.data?.counts.notebooks
                      : undefined;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => go(v.id)}
                aria-current={on ? 'page' : undefined}
                data-testid={`kh-nav-${v.id}`}
                className={cn(
                  'flex items-center gap-2.5 rounded-lg px-3 py-2 text-start text-label transition-colors',
                  on
                    ? 'bg-accent text-accent-fg shadow-sm'
                    : 'text-text-muted hover:bg-surface-raised hover:text-text',
                )}
              >
                <v.icon className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{v.label}</span>
                {count ? (
                  <span
                    className={cn(
                      'rounded-full px-1.5 text-[11px] tabular-nums',
                      on ? 'bg-white/25' : 'bg-surface-raised',
                    )}
                  >
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
          <div className="mt-auto rounded-xl border border-border bg-surface p-3 text-meta text-text-muted">
            <ShieldCheck className="mb-1 size-4 text-accent" />
            Your notes are private. Admins can’t open them.
          </div>
        </aside>

        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          {nav.view === 'overview' ? (
            <OverviewView
              data={overview.data}
              tree={tree.data}
              policy={policy}
              onOpen={openItem}
              setNav={setNav}
            />
          ) : nav.view === 'notebooks' ? (
            <NotebooksView tree={tree.data} policy={policy} nav={nav} setNav={setNav} />
          ) : nav.view === 'notes' ? (
            <NotesView
              policy={policy}
              noteId={nav.noteId}
              setNote={(noteId) => setNav({ noteId })}
            />
          ) : nav.view === 'favorites' ? (
            <ListView
              view="favorites"
              title="Favourites"
              empty="Star a note or page to keep it here."
              onOpen={openItem}
            />
          ) : nav.view === 'archive' ? (
            <ListView
              view="archived"
              title="Archive"
              empty="Archived notebooks, sections, pages and notes rest here, out of the way."
              onOpen={openItem}
            />
          ) : nav.view === 'trash' ? (
            <ListView
              view="trash"
              title="Recently deleted"
              empty="Nothing here. Deleted items stay for a while before they are erased."
              onOpen={openItem}
              trashDays={policy?.trashDays}
            />
          ) : (
            <SettingsView policy={policy} />
          )}
        </main>
      </div>
    </div>
  );
}

// ── Search ──

function KhSearch({ onOpen }: { onOpen: (it: KhSearchHit) => void }) {
  const api = useKhApi();
  const { state } = useEngine();
  const [q, setQ] = React.useState('');
  const [hits, setHits] = React.useState<KhSearchHit[] | null>(null);
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const term = q.trim();
    if (!term) return setHits(null);
    if (!state.online) return setHits([]);
    const t = setTimeout(() => {
      api.search(term).then(setHits, () => setHits([]));
    }, 220);
    return () => clearTimeout(t);
  }, [q, api, state.online]);
  React.useEffect(() => {
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, []);
  return (
    <div ref={ref} className="relative order-last w-full sm:order-none sm:ml-auto sm:w-72 lg:w-96">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
      <Input
        aria-label="Search Knowledge Hub"
        placeholder="Search notes, pages and notebooks"
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        className="h-9 pl-8"
        data-testid="kh-search"
        data-shortcut="app.findHere"
      />
      {q ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => setQ('')}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-text-subtle hover:text-text"
        >
          <X className="size-4" />
        </button>
      ) : null}
      {open && q.trim() && hits ? (
        <div
          className="absolute left-0 right-0 top-11 z-40 max-h-[60vh] overflow-y-auto rounded-xl border border-border bg-surface p-1.5 shadow-xl"
          role="listbox"
          aria-label="Results"
          data-testid="kh-search-results"
        >
          {!state.online ? (
            <p className="p-3 text-meta text-text-muted">Search needs a connection.</p>
          ) : !hits.length ? (
            <p className="p-3 text-meta text-text-muted">Nothing found for “{q.trim()}”.</p>
          ) : (
            hits.map((h) => (
              <button
                key={h.itemId}
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => {
                  onOpen(h);
                  setOpen(false);
                }}
                className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-start hover:bg-surface-raised"
              >
                <KindIcon it={h} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-semibold text-text">
                    {h.title}
                  </span>
                  {h.path ? (
                    <span className="block truncate text-[11px] text-text-subtle">{h.path}</span>
                  ) : null}
                  {h.snippet ? (
                    <span className="line-clamp-2 text-meta text-text-muted">{h.snippet}</span>
                  ) : null}
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

function KindIcon({ it }: { it: Pick<KhItemSummary, 'kind' | 'icon' | 'color'> }) {
  if (it.kind === 'notebook')
    return (
      <span
        className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-raised text-[18px]"
        aria-hidden
      >
        {it.icon ?? '📓'}
      </span>
    );
  const Icon = it.kind === 'note' ? StickyNote : it.kind === 'section' ? Library : FileText;
  return (
    <span
      className="grid size-8 shrink-0 place-items-center rounded-lg text-white"
      style={{ background: it.color ?? 'var(--sec-from, var(--sc-color-accent))' }}
      aria-hidden
    >
      <Icon className="size-4" />
    </span>
  );
}

// ── Overview ──

function useClock() {
  const [now, setNow] = React.useState<Date | null>(null);
  React.useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function OverviewView({
  data,
  tree,
  policy,
  onOpen,
  setNav,
}: {
  data: KhOverview | undefined;
  tree: KhTree | undefined;
  policy: KhPolicy | undefined;
  onOpen: (it: KhItemSummary) => void;
  setNav: (n: Partial<Nav>) => void;
}) {
  const { session } = useAuth();
  const api = useKhApi();
  const cache = useKhCache();
  const { toast } = useToast();
  const { state } = useEngine();
  const now = useClock();
  const [tpl, setTpl] = React.useState(false);
  const [nb, setNb] = React.useState(false);
  const upload = React.useRef<HTMLInputElement>(null);
  const name = session?.user.displayName ?? '';
  const first = name.split(' ')[0] ?? '';
  const hour = now?.getHours() ?? 9;
  const greet =
    hour < 5
      ? 'Working late'
      : hour < 12
        ? 'Good morning'
        : hour < 17
          ? 'Good afternoon'
          : 'Good evening';
  const canWrite = policy?.enabled !== false;
  const c = data?.counts;

  const newNote = async (templateId?: string, title?: string) => {
    const id = await createKh(api, cache, 'note', { title, templateId });
    setNav({ view: 'notes', noteId: id });
  };
  const uploadDoc = async (f: File) => {
    const p = policy ?? DEFAULT_KH_POLICY;
    const why = khFileAllowed(p, f.name, f.size);
    if (why) return toast({ title: `Can’t upload ${f.name}`, description: why, tone: 'danger' });
    try {
      const made = await api.createNow({ kind: 'note', title: f.name.replace(/\.[^.]+$/, '') });
      const kf = await api.attach(made.item.itemId, f);
      const isImg = f.type.startsWith('image/') && f.type !== 'image/svg+xml';
      await api.save(made.item.itemId, {
        kind: 'note',
        baseRev: made.item.rev,
        content: {
          type: 'doc',
          content: [
            isImg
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
            { type: 'paragraph' },
          ],
        },
      });
      setNav({ view: 'notes', noteId: made.item.itemId });
    } catch (e) {
      toast({
        title: `Couldn’t upload ${f.name}`,
        description: (e as Error).message,
        tone: 'danger',
      });
    }
  };

  const quick: {
    label: string;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
    run: () => void;
    disabled?: boolean;
    testId: string;
  }[] = [
    {
      label: 'New note',
      hint: 'A blank page to write on',
      icon: NotebookPen,
      run: () => void newNote(),
      testId: 'kh-quick-note',
    },
    {
      label: 'Digital notebook',
      hint: 'Sections, pages and subpages',
      icon: Library,
      run: () => setNb(true),
      disabled: policy?.notebooks === false,
      testId: 'kh-quick-notebook',
    },
    {
      label: 'From a template',
      hint: 'Daily notes, brief, study notes…',
      icon: FilePlus2,
      run: () => setTpl(true),
      testId: 'kh-quick-template',
    },
    {
      label: 'Checklist',
      hint: 'Things to tick off',
      icon: CheckSquare,
      run: () => void newNote('checklist', 'Checklist'),
      testId: 'kh-quick-checklist',
    },
    {
      label: 'Upload a document',
      hint: state.online ? 'Kept in a note you can annotate' : 'Needs a connection',
      icon: Upload,
      run: () => upload.current?.click(),
      disabled: !state.online,
      testId: 'kh-quick-upload',
    },
  ];

  return (
    <div className="min-h-0 flex-1 overflow-y-auto" data-testid="kh-overview">
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 sm:px-6">
        {/* Hero */}
        <section className="kh-hero relative overflow-hidden rounded-3xl border border-border p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-4">
            <Avatar
              name={name || 'You'}
              src={avatarUrl(session?.user.avatarUrl ?? null) ?? undefined}
              size="lg"
              profile={false}
            />
            <div className="min-w-0 flex-1">
              <p className="text-meta font-semibold uppercase tracking-wide text-text-muted">
                {now
                  ? now.toLocaleDateString(undefined, {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })
                  : ' '}
              </p>
              <h2 className="font-display text-h2 font-bold text-text">
                {greet}
                {first ? `, ${first}` : ''}
              </h2>
              <p className="text-label text-text-muted">
                Your private place to write, organise and find everything you know.
              </p>
            </div>
            <div className="text-end">
              <div
                className="font-display text-[34px] font-bold leading-none tabular-nums text-text"
                aria-label="Time"
              >
                {now
                  ? now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
                  : ''}
              </div>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              {
                label: 'Notes',
                value: c?.notes,
                icon: StickyNote,
                go: () => setNav({ view: 'notes' }),
              },
              {
                label: 'Pages',
                value: c?.pages,
                icon: FileText,
                go: () => setNav({ view: 'notebooks' }),
              },
              {
                label: 'Notebooks',
                value: c?.notebooks,
                icon: Library,
                go: () => setNav({ view: 'notebooks', notebookId: null }),
              },
              { label: 'Files', value: c?.files, icon: Paperclip, go: () => undefined },
              { label: 'Pinned', value: c?.pinned, icon: Pin, go: () => undefined },
              {
                label: 'Favourites',
                value: c?.favorites,
                icon: Star,
                go: () => setNav({ view: 'favorites' }),
              },
            ].map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={s.go}
                className="kh-lift flex items-center gap-2.5 rounded-2xl border border-border bg-surface/80 px-3 py-2.5 text-start backdrop-blur"
                data-testid={`kh-stat-${s.label.toLowerCase()}`}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent">
                  <s.icon className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block font-display text-h3 font-bold leading-tight tabular-nums text-text">
                    {s.value ?? '–'}
                  </span>
                  <span className="block truncate text-meta text-text-muted">{s.label}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Quick create */}
        {canWrite ? (
          <section aria-label="Create">
            <h3 className="mb-2.5 text-label font-bold text-text">Create</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {quick.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={q.run}
                  disabled={q.disabled}
                  data-testid={q.testId}
                  className="kh-lift group flex items-center gap-3 rounded-2xl border border-border bg-surface p-3 text-start disabled:cursor-not-allowed disabled:opacity-50 lg:flex-col lg:items-start"
                >
                  <span
                    className="grid size-10 shrink-0 place-items-center rounded-xl text-white shadow-sm transition-transform group-hover:scale-105"
                    style={{
                      background:
                        'linear-gradient(135deg, var(--sec-from, var(--sc-color-accent)), var(--sec-to, var(--sc-color-accent)))',
                    }}
                  >
                    <q.icon className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-label font-semibold text-text">{q.label}</span>
                    <span className="block text-meta text-text-muted">{q.hint}</span>
                  </span>
                </button>
              ))}
            </div>
            <input
              ref={upload}
              type="file"
              hidden
              accept={(policy?.fileTypes ?? [...KH_DEFAULT_FILE_TYPES])
                .map((t) => `.${t}`)
                .join(',')}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void uploadDoc(f);
              }}
            />
          </section>
        ) : (
          <div className="rounded-2xl border border-warning/30 bg-warning/10 p-4 text-label text-text">
            Knowledge Hub is turned off in this workspace. You can still read, download and delete
            your notes.
          </div>
        )}

        {!data ? (
          <p className="text-label text-text-muted">Loading your notes…</p>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Panel
              title="Pinned"
              icon={Pin}
              items={data.pinned}
              empty="Pin a note to keep it on top."
              onOpen={onOpen}
            />
            <Panel
              title="Recently edited"
              icon={Clock}
              items={data.recentlyEdited}
              empty="Nothing written yet."
              onOpen={onOpen}
            />
            <section className="rounded-2xl border border-border bg-surface p-4">
              <PanelHead title="Quick access notebooks" icon={Library} />
              {data.notebooks.length ? (
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {data.notebooks.map((n) => {
                    const pages = tree?.pages.filter((p) => p.notebookId === n.itemId).length ?? 0;
                    return (
                      <li key={n.itemId}>
                        <button
                          type="button"
                          onClick={() => onOpen(n)}
                          className="kh-lift kh-spine flex w-full flex-col items-start gap-1 rounded-xl border border-border bg-surface-raised py-2.5 pe-2 ps-5 text-start"
                          style={{ ['--kh-color' as string]: n.color ?? undefined }}
                        >
                          <span className="text-[22px] leading-none" aria-hidden>
                            {n.icon ?? '📓'}
                          </span>
                          <span className="line-clamp-1 text-label font-semibold text-text">
                            {n.title}
                          </span>
                          <span className="text-[11px] text-text-muted">{pages} pages</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-meta text-text-muted">No notebooks yet.</p>
              )}
            </section>
            <Panel
              title="Favourites"
              icon={Star}
              items={data.favorites}
              empty="Star what you use often."
              onOpen={onOpen}
            />
            <Panel
              title="Recently viewed"
              icon={BookOpen}
              items={data.recentlyViewed}
              empty="Pages you open show here."
              onOpen={onOpen}
            />
            <section className="rounded-2xl border border-border bg-surface p-4">
              <PanelHead title="Recently uploaded files" icon={Files} />
              {data.recentFiles.length ? (
                <ul className="space-y-1">
                  {data.recentFiles.map((f) => (
                    <li
                      key={f.fileId}
                      className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-surface-raised"
                    >
                      <Paperclip className="size-4 shrink-0 text-text-muted" />
                      <span className="min-w-0 flex-1">
                        {f.url ? (
                          <a
                            href={toApiUrl(f.url)}
                            target="_blank"
                            rel="noreferrer"
                            className="block truncate text-label text-text hover:underline"
                          >
                            {f.fileName}
                          </a>
                        ) : (
                          <span className="block truncate text-label text-text">{f.fileName}</span>
                        )}
                        <span className="block truncate text-[11px] text-text-muted">
                          {formatBytes(f.sizeBytes)} · in {f.itemTitle}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-meta text-text-muted">Files you attach to notes show here.</p>
              )}
            </section>
          </div>
        )}
      </div>
      <TemplateDialog
        open={tpl}
        onOpenChange={setTpl}
        onPick={(t, n) => void newNote(t, n || undefined)}
      />
      <NotebookDialog
        open={nb}
        onOpenChange={setNb}
        initial={null}
        onSave={async (v) => {
          const id = await createKh(api, cache, 'notebook', v);
          setNav({ view: 'notebooks', notebookId: id, sectionId: null, pageId: null });
        }}
      />
    </div>
  );
}

function PanelHead({
  title,
  icon: Icon,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <h3 className="mb-2 flex items-center gap-2 text-label font-bold text-text">
      <Icon className="size-4 text-accent" /> {title}
    </h3>
  );
}

function Panel({
  title,
  icon,
  items,
  empty,
  onOpen,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  items: KhItemSummary[];
  empty: string;
  onOpen: (it: KhItemSummary) => void;
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <PanelHead title={title} icon={icon} />
      {items.length ? (
        <ul className="space-y-0.5">
          {items.slice(0, 6).map((it) => (
            <li key={it.itemId}>
              <ItemRow it={it} onOpen={() => onOpen(it)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-meta text-text-muted">{empty}</p>
      )}
    </section>
  );
}

function ItemRow({
  it,
  onOpen,
  extra,
}: {
  it: KhItemSummary;
  onOpen?: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-surface-raised">
      <button
        type="button"
        onClick={onOpen}
        disabled={!onOpen}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
      >
        <KindIcon it={it} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-label font-semibold text-text">{it.title}</span>
          <span className="block truncate text-[11px] text-text-muted">
            {it.excerpt ||
              ({ notebook: 'Notebook', section: 'Section', page: 'Page', note: 'Note' } as const)[
                it.kind
              ]}
          </span>
        </span>
        <span className="hidden shrink-0 text-[11px] text-text-subtle sm:block">
          {relativeTime(it.updatedAt)}
        </span>
      </button>
      {extra}
    </div>
  );
}

// ── My Notes ──

function NotesView({
  policy,
  noteId,
  setNote,
}: {
  policy: KhPolicy | undefined;
  noteId: string | null;
  setNote: (id: string | null) => void;
}) {
  const { data } = useKh<KhItemSummary[]>('/v1/knowledge/items?view=all&kind=note');
  const api = useKhApi();
  const cache = useKhCache();
  const [tpl, setTpl] = React.useState(false);
  const [filter, setFilter] = React.useState('');
  const notes = (data ?? [])
    .filter(
      (n) => !filter || `${n.title} ${n.excerpt}`.toLowerCase().includes(filter.toLowerCase()),
    )
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const create = async (templateId?: string, title?: string) => {
    const id = await createKh(api, cache, 'note', { title, templateId });
    await cache<KhItemSummary[]>('/v1/knowledge/items?view=all&kind=note', (prev) =>
      prev ? prev : prev,
    );
    setNote(id);
  };
  if (noteId)
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <button
          type="button"
          onClick={() => setNote(null)}
          className="flex shrink-0 items-center gap-1.5 border-b border-border px-4 py-2 text-meta font-semibold text-text-muted hover:text-text sm:px-6"
          data-testid="kh-back-notes"
        >
          ← All notes
        </button>
        <KhPage
          itemId={noteId}
          policy={policy}
          onGone={() => setNote(null)}
          onDuplicated={(it: KhItem) => setNote(it.itemId)}
        />
      </div>
    );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6" data-testid="kh-notes">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-h3 text-text">My Notes</h2>
          <p className="text-meta text-text-muted">Quick notes that don’t need a notebook.</p>
        </div>
        <Input
          aria-label="Filter notes"
          placeholder="Filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="h-9 w-40"
        />
        {policy?.enabled !== false ? (
          <>
            <Button size="sm" variant="secondary" onClick={() => setTpl(true)}>
              <FilePlus2 /> Template
            </Button>
            <Button size="sm" onClick={() => void create()} data-testid="kh-new-note">
              <Plus /> New note
            </Button>
          </>
        ) : null}
      </div>
      {notes.length ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {notes.map((n) => (
            <li key={n.itemId}>
              <button
                type="button"
                onClick={() => setNote(n.itemId)}
                data-testid="kh-note-card"
                className="kh-lift relative flex h-44 w-full flex-col overflow-hidden rounded-2xl border border-border bg-surface p-4 text-start"
                style={
                  n.color
                    ? {
                        background: `linear-gradient(160deg, color-mix(in srgb, ${n.color} 22%, var(--sc-color-surface)), var(--sc-color-surface) 70%)`,
                        borderColor: `color-mix(in srgb, ${n.color} 40%, var(--sc-color-border))`,
                      }
                    : undefined
                }
              >
                <span className="flex items-start gap-2">
                  <span className="line-clamp-2 min-w-0 flex-1 text-label font-bold text-text">
                    {n.title}
                  </span>
                  {n.pinned ? (
                    <Pin className="size-3.5 shrink-0 text-accent" aria-label="Pinned" />
                  ) : null}
                  {n.favorite ? (
                    <Star
                      className="size-3.5 shrink-0 fill-current text-warning"
                      aria-label="Favourite"
                    />
                  ) : null}
                </span>
                <span className="mt-1.5 line-clamp-4 flex-1 text-meta text-text-muted">
                  {n.excerpt || 'Empty note'}
                </span>
                <span className="mt-2 flex items-center gap-2 text-[11px] text-text-subtle">
                  {relativeTime(n.updatedAt)} · {n.words} words
                  {n.fileCount ? (
                    <>
                      {' '}
                      · <Paperclip className="size-3" /> {n.fileCount}
                    </>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title={filter ? 'No matching notes' : 'No notes yet'}
          text={filter ? 'Try other words.' : 'Write your first note. It saves as you type.'}
          action={
            !filter && policy?.enabled !== false ? (
              <Button onClick={() => void create()}>
                <Plus /> New note
              </Button>
            ) : null
          }
        />
      )}
      <TemplateDialog
        open={tpl}
        onOpenChange={setTpl}
        onPick={(t, n) => void create(t, n || undefined)}
      />
    </div>
  );
}

// ── Favourites, Archive, Recently deleted ──

function ListView({
  view,
  title,
  empty,
  onOpen,
  trashDays,
}: {
  view: 'favorites' | 'archived' | 'trash';
  title: string;
  empty: string;
  onOpen: (it: KhItemSummary) => void;
  trashDays?: number;
}) {
  const path = `/v1/knowledge/items?view=${view}`;
  const { data, reload } = useKh<KhItemSummary[]>(path);
  const api = useKhApi();
  const cache = useKhCache();
  const { toast } = useToast();
  const drop = (id: string) =>
    cache<KhItemSummary[]>(path, (p) => p?.filter((x) => x.itemId !== id));
  const run = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    }
  };
  const items = data ?? [];
  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6"
      data-testid={`kh-list-${view}`}
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-h3 text-text">{title}</h2>
          {view === 'trash' ? (
            <p className="text-meta text-text-muted">
              Items are erased {trashDays ?? 30} days after they are deleted. Restoring brings back
              what was deleted with them.
            </p>
          ) : null}
        </div>
        {view === 'trash' && items.length ? (
          <Button
            size="sm"
            variant="danger"
            onClick={() =>
              void run(async () => {
                await api.emptyTrash();
                await reload();
              }, 'Recently deleted is empty')
            }
          >
            <Trash2 /> Empty now
          </Button>
        ) : null}
      </div>
      {items.length ? (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
          {items.map((it) => (
            <li key={it.itemId} className="px-2 py-1">
              <ItemRow
                it={it}
                onOpen={view === 'trash' ? undefined : () => onOpen(it)}
                extra={
                  view === 'trash' ? (
                    <span className="flex shrink-0 gap-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          void run(async () => {
                            await drop(it.itemId);
                            await api.restore(it.itemId);
                          }, 'Restored')
                        }
                        data-testid="kh-restore"
                      >
                        <RotateCcw /> Restore
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete ${it.title} for good`}
                        onClick={() =>
                          void run(async () => {
                            await drop(it.itemId);
                            await api.erase(it.itemId);
                          }, 'Deleted for good')
                        }
                      >
                        <Trash2 />
                      </Button>
                    </span>
                  ) : view === 'archived' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void run(async () => {
                          await drop(it.itemId);
                          await api.archive(it.itemId, false);
                        }, 'Back from the archive')
                      }
                    >
                      <ArchiveRestore /> Unarchive
                    </Button>
                  ) : (
                    <button
                      type="button"
                      aria-label="Remove from favourites"
                      className="grid size-8 place-items-center rounded-md text-warning hover:bg-surface"
                      onClick={() =>
                        void run(async () => {
                          await drop(it.itemId);
                          await api.mark(it.itemId, { favorite: false });
                        }, 'Removed from favourites')
                      }
                    >
                      <Star className="size-4 fill-current" />
                    </button>
                  )
                }
              />
              {view === 'trash' && it.deletedAt ? (
                <p className="px-2 pb-1 text-[11px] text-text-subtle">
                  Deleted {relativeTime(it.deletedAt)}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={`No items in ${title}`} text={empty} />
      )}
    </div>
  );
}

// ── Settings ──

function SettingsView({ policy }: { policy: KhPolicy | undefined }) {
  const { session } = useAuth();
  const access = useWorkspaceAccess();
  const canManage = canAny(access, session?.user.role, ['knowledge.manage']);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6" data-testid="kh-settings">
      <div className="mx-auto max-w-3xl space-y-5">
        <section className="rounded-2xl border border-border bg-surface p-5">
          <h2 className="flex items-center gap-2 font-display text-h3 text-text">
            <ShieldCheck className="size-5 text-accent" /> Privacy
          </h2>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-label text-text-muted">
            <li>
              Notebooks, pages and notes are yours alone. Workspace owners and admins can’t open
              them.
            </li>
            <li>
              Everything syncs to your other devices and is kept on this device to read offline.
            </li>
            <li>
              Deleted items stay in Recently deleted for {policy?.trashDays ?? 30} days, then they
              are erased with their files.
            </li>
            <li>Up to {policy?.versionsKept ?? 100} versions are kept for each page.</li>
          </ul>
        </section>
        {canManage ? (
          <KnowledgePolicyPanel />
        ) : (
          <section className="rounded-2xl border border-border bg-surface p-5 text-label text-text-muted">
            <h2 className="mb-2 font-display text-h3 text-text">Workspace rules</h2>
            Attachments up to {policy?.maxAttachmentMb ?? 50} MB:{' '}
            {(policy?.fileTypes ?? []).join(', ')}.
          </section>
        )}
      </div>
    </div>
  );
}
