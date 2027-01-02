import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import { SampledgeModuleSchema } from './integrations.js';

/**
 * Tasks, approvals and projects (Phase 2, "conversation-to-action"). See docs/work.md.
 *
 * Tasks and approvals are Connect's own records: they work with no module connected. When one is
 * created in a conversation linked to a module record (a Samptrek project, a Talk2Tax expense...),
 * it carries that record, and the module is told about it through its outbound action
 * (`task.created`, `approval.decided`), sent for real only in live mode.
 */

/** The module record a task, approval or project belongs to. */
export const WorkRecordSchema = z.object({
  module: SampledgeModuleSchema,
  recordType: z.string(),
  externalId: z.string(),
  title: z.string(),
  url: z.string().nullable(),
});
export type WorkRecord = z.infer<typeof WorkRecordSchema>;

/** `review`: finished by the assignee and waiting for someone to check it (Kanban "Review"). */
export const TASK_STATUSES = [
  'open',
  'in_progress',
  'review',
  'blocked',
  'done',
  'cancelled',
] as const;
/** Statuses that still need work. */
export const ACTIVE_TASK_STATUSES = ['open', 'in_progress', 'review', 'blocked'] as const;
export const TaskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TASK_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const TaskPrioritySchema = z.enum(TASK_PRIORITIES);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

/** task: general work; bug: a QA issue (Sampcode); follow_up: sales follow-up; escalation. */
export const TASK_KINDS = ['task', 'bug', 'follow_up', 'escalation'] as const;
export const TaskKindSchema = z.enum(TASK_KINDS);
export type TaskKind = z.infer<typeof TaskKindSchema>;

/** A checklist item ("subtask"): its own owner and done tick. */
export const ChecklistItemSchema = z.object({
  itemId: z.string().min(1).max(40),
  text: z.string().trim().min(1).max(300),
  done: z.boolean().default(false),
  assigneeId: ServerIdSchema.nullable().default(null),
  dueAt: z.string().datetime().nullable().default(null),
});
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

export const TASK_RECURRENCE_FREQS = ['daily', 'weekdays', 'weekly', 'monthly', 'yearly'] as const;
/** When a repeating task is done, the next one is created with the dates moved on. */
export const TaskRecurrenceSchema = z.object({
  freq: z.enum(TASK_RECURRENCE_FREQS),
  interval: z.number().int().min(1).max(99).default(1),
});
export type TaskRecurrence = z.infer<typeof TaskRecurrenceSchema>;

/** A file on a task or approval. `url` is a short-lived signed link. */
export const WorkAttachmentSchema = z.object({
  attachmentId: ServerIdSchema,
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  uploaderId: ServerIdSchema,
  url: z.string().nullable().default(null),
  addedAt: z.string().datetime(),
});
export type WorkAttachment = z.infer<typeof WorkAttachmentSchema>;

export const TaskSchema = z.object({
  taskId: ServerIdSchema,
  title: z.string(),
  description: z.string(),
  kind: TaskKindSchema,
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  assigneeIds: z.array(ServerIdSchema),
  createdBy: ServerIdSchema,
  dueAt: z.string().datetime().nullable(),
  conversationId: ServerIdSchema.nullable(),
  /** The chat message this task was created from ("chat-to-task"). */
  sourceMessageId: ServerIdSchema.nullable(),
  /** Short quote of the source message, kept even if the message is later deleted. */
  sourceExcerpt: z.string().nullable(),
  record: WorkRecordSchema.nullable(),
  /** Where it came from: made in Connect, or created by a module event. */
  origin: z.enum(['connect', 'module']),
  /** For tasks pushed to a module: what happened on the last push. */
  moduleSync: z
    .object({
      status: z.enum(['sent', 'failed', 'test_mode', 'not_configured']),
      at: z.string().datetime(),
    })
    .nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable(),
  // ── Tasks & Approvals hub (docs/work.md). Defaults keep lists cached by older clients valid.
  /** The board it is on, and its list (column) there. Null: no board ("My work"). */
  boardId: ServerIdSchema.nullable().default(null),
  stackId: z.string().nullable().default(null),
  /** Order inside its column or list (smaller first). */
  position: z.number().default(0),
  /** Labels: names; a board can give a label its colour. */
  labels: z.array(z.string()).default([]),
  /** People following the task: notified of changes and comments, not responsible for it. */
  watcherIds: z.array(ServerIdSchema).default([]),
  startAt: z.string().datetime().nullable().default(null),
  checklist: z.array(ChecklistItemSchema).default([]),
  /** Tasks this one waits for ("blocked by"). */
  dependsOn: z.array(ServerIdSchema).default([]),
  estimateMinutes: z.number().int().nonnegative().nullable().default(null),
  timeSpentMinutes: z.number().int().nonnegative().default(0),
  /** Manual progress 0-100, or null to follow the checklist. */
  progress: z.number().int().min(0).max(100).nullable().default(null),
  recurrence: TaskRecurrenceSchema.nullable().default(null),
  /** Minutes before the due time to remind the assignees, or null for no reminder. */
  reminderMinutes: z.number().int().nonnegative().nullable().default(null),
  attachments: z.array(WorkAttachmentSchema).default([]),
  commentCount: z.number().int().nonnegative().default(0),
  archivedAt: z.string().datetime().nullable().default(null),
});
export type Task = z.infer<typeof TaskSchema>;

/** Progress shown on a task: the manual value, else checklist done/total, else by status. */
export function taskProgress(t: Pick<Task, 'progress' | 'checklist' | 'status'>): number {
  if (t.status === 'done') return 100;
  if (t.progress !== null && t.progress !== undefined) return t.progress;
  const list = t.checklist ?? [];
  if (list.length) return Math.round((list.filter((i) => i.done).length / list.length) * 100);
  return t.status === 'review' ? 90 : t.status === 'in_progress' ? 50 : 0;
}

export const CreateTaskRequestSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(4000).default(''),
  kind: TaskKindSchema.default('task'),
  priority: TaskPrioritySchema.default('normal'),
  assigneeIds: z.array(ServerIdSchema).max(20).default([]),
  dueAt: z.string().datetime().nullable().default(null),
  conversationId: ServerIdSchema.nullable().default(null),
  sourceMessageId: ServerIdSchema.nullable().default(null),
  /** Idempotency key so an offline retry creates one task. */
  clientRequestId: z.string().uuid().optional(),
  boardId: ServerIdSchema.nullable().default(null),
  stackId: z.string().max(40).nullable().default(null),
  status: TaskStatusSchema.default('open'),
  labels: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  watcherIds: z.array(ServerIdSchema).max(50).default([]),
  startAt: z.string().datetime().nullable().default(null),
  checklist: z.array(ChecklistItemSchema).max(100).default([]),
  dependsOn: z.array(ServerIdSchema).max(30).default([]),
  estimateMinutes: z.number().int().min(0).max(100_000).nullable().default(null),
  recurrence: TaskRecurrenceSchema.nullable().default(null),
  reminderMinutes: z.number().int().min(0).max(43_200).nullable().default(null),
});
export type CreateTaskRequest = z.input<typeof CreateTaskRequestSchema>;

export const UpdateTaskRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(4000),
    status: TaskStatusSchema,
    priority: TaskPrioritySchema,
    assigneeIds: z.array(ServerIdSchema).max(20),
    dueAt: z.string().datetime().nullable(),
    kind: TaskKindSchema,
    boardId: ServerIdSchema.nullable(),
    stackId: z.string().max(40).nullable(),
    position: z.number(),
    labels: z.array(z.string().trim().min(1).max(40)).max(20),
    watcherIds: z.array(ServerIdSchema).max(50),
    startAt: z.string().datetime().nullable(),
    checklist: z.array(ChecklistItemSchema).max(100),
    dependsOn: z.array(ServerIdSchema).max(30),
    estimateMinutes: z.number().int().min(0).max(100_000).nullable(),
    progress: z.number().int().min(0).max(100).nullable(),
    recurrence: TaskRecurrenceSchema.nullable(),
    reminderMinutes: z.number().int().min(0).max(43_200).nullable(),
    archived: z.boolean(),
  })
  .partial()
  .refine((r) => Object.keys(r).length > 0, 'nothing to update');
export type UpdateTaskRequest = z.input<typeof UpdateTaskRequestSchema>;

/** POST /v1/tasks/bulk: the same change on many tasks (each is checked like a PATCH). */
export const BulkUpdateTasksRequestSchema = z.object({
  taskIds: z.array(ServerIdSchema).min(1).max(200),
  patch: z
    .object({
      status: TaskStatusSchema,
      priority: TaskPrioritySchema,
      dueAt: z.string().datetime().nullable(),
      boardId: ServerIdSchema.nullable(),
      stackId: z.string().max(40).nullable(),
      archived: z.boolean(),
      addAssigneeId: ServerIdSchema,
      addLabel: z.string().trim().min(1).max(40),
    })
    .partial()
    .refine((r) => Object.keys(r).length > 0, 'nothing to update'),
});
export type BulkUpdateTasksRequest = z.input<typeof BulkUpdateTasksRequestSchema>;
export const BulkUpdateTasksResponseSchema = z.object({
  updated: z.array(TaskSchema),
  failed: z.array(z.object({ taskId: ServerIdSchema, reason: z.string() })),
});
export type BulkUpdateTasksResponse = z.infer<typeof BulkUpdateTasksResponseSchema>;

/** POST /v1/tasks/:id/time: log time spent. */
export const LogTimeRequestSchema = z.object({
  minutes: z
    .number()
    .int()
    .min(1)
    .max(24 * 60),
  note: z.string().trim().max(300).default(''),
  /** The day the work was done (defaults to now). */
  at: z.string().datetime().optional(),
});
export type LogTimeRequest = z.input<typeof LogTimeRequestSchema>;

/** POST /v1/tasks/:id/attachments and /v1/approvals/:id/attachments: a finished scoped upload. */
export const AddWorkAttachmentRequestSchema = z.object({ attachmentId: ServerIdSchema });
/** POST /v1/tasks/:id/attachments/upload: starts an upload that belongs to the task. */
export const CreateWorkUploadRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z
    .string()
    .trim()
    .max(127)
    .regex(/^[\w.+-]+\/[\w.+-]+(;.*)?$/, 'invalid MIME type'),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(100 * 1024 * 1024),
});
export type CreateWorkUploadRequest = z.input<typeof CreateWorkUploadRequestSchema>;

/** GET /v1/tasks?scope=mine|created|conversation|all&conversationId=&status=open */
export const ListTasksQuerySchema = z.object({
  /**
   * mine: assigned to me; created: I made it; watching: I follow it; involved: any of those;
   * board: everything on a board I'm on; conversation/record: work in a chat or module record.
   */
  scope: z
    .enum(['mine', 'created', 'watching', 'involved', 'board', 'conversation', 'record', 'all'])
    .default('mine'),
  conversationId: ServerIdSchema.optional(),
  linkId: ServerIdSchema.optional(),
  boardId: ServerIdSchema.optional(),
  status: z.enum(['active', 'done', 'any']).default('active'),
  /** Archived tasks are left out unless asked for. */
  archived: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export const APPROVAL_CATEGORIES = [
  'general',
  'pricing',
  'survey',
  'expense',
  'budget',
  'invoice',
  'leave',
  'purchase',
  'contract',
  'travel',
  'hiring',
  'document',
  'access',
] as const;
export const ApprovalCategorySchema = z.enum(APPROVAL_CATEGORIES);
export type ApprovalCategory = z.infer<typeof ApprovalCategorySchema>;

/** changes_requested: an approver sent it back; the requester edits it and resubmits. */
export const APPROVAL_STATUSES = [
  'pending',
  'changes_requested',
  'approved',
  'rejected',
  'cancelled',
] as const;
export const ApprovalStatusSchema = z.enum(APPROVAL_STATUSES);
export type ApprovalStatus = z.infer<typeof ApprovalStatusSchema>;

export const MoneySchema = z.object({
  /** Minor units (cents) to avoid floating point. */
  amountMinor: z.number().int().nonnegative().max(1e15),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Z]{3}$/, 'ISO 4217 code'),
});
export type Money = z.infer<typeof MoneySchema>;

export const APPROVAL_DECISIONS = ['approve', 'reject', 'request_changes'] as const;
export const ApprovalDecisionKindSchema = z.enum(APPROVAL_DECISIONS);
export type ApprovalDecisionKind = z.infer<typeof ApprovalDecisionKindSchema>;

export const ApprovalDecisionSchema = z.object({
  userId: ServerIdSchema,
  decision: ApprovalDecisionKindSchema,
  comment: z.string(),
  at: z.string().datetime(),
  /** The stage (0-based) the decision was made in. */
  stage: z.number().int().nonnegative().default(0),
  /** Round of review: 0 first, +1 after each resubmission. Earlier rounds are history. */
  round: z.number().int().nonnegative().default(0),
});
export type ApprovalDecision = z.infer<typeof ApprovalDecisionSchema>;

/**
 * One step of a multi-stage approval ("Manager", then "Finance", then "Director"). Stages run in
 * order; a stage is approved by any one or by all of its approvers.
 */
export const ApprovalStageSchema = z.object({
  stageId: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(60),
  approverIds: z.array(ServerIdSchema).min(1).max(10),
  policy: z.enum(['any', 'all']).default('any'),
});
export type ApprovalStage = z.infer<typeof ApprovalStageSchema>;

export const ApprovalDelegationSchema = z.object({
  fromUserId: ServerIdSchema,
  toUserId: ServerIdSchema,
  stage: z.number().int().nonnegative(),
  note: z.string(),
  at: z.string().datetime(),
});

export const ApprovalSchema = z.object({
  approvalId: ServerIdSchema,
  title: z.string(),
  description: z.string(),
  category: ApprovalCategorySchema,
  amount: MoneySchema.nullable(),
  requesterId: ServerIdSchema,
  approverIds: z.array(ServerIdSchema),
  /** any: the first decision settles it; all: every approver must approve (one reject settles). */
  policy: z.enum(['any', 'all']),
  decisions: z.array(ApprovalDecisionSchema),
  status: ApprovalStatusSchema,
  conversationId: ServerIdSchema.nullable(),
  sourceMessageId: ServerIdSchema.nullable(),
  record: WorkRecordSchema.nullable(),
  origin: z.enum(['connect', 'module']),
  dueAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  decidedAt: z.string().datetime().nullable(),
  // ── Multi-stage approvals (docs/work.md). Defaults keep older cached lists valid.
  /** The stages in order. A request made before stages has one stage of all approvers. */
  stages: z.array(ApprovalStageSchema).default([]),
  /** The stage being decided now (0-based). Equals stages.length once approved. */
  currentStage: z.number().int().nonnegative().default(0),
  /** Approvers whose decision is awaited now (current stage, not yet decided). */
  waitingOn: z.array(ServerIdSchema).default([]),
  /** People kept informed (CC): they see it and its comments, but don't decide. */
  watcherIds: z.array(ServerIdSchema).default([]),
  priority: TaskPrioritySchema.default('normal'),
  delegations: z.array(ApprovalDelegationSchema).default([]),
  /** How many times it was sent back and resubmitted. */
  round: z.number().int().nonnegative().default(0),
  attachments: z.array(WorkAttachmentSchema).default([]),
  commentCount: z.number().int().nonnegative().default(0),
  /** When someone last nudged the waiting approvers. */
  remindedAt: z.string().datetime().nullable().default(null),
  updatedAt: z.string().datetime().nullable().default(null),
});
export type Approval = z.infer<typeof ApprovalSchema>;

/** The stages of an approval, also for requests made before stages existed. */
export function approvalStages(
  a: Pick<Approval, 'stages' | 'approverIds' | 'policy'>,
): ApprovalStage[] {
  return a.stages?.length
    ? a.stages
    : [{ stageId: 's1', name: 'Approval', approverIds: a.approverIds, policy: a.policy }];
}

/** Hub fields of a task with their defaults, for records made on a device before the server has them. */
export const TASK_HUB_DEFAULTS = {
  boardId: null,
  stackId: null,
  position: 0,
  labels: [],
  watcherIds: [],
  startAt: null,
  checklist: [],
  dependsOn: [],
  estimateMinutes: null,
  timeSpentMinutes: 0,
  progress: null,
  recurrence: null,
  reminderMinutes: null,
  attachments: [],
  commentCount: 0,
  archivedAt: null,
} satisfies Partial<Task>;

/** Hub fields of an approval with their defaults (see TASK_HUB_DEFAULTS). */
export const APPROVAL_HUB_DEFAULTS = {
  stages: [],
  currentStage: 0,
  waitingOn: [],
  watcherIds: [],
  priority: 'normal',
  delegations: [],
  round: 0,
  attachments: [],
  commentCount: 0,
  remindedAt: null,
  updatedAt: null,
} satisfies Partial<Approval>;

/**
 * The approval as it will be once a decision lands, by the server's rules (docs/work.md):
 * a rejection ends it, "request changes" hands it back, and an approval completes the current
 * stage when its policy is met ("any" one, or "all" of its approvers), moving to the next.
 */
export function applyApprovalDecision(
  a: Approval,
  self: string,
  d: { decision: ApprovalDecision['decision']; comment?: string },
  at: string,
): Approval {
  if (a.status !== 'pending') return a;
  const stages = approvalStages(a);
  const stage = Math.min(a.currentStage ?? 0, stages.length - 1);
  const round = a.round ?? 0;
  const decisions = [
    ...a.decisions.filter((x) => !(x.userId === self && x.stage === stage && x.round === round)),
    { userId: self, decision: d.decision, comment: d.comment ?? '', at, stage, round },
  ];
  if (d.decision === 'reject')
    return { ...a, decisions, status: 'rejected', waitingOn: [], decidedAt: at, updatedAt: at };
  if (d.decision === 'request_changes')
    return { ...a, decisions, status: 'changes_requested', waitingOn: [], updatedAt: at };
  const s = stages[stage]!;
  const yes = (u: string) =>
    decisions.some(
      (x) => x.userId === u && x.stage === stage && x.round === round && x.decision === 'approve',
    );
  const met = s.policy === 'any' ? s.approverIds.some(yes) : s.approverIds.every(yes);
  if (!met)
    return { ...a, decisions, waitingOn: s.approverIds.filter((u) => !yes(u)), updatedAt: at };
  const next = stage + 1;
  if (next >= stages.length)
    return {
      ...a,
      decisions,
      status: 'approved',
      currentStage: next,
      waitingOn: [],
      decidedAt: at,
      updatedAt: at,
    };
  return {
    ...a,
    decisions,
    currentStage: next,
    waitingOn: stages[next]!.approverIds,
    updatedAt: at,
  };
}

/** Stage input when asking for approval (ids are made by the server when missing). */
export const ApprovalStageInputSchema = ApprovalStageSchema.extend({
  stageId: z.string().min(1).max(40).optional(),
});

export const CreateApprovalRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(4000).default(''),
    category: ApprovalCategorySchema.default('general'),
    amount: MoneySchema.nullable().default(null),
    /** One-stage request: these approvers with `policy`. Ignored when `stages` is given. */
    approverIds: z.array(ServerIdSchema).max(10).default([]),
    policy: z.enum(['any', 'all']).default('any'),
    /** Multi-stage request: decided in this order. */
    stages: z.array(ApprovalStageInputSchema).max(6).default([]),
    watcherIds: z.array(ServerIdSchema).max(50).default([]),
    priority: TaskPrioritySchema.default('normal'),
    dueAt: z.string().datetime().nullable().default(null),
    conversationId: ServerIdSchema.nullable().default(null),
    sourceMessageId: ServerIdSchema.nullable().default(null),
    clientRequestId: z.string().uuid().optional(),
  })
  .refine((r) => r.approverIds.length > 0 || r.stages.length > 0, {
    message: 'Choose at least one approver',
    path: ['approverIds'],
  });
export type CreateApprovalRequest = z.input<typeof CreateApprovalRequestSchema>;

/**
 * PATCH /v1/approvals/:id: the requester fixes a request before anyone has decided on it
 * (after a decision, cancel and ask again so nobody approves something that changed).
 */
export const UpdateApprovalRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(4000),
    amount: MoneySchema.nullable(),
    dueAt: z.string().datetime().nullable(),
    priority: TaskPrioritySchema,
    /** Watchers can change at any time; the rest only before anyone decided. */
    watcherIds: z.array(ServerIdSchema).max(50),
  })
  .partial()
  .refine((r) => Object.keys(r).length > 0, 'nothing to update');
export type UpdateApprovalRequest = z.input<typeof UpdateApprovalRequestSchema>;

/**
 * request_changes sends it back to the requester (needs a comment saying what to change);
 * reject ends it; approve moves it to the next stage or settles it.
 */
export const DecideApprovalRequestSchema = z
  .object({
    decision: ApprovalDecisionKindSchema,
    comment: z.string().trim().max(2000).default(''),
  })
  .refine((r) => r.decision !== 'request_changes' || r.comment.length > 0, {
    message: 'Say what needs to change',
    path: ['comment'],
  });
export type DecideApprovalRequest = z.input<typeof DecideApprovalRequestSchema>;

/** POST /v1/approvals/:id/resubmit: after changes were requested, send it for review again. */
export const ResubmitApprovalRequestSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(4000).optional(),
  amount: MoneySchema.nullable().optional(),
  note: z.string().trim().max(2000).default(''),
});
export type ResubmitApprovalRequest = z.input<typeof ResubmitApprovalRequestSchema>;

/** POST /v1/approvals/:id/delegate: an approver hands their decision to someone else. */
export const DelegateApprovalRequestSchema = z.object({
  toUserId: ServerIdSchema,
  note: z.string().trim().max(500).default(''),
});
export type DelegateApprovalRequest = z.input<typeof DelegateApprovalRequestSchema>;

/** GET /v1/approvals?scope=to_decide|requested|watching|decided_by_me|conversation|all */
export const ListApprovalsQuerySchema = z.object({
  /**
   * to_decide: I'm an approver in any stage (check `waitingOn` for "my turn now");
   * decided_by_me: I already decided; watching: I'm kept informed.
   */
  scope: z
    .enum(['to_decide', 'requested', 'watching', 'decided_by_me', 'conversation', 'record', 'all'])
    .default('to_decide'),
  conversationId: ServerIdSchema.optional(),
  linkId: ServerIdSchema.optional(),
  status: z.enum(['pending', 'decided', 'any']).default('any'),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

/** What a work card in a chat can be about. */
export const WORK_CARD_KINDS = [
  'task',
  'approval',
  'project',
  'board',
  'knowledge',
  'recording',
  'app',
] as const;
export type WorkCardKind = (typeof WORK_CARD_KINDS)[number];

/**
 * `metadata.work` on a work card in a chat: a task or approval made there, or something from a
 * Work section that someone gave you, in your chat with them (docs/notifications.md → Work
 * sections).
 */
export const WorkCardMetadataSchema = z.object({
  kind: z.enum(WORK_CARD_KINDS),
  id: ServerIdSchema,
  title: z.string(),
  status: z.string(),
  summary: z.string(),
  /** What the sender did, after their name ("shared a note"). Absent on cards made in a chat. */
  action: z.string().optional(),
  /** A note from the sender. */
  note: z.string().optional(),
  /** Who gets the notification for it, so an open app shows one pop-up instead of two. */
  toIds: z.array(ServerIdSchema).optional(),
});
export type WorkCardMetadata = z.infer<typeof WorkCardMetadataSchema>;

/** Colours and name of each kind, the same on the card, the pop-up, web and phone. */
export const WORK_CARD_LOOK: Record<WorkCardKind, { label: string; from: string; to: string }> = {
  task: { label: 'Task', from: '#059669', to: '#63AB89' },
  approval: { label: 'Request', from: '#F59E0B', to: '#EA580C' },
  project: { label: 'Project', from: '#189060', to: '#BD6236' },
  board: { label: 'Board', from: '#63AB89', to: '#068456' },
  knowledge: { label: 'Knowledge Hub', from: '#BD6236', to: '#D17549' },
  recording: { label: 'Call recording', from: '#F43F5E', to: '#EC4899' },
  app: { label: 'App', from: '#0D9488', to: '#10B981' },
};

const OWN_CARD_WORDS: Record<string, string> = {
  'gave you a task': 'gave a task',
  'asked for your approval': 'asked for approval',
  'asked you to decide in their place': 'handed on a decision',
  'added you to a project': 'shared a project',
  'added you to a board': 'shared a board',
  'gave you access to an app': 'gave access to an app',
};
/** What the card says after the sender's name; from you it reads "You gave a task". */
export function workCardSays(w: Pick<WorkCardMetadata, 'kind' | 'action'>, own: boolean): string {
  if (!w.action) return w.kind === 'task' ? 'created a task' : 'asked for approval';
  return own ? (OWN_CARD_WORDS[w.action] ?? w.action) : w.action;
}

/** The field of a notification, link or push that names each kind's item. */
export const WORK_CARD_REF = {
  task: 'taskId',
  approval: 'approvalId',
  project: 'projectId',
  board: 'boardId',
  knowledge: 'knowledgeId',
  recording: 'callRecordId',
  app: 'appId',
} as const satisfies Record<WorkCardKind, string>;

/** Which Work section a notification is about, for its icon and colour; null for the rest. */
export function workKindOf(n: {
  [K in (typeof WORK_CARD_REF)[WorkCardKind]]?: unknown;
}): WorkCardKind | null {
  return WORK_CARD_KINDS.find((k) => !!n[WORK_CARD_REF[k]]) ?? null;
}

export const MilestoneSchema = z.object({
  milestoneId: z.string(),
  title: z.string(),
  dueAt: z.string().datetime().nullable(),
  status: z.enum(['upcoming', 'due', 'reached', 'missed']),
});
export type Milestone = z.infer<typeof MilestoneSchema>;

/**
 * A project: a Samptrek project (kept current by its events) or one made in Connect. Every
 * project has a project channel.
 */
export const ProjectSchema = z.object({
  projectId: ServerIdSchema,
  name: z.string(),
  description: z.string(),
  status: z.enum(['active', 'on_hold', 'at_risk', 'completed', 'cancelled']),
  source: z.enum(['connect', 'samptrek']),
  externalId: z.string().nullable(),
  url: z.string().nullable(),
  conversationId: ServerIdSchema.nullable(),
  ownerIds: z.array(ServerIdSchema),
  /** Everyone in the project and their project role (projects made in SampConnect). */
  members: z
    .array(z.object({ userId: ServerIdSchema, role: z.enum(['admin', 'member', 'guest']) }))
    .default([]),
  /** The caller's project role, or null when they aren't in it (admins still see it). */
  myRole: z.enum(['admin', 'member', 'guest']).nullable().default(null),
  /** The caller may add and remove people and change roles. */
  canManage: z.boolean().default(false),
  dueAt: z.string().datetime().nullable(),
  milestones: z.array(MilestoneSchema),
  openTasks: z.number().int().nonnegative(),
  overdueTasks: z.number().int().nonnegative(),
  pendingApprovals: z.number().int().nonnegative(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const CreateProjectRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(2000).default(''),
  memberIds: z.array(ServerIdSchema).max(100).default([]),
  dueAt: z.string().datetime().nullable().default(null),
  private: z.boolean().default(false),
});
export type CreateProjectRequest = z.input<typeof CreateProjectRequestSchema>;

/**
 * Project roles (issue #144). Admins manage the project and its people; members work in it;
 * guests can read the project channel and its tasks but not post.
 */
export const PROJECT_ROLES = ['admin', 'member', 'guest'] as const;
export const ProjectRoleSchema = z.enum(PROJECT_ROLES);
export type ProjectRole = z.infer<typeof ProjectRoleSchema>;

/** PUT /v1/projects/:id/members/:userId — adds someone or changes their role. */
export const SetProjectMemberRequestSchema = z.object({ role: ProjectRoleSchema });

export const PROJECT_STATUSES = ['active', 'on_hold', 'at_risk', 'completed', 'cancelled'] as const;

/**
 * PATCH /v1/projects/:id: a project made in SampConnect (Samptrek projects are edited in
 * Samptrek). Owners of the project and people with `work.manage`. The name also renames the
 * project channel.
 */
export const UpdateProjectRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(2000),
    status: z.enum(PROJECT_STATUSES),
    dueAt: z.string().datetime().nullable(),
  })
  .partial()
  .refine((r) => Object.keys(r).length > 0, 'nothing to update');
export type UpdateProjectRequest = z.input<typeof UpdateProjectRequestSchema>;

// ─────────────────────────────── Tasks & Approvals hub ───────────────────────────────

/** Comments ("remarks") on a task or an approval. Mentions notify those people. */
export const WorkTargetSchema = z.object({
  kind: z.enum(['task', 'approval']),
  id: ServerIdSchema,
});
export type WorkTarget = z.infer<typeof WorkTargetSchema>;

export const WorkCommentSchema = z.object({
  commentId: ServerIdSchema,
  target: WorkTargetSchema,
  authorId: ServerIdSchema,
  text: z.string(),
  mentionIds: z.array(ServerIdSchema),
  /** Reply to another comment on the same item. */
  replyToId: ServerIdSchema.nullable(),
  createdAt: z.string().datetime(),
  editedAt: z.string().datetime().nullable(),
  deletedAt: z.string().datetime().nullable(),
});
export type WorkComment = z.infer<typeof WorkCommentSchema>;

export const CreateWorkCommentRequestSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  mentionIds: z.array(ServerIdSchema).max(20).default([]),
  replyToId: ServerIdSchema.nullable().default(null),
  clientRequestId: z.string().uuid().optional(),
});
export type CreateWorkCommentRequest = z.input<typeof CreateWorkCommentRequestSchema>;
export const EditWorkCommentRequestSchema = z.object({ text: z.string().trim().min(1).max(4000) });

/** Everything that happened to a task or approval, oldest first (the task's "report"). */
export const WORK_ACTIVITY_ACTIONS = [
  'created',
  'updated',
  'status',
  'assigned',
  'unassigned',
  'moved',
  'commented',
  'checklist',
  'time_logged',
  'attachment_added',
  'attachment_removed',
  'archived',
  'restored',
  'recurred',
  'decided',
  'stage_advanced',
  'changes_requested',
  'resubmitted',
  'delegated',
  'reminded',
  'cancelled',
] as const;
export const WorkActivitySchema = z.object({
  activityId: ServerIdSchema,
  target: WorkTargetSchema,
  actorId: ServerIdSchema,
  action: z.enum(WORK_ACTIVITY_ACTIONS),
  /** Plain-language summary, e.g. "Status: Open → In progress". */
  detail: z.string(),
  /** Minutes, for time_logged. */
  minutes: z.number().int().nullable().default(null),
  at: z.string().datetime(),
});
export type WorkActivity = z.infer<typeof WorkActivitySchema>;
export type WorkActivityAction = (typeof WORK_ACTIVITY_ACTIONS)[number];

// ── Boards (Kanban "decks"): shared spaces with their own lists (columns) and labels.

export const BOARD_COLORS = [
  'emerald',
  'teal',
  'sky',
  'indigo',
  'violet',
  'rose',
  'amber',
  'slate',
] as const;
export const BoardColorSchema = z.enum(BOARD_COLORS);
export type BoardColor = z.infer<typeof BoardColorSchema>;

export const BoardStackSchema = z.object({
  stackId: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  /** Moving a task here sets this status (e.g. a "Done" list ticks it off). */
  status: TaskStatusSchema.nullable().default(null),
});
export type BoardStack = z.infer<typeof BoardStackSchema>;

export const BoardLabelSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: BoardColorSchema,
});
export type BoardLabel = z.infer<typeof BoardLabelSchema>;

/** admin: manages the board and its people; editor: works on cards; viewer: reads only. */
export const BOARD_ROLES = ['admin', 'editor', 'viewer'] as const;
export const BoardRoleSchema = z.enum(BOARD_ROLES);
export type BoardRole = z.infer<typeof BoardRoleSchema>;

export const BoardSchema = z.object({
  boardId: ServerIdSchema,
  name: z.string(),
  description: z.string(),
  color: BoardColorSchema,
  emoji: z.string().nullable(),
  createdBy: ServerIdSchema,
  members: z.array(z.object({ userId: ServerIdSchema, role: BoardRoleSchema })),
  stacks: z.array(BoardStackSchema),
  labels: z.array(BoardLabelSchema),
  myRole: BoardRoleSchema.nullable(),
  /** Counts for the board card. */
  openTasks: z.number().int().nonnegative(),
  doneTasks: z.number().int().nonnegative(),
  overdueTasks: z.number().int().nonnegative(),
  archivedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Board = z.infer<typeof BoardSchema>;

/** Ready-made column sets for a new board. */
export const BOARD_TEMPLATES = {
  kanban: [
    { name: 'To do', status: 'open' },
    { name: 'In progress', status: 'in_progress' },
    { name: 'Review', status: 'review' },
    { name: 'Done', status: 'done' },
  ],
  simple: [
    { name: 'To do', status: 'open' },
    { name: 'Doing', status: 'in_progress' },
    { name: 'Done', status: 'done' },
  ],
  sprint: [
    { name: 'Backlog', status: 'open' },
    { name: 'This sprint', status: 'open' },
    { name: 'In progress', status: 'in_progress' },
    { name: 'Blocked', status: 'blocked' },
    { name: 'Review', status: 'review' },
    { name: 'Done', status: 'done' },
  ],
  sales: [
    { name: 'Leads', status: 'open' },
    { name: 'Contacted', status: 'in_progress' },
    { name: 'Proposal', status: 'review' },
    { name: 'Won', status: 'done' },
  ],
  blank: [{ name: 'Tasks', status: null }],
} as const satisfies Record<string, readonly { name: string; status: TaskStatus | null }[]>;
export type BoardTemplate = keyof typeof BOARD_TEMPLATES;

export const CreateBoardRequestSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(1000).default(''),
  color: BoardColorSchema.default('emerald'),
  emoji: z.string().max(16).nullable().default(null),
  template: z
    .enum(Object.keys(BOARD_TEMPLATES) as [BoardTemplate, ...BoardTemplate[]])
    .default('kanban'),
  memberIds: z.array(ServerIdSchema).max(200).default([]),
  clientRequestId: z.string().uuid().optional(),
});
export type CreateBoardRequest = z.input<typeof CreateBoardRequestSchema>;

export const UpdateBoardRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    description: z.string().trim().max(1000),
    color: BoardColorSchema,
    emoji: z.string().max(16).nullable(),
    /** The full list of columns in order. A column that is left out must be empty. */
    stacks: z.array(BoardStackSchema).min(1).max(20),
    labels: z.array(BoardLabelSchema).max(40),
    archived: z.boolean(),
  })
  .partial()
  .refine((r) => Object.keys(r).length > 0, 'nothing to update');
export type UpdateBoardRequest = z.input<typeof UpdateBoardRequestSchema>;

export const SetBoardMemberRequestSchema = z.object({ role: BoardRoleSchema });

// ── Approval templates: a saved route (stages) for a kind of request.

export const ApprovalTemplateSchema = z.object({
  templateId: ServerIdSchema,
  name: z.string(),
  category: ApprovalCategorySchema,
  description: z.string(),
  stages: z.array(ApprovalStageSchema),
  createdBy: ServerIdSchema,
  /** Shared with everyone in the workspace, or only for its maker. */
  shared: z.boolean(),
  createdAt: z.string().datetime(),
});
export type ApprovalTemplate = z.infer<typeof ApprovalTemplateSchema>;

export const CreateApprovalTemplateRequestSchema = z.object({
  name: z.string().trim().min(1).max(60),
  category: ApprovalCategorySchema.default('general'),
  description: z.string().trim().max(2000).default(''),
  stages: z.array(ApprovalStageInputSchema).min(1).max(6),
  shared: z.boolean().default(false),
});
export type CreateApprovalTemplateRequest = z.input<typeof CreateApprovalTemplateRequestSchema>;

// ── Reports

/** GET /v1/work/report?days=30&who=me|team&boardId= */
export const WorkReportQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(366).default(30),
  /** me: tasks I'm on and approvals I'm in; team: everything I can see (boards, people I manage). */
  who: z.enum(['me', 'team']).default('me'),
  boardId: ServerIdSchema.optional(),
});
export type WorkReportQuery = z.input<typeof WorkReportQuerySchema>;

export const WorkReportSchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
  tasks: z.object({
    total: z.number().int(),
    open: z.number().int(),
    done: z.number().int(),
    overdue: z.number().int(),
    dueThisWeek: z.number().int(),
    createdInRange: z.number().int(),
    completedInRange: z.number().int(),
    /** Done on or before the due date, of those with a due date (0-100, null with none). */
    onTimeRate: z.number().nullable(),
    /** Median hours from created to done, for tasks finished in range. */
    medianCycleHours: z.number().nullable(),
    timeLoggedMinutes: z.number().int(),
    byStatus: z.record(z.string(), z.number().int()),
    byPriority: z.record(z.string(), z.number().int()),
    byLabel: z.array(z.object({ label: z.string(), count: z.number().int() })),
  }),
  /** One point per day: created and completed. */
  trend: z.array(
    z.object({ day: z.string(), created: z.number().int(), completed: z.number().int() }),
  ),
  people: z.array(
    z.object({
      userId: ServerIdSchema,
      open: z.number().int(),
      done: z.number().int(),
      overdue: z.number().int(),
      timeLoggedMinutes: z.number().int(),
    }),
  ),
  approvals: z.object({
    pending: z.number().int(),
    approved: z.number().int(),
    rejected: z.number().int(),
    changesRequested: z.number().int(),
    waitingOnMe: z.number().int(),
    medianDecisionHours: z.number().nullable(),
    byCategory: z.array(z.object({ category: ApprovalCategorySchema, count: z.number().int() })),
  }),
});
export type WorkReport = z.infer<typeof WorkReportSchema>;
