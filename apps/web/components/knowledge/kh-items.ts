import {
  DEFAULT_KH_LAYOUT,
  emptyKhDoc,
  khTemplate,
  type KhDoc,
  type KhItem,
  type KhItemSummary,
  type KhTree,
} from '@sampledge/contracts';
import type { KhApi, useKhCache } from '@/lib/knowledge';

/** Making and moving Knowledge Hub items with this device's copy updated at once. */

export const NOTES = '/v1/knowledge/items?view=all&kind=note';
export const TREE = '/v1/knowledge/tree';
export const byOrder = (a: KhItemSummary, b: KhItemSummary) => a.order - b.order;
/** An order value between two neighbours (drag and drop). */
export const between = (a: number | undefined, b: number | undefined) =>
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
    ownerId: '',
    ownerName: 'You',
    role: 'owner',
    shared: false,
    createdByName: '',
    updatedByName: '',
    updatedById: '',
  };
}

/** Creates an item with this device's cache updated first (works offline). */
export async function createKh(
  api: KhApi,
  cache: ReturnType<typeof useKhCache>,
  kind: KhItemSummary['kind'],
  p: Partial<KhItemSummary> & { templateId?: string; content?: KhDoc },
): Promise<string> {
  const { templateId, content, ...rest } = p;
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
    content,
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
    const tpl = khTemplate(templateId);
    await cache<KhItem>(`/v1/knowledge/items/${id}`, () => ({
      ...sum,
      content: content ?? (tpl ? tpl.content() : emptyKhDoc()),
      files: [],
      layout: DEFAULT_KH_LAYOUT,
      commentCount: 0,
    }));
  }
  if (kind === 'note') await cache<KhItemSummary[]>(NOTES, (l) => (l ? [sum, ...l] : l));
  return id;
}

export interface PickedTemplate {
  id: string;
  name: string;
  content: () => KhDoc;
}

/** Starts a note, or a page in a section, from a template. Works offline too. */
export async function createFromTemplate(
  api: KhApi,
  cache: ReturnType<typeof useKhCache>,
  t: PickedTemplate,
  online: boolean,
  into?: Pick<KhItemSummary, 'sectionId' | 'notebookId' | 'parentId' | 'order'>,
): Promise<string> {
  // Through the server when possible: it remembers what was used recently.
  if (online && t.id !== 'blank' && !into?.parentId) {
    const it = await api.useTemplate(t.id, {
      ...(into?.sectionId ? { sectionId: into.sectionId } : {}),
      ...(into?.notebookId ? { notebookId: into.notebookId } : {}),
    });
    await cache<KhItem>(`/v1/knowledge/items/${it.itemId}`, () => it);
    if (into) await cache<KhTree>(TREE, (tree) => tree && { ...tree, pages: [...tree.pages, it] });
    return it.itemId;
  }
  return createKh(api, cache, into ? 'page' : 'note', {
    ...into,
    ...(t.id === 'blank' ? {} : { title: t.name, content: t.content() }),
  });
}

/** Removes items from this device's tree at once (archive, delete). */
export async function dropFromTree(cache: ReturnType<typeof useKhCache>, ids: string[]) {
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
