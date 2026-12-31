import { z } from 'zod';
import {
  CONSENT_CHANNELS,
  LIFECYCLE_STAGES,
  LIFECYCLE_LABELS,
  LEAD_SOURCES,
  LEAD_SOURCE_LABELS,
  type ConsentChannel,
  type LifecycleStage,
} from './business.js';
import { ORDER_STATUSES, ORDER_STATUS_LABELS } from './shop.js';
import { BOOKING_STEPS, BOOKING_STEP_LABELS } from './service-bookings.js';
import { BROADCAST_CHANNELS, CHANNEL_GUIDES, type BroadcastChannel } from './marketing.js';

/**
 * Business → Automation (docs/automation.md): workflows that react to what happens in the CRM
 * and in Broadcasts. A workflow is a trigger and a tree of steps. Messages from a workflow go
 * through the same rules as broadcasts: consent, the opt-out list and the frequency cap.
 *
 * Steps are stored flat, each pointing to the next one (`next`), and an "If" step to the first
 * step of each branch (`yes`, `no`). Branches never join again, so the steps form a tree.
 */

// ─── triggers ──────────────────────────────────────────────────────────────

export const WORKFLOW_TRIGGERS = [
  'contact_added',
  'lifecycle_changed',
  'tag_added',
  'deal_stage_changed',
  'link_clicked',
  'replied',
  'unsubscribed',
  'inactive',
  'joined',
  'connected',
  'enquiry',
  'bot_option',
  'asked_human',
  'chat_resolved',
  'order_placed',
  'order_status',
  'order_paid',
  'booking_made',
  'booking_status',
  'level_reached',
  'feedback_given',
  'form_sent',
  'message_sent',
  'answered',
  'finished',
  'date',
  'yearly_date',
  'manual',
] as const;
export type WorkflowTriggerType = (typeof WORKFLOW_TRIGGERS)[number];

export const TRIGGER_LABELS: Record<WorkflowTriggerType, { label: string; hint: string }> = {
  contact_added: {
    label: 'A contact is added',
    hint: 'New lead or contact in the CRM, by hand, import or Business Inbox',
  },
  lifecycle_changed: {
    label: 'Lifecycle changes',
    hint: 'A contact becomes a lead, qualified, customer, inactive or lost',
  },
  tag_added: { label: 'A tag is added', hint: 'Someone or a workflow tags a contact' },
  deal_stage_changed: {
    label: 'A deal moves stage',
    hint: 'A deal of the contact moves to a pipeline stage',
  },
  link_clicked: {
    label: 'A link is clicked',
    hint: 'The contact clicks a link in a broadcast or workflow message',
  },
  replied: {
    label: 'The contact replies',
    hint: 'On WhatsApp or SampConnect, to one of your messages',
  },
  unsubscribed: {
    label: 'The contact opts out',
    hint: 'Unsubscribe link, STOP reply or WhatsApp opt-out',
  },
  inactive: {
    label: 'The contact goes quiet',
    hint: 'No CRM activity for a number of days (checked every hour)',
  },
  joined: {
    label: 'Someone joins SampConnect',
    hint: 'A new registration. Only when SampConnect lets your business write to everyone',
  },
  connected: {
    label: 'A new connection is accepted',
    hint: 'Somebody and you, who made this workflow, become connected',
  },
  enquiry: {
    label: 'A new enquiry comes in',
    hint: 'A new conversation in the Business Inbox, from your website or another channel',
  },
  bot_option: {
    label: 'A chatbot choice is pressed',
    hint: 'Somebody presses one of the choices of your chatbot',
  },
  asked_human: {
    label: 'Someone asks for an executive',
    hint: 'The chatbot hands a conversation to your team',
  },
  chat_resolved: {
    label: 'A conversation is resolved',
    hint: 'By your team or by the chatbot: a good moment to ask for feedback',
  },
  order_placed: { label: 'An order is placed', hint: 'In your shop, or written down by your team' },
  order_status: {
    label: 'An order changes',
    hint: 'It is confirmed, on the way, completed or cancelled',
  },
  order_paid: { label: 'An order is paid', hint: 'The whole amount was received' },
  booking_made: {
    label: 'Somebody books',
    hint: 'On your booking page, or written down by your team',
  },
  booking_status: {
    label: 'A booking changes',
    hint: 'It is confirmed, done, cancelled, or the customer did not come',
  },
  level_reached: {
    label: 'They reach a loyalty level',
    hint: 'With enough points in Loyalty & Feedback, for a thank-you or a special offer',
  },
  feedback_given: {
    label: 'They tell you how it was',
    hint: 'After an order, a booking or a conversation, or on your feedback page',
  },
  form_sent: {
    label: 'They send an enquiry form',
    hint: 'A form from Integrations, on your website or by its link',
  },
  message_sent: {
    label: 'A broadcast reaches them',
    hint: 'An invitation or announcement was sent to them. Add a wait and an If to follow up',
  },
  answered: {
    label: 'They answer a broadcast',
    hint: 'They press an answer button of a SampConnect broadcast',
  },
  finished: {
    label: 'They finish a survey or task',
    hint: 'They press “I have finished it”, or reach the end page of your survey',
  },
  date: { label: 'On a date and time', hint: 'For everybody in an audience, once or repeating' },
  yearly_date: {
    label: 'Birthday or anniversary',
    hint: 'Every year, for CRM contacts with that date filled in',
  },
  manual: { label: 'Added by hand', hint: 'You add contacts or an audience from here' },
};

export const ENQUIRY_CHANNELS = ['any', 'website', 'sampconnect', 'other'] as const;
export type EnquiryChannel = (typeof ENQUIRY_CHANNELS)[number];
export const ENQUIRY_CHANNEL_LABELS: Record<EnquiryChannel, string> = {
  any: 'Any channel',
  website: 'Your website',
  sampconnect: 'SampConnect',
  other: 'Other channels',
};
export const TRIGGER_REPEATS = ['none', 'day', 'week', 'month'] as const;
export type TriggerRepeat = (typeof TRIGGER_REPEATS)[number];
export const TRIGGER_REPEAT_LABELS: Record<TriggerRepeat, string> = {
  none: 'Once',
  day: 'Every day',
  week: 'Every week',
  month: 'Every month',
};
export const YEARLY_DATES = ['birthday', 'anniversary'] as const;
export type YearlyDate = (typeof YEARLY_DATES)[number];
export const YEARLY_DATE_LABELS: Record<YearlyDate, string> = {
  birthday: 'Birthday',
  anniversary: 'Anniversary',
};
/** Triggers about a broadcast (all of them can be narrowed to one). */
export const BROADCAST_TRIGGERS: readonly WorkflowTriggerType[] = [
  'link_clicked',
  'message_sent',
  'answered',
  'finished',
];
/** Triggers that come round by themselves: entering again is what they are for. */
export const comesRound = (t: Pick<WorkflowTrigger, 'type' | 'repeat'>) =>
  t.type === 'yearly_date' || (t.type === 'date' && t.repeat !== 'none');

export const WorkflowTriggerSchema = z
  .object({
    type: z.enum(WORKFLOW_TRIGGERS),
    /** contact_added: only these sources (empty = any). */
    sources: z.array(z.enum(LEAD_SOURCES)).max(LEAD_SOURCES.length).default([]),
    /** lifecycle_changed: the new stage (null = any). */
    lifecycle: z.enum(LIFECYCLE_STAGES).nullable().default(null),
    /** tag_added: the tag (empty = any). */
    tag: z.string().trim().max(40).default(''),
    /** deal_stage_changed: the stage id (null = any). */
    stageId: z.string().max(64).nullable().default(null),
    /** link_clicked: only links in this broadcast (null = any message). */
    broadcastId: z.string().max(64).nullable().default(null),
    /** replied / unsubscribed: only on this channel (null = any). */
    channel: z.enum(BROADCAST_CHANNELS).nullable().default(null),
    /** inactive: days without activity. */
    days: z.number().int().min(1).max(365).default(30),
    /** enquiry, asked_human, chat_resolved: where it comes from. */
    enquiryFrom: z.enum(ENQUIRY_CHANNELS).default('any'),
    /** bot_option: this chatbot (null = any). */
    botId: z.string().max(64).nullable().default(null),
    /** bot_option / answered: the words on the button (empty = any). */
    answer: z.string().trim().max(80).default(''),
    /** order_status: the new status (null = any). */
    orderStatus: z.enum(ORDER_STATUSES).nullable().default(null),
    /** booking_status: the new step (null = any). */
    bookingStatus: z.enum(BOOKING_STEPS).nullable().default(null),
    /** feedback_given: happy (4-5, 9-10), unhappy (1-2, 0-6), or any. */
    feedback: z.enum(['any', 'top', 'low']).default('any'),
    /** date: who, when (instant) and how often. */
    audienceId: z.string().max(64).nullable().default(null),
    at: z.iso.datetime().nullable().default(null),
    repeat: z.enum(TRIGGER_REPEATS).default('none'),
    /** yearly_date: which date, how many days before it, and the business's local time. */
    date: z.enum(YEARLY_DATES).default('birthday'),
    daysBefore: z.number().int().min(0).max(60).default(0),
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM')
      .default('09:00'),
  })
  .strip();
export type WorkflowTrigger = z.output<typeof WorkflowTriggerSchema>;

// ─── conditions ────────────────────────────────────────────────────────────

export const CONDITION_KINDS = [
  'lifecycle',
  'tag',
  'source',
  'country',
  'consent',
  'audience',
  'has_owner',
  'replied',
  'clicked',
  'answer',
  'finished',
  'in_crm',
  'open_now',
] as const;
export type ConditionKind = (typeof CONDITION_KINDS)[number];

export const CONDITION_LABELS: Record<ConditionKind, string> = {
  lifecycle: 'Lifecycle is',
  tag: 'Has tag',
  source: 'Came from',
  country: 'Country is',
  consent: 'Opted in on',
  audience: 'Is in audience',
  has_owner: 'Has an owner',
  replied: 'Replied since entering this workflow',
  clicked: 'Clicked a link since entering this workflow',
  answer: 'Pressed the answer',
  finished: 'Finished the survey or task',
  in_crm: 'Is in the CRM',
  open_now: 'Your business is open now',
};

/** What a person did after they entered: can't be asked before that. */
export const EVENT_CONDITIONS: readonly ConditionKind[] = [
  'replied',
  'clicked',
  'answer',
  'finished',
];

/** Kinds that need a value (the rest are yes/no). */
export const CONDITION_NEEDS_VALUE: Record<ConditionKind, boolean> = {
  lifecycle: true,
  tag: true,
  source: true,
  country: true,
  consent: true,
  audience: true,
  has_owner: false,
  replied: false,
  clicked: false,
  answer: true,
  finished: false,
  in_crm: false,
  open_now: false,
};

export const ConditionSchema = z
  .object({
    kind: z.enum(CONDITION_KINDS),
    value: z.string().trim().max(80).default(''),
    /** "is not" / "does not have". */
    negate: z.boolean().default(false),
  })
  .superRefine((c, ctx) => {
    if (CONDITION_NEEDS_VALUE[c.kind] && !c.value)
      ctx.addIssue({ code: 'custom', message: `${CONDITION_LABELS[c.kind]}: pick a value` });
    if (
      c.kind === 'lifecycle' &&
      c.value &&
      !(LIFECYCLE_STAGES as readonly string[]).includes(c.value)
    )
      ctx.addIssue({ code: 'custom', message: 'Pick a lifecycle stage' });
    if (
      c.kind === 'consent' &&
      c.value &&
      !(CONSENT_CHANNELS as readonly string[]).includes(c.value)
    )
      ctx.addIssue({ code: 'custom', message: 'Pick a channel' });
    if (c.kind === 'source' && c.value && !(LEAD_SOURCES as readonly string[]).includes(c.value))
      ctx.addIssue({ code: 'custom', message: 'Pick a source' });
  });
export type Condition = z.output<typeof ConditionSchema>;

// ─── steps ─────────────────────────────────────────────────────────────────

export const STEP_TYPES = [
  'send',
  'wait',
  'if',
  'update_contact',
  'audience',
  'assign_owner',
  'follow_up',
  'notify',
  'wait_reply',
  'reply_chat',
  'assign_chat',
  'close_chat',
  'add_to_crm',
  'start_workflow',
  'webhook',
] as const;
export type StepType = (typeof STEP_TYPES)[number];

export const STEP_LABELS: Record<StepType, { label: string; hint: string }> = {
  send: {
    label: 'Send a message',
    hint: 'SampConnect, WhatsApp, email or SMS template, with fallbacks',
  },
  wait: { label: 'Wait', hint: 'Minutes, hours or days before the next step' },
  if: { label: 'If / else', hint: 'Split by the contact’s details or what they did' },
  update_contact: { label: 'Update the contact', hint: 'Lifecycle and tags' },
  audience: { label: 'Add to / remove from a list', hint: 'A Broadcasts audience list' },
  assign_owner: { label: 'Assign an owner', hint: 'A teammate with CRM access' },
  follow_up: { label: 'Create a follow-up', hint: 'A CRM task with a due date' },
  notify: { label: 'Notify the team', hint: 'In-app notification with sound and push' },
  wait_reply: {
    label: 'Wait for them',
    hint: 'Until they reply, click or finish, or the time is over',
  },
  reply_chat: {
    label: 'Write in their chat',
    hint: 'A message in the conversation they started with you',
  },
  assign_chat: {
    label: 'Give the chat to your team',
    hint: 'Priority, team and executive; the chatbot stops',
  },
  close_chat: { label: 'Resolve the chat', hint: 'Marks their conversation resolved' },
  add_to_crm: { label: 'Add to the CRM', hint: 'Somebody who wrote to you becomes a lead' },
  start_workflow: { label: 'Start another workflow', hint: 'They enter it from its first step' },
  webhook: { label: 'Tell another system', hint: 'Sends a signed request to your own address' },
};

/** Steps the picker shows together. */
export const STEP_GROUPS: { label: string; types: StepType[] }[] = [
  { label: 'Messages', types: ['send', 'reply_chat'] },
  { label: 'Flow', types: ['wait', 'wait_reply', 'if', 'start_workflow'] },
  {
    label: 'CRM',
    types: ['add_to_crm', 'update_contact', 'audience', 'assign_owner', 'follow_up'],
  },
  { label: 'Team', types: ['assign_chat', 'close_chat', 'notify', 'webhook'] },
];

export const WAIT_UNITS = ['minutes', 'hours', 'days'] as const;
export type WaitUnit = (typeof WAIT_UNITS)[number];
export const WAIT_UNIT_MS: Record<WaitUnit, number> = {
  minutes: 60_000,
  hours: 3_600_000,
  days: 86_400_000,
};

const id = z.string().regex(/^[A-Za-z0-9_-]{1,24}$/, 'Bad step id');
const ptr = id.nullable().default(null);
const base = { id, next: ptr };

const SendStep = z.object({
  ...base,
  type: z.literal('send'),
  /** In order: the first channel the contact can get is used. */
  content: z
    .array(z.object({ channel: z.enum(BROADCAST_CHANNELS), templateId: z.string().min(1).max(64) }))
    .min(1, 'Pick a template')
    .max(4)
    .refine((c) => new Set(c.map((x) => x.channel)).size === c.length, 'Each channel once'),
});
const WaitStep = z.object({
  ...base,
  type: z.literal('wait'),
  amount: z.number().int().min(1).max(999),
  unit: z.enum(WAIT_UNITS),
});
const IfStep = z.object({
  ...base,
  type: z.literal('if'),
  match: z.enum(['all', 'any']).default('all'),
  conditions: z.array(ConditionSchema).min(1, 'Add a condition').max(10),
  yes: ptr,
  no: ptr,
});
const UpdateStep = z
  .object({
    ...base,
    type: z.literal('update_contact'),
    lifecycle: z.enum(LIFECYCLE_STAGES).nullable().default(null),
    addTags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
    removeTags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  })
  .refine((s) => s.lifecycle || s.addTags.length || s.removeTags.length, 'Pick what to change');
const AudienceStep = z.object({
  ...base,
  type: z.literal('audience'),
  action: z.enum(['add', 'remove']),
  audienceId: z.string().min(1, 'Pick a list').max(64),
});
const OwnerStep = z.object({
  ...base,
  type: z.literal('assign_owner'),
  /** Several = take turns (round robin). */
  userIds: z.array(z.string().max(64)).min(1, 'Pick a teammate').max(20),
  /** Keep an owner the contact already has. */
  keepExisting: z.boolean().default(true),
});
const FollowUpStep = z.object({
  ...base,
  type: z.literal('follow_up'),
  text: z.string().trim().min(1, 'Say what to do').max(300),
  dueInDays: z.number().int().min(0).max(90),
  /** 'owner' = the contact's owner (else the workflow's creator). */
  assignee: z.string().max(64).default('owner'),
});
const NotifyStep = z.object({
  ...base,
  type: z.literal('notify'),
  /** 'owner' and/or user ids. */
  to: z.array(z.string().max(64)).min(1, 'Pick who to notify').max(20),
  text: z.string().trim().min(1, 'Write the note').max(200),
});

export const WAIT_FOR = ['reply', 'click', 'finish', 'any'] as const;
export type WaitFor = (typeof WAIT_FOR)[number];
export const WAIT_FOR_LABELS: Record<WaitFor, string> = {
  reply: 'They reply or press an answer',
  click: 'They click a link',
  finish: 'They finish the survey or task',
  any: 'They do any of these',
};
const WaitReplyStep = z.object({
  ...base,
  type: z.literal('wait_reply'),
  for: z.enum(WAIT_FOR).default('reply'),
  /** At most this long. */
  amount: z.number().int().min(1).max(999),
  unit: z.enum(WAIT_UNITS),
});
const ReplyChatStep = z.object({
  ...base,
  type: z.literal('reply_chat'),
  text: z.string().trim().min(1, 'Write the message').max(2000),
  links: z
    .array(
      z.object({
        label: z.string().trim().min(1, 'Name the link').max(60),
        url: z
          .string()
          .trim()
          .max(500)
          .regex(/^https?:\/\/\S+\.\S+$/, 'Start the link with https://'),
      }),
    )
    .max(3)
    .default([]),
});
const AssignChatStep = z.object({
  ...base,
  type: z.literal('assign_chat'),
  /** null = as it is. */
  teamId: z.string().max(64).nullable().default(null),
  /** null = the inbox decides, or whoever takes it first. */
  userId: z.string().max(64).nullable().default(null),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).nullable().default(null),
});
const CloseChatStep = z.object({ ...base, type: z.literal('close_chat') });
const AddToCrmStep = z.object({
  ...base,
  type: z.literal('add_to_crm'),
  addTags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
});
const StartWorkflowStep = z.object({
  ...base,
  type: z.literal('start_workflow'),
  workflowId: z.string().min(1, 'Pick a workflow').max(64),
});
const WebhookStep = z.object({
  ...base,
  type: z.literal('webhook'),
  url: z
    .string()
    .trim()
    .max(500)
    .regex(/^https:\/\/\S+\.\S+$/, 'Start the address with https://'),
  /** Tried again this many times when the other side does not answer well. */
  retries: z.number().int().min(0).max(5).default(3),
});

/** Before each new try of a webhook step. */
export const WEBHOOK_BACKOFF_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000, 6 * 3_600_000];

export const WorkflowStepSchema = z.union([
  SendStep,
  WaitStep,
  IfStep,
  UpdateStep,
  AudienceStep,
  OwnerStep,
  FollowUpStep,
  NotifyStep,
  WaitReplyStep,
  ReplyChatStep,
  AssignChatStep,
  CloseChatStep,
  AddToCrmStep,
  StartWorkflowStep,
  WebhookStep,
]);
export type WorkflowStep = z.output<typeof WorkflowStepSchema>;
export type WorkflowStepOf<T extends StepType> = Extract<WorkflowStep, { type: T }>;

export const MAX_WORKFLOW_STEPS = 60;

/** Problems with the shape of the steps (pointers, loops, shared steps), in words. */
export function stepProblems(start: string | null, steps: WorkflowStep[]): string[] {
  const byId = new Map(steps.map((s) => [s.id, s]));
  if (byId.size !== steps.length) return ['Two steps share an id'];
  const out: string[] = [];
  const seen = new Set<string>();
  const walk = (from: string | null) => {
    let cur = from;
    while (cur) {
      if (seen.has(cur)) {
        out.push('A step is used twice (loops and joins are not allowed)');
        return;
      }
      const s = byId.get(cur);
      if (!s) {
        out.push('A step points to a missing step');
        return;
      }
      seen.add(cur);
      if (s.type === 'if') {
        walk(s.yes);
        walk(s.no);
      }
      cur = s.next;
    }
  };
  walk(start);
  if (!out.length && seen.size !== steps.length) out.push('Some steps are not connected');
  return out;
}

/** The step after `id` once it is done (an "If" step's branch is picked by the caller). */
export function stepParentChain(
  start: string | null,
  steps: WorkflowStep[],
): Map<string, string | null> {
  // For each step: the step to go to when its branch runs out (the step after the enclosing If).
  const byId = new Map(steps.map((s) => [s.id, s]));
  const after = new Map<string, string | null>();
  const walk = (from: string | null, cont: string | null) => {
    let cur = from;
    while (cur && byId.has(cur) && !after.has(cur)) {
      const s = byId.get(cur)!;
      after.set(cur, cont);
      if (s.type === 'if') {
        const join = s.next ?? cont;
        walk(s.yes, join);
        walk(s.no, join);
      }
      cur = s.next;
    }
  };
  walk(start, null);
  return after;
}

// ─── workflows ─────────────────────────────────────────────────────────────

export const REENTRY = ['once', 'always', 'after_days'] as const;
export type Reentry = (typeof REENTRY)[number];
export const REENTRY_LABELS: Record<Reentry, string> = {
  once: 'Only once per contact',
  always: 'Every time (not while already in it)',
  after_days: 'Again after some days',
};

export const WorkflowInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Name the workflow').max(100),
    description: z.string().trim().max(300).default(''),
    trigger: WorkflowTriggerSchema,
    /** Who may enter: matching all of these (empty = everyone the trigger brings). */
    filters: z.array(ConditionSchema).max(10).default([]),
    start: id.nullable().default(null),
    steps: z.array(WorkflowStepSchema).max(MAX_WORKFLOW_STEPS).default([]),
    reentry: z.enum(REENTRY).default('once'),
    reentryDays: z.number().int().min(1).max(365).default(30),
    /** Leave the workflow as soon as the contact replies. */
    exitOnReply: z.boolean().default(true),
    /** Text when a variable has no value. */
    fallback: z.string().trim().max(40).default('there'),
    utmCampaign: z
      .string()
      .trim()
      .max(80)
      .regex(/^[A-Za-z0-9_.-]*$/, 'Letters, numbers, dots, dashes and underscores')
      .default(''),
  })
  .superRefine((w, ctx) => {
    for (const p of stepProblems(w.start, w.steps))
      ctx.addIssue({ code: 'custom', message: p, path: ['steps'] });
    if (w.filters.some((f) => EVENT_CONDITIONS.includes(f.kind)))
      ctx.addIssue({
        code: 'custom',
        message: 'What they did after entering can only be checked in an If step',
        path: ['filters'],
      });
    if (w.trigger.type === 'date' && !w.trigger.at)
      ctx.addIssue({ code: 'custom', message: 'Pick the date and time', path: ['trigger'] });
    if (w.trigger.type === 'date' && !w.trigger.audienceId)
      ctx.addIssue({ code: 'custom', message: 'Pick who it is for', path: ['trigger'] });
    if (w.trigger.type === 'unsubscribed' && w.steps.some((s) => s.type === 'send'))
      ctx.addIssue({
        code: 'custom',
        message: 'A workflow for people who opted out can’t send them messages',
        path: ['steps'],
      });
  });
export type WorkflowInput = z.input<typeof WorkflowInputSchema>;
export type WorkflowSnapshot = z.output<typeof WorkflowInputSchema>;

export const WORKFLOW_STATUSES = ['draft', 'active', 'paused'] as const;
export type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number];
export const WORKFLOW_STATUS_LABELS: Record<WorkflowStatus, string> = {
  draft: 'Draft',
  active: 'On',
  paused: 'Paused',
};

export interface WorkflowCounts {
  /** Ever entered. */
  entered: number;
  /** In it now (running or waiting). */
  inside: number;
  completed: number;
  /** Left early: replied, opted out, contact deleted, step removed. */
  exited: number;
  failed: number;
}

export interface Workflow extends z.output<typeof WorkflowInputSchema> {
  id: string;
  status: WorkflowStatus;
  counts: WorkflowCounts;
  /** Messages per step id: sent / skipped / failed / clicked / replied. */
  stepStats: Record<
    string,
    {
      done: number;
      sent: number;
      skipped: number;
      failed: number;
      clicked: number;
      replied: number;
    }
  >;
  /** Problems that stop it from being turned on, in words. */
  problems: string[];
  createdBy: { userId: string; displayName: string } | null;
  activatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  can: { edit: boolean; activate: boolean };
  /** date / birthday triggers: the next time it starts. */
  nextFireAt: string | null;
  /** How many versions were turned on so far. */
  version: number;
}

/** GET workflows/:id/versions: what was turned on before, newest first. */
export interface WorkflowVersion {
  version: number;
  name: string;
  steps: number;
  trigger: WorkflowTrigger;
  byName: string;
  at: string;
}

export const ENROLLMENT_STATUSES = [
  'running',
  'waiting',
  'paused',
  'completed',
  'exited',
  'failed',
] as const;
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];
export const ENROLLMENT_LABELS: Record<EnrollmentStatus, string> = {
  running: 'Running',
  waiting: 'Waiting',
  paused: 'Paused',
  completed: 'Finished',
  exited: 'Left early',
  failed: 'Failed',
};

/** Who is in a workflow. `inCrm`: `id` opens the CRM contact. */
export interface WorkflowPerson {
  id: string;
  name: string;
  inCrm: boolean;
}

export interface WorkflowRun {
  id: string;
  contact: WorkflowPerson | null;
  status: EnrollmentStatus;
  /** What brought them in, in words. */
  reason: string;
  /** Current step (waiting / paused). */
  stepId: string | null;
  nextAt: string | null;
  startedAt: string;
  endedAt: string | null;
  /** Why it ended early or failed. */
  note: string | null;
}

export const LOG_OUTCOMES = [
  'done',
  'skipped',
  'failed',
  'waiting',
  'yes',
  'no',
  'entered',
  'finished',
  'exited',
] as const;
export type LogOutcome = (typeof LOG_OUTCOMES)[number];

export interface WorkflowLogEntry {
  id: string;
  runId: string;
  contact: WorkflowPerson | null;
  stepId: string | null;
  stepType: StepType | null;
  outcome: LogOutcome;
  detail: string;
  at: string;
}

export const EnrolSchema = z
  .object({
    contactIds: z.array(z.string().max(64)).max(500).default([]),
    audienceId: z.string().max(64).nullable().default(null),
  })
  .refine((e) => e.contactIds.length || e.audienceId, 'Pick contacts or a list');

export const WorkflowTestSchema = z.object({
  contactId: z.string().min(1, 'Pick a contact').max(64),
  /** Answers for "replied / clicked since entering" (a test does not wait). */
  assumeReplied: z.boolean().default(false),
  assumeClicked: z.boolean().default(false),
  assumeFinished: z.boolean().default(false),
  /** The answer they press ("Pressed the answer …"). */
  assumeAnswer: z.string().trim().max(80).default(''),
});

/** A test run: what would happen to one contact, step by step. Nothing is sent or changed. */
export interface WorkflowTestResult {
  entered: boolean;
  /** Why they would not enter (filters, re-entry). */
  enterNote: string | null;
  lines: {
    stepId: string | null;
    stepType: StepType | null;
    outcome: LogOutcome;
    detail: string;
  }[];
}

/** Ready-made workflows from the brief, filled in for the workspace (templates and lists picked later). */
export interface WorkflowRecipe {
  key: string;
  name: string;
  description: string;
  trigger: WorkflowTrigger;
  steps: WorkflowStep[];
  start: string | null;
  exitOnReply: boolean;
}

const trig = (t: Partial<WorkflowTrigger> & Pick<WorkflowTrigger, 'type'>): WorkflowTrigger =>
  WorkflowTriggerSchema.parse(t);
const send = (
  id: string,
  next: string | null,
  channel: BroadcastChannel = 'email',
): WorkflowStep => ({ id, next, type: 'send', content: [{ channel, templateId: '' }] });
const wait = (
  id: string,
  next: string | null,
  amount: number,
  unit: WaitUnit = 'days',
): WorkflowStep => ({ id, next, type: 'wait', amount, unit });

/**
 * Starting points from the brief. They open in the builder unsaved: pick the templates and
 * people, then save. Nothing runs until someone turns the workflow on.
 */
export const WORKFLOW_RECIPES: WorkflowRecipe[] = [
  {
    key: 'welcome',
    name: 'Welcome new leads',
    description:
      'When a new lead enters the CRM, send a welcome email, wait 2 days, then a second message.',
    trigger: trig({ type: 'contact_added' }),
    start: 's1',
    exitOnReply: true,
    steps: [send('s1', 's2'), wait('s2', 's3', 2), send('s3', null)],
  },
  {
    key: 'no_reply',
    name: 'Follow up when there is no reply',
    description:
      'Message a qualified lead; if they have not replied in 3 days, create a follow-up for the owner.',
    trigger: trig({ type: 'lifecycle_changed', lifecycle: 'qualified' }),
    start: 's1',
    exitOnReply: false,
    steps: [
      send('s1', 's2', 'whatsapp'),
      wait('s2', 's3', 3),
      {
        id: 's3',
        next: null,
        type: 'if',
        match: 'all',
        conditions: [{ kind: 'replied', value: '', negate: true }],
        yes: 's4',
        no: null,
      },
      {
        id: 's4',
        next: null,
        type: 'follow_up',
        text: 'No reply yet: call them',
        dueInDays: 0,
        assignee: 'owner',
      },
    ],
  },
  {
    key: 'click_hot',
    name: 'Mark clickers as engaged',
    description:
      'When someone clicks a campaign link, tag them “engaged” and let their owner know.',
    trigger: trig({ type: 'link_clicked' }),
    start: 's1',
    exitOnReply: false,
    steps: [
      {
        id: 's1',
        next: 's2',
        type: 'update_contact',
        lifecycle: null,
        addTags: ['engaged'],
        removeTags: [],
      },
      {
        id: 's2',
        next: null,
        type: 'notify',
        to: ['owner'],
        text: 'Clicked a link in your campaign',
      },
    ],
  },
  {
    key: 'reply_notify',
    name: 'Tell the owner about replies',
    description:
      'When a campaign gets a reply, notify the assigned executive (or assign one first).',
    trigger: trig({ type: 'replied' }),
    start: 's1',
    exitOnReply: false,
    steps: [
      {
        id: 's1',
        next: null,
        type: 'if',
        match: 'all',
        conditions: [{ kind: 'has_owner', value: '', negate: false }],
        yes: 's2',
        no: 's3',
      },
      { id: 's2', next: null, type: 'notify', to: ['owner'], text: 'Replied to your message' },
      { id: 's3', next: null, type: 'notify', to: [], text: 'Replied, and has no owner yet' },
    ],
  },
  {
    key: 'reengage',
    name: 'Win back quiet contacts',
    description:
      'When a contact has been quiet for 60 days, send a re-engagement message and tag them.',
    trigger: trig({ type: 'inactive', days: 60 }),
    start: 's1',
    exitOnReply: true,
    steps: [
      send('s1', 's2'),
      {
        id: 's2',
        next: null,
        type: 'update_contact',
        lifecycle: null,
        addTags: ['re-engagement'],
        removeTags: [],
      },
    ],
  },
  {
    key: 'customer_onboarding',
    name: 'Welcome new customers',
    description:
      'When a contact becomes a customer, send a thank-you, then a feedback request a week later.',
    trigger: trig({ type: 'lifecycle_changed', lifecycle: 'customer' }),
    start: 's1',
    exitOnReply: false,
    steps: [send('s1', 's2'), wait('s2', 's3', 7), send('s3', null)],
  },
  {
    key: 'new_registration',
    name: 'Welcome people who join SampConnect',
    description:
      'Send a welcome message with choices, wait for the answer, then give people who need help to your team.',
    trigger: trig({ type: 'joined' }),
    start: 's1',
    exitOnReply: false,
    steps: [
      send('s1', 's2', 'sampconnect'),
      { id: 's2', next: 's3', type: 'wait_reply', for: 'reply', amount: 2, unit: 'days' },
      {
        id: 's3',
        next: null,
        type: 'if',
        match: 'all',
        conditions: [{ kind: 'answer', value: 'I need help', negate: false }],
        yes: 's4',
        no: null,
      },
      { id: 's4', next: null, type: 'assign_chat', teamId: null, userId: null, priority: 'high' },
    ],
  },
  {
    key: 'new_connection',
    name: 'Thank new connections',
    description: 'When a connection is accepted, send an introduction on SampConnect.',
    trigger: trig({ type: 'connected' }),
    start: 's1',
    exitOnReply: true,
    steps: [send('s1', null, 'sampconnect')],
  },
  {
    key: 'website_lead',
    name: 'Turn website enquiries into leads',
    description:
      'Add everybody who writes from your website to the CRM and create a follow-up for tomorrow.',
    trigger: trig({ type: 'enquiry', enquiryFrom: 'website' }),
    start: 's1',
    exitOnReply: false,
    steps: [
      { id: 's1', next: 's2', type: 'add_to_crm', addTags: ['website'] },
      {
        id: 's2',
        next: null,
        type: 'follow_up',
        text: 'Ask whether their question was answered',
        dueInDays: 1,
        assignee: 'owner',
      },
    ],
  },
  {
    key: 'survey_follow_up',
    name: 'Follow up a survey that is not finished',
    description:
      'After a survey invitation, wait up to 3 days for them to finish; if they do not, send another message.',
    trigger: trig({ type: 'message_sent' }),
    start: 's1',
    exitOnReply: false,
    steps: [
      { id: 's1', next: 's2', type: 'wait_reply', for: 'finish', amount: 3, unit: 'days' },
      {
        id: 's2',
        next: null,
        type: 'if',
        match: 'all',
        conditions: [{ kind: 'finished', value: '', negate: true }],
        yes: 's3',
        no: null,
      },
      send('s3', null, 'sampconnect'),
    ],
  },
  {
    key: 'feedback',
    name: 'Ask for feedback after a chat',
    description: 'An hour after a conversation is resolved, ask how it went.',
    trigger: trig({ type: 'chat_resolved' }),
    start: 's1',
    exitOnReply: true,
    steps: [
      wait('s1', 's2', 1, 'hours'),
      {
        id: 's2',
        next: null,
        type: 'reply_chat',
        text: 'Hello {{first_name}}, did we solve your question? Your answer helps us to do better.',
        links: [],
      },
    ],
  },
  {
    key: 'birthday',
    name: 'Birthday greeting',
    description: 'Every year on their birthday, send a greeting at 9:00.',
    trigger: trig({ type: 'yearly_date' }),
    start: 's1',
    exitOnReply: true,
    steps: [send('s1', null)],
  },
];

/** Text of a condition, e.g. "Lifecycle is not Customer". */
export function conditionText(
  c: Condition,
  names: { audiences?: Map<string, string> } = {},
): string {
  const not = c.negate;
  switch (c.kind) {
    case 'lifecycle':
      return `Lifecycle ${not ? 'is not' : 'is'} ${LIFECYCLE_LABELS[c.value as LifecycleStage] ?? c.value}`;
    case 'tag':
      return `${not ? 'Does not have' : 'Has'} tag “${c.value}”`;
    case 'source':
      return `${not ? 'Did not come' : 'Came'} from ${c.value.replace('_', ' ')}`;
    case 'country':
      return `Country ${not ? 'is not' : 'is'} ${c.value}`;
    case 'consent':
      return `${not ? 'Not opted in' : 'Opted in'} on ${CHANNEL_GUIDES[c.value as ConsentChannel]?.label ?? c.value}`;
    case 'audience':
      return `${not ? 'Not in' : 'In'} list “${names.audiences?.get(c.value) ?? 'deleted list'}”`;
    case 'has_owner':
      return not ? 'Has no owner' : 'Has an owner';
    case 'replied':
      return not ? 'Has not replied' : 'Replied';
    case 'clicked':
      return not ? 'Has not clicked a link' : 'Clicked a link';
    case 'answer':
      return `${not ? 'Did not press' : 'Pressed'} “${c.value}”`;
    case 'finished':
      return not ? 'Has not finished' : 'Finished';
    case 'in_crm':
      return not ? 'Is not in the CRM' : 'Is in the CRM';
    case 'open_now':
      return not ? 'Your business is closed' : 'Your business is open';
  }
}

/** Business → Automation events for live refresh. */
export type AutomationChangedArea = 'workflows';

/** Names behind ids, for the summaries below (web and phone fill them from /options). */
export interface AutomationNames {
  stages?: Map<string, string>;
  broadcasts?: Map<string, string>;
  templates?: Map<string, string>;
  audiences?: Map<string, string>;
  people?: Map<string, string>;
  bots?: Map<string, string>;
  teams?: Map<string, string>;
  workflows?: Map<string, string>;
}

/** "Becomes customer", "Tagged “hot”"... */
export function workflowTriggerText(t: WorkflowTrigger, n: AutomationNames = {}): string {
  const base = TRIGGER_LABELS[t.type].label;
  const broadcast = `“${n.broadcasts?.get(t.broadcastId ?? '') ?? 'a broadcast'}”`;
  switch (t.type) {
    case 'contact_added':
      return t.sources.length
        ? `${base} from ${t.sources.map((s) => LEAD_SOURCE_LABELS[s]).join(', ')}`
        : base;
    case 'lifecycle_changed':
      return t.lifecycle ? `Becomes ${LIFECYCLE_LABELS[t.lifecycle].toLowerCase()}` : base;
    case 'tag_added':
      return t.tag ? `Tagged “${t.tag}”` : base;
    case 'deal_stage_changed':
      return t.stageId ? `A deal moves to ${n.stages?.get(t.stageId) ?? 'a stage'}` : base;
    case 'link_clicked':
      return t.broadcastId ? `Clicks a link in ${broadcast}` : base;
    case 'message_sent':
      return t.broadcastId ? `${broadcast} was sent to them` : base;
    case 'answered':
      return `${t.answer ? `Answers “${t.answer}”` : base}${t.broadcastId ? ` (${broadcast})` : ''}`;
    case 'finished':
      return t.broadcastId ? `Finishes ${broadcast}` : base;
    case 'enquiry':
    case 'asked_human':
    case 'chat_resolved':
      return t.enquiryFrom === 'any'
        ? base
        : `${base} (${ENQUIRY_CHANNEL_LABELS[t.enquiryFrom].toLowerCase().replace('sampconnect', 'SampConnect')})`;
    case 'order_status':
      return t.orderStatus
        ? `An order is ${ORDER_STATUS_LABELS[t.orderStatus].toLowerCase()}`
        : base;
    case 'booking_status':
      return t.bookingStatus
        ? `A booking: ${BOOKING_STEP_LABELS[t.bookingStatus].toLowerCase()}`
        : base;
    case 'feedback_given':
      return t.feedback === 'any'
        ? base
        : `Feedback from ${t.feedback === 'top' ? 'a happy' : 'an unhappy'} customer`;
    case 'bot_option':
      return `${t.answer ? `Presses “${t.answer}”` : base}${t.botId ? ` in “${n.bots?.get(t.botId) ?? 'a deleted chatbot'}”` : ''}`;
    case 'date':
      return `${TRIGGER_REPEAT_LABELS[t.repeat]}${t.audienceId ? ` for “${n.audiences?.get(t.audienceId) ?? 'a deleted audience'}”` : ''}`;
    case 'yearly_date':
      return `${YEARLY_DATE_LABELS[t.date]}${t.daysBefore ? `, ${t.daysBefore} day${t.daysBefore === 1 ? '' : 's'} before` : ''}, at ${t.time}`;
    case 'replied':
    case 'unsubscribed':
      return t.channel ? `${base} on ${CHANNEL_GUIDES[t.channel].label}` : base;
    case 'inactive':
      return `No activity for ${t.days} days`;
    default:
      return base;
  }
}

/** One line about a step: "Email “Welcome”", "2 days", "Replied"... */
export function workflowStepText(s: WorkflowStep, n: AutomationNames = {}): string {
  const person = (id: string) =>
    id === 'owner' ? 'the contact’s owner' : (n.people?.get(id) ?? 'someone');
  switch (s.type) {
    case 'send':
      return s.content
        .map(
          (c) =>
            `${CHANNEL_GUIDES[c.channel].label} “${n.templates?.get(c.templateId) ?? 'pick a template'}”`,
        )
        .join(', else ');
    case 'wait':
      return `${s.amount} ${s.amount === 1 ? s.unit.replace(/s$/, '') : s.unit}`;
    case 'if':
      return s.conditions
        .map((c) => conditionText(c, { audiences: n.audiences }))
        .join(s.match === 'all' ? ' and ' : ' or ');
    case 'update_contact':
      return [
        s.lifecycle ? `Lifecycle → ${LIFECYCLE_LABELS[s.lifecycle]}` : '',
        s.addTags.length ? `Tag ${s.addTags.join(', ')}` : '',
        s.removeTags.length ? `Untag ${s.removeTags.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
    case 'audience':
      return `${s.action === 'add' ? 'Add to' : 'Remove from'} “${n.audiences?.get(s.audienceId) ?? 'pick a list'}”`;
    case 'assign_owner':
      return `${s.userIds.length > 1 ? 'Take turns: ' : ''}${s.userIds.map(person).join(', ') || 'pick a teammate'}`;
    case 'follow_up':
      return `“${s.text}” for ${person(s.assignee)}, due ${s.dueInDays ? `in ${s.dueInDays}d` : 'today'}`;
    case 'wait_reply':
      return `${WAIT_FOR_LABELS[s.for]}, at most ${s.amount} ${s.amount === 1 ? s.unit.replace(/s$/, '') : s.unit}`;
    case 'reply_chat':
      return `“${s.text || 'write the message'}”`;
    case 'assign_chat':
      return [
        s.userId ? `To ${person(s.userId)}` : 'To whoever is free',
        s.teamId ? `team ${n.teams?.get(s.teamId) ?? 'deleted'}` : '',
        s.priority ? `${s.priority} priority` : '',
      ]
        .filter(Boolean)
        .join(' · ');
    case 'close_chat':
      return 'Marks their conversation resolved';
    case 'add_to_crm':
      return `As a lead${s.addTags.length ? `, tagged ${s.addTags.join(', ')}` : ''}`;
    case 'start_workflow':
      return `“${n.workflows?.get(s.workflowId) ?? 'pick a workflow'}”`;
    case 'webhook':
      return s.url || 'write the address';
    case 'notify':
      return `${s.to.map(person).join(', ') || 'pick someone'}: “${s.text}”`;
  }
}
