'use client';
import { AnimatedLogo } from '@/components/brand';
import * as React from 'react';
import { toApiUrl } from '@/lib/config';
import {
  Archive,
  BookOpen,
  BriefcaseBusiness,
  CheckSquare,
  Clock,
  CloudAlert,
  FilePlus2,
  FileText,
  Files,
  LayoutDashboard,
  LayoutTemplate,
  Library,
  Mic,
  NotebookPen,
  Paperclip,
  Pin,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Star,
  StickyNote,
  Trash2,
  Upload,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import {
  DEFAULT_KH_POLICY,
  KH_DEFAULT_FILE_TYPES,
  KH_VIEWS,
  khFileAllowed,
  khRoleAtLeast,
  khTemplate,
  type KhDoc,
  type KhItemSummary,
  type KhOverview,
  type KhPolicy,
  type KhSearchHit,
  type KhTree,
  type KhView,
} from '@sampledge/contracts';
import { Avatar, Button, Input, cn, useToast, ZonePanel, LogoLoader } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useEngine } from '@/lib/engine';
import { canAny, useWorkspaceAccess } from '@/lib/workspace-access';
import {
  relativeTime,
  useKh,
  useKhApi,
  useKhCache,
  useKhSaver,
  useKhUnsent,
} from '@/lib/knowledge';
import { formatBytes } from '@/lib/uploads';
import { avatarUrl } from '../workspace/helpers';
import { SectionIcon, useSectionStyle } from '../section/section-identity';
import { FeatureHelp } from '../feature-help';
import { KhPage } from './kh-page';
import { NotebooksView, type NotebookNav } from './kh-notebooks';
import { NotebookDialog } from './kh-dialogs';
import { createFromTemplate, createKh, type PickedTemplate } from './kh-items';
import { ItemRow, ItemsView, KindIcon, type OpenItem } from './kh-list';
import { KnowledgePolicyPanel } from './kh-policy';
import { useFeatureShown } from '@/lib/features';
import { VoiceDialog } from './kh-voice';
import { TemplateDialog, TemplateGallery } from './kh-templates';
import './knowledge.css';

interface Nav extends NotebookNav {
  view: KhView;
  noteId: string | null;
}
const NAV_KEY = 'sampconnect.kh.nav';
const VIEW_SET = new Set<string>(KH_VIEWS);
const START: Nav = {
  view: 'overview',
  notebookId: null,
  sectionId: null,
  pageId: null,
  noteId: null,
};

/** Where you were, for this account only: ids of one account mean nothing in the other. */
function useNav(): [Nav, (n: Partial<Nav>) => void] {
  const { session } = useAuth();
  const key = `${NAV_KEY}|${session?.tenant.tenantId ?? ''}|${session?.user.userId ?? ''}`;
  const [nav, setNav] = React.useState<Nav>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Nav | null;
      return v && VIEW_SET.has(v.view) ? { ...START, ...v } : START;
    } catch {
      return START;
    }
  });
  const set = React.useCallback(
    (n: Partial<Nav>) => {
      setNav((prev) => {
        const next = { ...prev, ...n };
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* private mode */
        }
        return next;
      });
    },
    [key],
  );
  return [nav, set];
}

const VIEWS: { id: KhView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'notes', label: 'My Notes', icon: StickyNote },
  { id: 'notebooks', label: 'My Notebooks', icon: Library },
  { id: 'shared', label: 'Shared', icon: UsersRound },
  { id: 'pinned', label: 'Pinned', icon: Pin },
  { id: 'favorites', label: 'Favourites', icon: Star },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'archive', label: 'Archive', icon: Archive },
  { id: 'trash', label: 'Recently deleted', icon: Trash2 },
  { id: 'settings', label: 'Settings', icon: Settings2 },
];

/**
 * SampConnect Knowledge Hub (docs/knowledge-hub.md): a place to write, organise, share and find
 * notes, with its own navigation and look. Someone with a work and a personal account has one in
 * each; `account` names the one on screen and `onAccount` goes to the other.
 */
export function KnowledgeScreen({
  focusId = null,
  onFocused,
  account = null,
  onAccount,
}: {
  /** A note to open (from a notification or a link). */
  focusId?: string | null;
  onFocused?: () => void;
  account?: 'work' | 'network' | null;
  onAccount?: (a: 'work' | 'network') => void;
} = {}) {
  const [nav, setNav] = useNav();
  const canTemplate = useFeatureShown('knowledge.templates');
  const views = VIEWS.filter((v) => v.id !== 'templates' || canTemplate);
  const style = useSectionStyle('knowledge');
  const overview = useKh<KhOverview>('/v1/knowledge/overview');
  const tree = useKh<KhTree>('/v1/knowledge/tree');
  const api = useKhApi();
  const cache = useKhCache();
  const { toast } = useToast();
  const online = useEngine().state.online;
  const [starting, setStarting] = React.useState<string | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const [voice, setVoice] = React.useState(false);
  const policy = overview.data?.policy;
  const on = policy?.enabled !== false;
  const go = (view: KhView) =>
    // Choosing the section you are in goes back to its list.
    setNav({ view, noteId: null, ...(view === 'notebooks' ? { notebookId: null } : {}) });

  const books = tree.data?.notebooks;
  const openItem = React.useCallback(
    (it: OpenItem) => {
      const inBook = it.notebookId && books?.some((n) => n.itemId === it.notebookId);
      if (it.kind === 'note' || (it.kind === 'page' && !inBook))
        // A page shared on its own opens like a note: its notebook isn't yours to see.
        setNav({ noteId: it.itemId, view: it.kind === 'note' ? 'notes' : 'shared' });
      else if (it.kind === 'page')
        setNav({
          view: 'notebooks',
          notebookId: it.notebookId,
          sectionId: it.sectionId,
          pageId: it.itemId,
        });
      else if (it.kind === 'section')
        setNav({
          view: 'notebooks',
          notebookId: it.notebookId,
          sectionId: it.itemId,
          pageId: null,
        });
      else setNav({ view: 'notebooks', notebookId: it.itemId, sectionId: null, pageId: null });
    },
    [books, setNav],
  );
  /** From a list: "Back" returns to that list. */
  const openHere = (it: OpenItem) =>
    it.kind === 'note' || it.kind === 'page' ? setNav({ noteId: it.itemId }) : openItem(it);

  const openRef = React.useRef(openItem);
  openRef.current = openItem;
  const treeReady = !!tree.data || !!tree.error;
  React.useEffect(() => {
    if (!focusId || !treeReady) return;
    onFocused?.();
    api.get(focusId).then(
      (it) => openRef.current(it),
      (e: Error) =>
        toast({ title: 'Couldn’t open that note', description: e.message, tone: 'danger' }),
    );
  }, [focusId, treeReady, onFocused, api, toast]);

  const fail = (title: string) => (e: Error) =>
    toast({ title, description: e.message, tone: 'danger' });
  const newNote = async (t?: PickedTemplate) => {
    setStarting(t?.id ?? 'new');
    try {
      const id = t
        ? await createFromTemplate(api, cache, t, online)
        : await createKh(api, cache, 'note', {});
      setNav({ view: 'notes', noteId: id });
    } catch (e) {
      fail('Couldn’t make the note')(e as Error);
    } finally {
      setStarting(null);
    }
  };
  const fileNote = (noteId: string, to: { notebookId: string; sectionId?: string }) =>
    void api.moveNow(noteId, { ...to, parentId: null, order: Date.now() }).then(() => {
      const n = books?.find((x) => x.itemId === to.notebookId);
      toast({ title: `Moved to ${n?.title ?? 'the notebook'}`, tone: 'success' });
      if (nav.noteId === noteId) setNav({ noteId: null });
    }, fail('Couldn’t move it'));

  const c = overview.data?.counts;
  const count: Partial<Record<KhView, number>> = {
    notes: c?.notes,
    notebooks: c?.notebooks,
    shared: c?.shared,
    pinned: c?.pinned,
    favorites: c?.favorites,
    trash: c?.trash,
  };
  const note = nav.noteId && !['overview', 'notebooks', 'templates', 'settings'].includes(nav.view);
  const label = VIEWS.find((v) => v.id === nav.view)?.label ?? '';
  const newButtons = on ? (
    <>
      {canTemplate ? (
        <Button size="sm" variant="secondary" onClick={() => go('templates')}>
          <LayoutTemplate /> Templates
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="secondary"
        onClick={() => setVoice(true)}
        data-testid="kh-new-voice"
      >
        <Mic /> Voice note
      </Button>
      <Button
        size="sm"
        onClick={() => void newNote()}
        loading={starting === 'new'}
        data-testid="kh-new-note"
      >
        <Plus /> New note
      </Button>
    </>
  ) : null;

  return (
    <div
      className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-bg pb-16 md:pb-0"
      style={style}
      data-testid="knowledge-hub"
    >
      <header className="relative z-20 flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-3 max-md:pt-7 sm:px-6">
        <SectionIcon section="knowledge" icon={BookOpen} size={34} interactive />
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate font-display text-h3 text-text">Knowledge Hub</h1>
          <FeatureHelp id="knowledge" />
        </div>
        {account && onAccount ? (
          <div
            role="group"
            aria-label="Whose notes"
            className="inline-flex shrink-0 rounded-full border border-border bg-surface-raised p-0.5"
            data-testid="kh-account"
          >
            {(
              [
                ['work', 'Work notes', BriefcaseBusiness],
                ['network', 'Personal notes', UserRound],
              ] as const
            ).map(([id, name, Icon]) => (
              <button
                key={id}
                type="button"
                aria-pressed={account === id}
                onClick={() => account !== id && onAccount(id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-meta font-semibold',
                  account === id ? 'bg-accent text-accent-fg' : 'text-text-muted hover:text-text',
                )}
              >
                <Icon className="size-3.5" />
                <span className="max-sm:sr-only">{name}</span>
              </button>
            ))}
          </div>
        ) : null}
        <KhSearch onOpen={openItem} />
      </header>

      {/* Narrow screens: chips */}
      <nav
        aria-label="Knowledge Hub sections"
        className={cn(
          'scroll-fade-x flex shrink-0 gap-1.5 overflow-x-auto border-b border-border px-4 py-2 lg:hidden',
          // An open note gets the room on a phone; "Back" is above it.
          (note || (nav.view === 'notebooks' && nav.pageId)) && 'max-md:hidden',
        )}
      >
        {views.map((v) => (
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
        <ZonePanel
          as="aside"
          zone="list"
          className="hidden w-60 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border bg-surface/50 p-3 lg:flex"
          aria-label="Knowledge Hub sections"
        >
          {on ? (
            <div className="mb-2 flex gap-1.5">
              <Button
                className="min-w-0 flex-1"
                onClick={() => void newNote()}
                loading={starting === 'new'}
                data-testid="kh-side-new"
              >
                <Plus /> New note
              </Button>
              <Button
                variant="secondary"
                className="px-3"
                onClick={() => setVoice(true)}
                aria-label="Voice note"
                title="Voice note: speak and it is written down"
                data-testid="kh-side-voice"
              >
                <Mic />
              </Button>
            </div>
          ) : null}
          {views.map((v) => {
            const active = nav.view === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => go(v.id)}
                aria-current={active ? 'page' : undefined}
                data-testid={`kh-nav-${v.id}`}
                className={cn(
                  'flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-start text-label transition-colors',
                  active
                    ? 'bg-accent text-accent-fg shadow-sm'
                    : 'text-text-muted hover:bg-surface-raised hover:text-text',
                )}
              >
                <v.icon className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{v.label}</span>
                {count[v.id] ? (
                  <span
                    className={cn(
                      'rounded-full px-1.5 text-[11px] tabular-nums',
                      active ? 'bg-white/25' : 'bg-surface-raised',
                    )}
                  >
                    {count[v.id]}
                  </span>
                ) : null}
              </button>
            );
          })}
          {books?.length ? (
            <section className="mt-3 border-t border-border pt-3" aria-label="Notebooks">
              <h2 className="mb-1 px-3 text-meta font-semibold text-text-muted">Notebooks</h2>
              <ul data-testid="kh-side-notebooks">
                {books.map((n) => {
                  const mayFile = khRoleAtLeast(n.role ?? 'owner', 'editor');
                  return (
                    <li key={n.itemId}>
                      <button
                        type="button"
                        onClick={() => openItem(n)}
                        aria-current={
                          nav.view === 'notebooks' && nav.notebookId === n.itemId
                            ? 'page'
                            : undefined
                        }
                        onDragOver={(e) => {
                          if (!mayFile || !e.dataTransfer.types.includes('text/kh-note')) return;
                          e.preventDefault();
                          setOver(n.itemId);
                        }}
                        onDragLeave={() => setOver(null)}
                        onDrop={(e) => {
                          setOver(null);
                          const id = e.dataTransfer.getData('text/kh-note');
                          if (id) fileNote(id, { notebookId: n.itemId });
                        }}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-start text-label text-text-muted hover:bg-surface-raised hover:text-text',
                          nav.view === 'notebooks' &&
                            nav.notebookId === n.itemId &&
                            'bg-accent/12 font-semibold text-text',
                          over === n.itemId && 'kh-drop-target',
                        )}
                      >
                        <span
                          className="h-4 w-1.5 shrink-0 rounded-full"
                          style={{ background: n.color ?? 'var(--sc-color-accent)' }}
                          aria-hidden
                        />
                        <span aria-hidden>{n.icon ?? '📓'}</span>
                        <span className="min-w-0 flex-1 truncate">{n.title}</span>
                        {n.shared || (n.role ?? 'owner') !== 'owner' ? (
                          <UsersRound className="size-3 shrink-0 text-accent" aria-label="Shared" />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          <div className="mt-auto pt-3">
            <div className="rounded-xl border border-border bg-surface p-3 text-meta text-text-muted">
              <ShieldCheck className="mb-1 size-4 text-accent" />
              Private until you share. Admins can’t open your notes.
            </div>
          </div>
        </ZonePanel>

        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          {note ? (
            <>
              <button
                type="button"
                onClick={() => setNav({ noteId: null })}
                className="flex shrink-0 items-center gap-1.5 border-b border-border px-4 py-2 text-meta font-semibold text-text-muted hover:text-text sm:px-6"
                data-testid="kh-back-notes"
              >
                ← {nav.view === 'notes' ? 'All notes' : label}
              </button>
              <KhPage
                key={nav.noteId}
                itemId={nav.noteId!}
                policy={policy}
                onGone={() => setNav({ noteId: null })}
                onOpen={openItem}
              />
            </>
          ) : nav.view === 'overview' ? (
            <OverviewView
              data={overview.data}
              tree={tree.data}
              policy={policy}
              onOpen={openItem}
              setNav={setNav}
              onNew={newNote}
              onVoice={() => setVoice(true)}
            />
          ) : nav.view === 'notebooks' ? (
            <NotebooksView
              tree={tree.data}
              policy={policy}
              nav={nav}
              setNav={setNav}
              onOpen={openItem}
              onDropNote={fileNote}
            />
          ) : nav.view === 'notes' ? (
            <ItemsView
              view="all"
              kind="note"
              title="My Notes"
              hint="Quick notes. Drag one onto a notebook to file it."
              policy={policy}
              onOpen={openHere}
              actions={newButtons}
              empty={{
                title: 'No notes yet',
                text: 'Write your first note. It saves as you type.',
                action: on ? (
                  <Button onClick={() => void newNote()}>
                    <Plus /> New note
                  </Button>
                ) : null,
              }}
            />
          ) : nav.view === 'shared' ? (
            <SharedView policy={policy} onOpen={openHere} />
          ) : nav.view === 'pinned' ? (
            <ItemsView
              view="pinned"
              title="Pinned"
              policy={policy}
              onOpen={openHere}
              empty={{ title: 'Nothing pinned', text: 'Pin what you need close at hand.' }}
            />
          ) : nav.view === 'favorites' ? (
            <ItemsView
              view="favorites"
              title="Favourites"
              policy={policy}
              onOpen={openHere}
              empty={{ title: 'No favourites yet', text: 'Star a note or page to keep it here.' }}
            />
          ) : nav.view === 'templates' ? (
            <div
              className="min-h-0 flex-1 overflow-y-auto bg-surface px-4 py-5 sm:px-6"
              data-testid="kh-templates"
            >
              <h2 className="font-display text-h3 text-text">Templates</h2>
              <p className="mb-3 text-meta text-text-muted">
                Start with a ready structure. Save any note as a template to use it again, or share
                it with your workspace.
              </p>
              <TemplateGallery onUse={(t) => void newNote(t)} busyId={starting} />
            </div>
          ) : nav.view === 'archive' ? (
            <ItemsView
              view="archived"
              title="Archive"
              policy={policy}
              onOpen={openHere}
              empty={{
                title: 'The archive is empty',
                text: 'Archived notebooks, sections, pages and notes rest here, out of the way.',
              }}
            />
          ) : nav.view === 'trash' ? (
            <ItemsView
              view="trash"
              title="Recently deleted"
              hint={`Items are erased ${policy?.trashDays ?? 30} days after they are deleted. Restoring brings back what was deleted with them.`}
              policy={policy}
              onOpen={openHere}
              empty={{
                title: 'Nothing here',
                text: 'Deleted items stay for a while before they are erased.',
              }}
            />
          ) : (
            <SettingsView policy={policy} />
          )}
        </main>
      </div>
      <VoiceDialog open={voice} onOpenChange={setVoice} onSaved={openItem} />
    </div>
  );
}

/** What others shared with you, and what you shared. */
function SharedView({
  policy,
  onOpen,
}: {
  policy: KhPolicy | undefined;
  onOpen: (it: OpenItem) => void;
}) {
  const [byMe, setByMe] = React.useState(false);
  return (
    <ItemsView
      key={String(byMe)}
      view={byMe ? 'shared_by_me' : 'shared'}
      title="Shared"
      hint={byMe ? 'What you gave others access to.' : 'What others gave you access to.'}
      policy={policy}
      onOpen={onOpen}
      empty={
        byMe
          ? {
              title: 'You haven’t shared anything',
              text: 'Open a note and choose Share to write together.',
            }
          : {
              title: 'Nothing shared with you yet',
              text: 'Notes and notebooks people share with you show here.',
            }
      }
      tabs={
        <div className="mb-4 flex gap-1.5" role="group" aria-label="Show">
          {[
            [false, 'With me'],
            [true, 'By me'],
          ].map(([v, name]) => (
            <button
              key={name as string}
              type="button"
              aria-pressed={byMe === v}
              onClick={() => setByMe(v as boolean)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-meta font-semibold',
                byMe === v
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-surface text-text-muted hover:text-text',
              )}
            >
              {name}
            </button>
          ))}
        </div>
      }
    />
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
  onNew,
  onVoice,
}: {
  onVoice: () => void;
  onNew: (t?: PickedTemplate) => Promise<void>;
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
  const canTemplate = useFeatureShown('knowledge.templates');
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

  const unsent = useKhUnsent();
  const saver = useKhSaver();
  const me = session?.user.userId;
  // What other people did lately in what you share.
  const team = [...(data?.shared ?? []), ...(data?.recentlyEdited ?? [])]
    .filter((x, i, l) => l.findIndex((y) => y.itemId === x.itemId) === i)
    .filter((x) => x.updatedById && x.updatedById !== me)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const uploadDoc = async (f: File) => {
    const p = policy ?? DEFAULT_KH_POLICY;
    const why = khFileAllowed(p, f.name, f.size);
    if (why) return toast({ title: `Can’t upload ${f.name}`, description: why, tone: 'danger' });
    try {
      const made = await api.createNow({ kind: 'note', title: f.name.replace(/\.[^.]+$/, '') });
      const kf = await api.attach(made.item.itemId, f);
      const isImg = f.type.startsWith('image/') && f.type !== 'image/svg+xml';
      const content: KhDoc = {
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
      };
      await api.putNow(made.item.itemId, { kind: 'note', baseRev: made.item.rev, content });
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
      run: () => void onNew(),
      testId: 'kh-quick-note',
    },
    {
      label: 'Voice note',
      hint: 'Speak and it is written down',
      icon: Mic,
      run: onVoice,
      testId: 'kh-quick-voice',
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
      hint: 'Meetings, plans, trackers…',
      icon: FilePlus2,
      run: () => setTpl(true),
      disabled: !canTemplate,
      testId: 'kh-quick-template',
    },
    {
      label: 'Checklist',
      hint: 'Things to tick off',
      icon: CheckSquare,
      run: () => {
        const t = khTemplate('checklist')!;
        void onNew({ id: t.id, name: 'Checklist', content: t.content });
      },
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
              <h2 className="font-display text-h2 font-extrabold text-text">
                {greet}
                {first ? (
                  <>
                    , <span className="sc-gradient-text">{first}!</span>
                  </>
                ) : null}
              </h2>
              <p className="text-label text-text-muted">
                Write, organise and find everything you know, alone or together.
              </p>
            </div>
            <div className="text-end max-sm:hidden">
              <div
                className="font-display text-[34px] font-extrabold leading-none tabular-nums text-text"
                aria-label="Time"
              >
                {now
                  ? now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
                  : ''}
              </div>
            </div>
            <AnimatedLogo mode="celebrate" className="sc-sign size-14 shrink-0 max-sm:hidden" />
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              {
                label: 'Notes',
                value: c?.notes,
                icon: StickyNote,
                go: () => setNav({ view: 'notes', noteId: null }),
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
              {
                label: 'Shared',
                value: c?.shared,
                icon: UsersRound,
                go: () => setNav({ view: 'shared', noteId: null }),
              },
              {
                label: 'Pinned',
                value: c?.pinned,
                icon: Pin,
                go: () => setNav({ view: 'pinned', noteId: null }),
              },
              {
                label: 'Favourites',
                value: c?.favorites,
                icon: Star,
                go: () => setNav({ view: 'favorites', noteId: null }),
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

        {unsent.length ? (
          <section
            className="rounded-2xl border border-warning/40 bg-warning/10 p-4"
            data-testid="kh-unsent"
          >
            <h3 className="mb-1.5 flex items-center gap-2 text-label font-bold text-text">
              <CloudAlert className="size-4 text-warning" /> Not saved to your account yet
            </h3>
            <ul className="space-y-1">
              {unsent.map((u) => {
                const known = [
                  ...(data?.recentlyEdited ?? []),
                  ...(data?.recentlyViewed ?? []),
                ].find((x) => x.itemId === u.itemId);
                return (
                  <li key={u.itemId} className="flex flex-wrap items-center gap-2 text-label">
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate text-start font-semibold text-text hover:underline"
                      onClick={() => setNav({ view: 'notes', noteId: u.itemId })}
                    >
                      {u.title || known?.title || 'A note'}
                    </button>
                    <span className="text-meta text-text-muted">
                      {u.state.message ?? (state.online ? 'Saving…' : 'Saves when you’re online')}
                    </span>
                    <Button size="sm" variant="secondary" onClick={() => saver.retry(u.itemId)}>
                      Try now
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {/* Quick create */}
        {canWrite ? (
          <section aria-label="Create">
            <h3 className="mb-2.5 text-label font-bold text-text">Create</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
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
          <LogoLoader label="Loading your notes…" size="sm" row />
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Panel
              title="Recently edited"
              icon={Clock}
              items={data.recentlyEdited}
              empty="Nothing written yet."
              onOpen={onOpen}
            />
            <Panel
              title={team.length ? 'Latest from others' : 'Shared with me'}
              icon={UsersRound}
              items={team.length ? team : (data.shared ?? [])}
              empty="Notes and notebooks people share with you show here."
              onOpen={onOpen}
            />
            <Panel
              title="Pinned"
              icon={Pin}
              items={data.pinned}
              empty="Pin a note to keep it on top."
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
      <TemplateDialog open={tpl} onOpenChange={setTpl} onPick={(t) => void onNew(t)} />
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
              Notebooks, pages and notes are yours alone until you share them. Workspace owners and
              admins can’t open them, unless you share with them.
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
