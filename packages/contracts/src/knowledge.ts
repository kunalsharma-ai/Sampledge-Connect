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
/**
 * There is no character limit on a note. One database record can hold 16 MB, so a single page
 * stops at 12 MB of text and formatting (well over 1,000 full pages); pictures and files are
 * stored separately and don't count.
 */
export const KH_MAX_CONTENT_BYTES = 12_000_000;
/** Largest save: the text, and the copy it was based on when changes are merged. */
export const KH_MAX_REQUEST_BYTES = 26_000_000;
/** Deepest nesting accepted in a content tree (lists in tables in lists...). */
export const KH_MAX_CONTENT_DEPTH = 100;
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

/** Characters of a note that search reads (its first ~200 pages). */
export const KH_SEARCH_TEXT = 500_000;

/** Plain text of a tree, one line per block (search, previews, word count). */
export function khText(node: KhNode | null | undefined, max = Infinity): string {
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
  'columns',
  'column',
  'embed',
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

/**
 * Pages that can be shown inside a note. Only players with an official embed address, turned
 * into that address here, so a note can never frame an arbitrary site.
 */
export function khEmbedUrl(url: unknown): { src: string; label: string } | null {
  if (typeof url !== 'string' || url.length > 2000) return null;
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^www\.|^m\./, '');
  const id = (v: string | null | undefined) => (v && /^[\w-]{5,40}$/.test(v) ? v : null);
  const seg = u.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = id(
      host === 'youtu.be'
        ? seg[0]
        : ['embed', 'shorts', 'live'].includes(seg[0] ?? '')
          ? seg[1]
          : u.searchParams.get('v'),
    );
    return v ? { src: `https://www.youtube-nocookie.com/embed/${v}`, label: 'YouTube' } : null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const v = seg.find((x) => /^\d{5,12}$/.test(x));
    return v ? { src: `https://player.vimeo.com/video/${v}?dnt=1`, label: 'Vimeo' } : null;
  }
  if (host === 'docs.google.com' && seg[1] === 'd') {
    const kind = seg[0];
    if (!['document', 'spreadsheets', 'presentation'].includes(kind!)) return null;
    if (!/^[\w-]{10,120}$/.test(seg[2] ?? '')) return null;
    const tail = kind === 'presentation' ? 'embed' : 'preview';
    return { src: `https://docs.google.com/${kind}/d/${seg[2]}/${tail}`, label: 'Google Docs' };
  }
  return null;
}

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
        if (a['align'] === 'center' || a['align'] === 'right') out['align'] = a['align'];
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
        if (a['preview'] === true) out['preview'] = true;
        break;
      }
      case 'embed':
        if (!khEmbedUrl(a['url'])) return undefined;
        out['url'] = (a['url'] as string).trim();
        break;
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
    const needsAttrs = ['image', 'fileAttachment', 'emoji', 'embed'].includes(n.type);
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

/**
 * Who may do what with a shared item (docs/knowledge-hub.md → Sharing). A notebook's role reaches
 * everything in it and a page's its subpages; when several apply, the strongest wins.
 */
export const KH_SHARE_ROLES = ['viewer', 'commenter', 'editor'] as const;
export type KhShareRole = (typeof KH_SHARE_ROLES)[number];
export type KhRole = KhShareRole | 'owner';
const RANK: Record<KhRole, number> = { viewer: 1, commenter: 2, editor: 3, owner: 4 };
export const khRoleAtLeast = (role: KhRole | null | undefined, need: KhRole) =>
  !!role && RANK[role] >= RANK[need];
export const khStrongest = (a: KhRole | null, b: KhRole | null): KhRole | null =>
  !a ? b : !b ? a : RANK[a] >= RANK[b] ? a : b;
export const KH_ROLE_LABEL: Record<KhRole, { name: string; can: string }> = {
  owner: { name: 'Owner', can: 'Complete control' },
  editor: { name: 'Editor', can: 'Can write, format and add files' },
  commenter: { name: 'Commenter', can: 'Can read and comment' },
  viewer: { name: 'Viewer', can: 'Can only read' },
};

/** `everyone` = everyone in the workspace; `chat` = the members of a group chat or channel. */
export const KH_SHARE_TYPES = ['user', 'group', 'chat', 'everyone'] as const;
export type KhShareType = (typeof KH_SHARE_TYPES)[number];
export interface KhShare {
  type: KhShareType;
  /** User, group or conversation id; '' for everyone. */
  id: string;
  role: KhShareRole;
  name: string;
  avatarUrl?: string | null;
  /** People in a group or chat. */
  members?: number;
  addedAt: string;
}
export const SetKhSharesSchema = z.object({
  /** Adds these, or changes their role. */
  set: z
    .array(
      z.object({
        type: z.enum(KH_SHARE_TYPES),
        id: z.string().max(100).default(''),
        role: z.enum(KH_SHARE_ROLES),
      }),
    )
    .max(100)
    .default([]),
  remove: z
    .array(z.object({ type: z.enum(KH_SHARE_TYPES), id: z.string().max(100).default('') }))
    .max(100)
    .default([]),
  /** Tell the people added (a notification each). */
  notify: z.boolean().default(true),
  message: z.string().trim().max(500).optional(),
});
export type SetKhSharesRequest = z.input<typeof SetKhSharesSchema>;
/** GET /v1/knowledge/items/:id/shares */
export interface KhShares {
  owner: { userId: string; name: string; avatarUrl: string | null };
  shares: KhShare[];
  /** Shares that come from its notebook or parent page. */
  inherited: (KhShare & { from: string })[];
  canManage: boolean;
}
/** GET /v1/knowledge/share-targets?q= */
export interface KhShareTarget {
  type: KhShareType;
  id: string;
  name: string;
  detail: string;
  avatarUrl?: string | null;
}

export interface KhComment {
  commentId: string;
  itemId: string;
  /** Set on replies. */
  parentId: string | null;
  userId: string;
  name: string;
  avatarUrl: string | null;
  text: string;
  /** The words it is about, when text was selected. */
  quote: string | null;
  resolvedAt: string | null;
  resolvedByName: string | null;
  createdAt: string;
  editedAt: string | null;
  mine: boolean;
}
export const AddKhCommentSchema = z.object({
  text: z.string().trim().min(1).max(5000),
  quote: z.string().trim().max(500).nullable().optional(),
  parentId: z
    .string()
    .regex(/^[0-9a-f]{24}$/)
    .nullable()
    .optional(),
});
export const EditKhCommentSchema = z
  .object({ text: z.string().trim().min(1).max(5000), resolved: z.boolean() })
  .partial();

/** Someone who has an item open right now. */
export interface KhPresent {
  /** One per open tab or device. */
  key: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  editing: boolean;
}
/** `knowledge:presence` */
export interface KhPresenceEvent {
  itemId: string;
  people: KhPresent[];
}
/** `knowledge:cursor`: where someone's caret is (document positions; null = left). */
export interface KhCursorEvent {
  itemId: string;
  key: string;
  userId: string;
  name: string;
  anchor: number | null;
  head: number | null;
}
export const KH_PRESENCE_REFRESH_MS = 20_000;
export const KH_PRESENCE_TTL_MS = 50_000;
/** A steady colour per person for carets and rings (readable on light and dark). */
export function khPersonColor(userId: string): string {
  const list = ['#2563eb', '#db2777', '#047857', '#b45309', '#7c3aed', '#dc2626', '#0e7490'];
  let h = 0;
  for (const c of userId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list[h % list.length]!;
}

/** How a note is laid out: a screen-wide page, or paper that prints and exports the same way. */
export const KhLayoutSchema = z.object({
  page: z.enum(['web', 'wide', 'a4', 'letter', 'legal']).default('web'),
  orientation: z.enum(['portrait', 'landscape']).default('portrait'),
  margin: z.enum(['narrow', 'normal', 'wide']).default('normal'),
});
export type KhLayout = z.output<typeof KhLayoutSchema>;
export const DEFAULT_KH_LAYOUT: KhLayout = KhLayoutSchema.parse({});
/** Paper sizes in points (portrait), and margins. */
export const KH_PAPER = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008] } as const;
export const KH_MARGIN = { narrow: 36, normal: 64, wide: 96 } as const;
export function khPaper(l: KhLayout): { width: number; height: number; margin: number } {
  const [w, h] = KH_PAPER[l.page === 'letter' || l.page === 'legal' ? l.page : 'a4'];
  const land = l.orientation === 'landscape';
  return { width: land ? h : w, height: land ? w : h, margin: KH_MARGIN[l.margin] };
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
  ownerId: string;
  ownerName: string;
  /** What you may do with it. */
  role: KhRole;
  /** Shared with someone, directly or through its notebook. */
  shared: boolean;
  createdByName: string;
  updatedByName: string;
  updatedById: string;
}

export interface KhItem extends KhItemSummary {
  content: KhDoc | null;
  files: KhFile[];
  layout: KhLayout;
  commentCount: number;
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
  /**
   * The content `baseRev` had. With it, the server merges this change with what others saved
   * since (mergeKhDocs) instead of replacing their copy.
   */
  base: KhDocSchema.optional(),
  /**
   * Refuse (CONFLICT, reason `stale`) instead of replacing a newer copy when `base` is missing;
   * the answer leaves `content` out unless a merge changed it. Current apps always send it.
   */
  strict: z.boolean().optional(),
  layout: KhLayoutSchema.optional(),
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
  /** Others' changes were merged in: `item.content` is the merged document. */
  merged?: boolean;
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
  /** The copy before a large part of the text was removed. */
  'before_large_delete',
  /** The copy before someone else started changing it. */
  'before_other_editor',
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

export type KhListView =
  'all' | 'pinned' | 'favorites' | 'archived' | 'trash' | 'recent' | 'shared' | 'shared_by_me';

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
    shared: number;
  };
  recentlyEdited: KhItemSummary[];
  recentlyViewed: KhItemSummary[];
  pinned: KhItemSummary[];
  favorites: KhItemSummary[];
  notebooks: KhItemSummary[];
  /** Shared with you, newest first. */
  shared: KhItemSummary[];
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
  /** People may share notes and notebooks with others. Turning it off pauses existing shares. */
  sharing: z.boolean().default(true),
  /** People may share with everyone in the workspace at once. */
  shareEveryone: z.boolean().default(true),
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
  scope: 'items' | 'policy' | 'comments' | 'templates';
  itemIds?: string[];
  /** `content`: only the text changed (lists don't need to reload); by whom. */
  what?: 'content';
  rev?: number;
  by?: string;
}

// Templates live in knowledge-templates.ts.

/** Section of the Knowledge Hub screen (web `/app?s=knowledge&kh=`). */
export const KH_VIEWS = [
  'overview',
  'notebooks',
  'notes',
  'shared',
  'pinned',
  'templates',
  'favorites',
  'archive',
  'trash',
  'settings',
] as const;
export type KhView = (typeof KH_VIEWS)[number];
