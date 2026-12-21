import { z } from 'zod';

/**
 * Knowledge Hub (docs/knowledge-hub.md): notebooks, sections, pages and notes written in a
 * rich-text editor. Everything here is shared by the API, the web app and the phone.
 *
 * Content is a ProseMirror/Tiptap JSON tree. It is never HTML: the apps draw it through a fixed
 * schema, and the server checks links and pictures before saving it.
 */

/** Kinds built so far. Later stages add documents, vault records, meeting notes and more. */
export const KH_KINDS = ['notebook', 'section', 'page', 'note'] as const;
export type KhKind = (typeof KH_KINDS)[number];

/** Pages can hold subpages up to this depth (page → subpage → sub-subpage). */
export const KH_MAX_PAGE_DEPTH = 3;
/** The biggest content tree accepted, as JSON text (about 400 A4 pages of plain text). */
export const KH_MAX_CONTENT_BYTES = 2_000_000;
/** Deepest nesting accepted in a content tree (lists in tables in lists...). */
export const KH_MAX_CONTENT_DEPTH = 40;
export const KH_MAX_TITLE = 200;
export const KH_MAX_TAGS = 20;
export const KH_MAX_FILES_PER_ITEM = 100;

/** Item colours (notebook spines, note cards): readable in light and dark themes. */
export const KH_COLORS = [
  '#6366f1',
  '#0ea5e9',
  '#14b8a6',
  '#22c55e',
  '#eab308',
  '#f97316',
  '#ef4444',
  '#ec4899',
  '#a855f7',
  '#64748b',
] as const;

/** Notebook icons (emoji, so they need no icon font on either app). */
export const KH_NOTEBOOK_ICONS = [
  '📓',
  '📔',
  '📒',
  '📕',
  '📗',
  '📘',
  '📙',
  '🗂️',
  '💼',
  '🧪',
  '🎓',
  '💡',
  '🤝',
  '📈',
  '🏢',
  '🧭',
  '📌',
  '🛠️',
  '🌱',
  '⭐',
] as const;

/** The notebooks the brief suggests, offered as one-tap starters. */
export const KH_NOTEBOOK_SUGGESTIONS: { title: string; icon: string; color: string }[] = [
  { title: 'Personal Notebook', icon: '📔', color: '#a855f7' },
  { title: 'Office Notebook', icon: '💼', color: '#6366f1' },
  { title: 'Client Information', icon: '🤝', color: '#0ea5e9' },
  { title: 'Business Development', icon: '📈', color: '#22c55e' },
  { title: 'Research Notebook', icon: '🧪', color: '#14b8a6' },
  { title: 'Meeting Records', icon: '🗂️', color: '#64748b' },
  { title: 'Learning & Training', icon: '🎓', color: '#eab308' },
  { title: 'Project References', icon: '📌', color: '#f97316' },
  { title: 'Important Instructions', icon: '🧭', color: '#ef4444' },
  { title: 'Ideas & Suggestions', icon: '💡', color: '#ec4899' },
];

// ── Content tree ──

export interface KhMark {
  type: string;
  attrs?: Record<string, unknown>;
}
export interface KhNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: KhNode[];
  marks?: KhMark[];
  text?: string;
}
export interface KhDoc extends KhNode {
  type: 'doc';
}

const MarkSchema = z.object({
  type: z.string().min(1).max(40),
  attrs: z.record(z.string(), z.unknown()).optional(),
});
export const KhNodeSchema: z.ZodType<KhNode> = z.lazy(() =>
  z.object({
    type: z.string().min(1).max(40),
    attrs: z.record(z.string(), z.unknown()).optional(),
    content: z.array(KhNodeSchema).optional(),
    marks: z.array(MarkSchema).max(20).optional(),
    text: z.string().optional(),
  }),
);
export const KhDocSchema = z
  .object({ type: z.literal('doc'), content: z.array(KhNodeSchema).optional() })
  .passthrough() as unknown as z.ZodType<KhDoc>;

export const emptyKhDoc = (): KhDoc => ({ type: 'doc', content: [{ type: 'paragraph' }] });

/** Paragraph helper for starters and templates. */
const p = (text = ''): KhNode =>
  text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' };
const h = (level: number, text: string): KhNode => ({
  type: 'heading',
  attrs: { level },
  content: [{ type: 'text', text }],
});
const bullets = (items: string[]): KhNode => ({
  type: 'bulletList',
  content: items.map((t) => ({ type: 'listItem', content: [p(t)] })),
});
const checks = (items: string[]): KhNode => ({
  type: 'taskList',
  content: items.map((t) => ({ type: 'taskItem', attrs: { checked: false }, content: [p(t)] })),
});

/** Plain text of a tree, one line per block (search, previews, TXT export, word count). */
export function khText(node: KhNode | null | undefined, max = 400_000): string {
  if (!node) return '';
  const out: string[] = [];
  let len = 0;
  const BLOCKS = new Set([
    'paragraph',
    'heading',
    'listItem',
    'taskItem',
    'blockquote',
    'codeBlock',
    'tableRow',
    'horizontalRule',
  ]);
  const walk = (n: KhNode) => {
    if (len > max) return;
    if (n.type === 'text' && n.text) {
      out.push(n.text);
      len += n.text.length;
    } else if (n.type === 'hardBreak') out.push('\n');
    else if (n.type === 'tableCell' || n.type === 'tableHeader') out.push(' ');
    else if (n.type === 'emoji' && typeof n.attrs?.['emoji'] === 'string')
      out.push(n.attrs['emoji'] as string);
    else if (n.type === 'fileAttachment' && typeof n.attrs?.['name'] === 'string')
      out.push(`[${n.attrs['name'] as string}]`);
    for (const c of n.content ?? []) walk(c);
    if (BLOCKS.has(n.type)) out.push('\n');
  };
  walk(node);
  return out
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

/** Words and characters as people count them (Word's rules: spaces counted, line breaks not). */
export function khCounts(text: string): { words: number; chars: number } {
  const t = text.trim();
  const words = t ? (t.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu)?.length ?? 0) : 0;
  return { words, chars: text.replace(/\n/g, '').length };
}

/** Links people may put in content: web, mail, phone and links inside SampConnect. */
export function khSafeHref(href: unknown): string | null {
  if (typeof href !== 'string') return null;
  const v = href.trim();
  if (!v || v.length > 2000) return null;
  if (/^(https?:|mailto:|tel:)/i.test(v)) return v;
  if (v.startsWith('/') && !v.startsWith('//')) return v;
  if (v.startsWith('#')) return v;
  return null;
}

/**
 * The fixed set of node and mark types the editor has. Anything else in a saved tree is
 * dropped by the server, so an old or modified client can't store something the apps can't draw.
 */
export const KH_NODE_TYPES = [
  'doc',
  'paragraph',
  'text',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'taskList',
  'taskItem',
  'blockquote',
  'codeBlock',
  'horizontalRule',
  'hardBreak',
  'image',
  'table',
  'tableRow',
  'tableCell',
  'tableHeader',
  'fileAttachment',
  'emoji',
] as const;
export const KH_MARK_TYPES = [
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'link',
  'highlight',
  'textStyle',
  'subscript',
  'superscript',
] as const;

const NODE_SET = new Set<string>(KH_NODE_TYPES);
const MARK_SET = new Set<string>(KH_MARK_TYPES);
const HEX = /^#[0-9a-f]{3,8}$/i;
const CSS_SIZE = /^\d{1,3}(\.\d{1,2})?(px|pt|em|rem|%)$/;
const FONT = /^[\w\s,'"-]{1,80}$/;

/**
 * Cleans a content tree: unknown node/mark types are dropped, links must be safe, colours and
 * sizes must be plain values, pictures must point to a Knowledge Hub file (or an https address).
 * Returns the cleaned tree and the file ids it uses.
 */
export function khSanitize(doc: KhDoc): { doc: KhDoc; fileIds: string[] } {
  const files = new Set<string>();
  const cleanMarks = (marks: KhMark[] | undefined): KhMark[] | undefined => {
    if (!marks?.length) return undefined;
    const out: KhMark[] = [];
    for (const m of marks) {
      if (!MARK_SET.has(m.type)) continue;
      if (m.type === 'link') {
        const href = khSafeHref(m.attrs?.['href']);
        if (href) out.push({ type: 'link', attrs: { href } });
        continue;
      }
      if (m.type === 'highlight') {
        const color = m.attrs?.['color'];
        out.push(
          typeof color === 'string' && HEX.test(color)
            ? { type: 'highlight', attrs: { color } }
            : { type: 'highlight' },
        );
        continue;
      }
      if (m.type === 'textStyle') {
        const a = m.attrs ?? {};
        const attrs: Record<string, string> = {};
        if (typeof a['color'] === 'string' && HEX.test(a['color'])) attrs['color'] = a['color'];
        if (typeof a['fontSize'] === 'string' && CSS_SIZE.test(a['fontSize']))
          attrs['fontSize'] = a['fontSize'];
        if (typeof a['fontFamily'] === 'string' && FONT.test(a['fontFamily']))
          attrs['fontFamily'] = a['fontFamily'];
        if (typeof a['backgroundColor'] === 'string' && HEX.test(a['backgroundColor']))
          attrs['backgroundColor'] = a['backgroundColor'];
        if (typeof a['lineHeight'] === 'string' && /^\d(\.\d{1,2})?$/.test(a['lineHeight']))
          attrs['lineHeight'] = a['lineHeight'];
        if (Object.keys(attrs).length) out.push({ type: 'textStyle', attrs });
        continue;
      }
      out.push({ type: m.type });
    }
    return out.length ? out : undefined;
  };
  const cleanAttrs = (n: KhNode): Record<string, unknown> | undefined => {
    const a = n.attrs ?? {};
    const out: Record<string, unknown> = {};
    const align = a['textAlign'];
    if (align === 'left' || align === 'center' || align === 'right' || align === 'justify')
      out['textAlign'] = align;
    const indent = a['indent'];
    if (typeof indent === 'number' && indent >= 0 && indent <= 8)
      out['indent'] = Math.round(indent);
    const lh = a['lineHeight'];
    if (typeof lh === 'string' && /^\d(\.\d{1,2})?$/.test(lh)) out['lineHeight'] = lh;
    switch (n.type) {
      case 'heading': {
        const level = Number(a['level']);
        out['level'] = level >= 1 && level <= 6 ? level : 2;
        break;
      }
      case 'orderedList': {
        const start = Number(a['start']);
        out['start'] = Number.isInteger(start) && start >= 0 && start < 100000 ? start : 1;
        const t = a['type'];
        if (t === 'a' || t === 'A' || t === 'i' || t === 'I' || t === '1') out['type'] = t;
        break;
      }
      case 'taskItem':
        out['checked'] = a['checked'] === true;
        break;
      case 'codeBlock':
        if (typeof a['language'] === 'string' && /^[\w+#-]{1,30}$/.test(a['language']))
          out['language'] = a['language'];
        break;
      case 'tableCell':
      case 'tableHeader': {
        const cs = Number(a['colspan'] ?? 1);
        const rs = Number(a['rowspan'] ?? 1);
        out['colspan'] = cs >= 1 && cs <= 50 ? cs : 1;
        out['rowspan'] = rs >= 1 && rs <= 200 ? rs : 1;
        const cw = a['colwidth'];
        out['colwidth'] = Array.isArray(cw)
          ? cw.filter((x) => typeof x === 'number' && x > 0 && x < 3000).slice(0, 50)
          : null;
        if (typeof a['backgroundColor'] === 'string' && HEX.test(a['backgroundColor']))
          out['backgroundColor'] = a['backgroundColor'];
        break;
      }
      case 'image': {
        const fileId = a['fileId'];
        if (typeof fileId === 'string' && /^[0-9a-f]{24}$/.test(fileId)) {
          out['fileId'] = fileId;
          files.add(fileId);
        } else {
          const src = a['src'];
          if (typeof src !== 'string' || !/^https:\/\//i.test(src) || src.length > 2000)
            return undefined; // dropped by the caller
          out['src'] = src;
        }
        if (typeof a['alt'] === 'string') out['alt'] = a['alt'].slice(0, 300);
        if (typeof a['title'] === 'string') out['title'] = a['title'].slice(0, 300);
        const w = Number(a['width']);
        if (w > 0 && w <= 4000) out['width'] = Math.round(w);
        break;
      }
      case 'fileAttachment': {
        const fileId = a['fileId'];
        if (typeof fileId !== 'string' || !/^[0-9a-f]{24}$/.test(fileId)) return undefined;
        files.add(fileId);
        out['fileId'] = fileId;
        out['name'] = typeof a['name'] === 'string' ? a['name'].slice(0, 255) : 'File';
        out['size'] = typeof a['size'] === 'number' && a['size'] >= 0 ? a['size'] : 0;
        out['mime'] = typeof a['mime'] === 'string' ? a['mime'].slice(0, 120) : '';
        break;
      }
      case 'emoji':
        if (typeof a['emoji'] !== 'string' || a['emoji'].length > 16) return undefined;
        out['emoji'] = a['emoji'];
        break;
    }
    return Object.keys(out).length ? out : undefined;
  };
  const clean = (n: KhNode, depth: number): KhNode | null => {
    if (depth > KH_MAX_CONTENT_DEPTH || !NODE_SET.has(n.type)) return null;
    if (n.type === 'text') {
      if (typeof n.text !== 'string' || !n.text) return null;
      const marks = cleanMarks(n.marks);
      return marks ? { type: 'text', text: n.text, marks } : { type: 'text', text: n.text };
    }
    const needsAttrs = n.type === 'image' || n.type === 'fileAttachment' || n.type === 'emoji';
    const attrs = cleanAttrs(n);
    if (needsAttrs && !attrs) return null;
    const out: KhNode = { type: n.type };
    if (attrs) out.attrs = attrs;
    if (n.content?.length) {
      const kids = n.content.map((c) => clean(c, depth + 1)).filter((c): c is KhNode => !!c);
      if (kids.length) out.content = kids;
    }
    return out;
  };
  const cleaned = clean(doc, 0) as KhDoc | null;
  const safe: KhDoc =
    cleaned && cleaned.type === 'doc' ? cleaned : { type: 'doc', content: [{ type: 'paragraph' }] };
  if (!safe.content?.length) safe.content = [{ type: 'paragraph' }];
  return { doc: safe, fileIds: [...files] };
}

// ── Items ──

/** A file attached to an item (picture in the text or a file card). */
export interface KhFile {
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  addedAt: string;
  /** Short-lived download/view link (null while it can't be made). */
  url: string | null;
}

export interface KhItemSummary {
  itemId: string;
  kind: KhKind;
  title: string;
  icon: string | null;
  color: string | null;
  notebookId: string | null;
  sectionId: string | null;
  parentId: string | null;
  order: number;
  tags: string[];
  /** First ~200 characters of the text. */
  excerpt: string;
  words: number;
  chars: number;
  locked: boolean;
  private: boolean;
  pinned: boolean;
  favorite: boolean;
  archivedAt: string | null;
  deletedAt: string | null;
  rev: number;
  createdAt: string;
  updatedAt: string;
  viewedAt: string | null;
  fileCount: number;
}

export interface KhItem extends KhItemSummary {
  content: KhDoc | null;
  files: KhFile[];
}

/** PUT /v1/knowledge/items/:id: create (with a client-made id) or change an item. */
export const SaveKhItemSchema = z.object({
  kind: z.enum(KH_KINDS),
  title: z.string().trim().max(KH_MAX_TITLE).optional(),
  icon: z.string().max(16).nullable().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .nullable()
    .optional(),
  notebookId: z
    .string()
    .regex(/^[0-9a-f]{24}$/)
    .nullable()
    .optional(),
  sectionId: z
    .string()
    .regex(/^[0-9a-f]{24}$/)
    .nullable()
    .optional(),
  parentId: z
    .string()
    .regex(/^[0-9a-f]{24}$/)
    .nullable()
    .optional(),
  order: z.number().finite().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(KH_MAX_TAGS).optional(),
  content: KhDocSchema.optional(),
  locked: z.boolean().optional(),
  private: z.boolean().optional(),
  /** The revision this change was made on; a different one keeps the other copy in history. */
  baseRev: z.number().int().min(0).optional(),
  /** Save button / Ctrl+S: always keep a version. */
  manual: z.boolean().optional(),
  /** A template the new item starts from (only on create, when no content is sent). */
  templateId: z.string().max(40).optional(),
});
export type SaveKhItemRequest = z.input<typeof SaveKhItemSchema>;

export interface SaveKhItemResult {
  item: KhItem;
  /**
   * Another device changed the item after this one last saw it. Both edits are kept: the other
   * copy is in version history.
   */
  conflict: boolean;
}

/** POST /v1/knowledge/items/:id/move */
export const MoveKhItemSchema = z.object({
  notebookId: z
    .string()
    .regex(/^[0-9a-f]{24}$/)
    .nullable()
    .optional(),
  sectionId: z
    .string()
    .regex(/^[0-9a-f]{24}$/)
    .nullable()
    .optional(),
  parentId: z
    .string()
    .regex(/^[0-9a-f]{24}$/)
    .nullable()
    .optional(),
  order: z.number().finite(),
});
export type MoveKhItemRequest = z.input<typeof MoveKhItemSchema>;

/** PUT /v1/knowledge/items/:id/mark */
export const MarkKhItemSchema = z
  .object({ pinned: z.boolean(), favorite: z.boolean() })
  .partial()
  .refine((m) => m.pinned !== undefined || m.favorite !== undefined, 'nothing to change');

export const KH_VERSION_REASONS = [
  'autosave',
  'manual',
  'restore',
  'conflict',
  'before_restore',
] as const;
export type KhVersionReason = (typeof KH_VERSION_REASONS)[number];

export interface KhVersionSummary {
  versionId: string;
  rev: number;
  title: string;
  reason: KhVersionReason;
  words: number;
  byName: string;
  createdAt: string;
}
export interface KhVersion extends KhVersionSummary {
  content: KhDoc;
}

/** GET /v1/knowledge/tree: everything in your notebooks, without content. */
export interface KhTree {
  notebooks: KhItemSummary[];
  sections: KhItemSummary[];
  pages: KhItemSummary[];
}

export type KhListView = 'all' | 'pinned' | 'favorites' | 'archived' | 'trash' | 'recent';

/** GET /v1/knowledge/overview */
export interface KhOverview {
  counts: {
    notebooks: number;
    sections: number;
    pages: number;
    notes: number;
    pinned: number;
    favorites: number;
    archived: number;
    trash: number;
    files: number;
  };
  recentlyEdited: KhItemSummary[];
  recentlyViewed: KhItemSummary[];
  pinned: KhItemSummary[];
  favorites: KhItemSummary[];
  notebooks: KhItemSummary[];
  recentFiles: (KhFile & { itemId: string; itemTitle: string })[];
  policy: KhPolicy;
}

export interface KhSearchHit extends KhItemSummary {
  /** Text around the first match. */
  snippet: string;
  /** Notebook › Section, for pages. */
  path: string;
}

// ── Workspace rules (Settings → Knowledge Hub) ──

export const KH_DEFAULT_FILE_TYPES = [
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'txt',
  'csv',
  'jpg',
  'jpeg',
  'png',
  'gif',
  'webp',
  'zip',
] as const;

export const KhPolicySchema = z.object({
  /** Knowledge Hub for everyone in the workspace. */
  enabled: z.boolean().default(true),
  /** People may create notebooks (sections and pages come with them). */
  notebooks: z.boolean().default(true),
  /** 0 = no limit. */
  maxNotebooksPerPerson: z.number().int().min(0).max(10000).default(0),
  /** Largest attachment in MB (the workspace's storage quota applies as well). */
  maxAttachmentMb: z.number().int().min(1).max(2048).default(50),
  /** File types people may attach (extensions, lower case). */
  fileTypes: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9]{1,10}$/),
    )
    .max(100)
    .default([...KH_DEFAULT_FILE_TYPES]),
  /** Days items stay in Recently deleted before they are erased. */
  trashDays: z.number().int().min(1).max(3650).default(30),
  /** Versions kept per item (oldest go first). */
  versionsKept: z.number().int().min(5).max(500).default(100),
});
export type KhPolicy = z.output<typeof KhPolicySchema>;
export const DEFAULT_KH_POLICY: KhPolicy = KhPolicySchema.parse({});

export const khFileAllowed = (policy: KhPolicy, fileName: string, sizeBytes: number) => {
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  if (!policy.fileTypes.includes(ext))
    return `Files of type .${ext || '?'} can't be attached here. Allowed: ${policy.fileTypes.join(', ')}.`;
  if (sizeBytes > policy.maxAttachmentMb * 1024 * 1024)
    return `Files can be up to ${policy.maxAttachmentMb} MB here.`;
  return null;
};

/** Client-made item id (same shape as server ids: 24 hex, time first so they sort). */
export function newKhId(now = Date.now()): string {
  const t = Math.floor(now / 1000)
    .toString(16)
    .padStart(8, '0')
    .slice(-8);
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  return t + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** `knowledge:changed` */
export interface KhChangedEvent {
  scope: 'items' | 'policy';
  itemIds?: string[];
}

// ── Note templates ──

export interface KhTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  content: () => KhDoc;
}

export const KH_NOTE_TEMPLATES: KhTemplate[] = [
  {
    id: 'blank',
    name: 'Blank note',
    description: 'Start with an empty page',
    icon: '📝',
    color: '#64748b',
    content: emptyKhDoc,
  },
  {
    id: 'daily',
    name: 'Daily notes',
    description: 'Focus, notes and things to remember today',
    icon: '☀️',
    color: '#eab308',
    content: () => ({
      type: 'doc',
      content: [
        h(2, 'Today’s focus'),
        checks(['', '', '']),
        h(2, 'Notes'),
        p(),
        h(2, 'Remember'),
        bullets(['']),
      ],
    }),
  },
  {
    id: 'checklist',
    name: 'Checklist',
    description: 'Items to tick off (not assigned tasks)',
    icon: '✅',
    color: '#22c55e',
    content: () => ({ type: 'doc', content: [checks(['', '', ''])] }),
  },
  {
    id: 'project-brief',
    name: 'Project brief',
    description: 'Goal, scope, people and references',
    icon: '📌',
    color: '#f97316',
    content: () => ({
      type: 'doc',
      content: [
        h(1, 'Project brief'),
        h(2, 'Goal'),
        p(),
        h(2, 'Scope'),
        bullets(['In scope: ', 'Out of scope: ']),
        h(2, 'People'),
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: ['Name', 'Role', 'Contact'].map((t) => ({
                type: 'tableHeader',
                content: [p(t)],
              })),
            },
            {
              type: 'tableRow',
              content: [0, 1, 2].map(() => ({ type: 'tableCell', content: [p()] })),
            },
          ],
        },
        h(2, 'References'),
        bullets(['']),
      ],
    }),
  },
  {
    id: 'ideas',
    name: 'Ideas',
    description: 'Capture an idea, why it matters and next thoughts',
    icon: '💡',
    color: '#ec4899',
    content: () => ({
      type: 'doc',
      content: [
        h(1, 'Idea'),
        p(),
        h(2, 'Why it matters'),
        p(),
        h(2, 'Open questions'),
        bullets(['']),
      ],
    }),
  },
  {
    id: 'cornell',
    name: 'Study notes (Cornell)',
    description: 'Cues, notes and a summary',
    icon: '🎓',
    color: '#6366f1',
    content: () => ({
      type: 'doc',
      content: [
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                { type: 'tableHeader', attrs: { colwidth: [180] }, content: [p('Cues')] },
                { type: 'tableHeader', content: [p('Notes')] },
              ],
            },
            {
              type: 'tableRow',
              content: [
                { type: 'tableCell', attrs: { colwidth: [180] }, content: [p()] },
                { type: 'tableCell', content: [p()] },
              ],
            },
          ],
        },
        h(2, 'Summary'),
        p(),
      ],
    }),
  },
  {
    id: 'reading',
    name: 'Reading notes',
    description: 'Source, key points and quotes',
    icon: '📚',
    color: '#14b8a6',
    content: () => ({
      type: 'doc',
      content: [
        h(1, 'Reading notes'),
        p('Source: '),
        h(2, 'Key points'),
        bullets(['']),
        h(2, 'Quotes'),
        { type: 'blockquote', content: [p()] },
        h(2, 'My thoughts'),
        p(),
      ],
    }),
  },
  {
    id: 'instructions',
    name: 'How-to / instructions',
    description: 'Steps someone can follow',
    icon: '🧭',
    color: '#ef4444',
    content: () => ({
      type: 'doc',
      content: [
        h(1, 'How to …'),
        p('Purpose: '),
        h(2, 'Before you start'),
        bullets(['']),
        h(2, 'Steps'),
        {
          type: 'orderedList',
          attrs: { start: 1 },
          content: ['', '', ''].map((t) => ({ type: 'listItem', content: [p(t)] })),
        },
        h(2, 'Notes'),
        p(),
      ],
    }),
  },
];

export const khTemplate = (id: string | undefined) =>
  KH_NOTE_TEMPLATES.find((t) => t.id === id) ?? null;

/** Section of the Knowledge Hub screen (web `/app?s=knowledge&kh=`). */
export const KH_VIEWS = [
  'overview',
  'notebooks',
  'notes',
  'favorites',
  'archive',
  'trash',
  'settings',
] as const;
export type KhView = (typeof KH_VIEWS)[number];
