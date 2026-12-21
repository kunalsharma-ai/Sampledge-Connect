'use client';
import * as React from 'react';
import {
  Archive,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FileText,
  FolderInput,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react';
import type { KhItem, KhItemSummary, KhPolicy, KhTree } from '@sampledge/contracts';
import { Button, cn, useToast } from '@sampledge/ui';
import { relativeTime, useKhApi, useKhCache, type KhApi } from '@/lib/knowledge';
import { KhPage } from './kh-page';
import { NameDialog, NotebookDialog, TemplateDialog } from './kh-dialogs';

export interface NotebookNav {
  notebookId: string | null;
  sectionId: string | null;
  pageId: string | null;
}

const TREE = '/v1/knowledge/tree';
const byOrder = (a: KhItemSummary, b: KhItemSummary) => a.order - b.order;
/** An order value between two neighbours (drag and drop). */
const between = (a: number | undefined, b: number | undefined) =>
  a === undefined && b === undefined
    ? Date.now()
    : a === undefined
      ? b! - 1000
      : b === undefined
        ? a + 1000
        : (a + b) / 2;

function skeleton(
  id: string,
  kind: KhItemSummary['kind'],
  p: Partial<KhItemSummary>,
): KhItemSummary {
  const now = new Date().toISOString();
  return {
    itemId: id,
    kind,
    title: p.title ?? '',
    icon: p.icon ?? null,
    color: p.color ?? null,
    notebookId: p.notebookId ?? null,
    sectionId: p.sectionId ?? null,
    parentId: p.parentId ?? null,
    order: p.order ?? Date.now(),
    tags: [],
    excerpt: '',
    words: 0,
    chars: 0,
    locked: false,
    private: true,
    pinned: false,
    favorite: false,
    archivedAt: null,
    deletedAt: null,
    rev: 0,
    createdAt: now,
    updatedAt: now,
    viewedAt: null,
    fileCount: 0,
  };
}

/** Creates an item with this device's cache updated first (works offline). */
export async function createKh(
  api: KhApi,
  cache: ReturnType<typeof useKhCache>,
  kind: KhItemSummary['kind'],
  p: Partial<KhItemSummary> & { templateId?: string },
): Promise<string> {
  const { templateId, ...rest } = p;
  const id = await api.create({
    kind,
    title: rest.title || undefined,
    icon: rest.icon ?? undefined,
    color: rest.color ?? undefined,
    notebookId: rest.notebookId ?? undefined,
    sectionId: rest.sectionId ?? undefined,
    parentId: rest.parentId ?? undefined,
    order: rest.order,
    templateId,
  });
  const sum = skeleton(id, kind, {
    ...rest,
    title:
      rest.title ||
      {
        notebook: 'Untitled notebook',
        section: 'New section',
        page: 'Untitled page',
        note: 'Untitled note',
      }[kind],
  });
  if (kind === 'notebook' || kind === 'section' || kind === 'page')
    await cache<KhTree>(TREE, (t) =>
      t
        ? {
            ...t,
            [kind === 'notebook' ? 'notebooks' : kind === 'section' ? 'sections' : 'pages']: [
              ...t[kind === 'notebook' ? 'notebooks' : kind === 'section' ? 'sections' : 'pages'],
              sum,
            ],
          }
        : t,
    );
  if (kind === 'page' || kind === 'note') {
    const { KH_NOTE_TEMPLATES, emptyKhDoc } = await import('@sampledge/contracts');
    const tpl = KH_NOTE_TEMPLATES.find((x) => x.id === templateId);
    await cache<KhItem>(`/v1/knowledge/items/${id}`, () => ({
      ...sum,
      content: tpl ? tpl.content() : emptyKhDoc(),
      files: [],
    }));
  }
  return id;
}

/** Removes items from this device's tree at once (archive, delete). */
async function dropFromTree(cache: ReturnType<typeof useKhCache>, ids: string[]) {
  const gone = new Set(ids);
  await cache<KhTree>(TREE, (t) => {
    if (!t) return t;
    const sections = t.sections.filter((s) => !gone.has(s.itemId) && !gone.has(s.notebookId ?? ''));
    const pages = t.pages.filter(
      (p) => !gone.has(p.itemId) && !gone.has(p.sectionId ?? '') && !gone.has(p.notebookId ?? ''),
    );
    // Subpages of a removed page.
    let again = true;
    let left = pages;
    while (again) {
      const ids2 = new Set(left.map((p) => p.itemId));
      const next = left.filter((p) => !p.parentId || ids2.has(p.parentId));
      again = next.length !== left.length;
      left = next;
    }
    return { notebooks: t.notebooks.filter((n) => !gone.has(n.itemId)), sections, pages: left };
  });
}

/**
 * Digital notebooks, OneNote style: Notebook → Sections → Pages → Subpages. Three panes on wide
 * screens (sections, pages, the page), one at a time on phones and narrow windows.
 * Drag pages to reorder them, onto another page to put them after it, onto a section to move
 * them there; drag sections to reorder them.
 */
export function NotebooksView({
  tree,
  policy,
  nav,
  setNav,
}: {
  tree: KhTree | undefined;
  policy: KhPolicy | undefined;
  nav: NotebookNav;
  setNav: (n: Partial<NotebookNav>) => void;
}) {
  const api = useKhApi();
  const cache = useKhCache();
  const { toast } = useToast();
  const [nbDialog, setNbDialog] = React.useState<{ open: boolean; edit: KhItemSummary | null }>({
    open: false,
    edit: null,
  });
  const [secDialog, setSecDialog] = React.useState<{ open: boolean; edit: KhItemSummary | null }>({
    open: false,
    edit: null,
  });
  const [tplFor, setTplFor] = React.useState<{ parentId: string | null } | null>(null);

  const notebooks = (tree?.notebooks ?? []).slice().sort(byOrder);
  const notebook = notebooks.find((n) => n.itemId === nav.notebookId) ?? null;
  const sections = (tree?.sections ?? [])
    .filter((s) => s.notebookId === notebook?.itemId)
    .sort(byOrder);
  const section = sections.find((s) => s.itemId === nav.sectionId) ?? sections[0] ?? null;
  const pages = (tree?.pages ?? []).filter((p) => p.sectionId === section?.itemId);
  const page = (tree?.pages ?? []).find((p) => p.itemId === nav.pageId) ?? null;
  const canCreate = policy?.enabled !== false;

  const fail = (e: unknown) =>
    toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });

  const saveNotebook = async (v: { title: string; icon: string; color: string }) => {
    try {
      if (nbDialog.edit) {
        const id = nbDialog.edit.itemId;
        await cache<KhTree>(TREE, (t) =>
          t
            ? { ...t, notebooks: t.notebooks.map((n) => (n.itemId === id ? { ...n, ...v } : n)) }
            : t,
        );
        await api.update(id, 'notebook', v, 'Notebook settings');
      } else {
        const id = await createKh(api, cache, 'notebook', v);
        setNav({ notebookId: id, sectionId: null, pageId: null });
      }
    } catch (e) {
      fail(e);
    }
  };
  const saveSection = async (name: string, color: string | null) => {
    try {
      if (secDialog.edit) {
        const id = secDialog.edit.itemId;
        const title = name || secDialog.edit.title;
        await cache<KhTree>(TREE, (t) =>
          t
            ? {
                ...t,
                sections: t.sections.map((s) => (s.itemId === id ? { ...s, title, color } : s)),
              }
            : t,
        );
        await api.update(id, 'section', { title, color }, 'Section settings');
      } else if (notebook) {
        const id = await createKh(api, cache, 'section', {
          title: name || 'New section',
          color,
          notebookId: notebook.itemId,
          order: (sections.at(-1)?.order ?? 0) + 1000,
        });
        setNav({ sectionId: id, pageId: null });
      }
    } catch (e) {
      fail(e);
    }
  };
  const addPage = async (parentId: string | null, templateId?: string, title?: string) => {
    if (!section) return;
    try {
      const siblings = pages.filter((p) => p.parentId === parentId);
      const id = await createKh(api, cache, 'page', {
        title: title || undefined,
        sectionId: section.itemId,
        notebookId: section.notebookId,
        parentId,
        order: (siblings.sort(byOrder).at(-1)?.order ?? 0) + 1000,
        templateId,
      });
      setNav({ pageId: id });
    } catch (e) {
      fail(e);
    }
  };
  const remove = async (it: KhItemSummary) => {
    try {
      await dropFromTree(cache, [it.itemId]);
      await api.remove(it.itemId);
      if (it.itemId === nav.notebookId) setNav({ notebookId: null, sectionId: null, pageId: null });
      else if (it.itemId === section?.itemId) setNav({ sectionId: null, pageId: null });
      else if (it.itemId === nav.pageId) setNav({ pageId: null });
      toast({
        title: 'Moved to Recently deleted',
        description: 'Restore it from there.',
        tone: 'success',
      });
    } catch (e) {
      fail(e);
    }
  };
  const archive = async (it: KhItemSummary) => {
    try {
      await dropFromTree(cache, [it.itemId]);
      await api.archive(it.itemId, true);
      if (it.itemId === nav.notebookId) setNav({ notebookId: null, sectionId: null, pageId: null });
      toast({ title: 'Archived', description: 'Find it in Archive.', tone: 'success' });
    } catch (e) {
      fail(e);
    }
  };
  const movePage = async (
    p: KhItemSummary,
    to: { sectionId: string; parentId: string | null; order: number },
  ) => {
    try {
      await cache<KhTree>(TREE, (t) =>
        t
          ? {
              ...t,
              pages: t.pages.map((x) =>
                x.itemId === p.itemId
                  ? { ...x, sectionId: to.sectionId, parentId: to.parentId, order: to.order }
                  : x,
              ),
            }
          : t,
      );
      await api.move(p.itemId, to);
    } catch (e) {
      fail(e);
    }
  };
  const moveSection = async (s: KhItemSummary, order: number, notebookId?: string) => {
    try {
      await cache<KhTree>(TREE, (t) =>
        t
          ? {
              ...t,
              sections: t.sections.map((x) =>
                x.itemId === s.itemId ? { ...x, order, notebookId: notebookId ?? x.notebookId } : x,
              ),
            }
          : t,
      );
      await api.move(s.itemId, { order, notebookId: notebookId ?? s.notebookId });
    } catch (e) {
      fail(e);
    }
  };

  // ── Gallery (no notebook open) ──
  if (!notebook)
    return (
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6" data-testid="kh-notebooks">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-h3 text-text">My Notebooks</h2>
            <p className="text-meta text-text-muted">
              Notebook → Sections → Pages → Subpages. Drag notebooks to change their order.
            </p>
          </div>
          {canCreate && policy?.notebooks !== false ? (
            <Button
              className="ms-auto"
              size="sm"
              onClick={() => setNbDialog({ open: true, edit: null })}
              data-testid="kh-new-notebook"
            >
              <Plus /> New notebook
            </Button>
          ) : null}
        </div>
        {notebooks.length ? (
          <NotebookGallery
            notebooks={notebooks}
            tree={tree!}
            onOpen={(n) => setNav({ notebookId: n.itemId, sectionId: null, pageId: null })}
            onReorder={async (n, order) => {
              await cache<KhTree>(TREE, (t) =>
                t
                  ? {
                      ...t,
                      notebooks: t.notebooks.map((x) =>
                        x.itemId === n.itemId ? { ...x, order } : x,
                      ),
                    }
                  : t,
              );
              await api.move(n.itemId, { order });
            }}
          />
        ) : (
          <EmptyState
            title="No notebooks yet"
            text="Create one for each subject, client, department or project."
            action={
              canCreate && policy?.notebooks !== false ? (
                <Button onClick={() => setNbDialog({ open: true, edit: null })}>
                  <Plus /> Create your first notebook
                </Button>
              ) : null
            }
          />
        )}
        <NotebookDialog
          open={nbDialog.open}
          onOpenChange={(o) => setNbDialog((d) => ({ ...d, open: o }))}
          initial={nbDialog.edit}
          onSave={(v) => void saveNotebook(v)}
        />
      </div>
    );

  // Which pane shows on narrow screens.
  const pane: 'sections' | 'pages' | 'page' = page ? 'page' : nav.sectionId ? 'pages' : 'sections';
  const tops = pages
    .filter((p) => !p.parentId || !pages.some((x) => x.itemId === p.parentId))
    .sort(byOrder);
  const kids = (id: string) => pages.filter((p) => p.parentId === id).sort(byOrder);

  return (
    <div className="flex min-h-0 min-w-0 flex-1" data-testid="kh-notebook-open">
      {/* Sections */}
      <aside
        className={cn(
          'min-h-0 w-full shrink-0 flex-col border-r border-border bg-surface/60 md:w-56 lg:w-60',
          pane === 'sections' ? 'flex' : 'hidden',
          // Tablets: with a page open, the page gets the room (sections are one tap back).
          page ? 'xl:flex' : 'md:flex',
        )}
        aria-label="Sections"
      >
        <div
          className="kh-spine flex items-center gap-2 border-b border-border py-2.5 pe-2 ps-5"
          style={{ ['--kh-color' as string]: notebook.color ?? undefined }}
        >
          <button
            type="button"
            aria-label="All notebooks"
            title="All notebooks"
            onClick={() => setNav({ notebookId: null, sectionId: null, pageId: null })}
            className="grid size-8 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-raised hover:text-text"
          >
            <ArrowLeft className="size-4" />
          </button>
          <span className="text-[22px] leading-none" aria-hidden>
            {notebook.icon ?? '📓'}
          </span>
          <span
            className="min-w-0 flex-1 truncate text-label font-bold text-text"
            title={notebook.title}
          >
            {notebook.title}
          </span>
          <ItemMenu
            label="Notebook options"
            items={[
              {
                label: 'Rename, icon and colour',
                icon: Settings2,
                run: () => setNbDialog({ open: true, edit: notebook }),
              },
              { label: 'Archive notebook', icon: Archive, run: () => void archive(notebook) },
              {
                label: 'Move to Recently deleted',
                icon: Trash2,
                run: () => void remove(notebook),
                danger: true,
              },
            ]}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          <ul className="space-y-0.5" aria-label="Sections in this notebook">
            {sections.map((s, i) => (
              <li key={s.itemId}>
                <SectionRow
                  s={s}
                  active={s.itemId === section?.itemId}
                  onOpen={() => setNav({ sectionId: s.itemId, pageId: null })}
                  onDropPage={(pageId) => {
                    const p = (tree?.pages ?? []).find((x) => x.itemId === pageId);
                    if (p && p.sectionId !== s.itemId)
                      void movePage(p, { sectionId: s.itemId, parentId: null, order: Date.now() });
                  }}
                  onDropSection={(secId) => {
                    const moved = sections.find((x) => x.itemId === secId);
                    if (!moved || moved.itemId === s.itemId) return;
                    void moveSection(moved, between(sections[i - 1]?.order, s.order));
                  }}
                  menu={[
                    {
                      label: 'Rename and colour',
                      icon: Pencil,
                      run: () => setSecDialog({ open: true, edit: s }),
                    },
                    ...notebooks
                      .filter((n) => n.itemId !== notebook.itemId)
                      .slice(0, 8)
                      .map((n) => ({
                        label: `Move to ${n.title}`,
                        icon: FolderInput,
                        run: () => {
                          void moveSection(s, Date.now(), n.itemId);
                          setNav({ sectionId: null, pageId: null });
                        },
                      })),
                    { label: 'Archive section', icon: Archive, run: () => void archive(s) },
                    {
                      label: 'Move to Recently deleted',
                      icon: Trash2,
                      run: () => void remove(s),
                      danger: true,
                    },
                  ]}
                />
              </li>
            ))}
          </ul>
          {!sections.length ? (
            <p className="px-2 py-3 text-meta text-text-muted">
              Add a section to start writing pages.
            </p>
          ) : null}
          {canCreate ? (
            <button
              type="button"
              onClick={() => setSecDialog({ open: true, edit: null })}
              className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-label font-semibold text-accent hover:bg-accent/10"
              data-testid="kh-add-section"
            >
              <Plus className="size-4" /> Add section
            </button>
          ) : null}
        </div>
      </aside>

      {/* Pages */}
      <aside
        className={cn(
          'min-h-0 w-full shrink-0 flex-col border-r border-border bg-surface/30 md:w-60 lg:w-64',
          pane === 'pages' ? 'flex' : 'hidden',
          section && 'md:flex',
        )}
        aria-label="Pages"
      >
        {section ? (
          <>
            <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
              <button
                type="button"
                aria-label="Back to sections"
                onClick={() => setNav({ sectionId: null, pageId: null })}
                className={cn(
                  'grid size-8 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-raised',
                  page ? 'xl:hidden' : 'md:hidden',
                )}
              >
                <ArrowLeft className="size-4" />
              </button>
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: section.color ?? 'var(--sc-color-accent)' }}
              />
              <span className="min-w-0 flex-1 truncate text-label font-bold text-text">
                {section.title}
              </span>
              {canCreate ? (
                <button
                  type="button"
                  aria-label="Add page from a template"
                  title="Add page from a template"
                  onClick={() => setTplFor({ parentId: null })}
                  className="grid size-8 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-raised hover:text-text"
                >
                  <FilePlus2 className="size-4" />
                </button>
              ) : null}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              <PageTree
                tops={tops}
                kids={kids}
                activeId={nav.pageId}
                onOpen={(p) => setNav({ pageId: p.itemId })}
                onAddSub={canCreate ? (p) => void addPage(p.itemId) : undefined}
                onDelete={(p) => void remove(p)}
                onArchive={(p) => void archive(p)}
                onDropOn={(dragId, target) => {
                  const p = pages.find((x) => x.itemId === dragId);
                  if (!p || p.itemId === target.itemId) return;
                  const sib = pages.filter((x) => x.parentId === target.parentId).sort(byOrder);
                  const idx = sib.findIndex((x) => x.itemId === target.itemId);
                  void movePage(p, {
                    sectionId: target.sectionId!,
                    parentId: target.parentId,
                    order: between(target.order, sib[idx + 1]?.order),
                  });
                }}
              />
              {!pages.length ? (
                <p className="px-2 py-3 text-meta text-text-muted">No pages in this section yet.</p>
              ) : null}
              {canCreate ? (
                <button
                  type="button"
                  onClick={() => void addPage(null)}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-label font-semibold text-accent hover:bg-accent/10"
                  data-testid="kh-add-page"
                >
                  <Plus className="size-4" /> Add page
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <EmptyState title="No section" text="Add a section on the left." />
        )}
      </aside>

      {/* The page */}
      <section
        className={cn(
          'min-h-0 min-w-0 flex-1 flex-col',
          pane === 'page' ? 'flex' : 'hidden md:flex',
        )}
        aria-label="Page"
      >
        {page ? (
          <>
            <button
              type="button"
              onClick={() => setNav({ pageId: null })}
              className="flex items-center gap-1.5 border-b border-border px-4 py-2 text-meta font-semibold text-text-muted md:hidden"
            >
              <ArrowLeft className="size-4" /> {section?.title ?? 'Pages'}
            </button>
            <KhPage
              itemId={page.itemId}
              policy={policy}
              breadcrumb={
                <>
                  {notebook.icon} {notebook.title} <ChevronRight className="inline size-3" />{' '}
                  {sections.find((s) => s.itemId === page.sectionId)?.title}
                </>
              }
              onGone={() => setNav({ pageId: null })}
              onDuplicated={(it) => setNav({ pageId: it.itemId })}
            />
          </>
        ) : (
          <EmptyState
            title={pages.length ? 'Choose a page' : 'A fresh section'}
            text={
              pages.length
                ? 'Pick a page on the left, or add a new one.'
                : 'Add the first page to start writing.'
            }
            action={
              section && canCreate ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => void addPage(null)}>
                    <Plus /> New page
                  </Button>
                  <Button variant="secondary" onClick={() => setTplFor({ parentId: null })}>
                    <FilePlus2 /> From a template
                  </Button>
                </div>
              ) : null
            }
          />
        )}
      </section>

      <NotebookDialog
        open={nbDialog.open}
        onOpenChange={(o) => setNbDialog((d) => ({ ...d, open: o }))}
        initial={nbDialog.edit}
        onSave={(v) => void saveNotebook(v)}
      />
      <NameDialog
        open={secDialog.open}
        onOpenChange={(o) => setSecDialog((d) => ({ ...d, open: o }))}
        title={secDialog.edit ? 'Section' : 'New section'}
        label="Section name"
        initial={secDialog.edit?.title ?? ''}
        initialColor={secDialog.edit?.color}
        withColor
        submit={secDialog.edit ? 'Save' : 'Add section'}
        onSave={(n, c) => void saveSection(n, c)}
      />
      <TemplateDialog
        open={!!tplFor}
        onOpenChange={(o) => !o && setTplFor(null)}
        onPick={(t, name) => void addPage(tplFor?.parentId ?? null, t, name)}
      />
    </div>
  );
}

function NotebookGallery({
  notebooks,
  tree,
  onOpen,
  onReorder,
}: {
  notebooks: KhItemSummary[];
  tree: KhTree;
  onOpen: (n: KhItemSummary) => void;
  onReorder: (n: KhItemSummary, order: number) => void;
}) {
  const [over, setOver] = React.useState<string | null>(null);
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {notebooks.map((n, i) => {
        const secs = tree.sections.filter((s) => s.notebookId === n.itemId);
        const pgs = tree.pages.filter((p) => p.notebookId === n.itemId);
        return (
          <li
            key={n.itemId}
            draggable
            onDragStart={(e) => e.dataTransfer.setData('text/kh-notebook', n.itemId)}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('text/kh-notebook')) {
                e.preventDefault();
                setOver(n.itemId);
              }
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              setOver(null);
              const id = e.dataTransfer.getData('text/kh-notebook');
              const moved = notebooks.find((x) => x.itemId === id);
              if (moved && moved.itemId !== n.itemId)
                onReorder(moved, between(notebooks[i - 1]?.order, n.order));
            }}
            className={cn('rounded-2xl', over === n.itemId && 'kh-drop-target')}
          >
            <button
              type="button"
              onClick={() => onOpen(n)}
              data-testid="kh-notebook-card"
              className="kh-lift kh-spine group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border bg-surface text-start"
              style={{ ['--kh-color' as string]: n.color ?? undefined }}
            >
              <div
                className="kh-ruled relative flex h-24 items-end gap-3 px-6 pb-3"
                style={{
                  background: `linear-gradient(135deg, color-mix(in srgb, ${n.color ?? 'var(--sc-color-accent)'} 30%, transparent), transparent)`,
                }}
              >
                <span
                  className="text-[40px] leading-none drop-shadow-sm transition-transform group-hover:-translate-y-1"
                  aria-hidden
                >
                  {n.icon ?? '📓'}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-1 px-6 pb-4 pt-3">
                <span className="line-clamp-2 text-label font-bold text-text">{n.title}</span>
                <span className="text-meta text-text-muted">
                  {secs.length} {secs.length === 1 ? 'section' : 'sections'} · {pgs.length}{' '}
                  {pgs.length === 1 ? 'page' : 'pages'}
                </span>
                <span className="text-meta text-text-subtle">
                  Updated {relativeTime(n.updatedAt)}
                </span>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function SectionRow({
  s,
  active,
  onOpen,
  onDropPage,
  onDropSection,
  menu,
}: {
  s: KhItemSummary;
  active: boolean;
  onOpen: () => void;
  onDropPage: (pageId: string) => void;
  onDropSection: (secId: string) => void;
  menu: MenuItem[];
}) {
  const [over, setOver] = React.useState(false);
  return (
    <div
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/kh-section', s.itemId)}
      onDragOver={(e) => {
        if (
          e.dataTransfer.types.includes('text/kh-page') ||
          e.dataTransfer.types.includes('text/kh-section')
        ) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const p = e.dataTransfer.getData('text/kh-page');
        const sec = e.dataTransfer.getData('text/kh-section');
        if (p) onDropPage(p);
        else if (sec) onDropSection(sec);
      }}
      className={cn(
        'group flex items-center gap-1 rounded-lg pe-1 transition-colors',
        active ? 'bg-accent/12 text-text' : 'text-text-muted hover:bg-surface-raised',
        over && 'kh-drop-target',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? 'true' : undefined}
        className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-start"
        data-testid="kh-section"
      >
        <span
          className="h-5 w-1.5 shrink-0 rounded-full"
          style={{ background: s.color ?? 'var(--sc-color-accent)' }}
          aria-hidden
        />
        <span
          className={cn('min-w-0 flex-1 truncate text-label', active && 'font-semibold text-text')}
        >
          {s.title}
        </span>
      </button>
      <ItemMenu label={`Options for ${s.title}`} items={menu} subtle />
    </div>
  );
}

function PageTree({
  tops,
  kids,
  activeId,
  onOpen,
  onAddSub,
  onDelete,
  onArchive,
  onDropOn,
}: {
  tops: KhItemSummary[];
  kids: (id: string) => KhItemSummary[];
  activeId: string | null;
  onOpen: (p: KhItemSummary) => void;
  onAddSub?: (p: KhItemSummary) => void;
  onDelete: (p: KhItemSummary) => void;
  onArchive: (p: KhItemSummary) => void;
  onDropOn: (dragId: string, target: KhItemSummary) => void;
}) {
  const [closed, setClosed] = React.useState<Set<string>>(new Set());
  const [over, setOver] = React.useState<string | null>(null);
  const row = (p: KhItemSummary, depth: number): React.ReactNode => {
    const children = kids(p.itemId);
    const open = !closed.has(p.itemId);
    return (
      <li key={p.itemId}>
        <div
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('text/kh-page', p.itemId);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('text/kh-page')) {
              e.preventDefault();
              setOver(p.itemId);
            }
          }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            setOver(null);
            const id = e.dataTransfer.getData('text/kh-page');
            if (id) onDropOn(id, p);
          }}
          className={cn(
            'group flex items-center gap-0.5 rounded-lg pe-1 transition-colors',
            activeId === p.itemId ? 'bg-accent/12' : 'hover:bg-surface-raised',
            over === p.itemId && 'kh-drop-target',
          )}
          style={{ paddingInlineStart: depth * 14 }}
        >
          <GripVertical
            className="size-3.5 shrink-0 cursor-grab text-text-subtle opacity-0 group-hover:opacity-100"
            aria-hidden
          />
          {children.length ? (
            <button
              type="button"
              aria-label={open ? 'Hide subpages' : 'Show subpages'}
              onClick={() =>
                setClosed((s) => {
                  const n = new Set(s);
                  if (n.has(p.itemId)) n.delete(p.itemId);
                  else n.add(p.itemId);
                  return n;
                })
              }
              className="grid size-5 shrink-0 place-items-center rounded text-text-muted hover:text-text"
            >
              {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            </button>
          ) : (
            <FileText className="size-3.5 shrink-0 text-text-subtle" aria-hidden />
          )}
          <button
            type="button"
            onClick={() => onOpen(p)}
            aria-current={activeId === p.itemId ? 'page' : undefined}
            className="min-w-0 flex-1 px-1.5 py-1.5 text-start"
            data-testid="kh-page-row"
          >
            <span
              className={cn(
                'block truncate text-label',
                activeId === p.itemId ? 'font-semibold text-text' : 'text-text',
              )}
            >
              {p.title || 'Untitled page'}
            </span>
            <span className="block truncate text-[11px] text-text-subtle">
              {relativeTime(p.updatedAt)}
            </span>
          </button>
          <ItemMenu
            label={`Options for ${p.title}`}
            subtle
            items={[
              ...(onAddSub && depth < 2
                ? [{ label: 'Add subpage', icon: Plus, run: () => onAddSub(p) }]
                : []),
              { label: 'Archive page', icon: Archive, run: () => onArchive(p) },
              {
                label: 'Move to Recently deleted',
                icon: Trash2,
                run: () => onDelete(p),
                danger: true,
              },
            ]}
          />
        </div>
        {children.length && open ? <ul>{children.map((c) => row(c, depth + 1))}</ul> : null}
      </li>
    );
  };
  return <ul className="space-y-0.5">{tops.map((p) => row(p, 0))}</ul>;
}

interface MenuItem {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
  danger?: boolean;
}

export function ItemMenu({
  label,
  items,
  subtle,
}: {
  label: string;
  items: MenuItem[];
  subtle?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'grid size-7 place-items-center rounded-md text-text-muted hover:bg-surface hover:text-text',
          subtle && !open && 'opacity-60 group-hover:opacity-100 focus-visible:opacity-100',
        )}
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-8 z-40 w-56 max-w-[calc(100vw-1rem)] rounded-xl border border-border bg-surface p-1.5 shadow-xl"
        >
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                it.run();
              }}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-start text-label hover:bg-surface-raised',
                it.danger ? 'text-danger' : 'text-text',
              )}
            >
              <it.icon className="size-4 shrink-0" />
              <span className="min-w-0 truncate">{it.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="grid flex-1 place-items-center p-8">
      <div className="max-w-sm text-center">
        <div
          className="mx-auto mb-3 grid size-16 place-items-center rounded-2xl bg-accent/10 text-[30px]"
          aria-hidden
        >
          📝
        </div>
        <h3 className="font-display text-h3 text-text">{title}</h3>
        <p className="mt-1 text-label text-text-muted">{text}</p>
        {action ? <div className="mt-4">{action}</div> : null}
      </div>
    </div>
  );
}
