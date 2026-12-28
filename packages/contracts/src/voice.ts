import { z } from 'zod';
import { NAV_SECTIONS } from './sections.js';

/**
 * Your Voice, the feedback and ideas hub (docs/your-voice.md). One private submission per
 * question, problem, idea or thank-you, with a reference, a status, a conversation and a history.
 * It is the same record as a Help center question (support.ts), so nothing is kept twice.
 *
 * A submission goes to the workspace's own team (`org`) or to the SampConnect team (`platform`).
 * Nothing in it is ever public. When its author allows it and the team approves, a separate,
 * cleaned copy appears in IdeaSphere (`VoiceIdea`): title, text, section and the name (or
 * "Anonymous"), never contact details, attachments or replies.
 */

// ─── what people send ───────────────────────────────────────────────────────

export const VOICE_KINDS = ['feedback', 'question', 'idea', 'issue', 'kudos'] as const;
export type VoiceKind = (typeof VOICE_KINDS)[number];

export const VOICE_KIND_INFO: Record<
  VoiceKind,
  { label: string; action: string; hint: string; ref: string }
> = {
  feedback: {
    label: 'Your Voice',
    action: 'Share your feedback',
    hint: 'Tell us what works and what could be better.',
    ref: 'FB',
  },
  question: {
    label: 'Ask Samp',
    action: 'Ask us anything',
    hint: 'How something works, a setting, a feature. Follow-ups stay in one place.',
    ref: 'QA',
  },
  idea: {
    label: 'Innovation Corner',
    action: 'Suggest a feature',
    hint: 'Describe what you would like to see in SampConnect.',
    ref: 'ID',
  },
  issue: {
    label: 'Report an Issue',
    action: 'Report a problem',
    hint: 'Something is broken, slow or looks wrong.',
    ref: 'IS',
  },
  kudos: {
    label: 'Kudos Corner',
    action: 'Say thank you',
    hint: 'Tell the team what you enjoy.',
    ref: 'KU',
  },
};

export interface VoiceCategory {
  id: string;
  label: string;
  kind: VoiceKind;
}
export const VOICE_CATEGORIES = [
  { id: 'general', label: 'General feedback', kind: 'feedback' },
  { id: 'feature', label: 'Feature request', kind: 'idea' },
  { id: 'idea', label: 'New idea', kind: 'idea' },
  { id: 'bug', label: 'Bug report', kind: 'issue' },
  { id: 'technical', label: 'Technical issue', kind: 'issue' },
  { id: 'uiux', label: 'UI/UX improvement', kind: 'feedback' },
  { id: 'performance', label: 'Performance issue', kind: 'issue' },
  { id: 'account', label: 'Account and login', kind: 'issue' },
  { id: 'security', label: 'Security concern', kind: 'issue' },
  { id: 'question', label: 'Question and enquiry', kind: 'question' },
  { id: 'appreciation', label: 'Appreciation', kind: 'kudos' },
  { id: 'other', label: 'Other', kind: 'feedback' },
] as const satisfies readonly VoiceCategory[];

/** What a problem is about ("Report an Issue"). */
export const VOICE_ISSUES = [
  { id: 'login', label: 'Login problem' },
  { id: 'messaging', label: 'Messaging' },
  { id: 'calls', label: 'Calls and video calls' },
  { id: 'files', label: 'Upload or download' },
  { id: 'overlap', label: 'Things overlap' },
  { id: 'layout', label: 'Wrong layout' },
  { id: 'slow', label: 'Slow performance' },
  { id: 'navigation', label: 'Broken navigation' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'other', label: 'Something else' },
] as const;
export type VoiceIssueType = (typeof VOICE_ISSUES)[number]['id'];
const ISSUE_IDS = VOICE_ISSUES.map((i) => i.id) as [VoiceIssueType, ...VoiceIssueType[]];

/** The part of the app a submission is about: every menu section, plus a few that have none. */
export const VOICE_SECTIONS: readonly { id: string; label: string }[] = [
  ...NAV_SECTIONS.filter((s) => !s.planned && s.id !== 'voice').map((s) => ({
    id: s.id,
    label: s.label,
  })),
  { id: 'status', label: 'Status updates' },
  { id: 'profile', label: 'Profile' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'search', label: 'Search' },
  { id: 'appearance', label: 'Themes and icons' },
  { id: 'settings', label: 'Settings and account' },
  { id: 'workspace', label: 'Workspace and admin' },
  { id: 'sign-in', label: 'Sign-in' },
  { id: 'phone-app', label: 'Phone app' },
  { id: 'desktop-app', label: 'Desktop app' },
];
export const voiceSectionLabel = (id: string | null | undefined): string | null =>
  (id && VOICE_SECTIONS.find((s) => s.id === id)?.label) || null;

/** The section a screen belongs to, for the feedback shortcut. Null when there is no match. */
export function voiceSectionOf(screen: string | null | undefined): string | null {
  if (!screen) return null;
  const alias: Record<string, string> = {
    'network-home': 'home',
    content: 'feed',
    recordings: 'vault',
    'call-records': 'calls',
    'scan-profile': 'profile',
    'settings-appearance': 'appearance',
    'settings-notifications': 'notifications',
    'settings-calls': 'calls',
    'settings-security': 'sign-in',
    'settings-threats': 'sign-in',
    admin: 'workspace',
    billing: 'workspace',
    branding: 'workspace',
    integrations: 'workspace',
    'apps-admin': 'apps',
    storage: 'vault',
    'chat-management': 'messages',
  };
  const id = alias[screen] ?? (screen.startsWith('settings') ? 'settings' : screen);
  return VOICE_SECTIONS.some((s) => s.id === id) ? id : null;
}

export const VOICE_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type VoicePriority = (typeof VOICE_PRIORITIES)[number];
export const VOICE_PRIORITY_LABELS: Record<VoicePriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

/** Who gets it: the workspace's own team, or the SampConnect team. */
export type VoiceRoute = 'org' | 'platform';

export const VOICE_STATUSES = [
  'open',
  'in_progress',
  'needs_info',
  'answered',
  'resolved',
  'closed',
] as const;
export type VoiceStatus = (typeof VOICE_STATUSES)[number];
export const VOICE_STATUS_LABELS: Record<VoiceStatus, string> = {
  open: 'Submitted',
  in_progress: 'Under review',
  needs_info: 'More info needed',
  answered: 'Answered',
  resolved: 'Resolved',
  closed: 'Closed',
};
export const isVoiceDone = (s: VoiceStatus) => s === 'resolved' || s === 'closed';

export const VOICE_TITLE_MAX = 140;
export const VOICE_TEXT_MAX = 6000;
export const VOICE_FILES_MAX = 8;
export const VOICE_COMMENT_MAX = 1500;

const ClientId = z.string().min(8).max(64);
const Id = z.string().min(1).max(64);
const Files = z.array(Id).max(VOICE_FILES_MAX).default([]);

/**
 * What the person chose to add about their device. The apps show every value before sending and
 * never add anything by themselves.
 */
export const VoiceDeviceSchema = z.object({
  browser: z.string().trim().max(120).nullish(),
  os: z.string().trim().max(120).nullish(),
  appVersion: z.string().trim().max(60).nullish(),
  device: z.string().trim().max(120).nullish(),
  screen: z.string().trim().max(40).nullish(),
});
export type VoiceDevice = z.output<typeof VoiceDeviceSchema>;

export const CreateVoiceSchema = z.object({
  /** Made on the device: sending the same one twice creates one submission (offline retries). */
  clientId: ClientId,
  categoryId: z.string().min(1).max(40),
  title: z.string().trim().min(3).max(VOICE_TITLE_MAX),
  /** Chat formatting markers (formatting.ts); empty is fine for a thank-you. */
  body: z.string().trim().max(VOICE_TEXT_MAX).default(''),
  route: z.enum(['org', 'platform']).default('platform'),
  sectionId: z.string().max(40).nullish(),
  featureId: z.string().max(40).nullish(),
  priority: z.enum(VOICE_PRIORITIES).default('normal'),
  issueType: z.enum(ISSUE_IDS).nullish(),
  /** The exact error text, when there was one. */
  errorText: z.string().trim().max(1000).nullish(),
  device: VoiceDeviceSchema.nullish(),
  attachmentIds: Files,
  /** Ideas and thank-yous only: the author allows a public copy once the team approves it. */
  share: z.enum(['private', 'named', 'anonymous']).default('private'),
});
export type CreateVoiceRequest = z.input<typeof CreateVoiceSchema>;

export const VoiceUploadSchema = z.object({
  route: z.enum(['org', 'platform']).default('platform'),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(120),
  sizeBytes: z
    .number()
    .int()
    .min(1)
    .max(1024 * 1024 * 1024),
});

export const VoiceReplySchema = z
  .object({
    clientId: ClientId,
    text: z.string().trim().max(VOICE_TEXT_MAX).default(''),
    attachmentIds: Files,
    /** Team only: this reply asks for more information. */
    needsInfo: z.boolean().default(false),
  })
  .refine((r) => r.text.length > 0 || r.attachmentIds.length > 0, 'Write something first');
export type VoiceReplyRequest = z.input<typeof VoiceReplySchema>;

/** The author: close, reopen, or change their mind about the public copy. */
export const UpdateMyVoiceSchema = z
  .object({
    status: z.enum(['open', 'resolved']).optional(),
    share: z.enum(['private', 'named', 'anonymous']).optional(),
  })
  .refine((b) => b.status || b.share, 'Nothing to change');
export type UpdateMyVoiceRequest = z.input<typeof UpdateMyVoiceSchema>;

export const VoiceRatingSchema = z.object({
  stars: z.number().int().min(1).max(5),
  helpful: z.boolean().nullish(),
  /** Did it solve what they came for? */
  solved: z.boolean().nullish(),
  comment: z.string().trim().max(1000).default(''),
  suggestion: z.string().trim().max(1000).default(''),
});
export type VoiceRatingRequest = z.input<typeof VoiceRatingSchema>;

// ─── what comes back ────────────────────────────────────────────────────────

export type VoiceSide = 'requester' | 'org' | 'platform';

export interface VoiceFile {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** A signed link for a while; null when the file was deleted. */
  url: string | null;
}

export interface VoiceReply {
  replyId: string;
  side: VoiceSide;
  authorId: string;
  authorName: string;
  text: string;
  files: VoiceFile[];
  /** The author's verdict on a team reply. */
  helpful: boolean | null;
  createdAt: string;
}

export const VOICE_EVENTS = [
  'submitted',
  'reply',
  'status',
  'assigned',
  'passed_on',
  'escalated',
  'merged',
  'priority',
  'category',
  'published',
  'unpublished',
  'rated',
] as const;
export type VoiceEventKind = (typeof VOICE_EVENTS)[number];
export interface VoiceEvent {
  kind: VoiceEventKind;
  side: VoiceSide;
  byName: string;
  /** Plain words for what it became ("Under review", "Asha Mehta"). */
  to: string | null;
  at: string;
}

export interface VoiceRating {
  stars: number;
  helpful: boolean | null;
  solved: boolean | null;
  comment: string;
  suggestion: string;
  at: string;
}

/** A submission in a list. */
export interface VoiceSummary {
  id: string;
  ref: string;
  clientId: string;
  kind: VoiceKind;
  categoryId: string;
  categoryLabel: string;
  title: string;
  /** The beginning of the text, without formatting markers. */
  excerpt: string;
  sectionId: string | null;
  route: VoiceRoute;
  status: VoiceStatus;
  priority: VoicePriority;
  escalated: boolean;
  requesterId: string;
  requesterName: string;
  /** The team member looking after it ("SampConnect team" for the author). */
  assigneeName: string | null;
  replyCount: number;
  latestReply: { side: VoiceSide; authorName: string; text: string; createdAt: string } | null;
  /** Something new from the other side. */
  unread: boolean;
  stars: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface VoiceSubmission extends VoiceSummary {
  body: string;
  issueType: VoiceIssueType | null;
  errorText: string | null;
  device: VoiceDevice | null;
  featureId: string | null;
  files: VoiceFile[];
  replies: VoiceReply[];
  events: VoiceEvent[];
  share: 'private' | 'named' | 'anonymous';
  /** The public copy: waiting for the team, live, or taken down. */
  idea: { ideaId: string; state: 'review' | 'live' | 'hidden'; stage: VoiceStage } | null;
  /** The submission this one was joined with. */
  mergedInto: { id: string; ref: string } | null;
  rating: VoiceRating | null;
  canRate: boolean;
  /** When the other side last opened it. */
  seenAt: string | null;
  responseTime: string | null;
}

/** What only the team sees. */
export interface VoiceDeskSubmission extends VoiceSubmission {
  requesterEmail: string;
  organizationName: string | null;
  department: string | null;
  assigneeId: string | null;
  notes: { noteId: string; authorName: string; text: string; createdAt: string }[];
  /** Other submissions joined into this one. */
  merged: { id: string; ref: string; title: string }[];
}

export interface VoicePage<T> {
  items: T[];
  next: string | null;
}

export const VoiceListQuerySchema = z.object({
  kind: z.enum(VOICE_KINDS).optional(),
  status: z.enum([...VOICE_STATUSES, 'active', 'done', 'all'] as const).default('all'),
  q: z.string().trim().max(120).optional(),
  cursor: z.string().max(80).optional(),
});

/** GET /v1/voice/me: everything the hub's first screen needs. */
export interface VoiceHome {
  me: { name: string; email: string; workspace: string | null; department: string | null };
  /** Personal accounts have no workspace team. */
  routes: VoiceRoute[];
  rules: Partial<Record<VoiceRoute, VoiceRules>>;
  counts: {
    total: number;
    byKind: Record<VoiceKind, number>;
    open: number;
    resolved: number;
    /** Replies from the team, all together. */
    responses: number;
    unread: number;
  };
  /** They may open the workspace's team desk. */
  desk: boolean;
  /** The desk's settings, analytics and moderation. */
  manage: boolean;
  /** Waiting for the team (only with `desk`). */
  deskOpen: number;
  ideas: boolean;
  prefs: VoicePrefs;
}

export const VoicePrefsSchema = z.object({ email: z.boolean() });
/** Email copies of confirmations, answers and status changes; the bell has its own settings. */
export type VoicePrefs = z.output<typeof VoicePrefsSchema>;

/** The part of the settings the person writing needs. */
export interface VoiceRules {
  canSubmit: boolean;
  categories: VoiceCategory[];
  files: VoiceFileRules;
  responseTime: string | null;
}

// ─── the team's desk ────────────────────────────────────────────────────────

export const VoiceDeskQuerySchema = z.object({
  status: z.enum([...VOICE_STATUSES, 'active', 'done', 'all'] as const).default('active'),
  kind: z.enum(VOICE_KINDS).optional(),
  categoryId: z.string().max(40).optional(),
  priority: z.enum(VOICE_PRIORITIES).optional(),
  /** A person's id, `me` or `none`. */
  assignee: z.string().max(64).optional(),
  escalated: z.enum(['1']).optional(),
  /** A reference, words of the title, or the person's name or email. */
  q: z.string().trim().max(120).optional(),
  cursor: z.string().max(80).optional(),
});
export type VoiceDeskQuery = z.input<typeof VoiceDeskQuerySchema>;

export const UpdateVoiceSchema = z
  .object({
    status: z.enum(VOICE_STATUSES).optional(),
    priority: z.enum(VOICE_PRIORITIES).optional(),
    categoryId: z.string().min(1).max(40).optional(),
    assigneeId: Id.nullable().optional(),
    escalated: z.boolean().optional(),
    /** Workspace team only: pass it on to the SampConnect team. */
    route: z.literal('platform').optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), 'Nothing to change');
export type UpdateVoiceRequest = z.input<typeof UpdateVoiceSchema>;

export const VoiceNoteSchema = z.object({
  clientId: ClientId,
  text: z.string().trim().min(1).max(VOICE_TEXT_MAX),
});
/** Join a duplicate into the submission with this reference. */
export const MergeVoiceSchema = z.object({ intoRef: z.string().trim().min(4).max(20) });

export interface VoicePerson {
  userId: string;
  name: string;
}

export interface VoiceAnalytics {
  days: number;
  total: number;
  open: number;
  resolved: number;
  /** From sending to the first answer; null until something was answered. */
  avgFirstResponseMs: number | null;
  answered: number;
  byKind: { kind: VoiceKind; count: number }[];
  sections: { sectionId: string; count: number }[];
  /** What problem reports are about. */
  issues: { issueType: VoiceIssueType; count: number }[];
  /** Public ideas by supporting votes. Never mixed with the satisfaction ratings. */
  topIdeas: { ideaId: string; title: string; votes: number; stage: VoiceStage }[];
  ratings: {
    count: number;
    average: number | null;
    byStars: [number, number, number, number, number];
  };
  daily: { date: string; received: number; resolved: number }[];
}

// ─── settings (each workspace's own, and SampConnect's in the console) ──────

export const VoiceFileRulesSchema = z.object({
  images: z.boolean().default(true),
  video: z.boolean().default(true),
  documents: z.boolean().default(true),
  maxMb: z.number().int().min(1).max(200).default(25),
});
export type VoiceFileRules = z.output<typeof VoiceFileRulesSchema>;

export const VOICE_TEMPLATE_KINDS = ['received', 'reply', 'status'] as const;
export type VoiceTemplateKind = (typeof VOICE_TEMPLATE_KINDS)[number];
/** The words of notifications and emails. {name} {ref} {title} {status} are filled in. */
export const VOICE_TEMPLATE_DEFAULTS: Record<VoiceTemplateKind, string> = {
  received: 'We received “{title}”. Your reference is {ref}.',
  reply: 'There is a new answer to “{title}” ({ref}).',
  status: '“{title}” ({ref}) is now: {status}.',
};
export function voiceTemplate(
  text: string,
  v: { name: string; ref: string; title: string; status: string },
): string {
  return text.replace(/\{(name|ref|title|status)\}/g, (_, k: keyof typeof v) => v[k]);
}

const Template = z.string().trim().max(300).default('');
export const VoiceSettingsSchema = z.object({
  whoCanSubmit: z.enum(['everyone', 'members', 'admins']).default('everyone'),
  /** People may see this team's part of IdeaSphere. */
  ideas: z.boolean().default(true),
  comments: z.boolean().default(true),
  /** Categories switched off, and own ones. */
  hiddenCategories: z.array(z.string().max(40)).max(40).default([]),
  customCategories: z
    .array(
      z.object({
        id: z.string().regex(/^c-[a-z0-9-]{1,36}$/),
        label: z.string().trim().min(2).max(40),
        kind: z.enum(VOICE_KINDS),
      }),
    )
    .max(20)
    .default([]),
  files: VoiceFileRulesSchema.prefault({}),
  /** Notifications in the app; each person's own settings still apply. */
  notify: z
    .object({
      received: z.boolean().default(true),
      reply: z.boolean().default(true),
      status: z.boolean().default(true),
      team: z.boolean().default(true),
      ideas: z.boolean().default(true),
    })
    .prefault({}),
  email: z
    .object({
      received: z.boolean().default(true),
      reply: z.boolean().default(true),
      status: z.boolean().default(false),
    })
    .prefault({}),
  templates: z.object({ received: Template, reply: Template, status: Template }).prefault({}),
  /** Shown to people only when set, e.g. "Usually within 2 working days". */
  responseTime: z.string().trim().max(80).default(''),
  askRating: z.boolean().default(true),
  /** Members who answer submissions without being admins (workspaces only). */
  agentIds: z.array(Id).max(50).default([]),
});
export type VoiceSettings = z.output<typeof VoiceSettingsSchema>;
export const DEFAULT_VOICE_SETTINGS: VoiceSettings = VoiceSettingsSchema.parse({});

/** The categories people can choose with these settings. */
export function voiceCategories(
  s: Pick<VoiceSettings, 'hiddenCategories' | 'customCategories'>,
): VoiceCategory[] {
  return [...VOICE_CATEGORIES, ...s.customCategories].filter(
    (c) => !s.hiddenCategories.includes(c.id),
  );
}

const DOCS = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);
const EXTENSIONS: Record<string, readonly string[]> = {
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/gif': ['gif'],
  'image/webp': ['webp'],
  'image/heic': ['heic'],
  'image/avif': ['avif'],
  'video/mp4': ['mp4', 'm4v'],
  'video/webm': ['webm'],
  'video/quicktime': ['mov'],
  'application/pdf': ['pdf'],
  'text/plain': ['txt', 'log'],
  'text/csv': ['csv'],
  'application/msword': ['doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  'application/vnd.ms-excel': ['xls', 'csv'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['pptx'],
};

/** Why a file can't be added, in plain words; null when it can. Same rule in the apps and API. */
export function voiceFileRefusal(
  f: { fileName: string; mimeType: string; sizeBytes: number },
  rules: VoiceFileRules,
): string | null {
  const type = f.mimeType.toLowerCase().split(';')[0]!.trim();
  const group = type.startsWith('image/')
    ? 'images'
    : type.startsWith('video/')
      ? 'video'
      : DOCS.has(type)
        ? 'documents'
        : null;
  const ext = f.fileName.toLowerCase().split('.').pop() ?? '';
  // The name has to match the type, so a program can't be sent as a picture.
  if (!group || !EXTENSIONS[type]?.includes(ext))
    return 'Pictures, videos, PDF, Office and text files can be added.';
  if (!rules[group])
    return `${{ images: 'Pictures', video: 'Videos', documents: 'Documents' }[group]} can’t be added here.`;
  if (f.sizeBytes > rules.maxMb * 1024 * 1024) return `Files can be up to ${rules.maxMb} MB.`;
  return null;
}

// ─── IdeaSphere ─────────────────────────────────────────────────────────────

export const VOICE_STAGES = [
  'new',
  'under_review',
  'planned',
  'in_development',
  'testing',
  'released',
  'not_planned',
] as const;
export type VoiceStage = (typeof VOICE_STAGES)[number];
export const VOICE_STAGE_LABELS: Record<VoiceStage, string> = {
  new: 'Newly submitted',
  under_review: 'Under review',
  planned: 'Planned',
  in_development: 'In development',
  testing: 'Testing',
  released: 'Released',
  not_planned: 'Not planned',
};

export const VOICE_REACTIONS = ['👍', '❤️', '🎉', '💡', '👏'] as const;
export type VoiceReaction = (typeof VOICE_REACTIONS)[number];

export const VOICE_IDEA_VIEWS = [
  { id: 'trending', label: 'Trending' },
  { id: 'top', label: 'Most supported' },
  { id: 'recent', label: 'Recently submitted' },
  { id: 'review', label: 'Under consideration' },
  { id: 'planned', label: 'Planned' },
  { id: 'released', label: 'Recently released' },
  { id: 'following', label: 'Following' },
] as const;
export type VoiceIdeaView = (typeof VOICE_IDEA_VIEWS)[number]['id'];

export const VoiceIdeasQuerySchema = z.object({
  type: z.enum(['idea', 'kudos']).default('idea'),
  view: z
    .enum(VOICE_IDEA_VIEWS.map((v) => v.id) as [VoiceIdeaView, ...VoiceIdeaView[]])
    .default('trending'),
  sectionId: z.string().max(40).optional(),
  q: z.string().trim().max(120).optional(),
  cursor: z.string().max(80).optional(),
});

export interface VoiceIdea {
  ideaId: string;
  type: 'idea' | 'kudos';
  /** `org`: only this workspace sees it. `all`: everyone on SampConnect. */
  scope: 'org' | 'all';
  title: string;
  description: string;
  sectionId: string | null;
  /** Null when the author chose to stay anonymous. */
  authorName: string | null;
  mine: boolean;
  stage: VoiceStage;
  /** What the team says about it. */
  teamNote: string;
  votes: number;
  followers: number;
  comments: number;
  reactions: Partial<Record<VoiceReaction, number>>;
  me: { vote: boolean; follow: boolean; reaction: VoiceReaction | null };
  createdAt: string;
  stageAt: string;
  canComment: boolean;
}

export const VoiceIdeaMeSchema = z.object({
  vote: z.boolean().optional(),
  follow: z.boolean().optional(),
  reaction: z.enum(VOICE_REACTIONS).nullable().optional(),
});
export type VoiceIdeaMe = z.input<typeof VoiceIdeaMeSchema>;

export const VoiceCommentSchema = z.object({
  clientId: ClientId,
  text: z.string().trim().min(1).max(VOICE_COMMENT_MAX),
});
export interface VoiceComment {
  commentId: string;
  authorName: string;
  /** Written by the team that looks after the idea. */
  team: boolean;
  mine: boolean;
  text: string;
  createdAt: string;
}

export const VOICE_REPORT_REASONS = {
  spam: 'Spam or advertising',
  abuse: 'Rude or hurtful',
  private: 'Shows private information',
  duplicate: 'Same as another idea',
  other: 'Something else',
} as const;
export type VoiceReportReason = keyof typeof VOICE_REPORT_REASONS;
export const VoiceReportSchema = z.object({
  reason: z.enum(Object.keys(VOICE_REPORT_REASONS) as [VoiceReportReason, ...VoiceReportReason[]]),
  commentId: Id.nullish(),
});

/** The team's view of ideas: waiting, live, reported, turned down or hidden. */
export const VOICE_MODERATION_VIEWS = ['review', 'live', 'reported', 'hidden'] as const;
export type VoiceModerationView = (typeof VOICE_MODERATION_VIEWS)[number];
export interface VoiceModerationItem {
  idea: VoiceIdea;
  state: 'review' | 'live' | 'hidden';
  submissionId: string;
  ref: string;
  /** The team always knows who wrote it, also when it is anonymous in public. */
  requesterName: string;
  reports: { reason: VoiceReportReason; comment: { commentId: string; text: string } | null }[];
}
export const ModerateIdeaSchema = z
  .object({
    state: z.enum(['live', 'hidden']).optional(),
    stage: z.enum(VOICE_STAGES).optional(),
    teamNote: z.string().trim().max(600).optional(),
    /** Fix wording or remove private details before it goes public. */
    title: z.string().trim().min(3).max(VOICE_TITLE_MAX).optional(),
    description: z.string().trim().max(VOICE_TEXT_MAX).optional(),
    clearReports: z.literal(true).optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), 'Nothing to change');
export type ModerateIdeaRequest = z.input<typeof ModerateIdeaSchema>;

/** Email addresses, phone numbers and links with tokens never go public. */
export function voicePublicText(text: string): string {
  return text
    .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, '[email removed]')
    .replace(
      /(?<![\p{L}\p{N}])\+?\d(?:(?:[ \u00a0.-]| ?\(|\)[ -]?)?\d){8,14}(?![\p{L}\p{N}])/gu,
      '[number removed]',
    );
}

/** Live: an idea or the settings changed; lists showing it refetch. */
export interface VoiceChangedEvent {
  ideaId?: string;
  area: 'ideas' | 'settings';
}

/** Reference numbers: letters and digits that can't be mixed up when read aloud. */
export const VOICE_REF = /^[A-Z]{2}-[2-9A-HJ-NP-Z]{6}$/;
