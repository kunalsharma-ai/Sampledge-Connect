/**
 * Loop components (docs/loop-components.md): structured, live content inside one chat message
 * (tables, lists, checklists, task lists, voting tables and more). The component rides on its
 * own message, like a poll or a game: the server keeps the full record on the message and shares
 * a public view in `metadata.loop`, so every change syncs through ordinary message updates
 * (`message:updated`, sync cursors) on web and phone, and offline devices catch up on reconnect.
 *
 * Concurrency: server-authoritative, per-field versions. Every accepted batch of operations bumps
 * the component's `version`; each field of each item remembers the version that last wrote it.
 * Text edits carry the version the editor started from (`base`); if someone else wrote that same
 * field since, the batch is refused as a conflict (nothing is lost: the app shows both and lets
 * the person keep theirs or take the other). Toggles, picks and structure changes (insert, move,
 * delete) address items by id, so they merge without conflicts. The same pure reducer
 * (`applyLoopOps`) runs on the server and on devices (optimistic overlay of queued changes).
 *
 * New component types plug into `LOOP_COMPONENTS`: a type is a list of fields, a template and a
 * few flags; the reducer, storage, sync, history and notifications are shared by every type.
 */
import { z } from 'zod';

// ---------------------------------------------------------------- limits

export const LOOP_MAX_ITEMS = 500;
export const LOOP_MAX_COLUMNS = 20;
export const LOOP_MAX_TITLE = 200;
export const LOOP_MAX_TEXT = 2000;
export const LOOP_MAX_LONG_TEXT = 8000;
export const LOOP_MAX_INDENT = 4;
export const LOOP_MAX_OPS = 100;
/** Serialized content (items + columns) a component may hold. */
export const LOOP_MAX_CONTENT_BYTES = 512 * 1024;
/** Deleted items kept for restoring. */
export const LOOP_MAX_DELETED = 50;
/** Operation ids remembered for idempotent retries. */
export const LOOP_RECENT_OPS = 200;
export const LOOP_MAX_EDITORS = 100;

// ---------------------------------------------------------------- registry

export const LOOP_TYPES = [
  'table',
  'bulleted',
  'checklist',
  'tasks',
  'voting',
  'numbered',
  'paragraph',
  'quote',
  'qa',
  'decisions',
  'meeting',
  'actions',
  'project',
  'status',
  'form',
] as const;
export const LoopTypeSchema = z.enum(LOOP_TYPES);
export type LoopType = z.infer<typeof LoopTypeSchema>;

export type LoopFieldKind = 'text' | 'longtext' | 'bool' | 'user' | 'date' | 'enum' | 'number';

export interface LoopFieldOption {
  value: string;
  label: string;
  /** Colour hint for chips: neutral, accent, success, warning, danger. */
  tone: 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
}

export interface LoopField {
  key: string;
  label: string;
  kind: LoopFieldKind;
  options?: readonly LoopFieldOption[];
  /** The field that names the item (shown in history, notifications, plain text). */
  primary?: boolean;
  placeholder?: string;
}

export interface LoopComponentInfo {
  type: LoopType;
  title: string;
  /** Short line in the insert menu. */
  description: string;
  /** lucide icon name (both apps map it). */
  icon: string;
  /** Insert bar (main) or the ⋯ menu (more). */
  group: 'main' | 'more';
  /** Fixed fields; the table uses its own columns instead. */
  fields: readonly LoopField[];
  /** Items can be nested (lists). */
  nesting?: boolean;
  /** How items are drawn. */
  layout: 'table' | 'list' | 'checklist' | 'cards' | 'voting' | 'form' | 'blocks';
  /** Starter title and items for a new component. */
  starter: { title: string; items: Record<string, LoopCell>[]; columns?: LoopColumn[] };
  /** Label for the "add" button. */
  addLabel: string;
}

export const LOOP_TASK_STATUSES: readonly LoopFieldOption[] = [
  { value: 'not_started', label: 'Not started', tone: 'neutral' },
  { value: 'in_progress', label: 'In progress', tone: 'accent' },
  { value: 'completed', label: 'Completed', tone: 'success' },
  { value: 'on_hold', label: 'On hold', tone: 'warning' },
];
export const LOOP_TASK_PRIORITIES: readonly LoopFieldOption[] = [
  { value: 'low', label: 'Low', tone: 'neutral' },
  { value: 'medium', label: 'Medium', tone: 'accent' },
  { value: 'high', label: 'High', tone: 'warning' },
  { value: 'urgent', label: 'Urgent', tone: 'danger' },
];
const RAG: readonly LoopFieldOption[] = [
  { value: 'green', label: 'On track', tone: 'success' },
  { value: 'amber', label: 'At risk', tone: 'warning' },
  { value: 'red', label: 'Off track', tone: 'danger' },
  { value: 'done', label: 'Done', tone: 'accent' },
];
const DECISION_STATES: readonly LoopFieldOption[] = [
  { value: 'proposed', label: 'Proposed', tone: 'neutral' },
  { value: 'decided', label: 'Decided', tone: 'success' },
  { value: 'revisit', label: 'Revisit', tone: 'warning' },
];
export const FORM_QUESTION_KINDS: readonly LoopFieldOption[] = [
  { value: 'short', label: 'Short answer', tone: 'neutral' },
  { value: 'long', label: 'Paragraph', tone: 'neutral' },
  { value: 'choice', label: 'Choice', tone: 'neutral' },
  { value: 'yes_no', label: 'Yes / No', tone: 'neutral' },
  { value: 'number', label: 'Number', tone: 'neutral' },
  { value: 'date', label: 'Date', tone: 'neutral' },
];

const text = (key: string, label: string, placeholder?: string, primary = false): LoopField => ({
  key,
  label,
  kind: 'text',
  ...(placeholder ? { placeholder } : {}),
  ...(primary ? { primary } : {}),
});
const long = (key: string, label: string, placeholder?: string): LoopField => ({
  key,
  label,
  kind: 'longtext',
  ...(placeholder ? { placeholder } : {}),
});

const col = (id: string, name: string): LoopColumn => ({ id, name, kind: 'text', width: null });

export const LOOP_COMPONENTS: Record<LoopType, LoopComponentInfo> = {
  table: {
    type: 'table',
    title: 'Table',
    description: 'Rows and columns everyone can fill in',
    icon: 'Table',
    group: 'main',
    layout: 'table',
    fields: [],
    addLabel: 'Add row',
    starter: {
      title: '',
      columns: [col('c1', 'Column 1'), col('c2', 'Column 2'), col('c3', 'Column 3')],
      items: [{}, {}, {}],
    },
  },
  bulleted: {
    type: 'bulleted',
    title: 'Bulleted list',
    description: 'Points and sub-points',
    icon: 'List',
    group: 'main',
    layout: 'list',
    nesting: true,
    fields: [text('text', 'Text', 'List item', true)],
    addLabel: 'Add item',
    starter: { title: '', items: [{ text: '' }] },
  },
  checklist: {
    type: 'checklist',
    title: 'Checklist',
    description: 'Tick things off together',
    icon: 'ListChecks',
    group: 'main',
    layout: 'checklist',
    nesting: true,
    fields: [
      text('text', 'Item', 'Checklist item', true),
      { key: 'done', label: 'Done', kind: 'bool' },
    ],
    addLabel: 'Add item',
    starter: { title: '', items: [{ text: '', done: false }] },
  },
  tasks: {
    type: 'tasks',
    title: 'Task list',
    description: 'Owners, due dates, priority and status',
    icon: 'ClipboardList',
    group: 'main',
    layout: 'cards',
    fields: [
      text('title', 'Task', 'Task title', true),
      long('description', 'Description', 'Add details'),
      { key: 'assignee', label: 'Assigned to', kind: 'user' },
      { key: 'due', label: 'Due', kind: 'date' },
      { key: 'priority', label: 'Priority', kind: 'enum', options: LOOP_TASK_PRIORITIES },
      { key: 'status', label: 'Status', kind: 'enum', options: LOOP_TASK_STATUSES },
      { key: 'done', label: 'Done', kind: 'bool' },
      long('notes', 'Notes', 'Comments or notes'),
    ],
    addLabel: 'Add task',
    starter: {
      title: '',
      items: [{ title: '', status: 'not_started', priority: 'medium', done: false }],
    },
  },
  voting: {
    type: 'voting',
    title: 'Voting table',
    description: 'Ask a question, vote on options',
    icon: 'Vote',
    group: 'main',
    layout: 'voting',
    fields: [text('text', 'Option', 'Option', true), long('details', 'Details', 'Add details')],
    addLabel: 'Add option',
    starter: { title: '', items: [{ text: '' }, { text: '' }] },
  },
  numbered: {
    type: 'numbered',
    title: 'Numbered list',
    description: 'Steps in order',
    icon: 'ListOrdered',
    group: 'more',
    layout: 'list',
    nesting: true,
    fields: [text('text', 'Text', 'Step', true)],
    addLabel: 'Add step',
    starter: { title: '', items: [{ text: '' }] },
  },
  paragraph: {
    type: 'paragraph',
    title: 'Paragraphs',
    description: 'Free text in blocks',
    icon: 'Pilcrow',
    group: 'more',
    layout: 'blocks',
    fields: [long('text', 'Paragraph', 'Share your ideas')],
    addLabel: 'Add paragraph',
    starter: { title: '', items: [{ text: '' }] },
  },
  quote: {
    type: 'quote',
    title: 'Quote',
    description: 'A quote with its source',
    icon: 'Quote',
    group: 'more',
    layout: 'blocks',
    fields: [long('text', 'Quote', 'Quote'), text('cite', 'Source', 'Who said it')],
    addLabel: 'Add quote',
    starter: { title: '', items: [{ text: '', cite: '' }] },
  },
  qa: {
    type: 'qa',
    title: 'Q&A',
    description: 'Questions and their answers',
    icon: 'MessageCircleQuestion',
    group: 'more',
    layout: 'cards',
    fields: [
      text('question', 'Question', 'Ask a question', true),
      long('answer', 'Answer', 'Answer'),
    ],
    addLabel: 'Add question',
    starter: { title: 'Questions', items: [{ question: '', answer: '' }] },
  },
  decisions: {
    type: 'decisions',
    title: 'Decision log',
    description: 'What was decided, why and by whom',
    icon: 'Gavel',
    group: 'more',
    layout: 'cards',
    fields: [
      text('decision', 'Decision', 'What was decided', true),
      long('why', 'Why', 'Reasons'),
      { key: 'owner', label: 'Owner', kind: 'user' },
      { key: 'date', label: 'Date', kind: 'date' },
      { key: 'state', label: 'State', kind: 'enum', options: DECISION_STATES },
    ],
    addLabel: 'Add decision',
    starter: { title: 'Decisions', items: [{ decision: '', state: 'proposed' }] },
  },
  meeting: {
    type: 'meeting',
    title: 'Meeting notes',
    description: 'Agenda, notes and next steps',
    icon: 'NotebookPen',
    group: 'more',
    layout: 'cards',
    fields: [
      text('topic', 'Topic', 'Topic', true),
      long('notes', 'Notes', 'Notes'),
      { key: 'owner', label: 'Owner', kind: 'user' },
    ],
    addLabel: 'Add topic',
    starter: {
      title: 'Meeting notes',
      items: [
        { topic: 'Agenda' },
        { topic: 'Discussion' },
        { topic: 'Decisions' },
        { topic: 'Next steps' },
      ],
    },
  },
  actions: {
    type: 'actions',
    title: 'Action items',
    description: 'Who does what by when',
    icon: 'ListTodo',
    group: 'more',
    layout: 'checklist',
    fields: [
      text('text', 'Action', 'Action', true),
      { key: 'done', label: 'Done', kind: 'bool' },
      { key: 'owner', label: 'Owner', kind: 'user' },
      { key: 'due', label: 'Due', kind: 'date' },
    ],
    addLabel: 'Add action',
    starter: { title: 'Action items', items: [{ text: '', done: false }] },
  },
  project: {
    type: 'project',
    title: 'Project update',
    description: 'Progress, next steps and risks',
    icon: 'Rocket',
    group: 'more',
    layout: 'cards',
    fields: [
      text('area', 'Area', 'Area', true),
      long('update', 'Update', 'What happened'),
      { key: 'status', label: 'Status', kind: 'enum', options: RAG },
    ],
    addLabel: 'Add section',
    starter: {
      title: 'Project update',
      items: [
        { area: 'Progress', status: 'green' },
        { area: 'Next steps', status: 'green' },
        { area: 'Risks and blockers', status: 'amber' },
      ],
    },
  },
  status: {
    type: 'status',
    title: 'Status report',
    description: 'Green, amber, red per item',
    icon: 'Activity',
    group: 'more',
    layout: 'table',
    fields: [
      text('item', 'Item', 'Workstream', true),
      { key: 'status', label: 'Status', kind: 'enum', options: RAG },
      { key: 'owner', label: 'Owner', kind: 'user' },
      long('comment', 'Comment', 'Comment'),
    ],
    addLabel: 'Add row',
    starter: { title: 'Status report', items: [{ item: '', status: 'green' }] },
  },
  form: {
    type: 'form',
    title: 'Simple form',
    description: 'Questions everyone answers',
    icon: 'FileQuestion',
    group: 'more',
    layout: 'form',
    fields: [
      text('question', 'Question', 'Question', true),
      { key: 'kind', label: 'Answer type', kind: 'enum', options: FORM_QUESTION_KINDS },
      text('choices', 'Choices', 'Choices, separated by commas'),
      { key: 'required', label: 'Required', kind: 'bool' },
    ],
    addLabel: 'Add question',
    starter: { title: 'Form', items: [{ question: '', kind: 'short', required: false }] },
  },
};

/** Fields an item of this component has (table: its columns as text/number/date fields). */
export function loopFields(view: Pick<LoopView, 'type' | 'columns'>): LoopField[] {
  if (view.type === 'table')
    return view.columns.map((c) => ({
      key: c.id,
      label: c.name,
      kind:
        c.kind === 'number'
          ? 'number'
          : c.kind === 'date'
            ? 'date'
            : c.kind === 'bool'
              ? 'bool'
              : 'text',
    }));
  return [...LOOP_COMPONENTS[view.type].fields];
}

export function loopPrimaryKey(view: Pick<LoopView, 'type' | 'columns'>): string | null {
  if (view.type === 'table') return view.columns[0]?.id ?? null;
  return (
    LOOP_COMPONENTS[view.type].fields.find((f) => f.primary)?.key ??
    LOOP_COMPONENTS[view.type].fields[0]?.key ??
    null
  );
}

// ---------------------------------------------------------------- data

export const LoopCellSchema = z.union([
  z.string().max(LOOP_MAX_LONG_TEXT),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);
export type LoopCell = z.infer<typeof LoopCellSchema>;

export const LoopIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, 'bad id');

export const LoopColumnSchema = z.object({
  id: LoopIdSchema,
  name: z.string().max(80),
  kind: z.enum(['text', 'number', 'date', 'bool']).default('text'),
  /** Pixels on wide screens; null = automatic. */
  width: z.number().int().min(60).max(600).nullable().default(null),
});
export type LoopColumn = z.infer<typeof LoopColumnSchema>;

export const LoopItemSchema = z.object({
  id: LoopIdSchema,
  cells: z.record(z.string(), LoopCellSchema),
  /** Version that last wrote each field. */
  v: z.record(z.string(), z.number().int().nonnegative()).default({}),
  /** Who last wrote each field (your own later edits never conflict with your earlier ones). */
  w: z.record(z.string(), z.string()).default({}),
  indent: z.number().int().min(0).max(LOOP_MAX_INDENT).default(0),
  createdBy: z.string(),
  createdAt: z.string(),
  /** Who changed it last, and when. */
  by: z.string(),
  at: z.string(),
});
export type LoopItem = z.infer<typeof LoopItemSchema>;

export const LoopPermissionModeSchema = z.enum(['everyone', 'selected', 'creator', 'view']);
export type LoopPermissionMode = z.infer<typeof LoopPermissionModeSchema>;
export const LOOP_PERMISSION_LABELS: Record<LoopPermissionMode, { label: string; hint: string }> = {
  everyone: { label: 'Everyone can edit', hint: 'Anyone in this chat can change it' },
  selected: { label: 'Selected people', hint: 'Only the people you pick can change it' },
  creator: { label: 'Only me', hint: 'Only you can change it; others can still tick and vote' },
  view: { label: 'View only', hint: 'Locked: nobody can change it until you unlock it' },
};

export const LoopVotingRulesSchema = z.object({
  /** Pick more than one option. */
  multiple: z.boolean().default(false),
  /** Hide who voted for what (counts only). */
  anonymous: z.boolean().default(false),
  /** People can change or take back their vote while voting is open. */
  allowChange: z.boolean().default(true),
  /** When the results are visible to voters. */
  showResults: z.enum(['always', 'after_vote', 'after_close']).default('always'),
  /** Who can add options after sending. */
  addOptions: z.enum(['creator', 'editors', 'everyone']).default('editors'),
  deadline: z.string().datetime().nullable().default(null),
});
export type LoopVotingRules = z.infer<typeof LoopVotingRulesSchema>;

export const LoopFormRulesSchema = z.object({
  /** Who sees everyone's answers: the whole chat, or only the creator. */
  results: z.enum(['everyone', 'creator']).default('everyone'),
  /** People can change their answers while the form is open. */
  allowChange: z.boolean().default(true),
  deadline: z.string().datetime().nullable().default(null),
});
export type LoopFormRules = z.infer<typeof LoopFormRulesSchema>;

export interface LoopVote {
  userId: string;
  optionIds: string[];
  at: string;
}
export interface LoopResponse {
  userId: string;
  answers: Record<string, string>;
  at: string;
}
export interface LoopDeleted {
  item: LoopItem;
  /** Item it followed, for putting it back in place. */
  after: string | null;
  deletedBy: string;
  deletedAt: string;
}

/** The full record, stored on the message (MessageDoc.loop). Never sent as is. */
export interface LoopRecord {
  componentId: string;
  type: LoopType;
  title: string;
  /** Version of the title (conflict check) and who set it. */
  titleV: number;
  titleBy: string;
  version: number;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  permissions: { mode: LoopPermissionMode; editors: string[] };
  columns: LoopColumn[];
  items: LoopItem[];
  bullet: LoopBullet;
  voting: (LoopVotingRules & { closedAt: string | null; closedBy: string | null }) | null;
  votes: LoopVote[];
  form: (LoopFormRules & { closedAt: string | null; closedBy: string | null }) | null;
  responses: LoopResponse[];
  /** Everyone who changed it (newest last). */
  contributors: string[];
  deleted: LoopDeleted[];
  recentOps: string[];
  /** Server-only: reminders already sent (`due:<itemId>:<date>`, `vote:soon`, `vote:closed`). */
  reminded: string[];
}

export const LOOP_BULLETS = ['disc', 'circle', 'square', 'dash', 'arrow', 'star'] as const;
export const LoopBulletSchema = z.enum(LOOP_BULLETS);
export type LoopBullet = z.infer<typeof LoopBulletSchema>;
export const LOOP_BULLET_GLYPHS: Record<LoopBullet, string> = {
  disc: '•',
  circle: '◦',
  square: '▪',
  dash: '–',
  arrow: '➤',
  star: '★',
};

/** What everyone in the chat gets (`metadata.loop`). */
export const LoopViewSchema = z.object({
  componentId: z.string(),
  type: LoopTypeSchema,
  title: z.string(),
  titleV: z.number().int().default(0),
  titleBy: z.string().default(''),
  version: z.number().int(),
  createdBy: z.string(),
  createdAt: z.string(),
  updatedBy: z.string(),
  updatedAt: z.string(),
  permissions: z.object({ mode: LoopPermissionModeSchema, editors: z.array(z.string()) }),
  columns: z.array(LoopColumnSchema),
  items: z.array(LoopItemSchema),
  bullet: LoopBulletSchema.default('disc'),
  voting: LoopVotingRulesSchema.extend({
    closedAt: z.string().nullable(),
    closedBy: z.string().nullable(),
    /** optionId → count; null while results are hidden until voting closes. */
    counts: z.record(z.string(), z.number()).nullable(),
    /** optionId → who chose it; empty when anonymous. */
    voters: z.record(z.string(), z.array(z.string())),
    totalVoters: z.number().int(),
  })
    .nullable()
    .default(null),
  form: LoopFormRulesSchema.extend({
    closedAt: z.string().nullable(),
    closedBy: z.string().nullable(),
    /** Everyone's answers, when the creator shares them (otherwise only counts). */
    responses: z
      .array(
        z.object({ userId: z.string(), answers: z.record(z.string(), z.string()), at: z.string() }),
      )
      .nullable(),
    respondents: z.array(z.string()),
  })
    .nullable()
    .default(null),
  contributors: z.array(z.string()).default([]),
  deleted: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        deletedBy: z.string(),
        deletedAt: z.string(),
      }),
    )
    .default([]),
});
export type LoopView = z.infer<typeof LoopViewSchema>;

export function loopOf(m: { metadata?: Record<string, unknown> | null }): LoopView | null {
  const raw = m.metadata?.loop;
  if (!raw || typeof raw !== 'object') return null;
  const r = LoopViewSchema.safeParse(raw);
  return r.success ? r.data : null;
}

// ---------------------------------------------------------------- creation

/** `loop` on a send request: the component as composed (the server stamps ids, versions, people). */
export const LoopDraftSchema = z.object({
  type: LoopTypeSchema,
  title: z.string().max(LOOP_MAX_TITLE).default(''),
  columns: z.array(LoopColumnSchema).max(LOOP_MAX_COLUMNS).default([]),
  items: z
    .array(
      z.object({
        id: LoopIdSchema,
        cells: z.record(z.string(), LoopCellSchema).default({}),
        indent: z.number().int().min(0).max(LOOP_MAX_INDENT).default(0),
      }),
    )
    .max(LOOP_MAX_ITEMS)
    .default([]),
  bullet: LoopBulletSchema.default('disc'),
  permissions: z
    .object({
      mode: LoopPermissionModeSchema.default('everyone'),
      editors: z.array(z.string()).max(LOOP_MAX_EDITORS).default([]),
    })
    .default({ mode: 'everyone', editors: [] }),
  voting: LoopVotingRulesSchema.optional(),
  form: LoopFormRulesSchema.optional(),
});
export type LoopDraft = z.infer<typeof LoopDraftSchema>;
export type LoopDraftInput = z.input<typeof LoopDraftSchema>;

export class LoopOpError extends Error {
  constructor(
    readonly code: 'conflict' | 'forbidden' | 'invalid' | 'gone' | 'closed',
    message: string,
    readonly details?: LoopConflict,
  ) {
    super(message);
    this.name = 'LoopOpError';
  }
}

/** What a conflicting edit collided with (409 details). */
export interface LoopConflict {
  item: string | null;
  key: string;
  /** Their value now. */
  value: LoopCell;
  by: string;
  at: string;
}

let idCounter = 0;
/** A short random id for a new item or column. */
export function loopId(): string {
  const r = Math.random().toString(36).slice(2, 10);
  idCounter = (idCounter + 1) % 1296;
  return `${Date.now().toString(36)}${idCounter.toString(36)}${r}`.slice(0, 24);
}

/** A draft for the composer, from a type's starter. */
export function newLoopDraft(type: LoopType): LoopDraft {
  const s = LOOP_COMPONENTS[type].starter;
  const d = LoopDraftSchema.parse({
    type,
    title: s.title,
    columns: s.columns?.map((c) => ({ ...c, id: loopId() })) ?? [],
    items: [],
    ...(type === 'voting' ? { voting: {} } : {}),
    ...(type === 'form' ? { form: {} } : {}),
  });
  return withStarterItems(d, type);
}

function withStarterItems(d: LoopDraft, type: LoopType): LoopDraft {
  const s = LOOP_COMPONENTS[type].starter;
  const cols = d.columns;
  return {
    ...d,
    items: s.items.map((cells) => ({
      id: loopId(),
      indent: 0,
      cells: type === 'table' ? Object.fromEntries(cols.map((c) => [c.id, ''])) : { ...cells },
    })),
  };
}

/** Builds the stored record from a draft (server), or a local preview (composer). */
export function loopRecordFromDraft(
  draft: LoopDraft,
  input: { componentId: string; userId: string; now: Date; members?: string[] },
): LoopRecord {
  const now = input.now.toISOString();
  const info = LOOP_COMPONENTS[draft.type];
  if (draft.type === 'table' && draft.columns.length === 0)
    throw new LoopOpError('invalid', 'A table needs at least one column');
  const ids = new Set<string>();
  for (const it of draft.items) {
    if (ids.has(it.id)) throw new LoopOpError('invalid', 'Duplicate item id');
    ids.add(it.id);
  }
  const colIds = new Set(draft.columns.map((c) => c.id));
  if (colIds.size !== draft.columns.length) throw new LoopOpError('invalid', 'Duplicate column id');
  const fields = loopFields({ type: draft.type, columns: draft.columns });
  const items: LoopItem[] = draft.items.map((it) => {
    const cells: Record<string, LoopCell> = {};
    for (const [k, v] of Object.entries(it.cells)) {
      const f = fields.find((x) => x.key === k);
      if (!f) continue;
      cells[k] = checkCell(f, v, input.members);
    }
    return {
      id: it.id,
      cells,
      v: {},
      w: {},
      indent: info.nesting ? it.indent : 0,
      createdBy: input.userId,
      createdAt: now,
      by: input.userId,
      at: now,
    };
  });
  if (draft.type === 'tasks') for (const it of items) syncTaskDone(it, null);
  const editors =
    draft.permissions.mode === 'selected'
      ? [...new Set(draft.permissions.editors)].filter(
          (u) => !input.members || input.members.includes(u),
        )
      : [];
  const record: LoopRecord = {
    componentId: input.componentId,
    type: draft.type,
    title: draft.title.trim().slice(0, LOOP_MAX_TITLE),
    titleV: 0,
    titleBy: input.userId,
    version: 1,
    createdBy: input.userId,
    createdAt: now,
    updatedBy: input.userId,
    updatedAt: now,
    permissions: { mode: draft.permissions.mode, editors },
    columns: draft.type === 'table' ? draft.columns : [],
    items,
    bullet: draft.bullet,
    voting:
      draft.type === 'voting'
        ? { ...LoopVotingRulesSchema.parse(draft.voting ?? {}), closedAt: null, closedBy: null }
        : null,
    votes: [],
    form:
      draft.type === 'form'
        ? { ...LoopFormRulesSchema.parse(draft.form ?? {}), closedAt: null, closedBy: null }
        : null,
    responses: [],
    contributors: [input.userId],
    deleted: [],
    recentOps: [],
    reminded: [],
  };
  if (
    draft.type === 'voting' &&
    record.voting?.deadline &&
    Date.parse(record.voting.deadline) <= input.now.getTime()
  )
    throw new LoopOpError('invalid', 'The voting deadline has to be in the future');
  assertSize(record);
  return record;
}

// ---------------------------------------------------------------- operations

const SetOp = z.object({
  op: z.literal('set'),
  item: LoopIdSchema,
  key: z.string().min(1).max(40),
  value: LoopCellSchema,
  /** Field version the editor started from (text fields: refused if someone else wrote since). */
  base: z.number().int().nonnegative().optional(),
});
const InsertOp = z.object({
  op: z.literal('insert'),
  item: LoopIdSchema,
  /** Put it after this item; null = first. Missing anchor = last. */
  after: LoopIdSchema.nullable(),
  cells: z.record(z.string(), LoopCellSchema).default({}),
  indent: z.number().int().min(0).max(LOOP_MAX_INDENT).default(0),
});
const DeleteOp = z.object({ op: z.literal('delete'), item: LoopIdSchema });
const RestoreOp = z.object({ op: z.literal('restore'), item: LoopIdSchema });
const MoveOp = z.object({
  op: z.literal('move'),
  item: LoopIdSchema,
  after: LoopIdSchema.nullable(),
});
const IndentOp = z.object({
  op: z.literal('indent'),
  item: LoopIdSchema,
  indent: z.number().int().min(0).max(LOOP_MAX_INDENT),
});
const TitleOp = z.object({
  op: z.literal('title'),
  value: z.string().max(LOOP_MAX_TITLE),
  base: z.number().int().nonnegative().optional(),
});
const BulletOp = z.object({ op: z.literal('bullet'), value: LoopBulletSchema });
const ColAddOp = z.object({
  op: z.literal('col_add'),
  col: LoopIdSchema,
  name: z.string().max(80),
  after: LoopIdSchema.nullable(),
  kind: z.enum(['text', 'number', 'date', 'bool']).default('text'),
});
const ColSetOp = z.object({
  op: z.literal('col_set'),
  col: LoopIdSchema,
  name: z.string().max(80).optional(),
  kind: z.enum(['text', 'number', 'date', 'bool']).optional(),
  width: z.number().int().min(60).max(600).nullable().optional(),
});
const ColDeleteOp = z.object({ op: z.literal('col_delete'), col: LoopIdSchema });
const ColMoveOp = z.object({
  op: z.literal('col_move'),
  col: LoopIdSchema,
  after: LoopIdSchema.nullable(),
});
const SortOp = z.object({
  op: z.literal('sort'),
  key: z.string().min(1).max(40),
  dir: z.enum(['asc', 'desc']),
});
const PermOp = z.object({
  op: z.literal('perm'),
  mode: LoopPermissionModeSchema,
  editors: z.array(z.string()).max(LOOP_MAX_EDITORS).default([]),
});
const VoteOp = z.object({
  op: z.literal('vote'),
  options: z.array(LoopIdSchema).max(LOOP_MAX_ITEMS),
});
const VoteRulesOp = z.object({
  op: z.literal('vote_rules'),
  rules: LoopVotingRulesSchema.partial(),
});
const FormRulesOp = z.object({ op: z.literal('form_rules'), rules: LoopFormRulesSchema.partial() });
const CloseOp = z.object({ op: z.literal('close') });
const ReopenOp = z.object({ op: z.literal('reopen') });
const RespondOp = z.object({
  op: z.literal('respond'),
  answers: z.record(LoopIdSchema, z.string().max(LOOP_MAX_TEXT)),
});

export const LoopOpSchema = z.discriminatedUnion('op', [
  SetOp,
  InsertOp,
  DeleteOp,
  RestoreOp,
  MoveOp,
  IndentOp,
  TitleOp,
  BulletOp,
  ColAddOp,
  ColSetOp,
  ColDeleteOp,
  ColMoveOp,
  SortOp,
  PermOp,
  VoteOp,
  VoteRulesOp,
  FormRulesOp,
  CloseOp,
  ReopenOp,
  RespondOp,
]);
export type LoopOp = z.input<typeof LoopOpSchema>;
type ParsedOp = z.infer<typeof LoopOpSchema>;

/** POST /v1/messages/:id/loop: one batch, applied all or nothing. */
export const LoopOpsRequestSchema = z.object({
  /** Idempotency key: a retried batch is applied once. */
  opId: z.string().min(8).max(64),
  ops: z.array(LoopOpSchema).min(1).max(LOOP_MAX_OPS),
});
export type LoopOpsRequest = z.input<typeof LoopOpsRequestSchema>;

/** One change, for the history (`loop_revisions`). */
export interface LoopChange {
  op: ParsedOp['op'];
  item?: string;
  key?: string;
  /** Human words: "changed Status", "added a row". */
  label: string;
  /** The item's name at the time (primary field). */
  subject?: string;
  before?: LoopCell;
  after?: LoopCell;
}

/** Things worth telling people about (never per keystroke; the server coalesces them). */
export type LoopEvent =
  | { kind: 'edited' }
  | { kind: 'assigned'; item: string; userId: string; subject: string }
  | { kind: 'checked'; item: string; subject: string }
  | { kind: 'task_status'; item: string; subject: string; status: string }
  | { kind: 'voted' }
  | { kind: 'option_added'; subject: string }
  | { kind: 'closed' }
  | { kind: 'reopened' }
  | { kind: 'responded' };

export interface LoopApplyResult {
  record: LoopRecord;
  changes: LoopChange[];
  events: LoopEvent[];
  /** The batch was seen before (idempotent retry): nothing changed. */
  duplicate: boolean;
}

/** Can this person change the content (rows, items, title, columns)? */
export function canEditLoop(
  view: Pick<LoopView, 'createdBy' | 'permissions'>,
  userId: string,
): boolean {
  switch (view.permissions.mode) {
    case 'everyone':
      return true;
    case 'selected':
      return userId === view.createdBy || view.permissions.editors.includes(userId);
    case 'creator':
      return userId === view.createdBy;
    case 'view':
      return false;
  }
}

/**
 * Can this person do this one thing? Editors can do everything; everyone else can still take
 * part where it makes sense: vote, answer a form, tick a checklist (not when locked), and
 * update the status of a task assigned to them.
 */
export function canDoLoopOp(view: LoopView | LoopRecord, userId: string, op: LoopOp): boolean {
  const creator = userId === view.createdBy;
  if (
    op.op === 'perm' ||
    op.op === 'vote_rules' ||
    op.op === 'form_rules' ||
    op.op === 'close' ||
    op.op === 'reopen'
  )
    return creator;
  const locked = view.permissions.mode === 'view';
  if (op.op === 'vote' || op.op === 'respond') return !locked;
  if (canEditLoop(view, userId)) return true;
  if (locked) return false;
  if (op.op === 'set') {
    const item = view.items.find((i) => i.id === op.item);
    if (!item) return false;
    if (view.type === 'checklist' && op.key === 'done') return true;
    const own = item.cells.assignee === userId || item.cells.owner === userId;
    if ((view.type === 'tasks' || view.type === 'actions') && own)
      return ['done', 'status', 'notes'].includes(op.key);
  }
  if (op.op === 'insert' && view.type === 'voting') {
    const add = 'voting' in view && view.voting ? view.voting.addOptions : 'editors';
    return add === 'everyone';
  }
  return false;
}

function fail(code: LoopOpError['code'], msg: string, details?: LoopConflict): never {
  throw new LoopOpError(code, msg, details);
}

function checkCell(f: LoopField, value: LoopCell, members?: string[]): LoopCell {
  if (value === null) return null;
  switch (f.kind) {
    case 'text':
      if (typeof value !== 'string') fail('invalid', `${f.label} must be text`);
      if (value.length > LOOP_MAX_TEXT) fail('invalid', `${f.label} is too long`);
      return value;
    case 'longtext':
      if (typeof value !== 'string') fail('invalid', `${f.label} must be text`);
      return value;
    case 'bool':
      if (typeof value !== 'boolean') fail('invalid', `${f.label} must be yes or no`);
      return value;
    case 'number':
      if (typeof value === 'string') {
        // Tables accept what people type; anything that isn't a number stays text.
        if (value.length > LOOP_MAX_TEXT) fail('invalid', `${f.label} is too long`);
        return value;
      }
      if (typeof value !== 'number') fail('invalid', `${f.label} must be a number`);
      return value;
    case 'date':
      if (typeof value !== 'string' || (value !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(value)))
        fail('invalid', `${f.label} must be a date`);
      return value || null;
    case 'user':
      if (typeof value !== 'string') fail('invalid', `${f.label} must be a person`);
      if (members && !members.includes(value))
        fail('invalid', 'Only people in this chat can be picked');
      return value;
    case 'enum':
      if (typeof value !== 'string' || !f.options?.some((o) => o.value === value))
        fail('invalid', `Pick a ${f.label.toLowerCase()} from the list`);
      return value;
  }
}

/** Task list: ticking a task completes it, and a completed status ticks it. */
function syncTaskDone(it: LoopItem, changed: 'done' | 'status' | null) {
  if (changed === 'done' || (changed === null && it.cells.done === true)) {
    if (it.cells.done === true) it.cells.status = 'completed';
    else if (it.cells.status === 'completed') it.cells.status = 'in_progress';
  } else if (changed === 'status' || changed === null) {
    it.cells.done = it.cells.status === 'completed';
  }
}

function labelOf(view: Pick<LoopRecord, 'type' | 'columns'>, item: LoopItem): string {
  const k = loopPrimaryKey(view);
  const v = k ? item.cells[k] : null;
  const s = typeof v === 'string' ? v : v == null ? '' : String(v);
  return s.trim().slice(0, 80) || (view.type === 'table' ? 'a row' : 'an item');
}

function assertSize(r: LoopRecord) {
  const bytes = JSON.stringify(r.items).length + JSON.stringify(r.columns).length;
  if (bytes > LOOP_MAX_CONTENT_BYTES)
    fail('invalid', 'This component is full. Start a new one for the rest');
}

function placeAfter<T extends { id: string }>(list: T[], el: T, after: string | null | undefined) {
  if (after === null) return list.unshift(el);
  const i = after === undefined ? -1 : list.findIndex((x) => x.id === after);
  if (i < 0) list.push(el);
  else list.splice(i + 1, 0, el);
}

function clone(r: LoopRecord): LoopRecord {
  return typeof structuredClone === 'function'
    ? structuredClone(r)
    : (JSON.parse(JSON.stringify(r)) as LoopRecord);
}

function isOpen(r: LoopRecord, now: Date, which: 'voting' | 'form'): boolean {
  const s = r[which];
  if (!s) return false;
  if (s.closedAt) return false;
  return !s.deadline || Date.parse(s.deadline) > now.getTime();
}

/**
 * Applies one batch (all or nothing) and returns the new record. Pure: the server runs it under
 * the conversation lock; apps run it to show queued changes before the server confirms them.
 */
export function applyLoopOps(
  current: LoopRecord,
  ops: LoopOp[],
  userId: string,
  now: Date,
  opts: { opId?: string; members?: string[] } = {},
): LoopApplyResult {
  if (opts.opId && current.recentOps.includes(opts.opId))
    return { record: current, changes: [], events: [], duplicate: true };
  const r = clone(current);
  const version = r.version + 1;
  const at = now.toISOString();
  const changes: LoopChange[] = [];
  const events: LoopEvent[] = [];
  const info = LOOP_COMPONENTS[r.type];
  const fields = () => loopFields(r);
  const find = (id: string) => {
    const it = r.items.find((i) => i.id === id);
    if (!it) fail('gone', 'Someone removed that item');
    return it;
  };
  let contentChanged = false;
  for (const raw of ops) {
    const op = LoopOpSchema.parse(raw);
    if (!canDoLoopOp(r, userId, op))
      fail(
        'forbidden',
        r.permissions.mode === 'view'
          ? 'This component is view only'
          : op.op === 'perm' || op.op === 'close' || op.op === 'reopen' || op.op.endsWith('_rules')
            ? 'Only the person who made it can do that'
            : 'You can view this component but not change it',
      );
    switch (op.op) {
      case 'set': {
        const it = find(op.item);
        const f = fields().find((x) => x.key === op.key);
        if (!f) fail('invalid', 'That field doesn’t exist any more');
        const before = it.cells[op.key] ?? null;
        const value = checkCell(f, op.value, opts.members);
        if (before === value) break;
        const wrote = it.v[op.key] ?? 0;
        const textual = f.kind === 'text' || f.kind === 'longtext' || f.kind === 'number';
        const writer = (it.w ??= {})[op.key];
        if (textual && op.base !== undefined && wrote > op.base && writer !== userId)
          fail('conflict', 'Someone else changed this while you were editing', {
            item: it.id,
            key: op.key,
            value: before,
            by: writer ?? it.by,
            at: it.at,
          });
        it.cells[op.key] = value;
        it.v[op.key] = version;
        it.w[op.key] = userId;
        if (r.type === 'tasks' && (op.key === 'done' || op.key === 'status'))
          syncTaskDone(it, op.key);
        it.by = userId;
        it.at = at;
        contentChanged = true;
        const subject = labelOf(r, it);
        changes.push({
          op: 'set',
          item: it.id,
          key: op.key,
          label: `changed ${f.label}`,
          subject,
          before,
          after: value,
        });
        if (f.kind === 'user' && typeof value === 'string' && value !== userId)
          events.push({ kind: 'assigned', item: it.id, userId: value, subject });
        else if (op.key === 'done' && value === true)
          events.push({ kind: 'checked', item: it.id, subject });
        else if (op.key === 'status' && r.type === 'tasks')
          events.push({ kind: 'task_status', item: it.id, subject, status: String(value) });
        else events.push({ kind: 'edited' });
        break;
      }
      case 'insert': {
        if (r.items.some((i) => i.id === op.item)) break; // replayed insert
        if (r.items.length >= LOOP_MAX_ITEMS)
          fail('invalid', `A component holds up to ${LOOP_MAX_ITEMS} items`);
        if (r.type === 'voting' && r.voting && !isOpen(r, now, 'voting'))
          fail('closed', 'Voting is closed');
        const cells: Record<string, LoopCell> = {};
        for (const f of fields()) {
          const v = op.cells[f.key];
          if (v !== undefined) cells[f.key] = checkCell(f, v, opts.members);
        }
        if (r.type === 'table') for (const c of r.columns) if (!(c.id in cells)) cells[c.id] = '';
        const it: LoopItem = {
          id: op.item,
          cells,
          v: Object.fromEntries(Object.keys(cells).map((k) => [k, version])),
          w: Object.fromEntries(Object.keys(cells).map((k) => [k, userId])),
          indent: info.nesting ? op.indent : 0,
          createdBy: userId,
          createdAt: at,
          by: userId,
          at,
        };
        if (r.type === 'tasks') syncTaskDone(it, null);
        placeAfter(r.items, it, op.after);
        contentChanged = true;
        const subject = labelOf(r, it);
        changes.push({
          op: 'insert',
          item: it.id,
          label: `added ${info.addLabel.replace(/^Add /, '').toLowerCase()}`,
          subject,
        });
        if (r.type === 'voting') events.push({ kind: 'option_added', subject });
        else events.push({ kind: 'edited' });
        for (const f of fields())
          if (f.kind === 'user' && typeof cells[f.key] === 'string' && cells[f.key] !== userId)
            events.push({ kind: 'assigned', item: it.id, userId: cells[f.key] as string, subject });
        break;
      }
      case 'delete': {
        const i = r.items.findIndex((x) => x.id === op.item);
        if (i < 0) break; // already gone
        const [it] = r.items.splice(i, 1);
        r.deleted.unshift({
          item: it!,
          after: i > 0 ? r.items[i - 1]!.id : null,
          deletedBy: userId,
          deletedAt: at,
        });
        r.deleted = r.deleted.slice(0, LOOP_MAX_DELETED);
        if (r.voting)
          r.votes = r.votes
            .map((v) => ({ ...v, optionIds: v.optionIds.filter((o) => o !== op.item) }))
            .filter((v) => v.optionIds.length);
        contentChanged = true;
        changes.push({ op: 'delete', item: op.item, label: 'removed', subject: labelOf(r, it!) });
        events.push({ kind: 'edited' });
        break;
      }
      case 'restore': {
        if (r.items.some((x) => x.id === op.item)) break;
        const d = r.deleted.find((x) => x.item.id === op.item);
        if (!d) fail('gone', 'That item can’t be restored any more');
        if (r.items.length >= LOOP_MAX_ITEMS)
          fail('invalid', `A component holds up to ${LOOP_MAX_ITEMS} items`);
        r.deleted = r.deleted.filter((x) => x !== d);
        const it = { ...d.item, by: userId, at };
        if (r.type === 'table') {
          const cells: Record<string, LoopCell> = {};
          for (const c of r.columns) cells[c.id] = it.cells[c.id] ?? '';
          it.cells = cells;
        }
        placeAfter(r.items, it, d.after ?? null);
        contentChanged = true;
        changes.push({ op: 'restore', item: it.id, label: 'restored', subject: labelOf(r, it) });
        events.push({ kind: 'edited' });
        break;
      }
      case 'move': {
        const i = r.items.findIndex((x) => x.id === op.item);
        if (i < 0) fail('gone', 'Someone removed that item');
        if (op.after === op.item) break;
        const [it] = r.items.splice(i, 1);
        placeAfter(r.items, it!, op.after);
        contentChanged = true;
        changes.push({ op: 'move', item: op.item, label: 'moved', subject: labelOf(r, it!) });
        break;
      }
      case 'indent': {
        const it = find(op.item);
        if (!info.nesting) break;
        const i = r.items.indexOf(it);
        const max = i === 0 ? 0 : Math.min(LOOP_MAX_INDENT, r.items[i - 1]!.indent + 1);
        const next = Math.min(op.indent, max);
        if (next === it.indent) break;
        it.indent = next;
        it.by = userId;
        it.at = at;
        contentChanged = true;
        changes.push({
          op: 'indent',
          item: it.id,
          label: 'changed indent',
          subject: labelOf(r, it),
        });
        break;
      }
      case 'title': {
        const value = op.value.trim();
        if (value === r.title) break;
        if (op.base !== undefined && r.titleV > op.base && r.titleBy !== userId)
          fail('conflict', 'Someone else renamed it while you were editing', {
            item: null,
            key: 'title',
            value: r.title,
            by: r.titleBy || r.updatedBy,
            at: r.updatedAt,
          });
        changes.push({
          op: 'title',
          key: 'title',
          label: 'renamed it',
          before: r.title,
          after: value,
        });
        r.title = value;
        r.titleV = version;
        r.titleBy = userId;
        contentChanged = true;
        events.push({ kind: 'edited' });
        break;
      }
      case 'bullet': {
        if (r.bullet === op.value) break;
        r.bullet = op.value;
        changes.push({ op: 'bullet', label: 'changed bullet style' });
        break;
      }
      case 'col_add': {
        if (r.type !== 'table') fail('invalid', 'Only tables have columns');
        if (r.columns.some((c) => c.id === op.col)) break;
        if (r.columns.length >= LOOP_MAX_COLUMNS)
          fail('invalid', `A table holds up to ${LOOP_MAX_COLUMNS} columns`);
        placeAfter(r.columns, { id: op.col, name: op.name, kind: op.kind, width: null }, op.after);
        for (const it of r.items) it.cells[op.col] = '';
        contentChanged = true;
        changes.push({ op: 'col_add', key: op.col, label: `added column ${op.name || ''}`.trim() });
        events.push({ kind: 'edited' });
        break;
      }
      case 'col_set': {
        const c = r.columns.find((x) => x.id === op.col);
        if (!c) fail('gone', 'Someone removed that column');
        if (op.name !== undefined && op.name !== c.name) {
          changes.push({
            op: 'col_set',
            key: c.id,
            label: 'renamed a column',
            before: c.name,
            after: op.name,
          });
          c.name = op.name;
          contentChanged = true;
        }
        if (op.kind !== undefined && op.kind !== c.kind) {
          c.kind = op.kind;
          if (op.kind === 'bool')
            for (const it of r.items)
              it.cells[c.id] = it.cells[c.id] === true || it.cells[c.id] === 'true';
          changes.push({
            op: 'col_set',
            key: c.id,
            label: `made ${c.name || 'a column'} a ${op.kind} column`,
          });
          contentChanged = true;
        }
        if (op.width !== undefined) c.width = op.width;
        break;
      }
      case 'col_delete': {
        const i = r.columns.findIndex((x) => x.id === op.col);
        if (i < 0) break;
        if (r.columns.length === 1) fail('invalid', 'A table needs at least one column');
        const [c] = r.columns.splice(i, 1);
        for (const it of r.items) {
          delete it.cells[op.col];
          delete it.v[op.col];
        }
        contentChanged = true;
        changes.push({
          op: 'col_delete',
          key: op.col,
          label: `removed column ${c!.name || ''}`.trim(),
        });
        events.push({ kind: 'edited' });
        break;
      }
      case 'col_move': {
        const i = r.columns.findIndex((x) => x.id === op.col);
        if (i < 0) fail('gone', 'Someone removed that column');
        const [c] = r.columns.splice(i, 1);
        placeAfter(r.columns, c!, op.after);
        contentChanged = true;
        changes.push({ op: 'col_move', key: op.col, label: 'moved a column' });
        break;
      }
      case 'sort': {
        const f = fields().find((x) => x.key === op.key);
        if (!f) fail('invalid', 'That field doesn’t exist any more');
        const order = f.options?.map((o) => o.value);
        const val = (it: LoopItem) => {
          const v = it.cells[op.key];
          if (order && typeof v === 'string') return order.indexOf(v);
          if (typeof v === 'number') return v;
          if (typeof v === 'boolean') return v ? 1 : 0;
          if (
            typeof v === 'string' &&
            v.trim() !== '' &&
            !Number.isNaN(Number(v)) &&
            f.kind !== 'date'
          )
            return Number(v);
          return v == null ? '' : String(v).toLowerCase();
        };
        const sorted = [...r.items].sort((a, b) => {
          const x = val(a);
          const y = val(b);
          // Empty cells stay at the bottom either way.
          if (x === '' && y !== '') return 1;
          if (y === '' && x !== '') return -1;
          const c =
            typeof x === 'number' && typeof y === 'number'
              ? x - y
              : String(x).localeCompare(String(y), undefined, { numeric: true });
          return op.dir === 'asc' ? c : -c;
        });
        r.items = sorted.map((it) => ({ ...it, indent: 0 }));
        contentChanged = true;
        changes.push({
          op: 'sort',
          key: op.key,
          label: `sorted by ${f.label} (${op.dir === 'asc' ? 'A→Z' : 'Z→A'})`,
        });
        events.push({ kind: 'edited' });
        break;
      }
      case 'perm': {
        const editors =
          op.mode === 'selected'
            ? [...new Set(op.editors)].filter(
                (u) => u !== r.createdBy && (!opts.members || opts.members.includes(u)),
              )
            : [];
        r.permissions = { mode: op.mode, editors };
        changes.push({
          op: 'perm',
          label: `set editing to “${LOOP_PERMISSION_LABELS[op.mode].label}”`,
        });
        break;
      }
      case 'vote': {
        if (!r.voting) fail('invalid', 'This isn’t a voting table');
        if (!isOpen(r, now, 'voting')) fail('closed', 'Voting is closed');
        const options = [...new Set(op.options)];
        for (const o of options)
          if (!r.items.some((i) => i.id === o)) fail('gone', 'That option was removed');
        if (!r.voting.multiple && options.length > 1) fail('invalid', 'Pick one option');
        const prev = r.votes.find((v) => v.userId === userId);
        if (prev && !r.voting.allowChange) fail('invalid', 'Votes can’t be changed in this vote');
        r.votes = r.votes.filter((v) => v.userId !== userId);
        if (options.length) r.votes.push({ userId, optionIds: options, at });
        changes.push({
          op: 'vote',
          label: options.length ? (prev ? 'changed their vote' : 'voted') : 'took back their vote',
        });
        events.push({ kind: 'voted' });
        break;
      }
      case 'vote_rules': {
        if (!r.voting) fail('invalid', 'This isn’t a voting table');
        const next = { ...r.voting, ...LoopVotingRulesSchema.partial().parse(op.rules) };
        if (op.rules.deadline && Date.parse(op.rules.deadline) <= now.getTime())
          fail('invalid', 'The deadline has to be in the future');
        if (r.votes.length && next.anonymous !== r.voting.anonymous)
          fail('invalid', 'Anonymous voting can’t be changed after people voted');
        if (!next.multiple && r.voting.multiple && r.votes.some((v) => v.optionIds.length > 1))
          fail('invalid', 'Some people already picked more than one option');
        if (op.rules.deadline !== undefined)
          r.reminded = r.reminded.filter((x) => !x.startsWith('vote:'));
        r.voting = next;
        changes.push({ op: 'vote_rules', label: 'changed the voting rules' });
        break;
      }
      case 'form_rules': {
        if (!r.form) fail('invalid', 'This isn’t a form');
        const next = { ...r.form, ...LoopFormRulesSchema.partial().parse(op.rules) };
        if (op.rules.deadline && Date.parse(op.rules.deadline) <= now.getTime())
          fail('invalid', 'The deadline has to be in the future');
        r.form = next;
        changes.push({ op: 'form_rules', label: 'changed the form settings' });
        break;
      }
      case 'close': {
        const s = r.voting ?? r.form;
        if (!s) fail('invalid', 'Only voting tables and forms can be closed');
        if (s.closedAt) break;
        s.closedAt = at;
        s.closedBy = userId;
        changes.push({ op: 'close', label: r.voting ? 'closed voting' : 'closed the form' });
        events.push({ kind: 'closed' });
        break;
      }
      case 'reopen': {
        const s = r.voting ?? r.form;
        if (!s) fail('invalid', 'Only voting tables and forms can be reopened');
        if (!s.closedAt && (!s.deadline || Date.parse(s.deadline) > now.getTime())) break;
        s.closedAt = null;
        s.closedBy = null;
        if (s.deadline && Date.parse(s.deadline) <= now.getTime()) s.deadline = null;
        r.reminded = r.reminded.filter((x) => !x.startsWith('vote:'));
        changes.push({ op: 'reopen', label: r.voting ? 'reopened voting' : 'reopened the form' });
        events.push({ kind: 'reopened' });
        break;
      }
      case 'respond': {
        if (!r.form) fail('invalid', 'This isn’t a form');
        if (!isOpen(r, now, 'form')) fail('closed', 'This form is closed');
        const prev = r.responses.find((x) => x.userId === userId);
        if (prev && !r.form.allowChange) fail('invalid', 'Answers can’t be changed in this form');
        const answers: Record<string, string> = {};
        for (const q of r.items) {
          const a = (op.answers[q.id] ?? '').trim();
          if (!a && q.cells.required === true) fail('invalid', `Answer “${labelOf(r, q)}”`);
          if (a) answers[q.id] = checkAnswer(q, a);
        }
        r.responses = r.responses.filter((x) => x.userId !== userId);
        r.responses.push({ userId, answers, at });
        changes.push({
          op: 'respond',
          label: prev ? 'changed their answers' : 'answered the form',
        });
        events.push({ kind: 'responded' });
        break;
      }
    }
  }
  if (!changes.length) return { record: current, changes, events, duplicate: false };
  if (contentChanged) assertSize(r);
  r.version = version;
  // Votes and answers aren't edits: they don't make you a contributor (and anonymous votes
  // must not show who voted).
  const participation = changes.every((c) => c.op === 'vote' || c.op === 'respond');
  if (!participation) {
    r.updatedBy = userId;
    r.updatedAt = at;
    if (!r.contributors.includes(userId)) r.contributors.push(userId);
  }
  if (opts.opId) r.recentOps = [...r.recentOps, opts.opId].slice(-LOOP_RECENT_OPS);
  return { record: r, changes, events, duplicate: false };
}

function checkAnswer(q: LoopItem, a: string): string {
  const kind = q.cells.kind;
  if (kind === 'number' && Number.isNaN(Number(a)))
    fail('invalid', `“${String(q.cells.question)}” needs a number`);
  if (kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(a))
    fail('invalid', `“${String(q.cells.question)}” needs a date`);
  if (kind === 'yes_no' && a !== 'yes' && a !== 'no') fail('invalid', 'Answer yes or no');
  if (kind === 'choice') {
    const choices = loopChoices(q);
    if (choices.length && !choices.includes(a)) fail('invalid', 'Pick one of the choices');
  }
  return a;
}

/** The choices of a form question ("Red, Green, Blue"). */
export function loopChoices(q: Pick<LoopItem, 'cells'>): string[] {
  return String(q.cells.choices ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);
}

// ---------------------------------------------------------------- views

/** Voting deadline or form deadline passed, or closed by hand. */
export function loopClosedAt(
  r: Pick<LoopRecord, 'voting' | 'form'>,
  now = new Date(),
): string | null {
  const s = r.voting ?? r.form;
  if (!s) return null;
  if (s.closedAt) return s.closedAt;
  return s.deadline && Date.parse(s.deadline) <= now.getTime() ? s.deadline : null;
}

/** The public view everyone gets (anonymous votes and private answers stay on the server). */
export function publicLoop(r: LoopRecord, now = new Date()): LoopView {
  const closedAt = loopClosedAt(r, now);
  let voting: LoopView['voting'] = null;
  if (r.voting) {
    const counts: Record<string, number> = {};
    const voters: Record<string, string[]> = {};
    for (const it of r.items) {
      counts[it.id] = 0;
      voters[it.id] = [];
    }
    for (const v of r.votes)
      for (const o of v.optionIds) {
        counts[o] = (counts[o] ?? 0) + 1;
        if (!r.voting.anonymous) (voters[o] ??= []).push(v.userId);
      }
    const hidden = r.voting.showResults === 'after_close' && !closedAt;
    voting = {
      ...r.voting,
      closedAt,
      counts: hidden ? null : counts,
      voters: hidden ? {} : voters,
      totalVoters: r.votes.length,
    };
  }
  let form: LoopView['form'] = null;
  if (r.form)
    form = {
      ...r.form,
      closedAt,
      responses: r.form.results === 'everyone' ? r.responses : null,
      respondents: r.responses.map((x) => x.userId),
    };
  return {
    componentId: r.componentId,
    type: r.type,
    title: r.title,
    titleV: r.titleV,
    titleBy: r.titleBy,
    version: r.version,
    createdBy: r.createdBy,
    createdAt: r.createdAt,
    updatedBy: r.updatedBy,
    updatedAt: r.updatedAt,
    permissions: r.permissions,
    columns: r.columns,
    items: r.items,
    bullet: r.bullet,
    voting,
    form,
    contributors: r.contributors,
    deleted: r.deleted.map((d) => ({
      id: d.item.id,
      label: labelOf(r, d.item),
      deletedBy: d.deletedBy,
      deletedAt: d.deletedAt,
    })),
  };
}

/**
 * A record good enough for applying queued changes on a device (votes and answers it can't see
 * are left out; the server has the real ones).
 */
export function loopRecordFromView(v: LoopView): LoopRecord {
  return {
    componentId: v.componentId,
    type: v.type,
    title: v.title,
    titleV: v.titleV,
    titleBy: v.titleBy,
    version: v.version,
    createdBy: v.createdBy,
    createdAt: v.createdAt,
    updatedBy: v.updatedBy,
    updatedAt: v.updatedAt,
    permissions: v.permissions,
    columns: v.columns,
    items: v.items,
    bullet: v.bullet,
    voting: v.voting
      ? {
          multiple: v.voting.multiple,
          anonymous: v.voting.anonymous,
          allowChange: v.voting.allowChange,
          showResults: v.voting.showResults,
          addOptions: v.voting.addOptions,
          deadline: v.voting.deadline,
          closedAt: v.voting.closedAt,
          closedBy: v.voting.closedBy,
        }
      : null,
    votes:
      v.voting && !v.voting.anonymous
        ? Object.values(
            Object.entries(v.voting.voters).reduce<Record<string, LoopVote>>(
              (acc, [opt, users]) => {
                for (const u of users)
                  (acc[u] ??= { userId: u, optionIds: [], at: v.updatedAt }).optionIds.push(opt);
                return acc;
              },
              {},
            ),
          )
        : [],
    form: v.form
      ? {
          results: v.form.results,
          allowChange: v.form.allowChange,
          deadline: v.form.deadline,
          closedAt: v.form.closedAt,
          closedBy: v.form.closedBy,
        }
      : null,
    responses: v.form?.responses ?? [],
    contributors: v.contributors,
    deleted: [],
    recentOps: [],
    reminded: [],
  };
}

/**
 * Shows changes queued on this device on top of the server's view (each batch is skipped if it
 * no longer applies; the server's answer decides).
 */
export function overlayLoop(
  view: LoopView,
  pending: { ops: LoopOp[] }[],
  userId: string,
  now = new Date(),
): LoopView {
  if (!pending.length) return view;
  let rec = loopRecordFromView(view);
  const myVote = view.voting && pending.some((p) => p.ops.some((o) => o.op === 'vote'));
  for (const p of pending) {
    try {
      // Queued text edits were based on an older version: don't flag our own queue as a conflict.
      const ops = p.ops.map((o) =>
        o.op === 'set' || o.op === 'title' ? { ...o, base: undefined } : o,
      );
      rec = applyLoopOps(rec, ops, userId, now).record;
    } catch {
      /* no longer applies; the server decides */
    }
  }
  const out = publicLoop(rec, now);
  // Deleted labels come from the server only.
  out.deleted = view.deleted.filter((d) => !rec.items.some((i) => i.id === d.id));
  if (view.voting && out.voting) {
    if (view.voting.counts === null) {
      out.voting.counts = null;
      out.voting.voters = {};
    }
    if (view.voting.anonymous && myVote && view.voting.counts) {
      // Counts can't be recomputed without others' anonymous votes: keep the server's.
      out.voting.counts = view.voting.counts;
      out.voting.totalVoters = view.voting.totalVoters;
    }
  }
  if (view.form && out.form)
    out.form.respondents = [...new Set([...view.form.respondents, ...out.form.respondents])];
  return out;
}

/** Completed / total for checklists, task lists and action items. */
export function loopProgress(
  v: Pick<LoopView, 'type' | 'items'>,
): { done: number; total: number } | null {
  if (v.type !== 'checklist' && v.type !== 'tasks' && v.type !== 'actions') return null;
  const total = v.items.length;
  const done = v.items.filter((i) => i.cells.done === true).length;
  return { done, total };
}

/** Plain text of a component: search, compliance archive, notifications and older apps. */
export function loopPlainText(
  v: Pick<LoopView, 'type' | 'title' | 'columns' | 'items' | 'bullet'>,
  max = 4000,
): string {
  const info = LOOP_COMPONENTS[v.type];
  const lines: string[] = [`🧩 ${v.title || info.title}`];
  const s = (x: LoopCell | undefined) =>
    x == null ? '' : typeof x === 'boolean' ? (x ? 'yes' : 'no') : String(x);
  if (v.type === 'table') {
    lines.push(v.columns.map((c) => c.name || ' ').join(' | '));
    for (const it of v.items) lines.push(v.columns.map((c) => s(it.cells[c.id])).join(' | '));
  } else {
    v.items.forEach((it, n) => {
      const pad = '  '.repeat(it.indent);
      const fields = info.fields;
      const main = s(it.cells[fields.find((f) => f.primary)?.key ?? fields[0]?.key ?? 'text']);
      const mark =
        info.layout === 'checklist' || v.type === 'tasks'
          ? it.cells.done
            ? '☑'
            : '☐'
          : v.type === 'numbered'
            ? `${n + 1}.`
            : v.type === 'bulleted'
              ? LOOP_BULLET_GLYPHS[v.bullet]
              : '•';
      const rest = fields
        .filter((f) => !f.primary && f.kind !== 'bool' && f.kind !== 'user' && it.cells[f.key])
        .map((f) => {
          const val = it.cells[f.key];
          const opt = f.options?.find((o) => o.value === val);
          return `${f.label}: ${opt ? opt.label : s(val)}`;
        });
      lines.push(`${pad}${mark} ${main}${rest.length ? ` (${rest.join('; ')})` : ''}`);
    });
  }
  const out = lines.join('\n');
  return out.length > max ? `${out.slice(0, max - 1)}…` : out;
}

/** Earliest moment the server should look at this component again (reminders), or null. */
export function loopNextCheck(r: LoopRecord, now = new Date()): Date | null {
  const times: number[] = [];
  if (r.type === 'tasks' || r.type === 'actions') {
    const key = r.type === 'tasks' ? 'assignee' : 'owner';
    for (const it of r.items) {
      const due = it.cells.due;
      if (typeof due !== 'string' || !due || it.cells.done === true || !it.cells[key]) continue;
      if (r.reminded.includes(`due:${it.id}:${due}`)) continue;
      // Remind a day before the end of the due date (local dates: end of day UTC is close enough).
      times.push(Date.parse(`${due}T23:59:59Z`) - 24 * 3600_000);
    }
  }
  const s = r.voting ?? r.form;
  if (s && !s.closedAt && s.deadline) {
    const end = Date.parse(s.deadline);
    if (!r.reminded.includes('vote:soon') && r.voting) times.push(end - 3600_000);
    if (!r.reminded.includes('vote:closed')) times.push(end);
  }
  if (!times.length) return null;
  return new Date(Math.max(Math.min(...times), now.getTime() - 1));
}

/** Insert-menu order: the five main types, then the ⋯ menu. */
export const LOOP_MAIN_TYPES = LOOP_TYPES.filter((t) => LOOP_COMPONENTS[t].group === 'main');
export const LOOP_MORE_TYPES = LOOP_TYPES.filter((t) => LOOP_COMPONENTS[t].group === 'more');

/** Ready-made starting points ("insert a template"). */
export interface LoopTemplate {
  id: string;
  type: LoopType;
  title: string;
  description: string;
  build: () => LoopDraft;
}

function draftOf(
  type: LoopType,
  title: string,
  columns: string[] | null,
  rows: Record<string, LoopCell>[],
): LoopDraft {
  const base = newLoopDraft(type);
  const cols = columns
    ? columns.map((name) => ({ id: loopId(), name, kind: 'text' as const, width: null }))
    : base.columns;
  return {
    ...base,
    title,
    columns: cols,
    items: rows.map((cells) => ({
      id: loopId(),
      indent: 0,
      cells:
        type === 'table'
          ? Object.fromEntries(cols.map((c, i) => [c.id, (cells[String(i)] as string) ?? '']))
          : cells,
    })),
  };
}

export const LOOP_TEMPLATES: readonly LoopTemplate[] = [
  {
    id: 'weekly-plan',
    type: 'table',
    title: 'Weekly plan',
    description: 'Who does what each day',
    build: () =>
      draftOf(
        'table',
        'Weekly plan',
        ['Day', 'Focus', 'Owner'],
        ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((d) => ({ '0': d })),
      ),
  },
  {
    id: 'compare',
    type: 'table',
    title: 'Compare options',
    description: 'Pros, cons and cost side by side',
    build: () =>
      draftOf('table', 'Compare options', ['Option', 'Pros', 'Cons', 'Cost'], [{}, {}, {}]),
  },
  {
    id: 'launch',
    type: 'checklist',
    title: 'Launch checklist',
    description: 'Everything before go-live',
    build: () =>
      draftOf(
        'checklist',
        'Launch checklist',
        null,
        ['Final review', 'Test on phone and web', 'Tell the team', 'Go live'].map((text) => ({
          text,
          done: false,
        })),
      ),
  },
  {
    id: 'sprint',
    type: 'tasks',
    title: 'Sprint tasks',
    description: 'Tasks with owners and due dates',
    build: () =>
      draftOf('tasks', 'Sprint tasks', null, [
        { title: '', status: 'not_started', priority: 'high', done: false },
        { title: '', status: 'not_started', priority: 'medium', done: false },
      ]),
  },
  {
    id: 'lunch',
    type: 'voting',
    title: 'Where should we go?',
    description: 'A quick team vote',
    build: () =>
      draftOf('voting', 'Where should we go?', null, [{ text: '' }, { text: '' }, { text: '' }]),
  },
  {
    id: 'standup',
    type: 'meeting',
    title: 'Stand-up notes',
    description: 'Yesterday, today, blockers',
    build: () =>
      draftOf('meeting', 'Stand-up notes', null, [
        { topic: 'Yesterday' },
        { topic: 'Today' },
        { topic: 'Blockers' },
      ]),
  },
  {
    id: 'brainstorm',
    type: 'bulleted',
    title: 'Brainstorm',
    description: 'Ideas, then the best ones',
    build: () => draftOf('bulleted', 'Brainstorm', null, [{ text: '' }]),
  },
  {
    id: 'weekly-status',
    type: 'status',
    title: 'Weekly status',
    description: 'Each workstream at a glance',
    build: () =>
      draftOf('status', 'Weekly status', null, [
        { item: '', status: 'green' },
        { item: '', status: 'green' },
      ]),
  },
];

/** Turns plain typed text into a component (the composer before a type is picked). */
export function loopDraftFromText(textIn: string): LoopDraft {
  const d = newLoopDraft('paragraph');
  const paras = textIn
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  return {
    ...d,
    items: (paras.length ? paras : ['']).map((p) => ({
      id: loopId(),
      indent: 0,
      cells: { text: p },
    })),
  };
}

/** Splits pasted spreadsheet text (tab separated rows; commas when there are no tabs). */
export function parsePastedGrid(textIn: string): string[][] {
  const rows = textIn.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
  const tabbed = rows.some((r) => r.includes('\t'));
  return rows.map((r) =>
    tabbed
      ? r.split('\t')
      : rows.length > 1 && r.includes(',')
        ? r.split(',').map((x) => x.trim())
        : [r],
  );
}

/** Table data as tab-separated text (copy to a spreadsheet). */
export function loopTableToText(v: Pick<LoopView, 'columns' | 'items'>, withHeader = true): string {
  const s = (x: LoopCell | undefined) => (x == null ? '' : String(x)).replace(/[\t\n]/g, ' ');
  const rows = v.items.map((it) => v.columns.map((c) => s(it.cells[c.id])).join('\t'));
  return (withHeader ? [v.columns.map((c) => s(c.name)).join('\t'), ...rows] : rows).join('\n');
}

/** Every piece of text people wrote in it (platform safety checks). */
export function loopTexts(r: Pick<LoopRecord, 'title' | 'columns' | 'items'>): string[] {
  const out = [r.title, ...r.columns.map((c) => c.name)];
  for (const it of r.items)
    for (const v of Object.values(it.cells)) if (typeof v === 'string' && v) out.push(v);
  return out.filter(Boolean);
}

/** Text a batch of changes adds (platform safety checks before applying). */
export function loopOpTexts(ops: LoopOp[]): string[] {
  const out: string[] = [];
  for (const o of ops) {
    if ((o.op === 'set' || o.op === 'title') && typeof o.value === 'string') out.push(o.value);
    if (o.op === 'insert')
      for (const v of Object.values(o.cells ?? {})) if (typeof v === 'string') out.push(v);
    if ((o.op === 'col_add' || o.op === 'col_set') && o.name) out.push(o.name);
    if (o.op === 'respond') out.push(...Object.values(o.answers));
  }
  return out.filter((x) => x.trim());
}

/** The draft a composer sends, from the record it edits locally. */
export function loopDraftFromRecord(r: LoopRecord): LoopDraft {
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
export function loopHasContent(r: LoopRecord): boolean {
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
export function loopDraftFromLines(type: LoopType, text: string, title: string): LoopDraft {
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
