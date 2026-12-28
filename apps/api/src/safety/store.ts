import type { Collection } from 'mongodb';
import type {
  SafetyAccountStatus,
  SafetyAppealStatus,
  SafetyCaseSource,
  SafetyCaseStatus,
  SafetyCategory,
  SafetyContext,
  SafetyHiddenKind,
  SafetyMatch,
  SafetyPriority,
  SafetyReportReason,
  SafetyReportTarget,
  SafetyRuleInput,
  SafetySeverity,
  SafetySurface,
} from '@sampledge/contracts';
import { TenantDb } from '../database/tenant-db.js';

/**
 * Platform safety collections (docs/safety.md → Data). They are platform-wide, not per
 * workspace: the Console owns them, and one person's standing follows them everywhere.
 */
export interface SafetyTermDoc {
  _id: string;
  term: string;
  language: string;
  category: SafetyCategory;
  severity: SafetySeverity;
  contextSensitive: boolean;
  targeted: boolean;
  exact: boolean;
  support: boolean;
  /** Missing on terms from before this flag existed. */
  ambiguous?: boolean;
  variants: string[];
  enabled: boolean;
  note: string;
  source: 'seed' | 'console' | 'workspace';
  /** Workspace-only terms (add-only); null = everywhere. */
  tenantId: string | null;
  /** Lower-cased term for duplicate checks and search. */
  key: string;
  updatedAt: Date;
  updatedBy: string | null;
}

export interface SafetyRuleDoc extends Required<Omit<SafetyRuleInput, 'groups' | 'surfaces'>> {
  _id: string;
  groups: string[][];
  surfaces: SafetySurface[];
  source: 'seed' | 'console' | 'workspace';
  tenantId: string | null;
  updatedAt: Date;
  updatedBy: string | null;
}

export interface SafetyAllowDoc {
  _id: string;
  phrase: string;
  language: string;
  note: string;
  updatedAt: Date;
  updatedBy: string | null;
}

/** Seed ids a Console admin deleted: never re-added on upgrade. */
export interface SafetyTombstoneDoc {
  _id: string;
  at: Date;
}

export interface SafetyRestrictionDoc {
  publishUntil: Date | null;
  messageUntil: Date | null;
  suspendedUntil: Date | null;
}

/** A suspension: nothing of SampConnect opens while it is active (enforcement.ts → lockActive). */
export interface SafetyLockDoc {
  kind: 'suspension' | 'critical' | 'manual' | 'review';
  at: Date;
  /** null = no end date. */
  until: Date | null;
  /** How it ends, fixed when it starts: later settings changes don't touch running ones. */
  restore: 'console' | 'auto';
  category: SafetyCategory;
  severity: SafetySeverity;
  caseNo: string | null;
  by: string;
  /** The account it was put on; linked accounts carry a copy. */
  owner: string;
  /** The Console was told that the time is over. */
  dueToldAt: Date | null;
}

/** One person's standing, per account (a linked work + network pair gets the same values). */
export interface SafetyAccountDoc {
  _id: string; // `${tenantId}:${userId}`
  tenantId: string;
  userId: string;
  name: string;
  email: string;
  /** Counted violations (strikes) in the current window. */
  points: number;
  /** Missing on accounts from before the three stages. */
  lock?: SafetyLockDoc | null;
  /** Every suspension, for "how many already". */
  suspendedAt?: Date[];
  /** Strikes before this don't count (a mistake was put right). */
  resetAt?: Date | null;
  restrictions: SafetyRestrictionDoc;
  banned: { at: Date; by: string; caseNo: string | null; reason: string } | null;
  underReview: boolean;
  appealPending: boolean;
  reactivatedAt: Date | null;
  /** When messaging or publishing was limited last. */
  restrictedAt?: Date | null;
  /** The last time SampConnect gave the account back. */
  restoredAt?: Date | null;
  /** The reason other people may read, approved by a Console Admin. */
  disclosed?: SafetyCategory | null;
  /** Who was told about the restriction: they also hear that it ended. */
  told?: string[];
  /** Announcements that name this account: they end when it is given back. */
  announced?: string[];
  lastViolationAt: Date | null;
  violations: number;
  updatedAt: Date;
}

export interface SafetyViolationDoc {
  _id: string;
  tenantId: string;
  userId: string;
  at: Date;
  surface: SafetySurface;
  decision: 'block' | 'block_review' | 'hold' | 'allow_flag' | 'support' | 'report' | 'manual';
  category: SafetyCategory;
  severity: SafetySeverity;
  points: number;
  /** Counts towards a suspension. Missing on violations from before the three stages. */
  strike?: boolean;
  /** Certain but mild; several in a day become a strike. */
  mild?: boolean;
  language?: string | null;
  ruleIds: string[];
  excused: SafetyContext | null;
  /** The text of a counted violation, encrypted. Only revealed on request, audited. */
  evidence?: string | null;
  caseNo: string | null;
  action: string;
  /** Which warning this violation brought, and when the person acknowledged it. */
  warning?: number | null;
  acknowledgedAt?: Date | null;
  /** Taken back by a reviewer: kept, but it no longer counts. */
  dismissed?: { at: Date; by: string; note: string } | null;
}

export interface SafetyCaseDoc {
  _id: string;
  caseNo: string;
  source: SafetyCaseSource;
  status: SafetyCaseStatus;
  priority: SafetyPriority;
  category: SafetyCategory;
  severity: SafetySeverity;
  surface: SafetySurface | null;
  subject: { tenantId: string; userId: string } | null;
  reporters: { tenantId: string; userId: string; at: Date }[];
  target: { type: SafetyReportTarget | 'submission'; id: string | null };
  /** Same target reported again joins this case. */
  targetKey: string | null;
  matches: SafetyMatch[];
  contexts: SafetyContext[];
  reason: SafetyReportReason | null;
  details: string;
  /** Encrypted copy of the text (SETTINGS_ENCRYPTION_KEY). Only revealed on request, audited. */
  evidence: string | null;
  evidenceHash: string | null;
  files: { name: string; type: string; size: number }[];
  /** Child safety evidence is kept until a Console admin clears it. */
  legalHold: boolean;
  evidenceExpiresAt: Date | null;
  networkReportId: string | null;
  /** Held text: what to allow when the case is approved. */
  releaseId?: string | null;
  /** The file this case is about. */
  media?: { tenantId: string; attachmentId: string; why: string } | null;
  history: { at: Date; by: string; action: string; note: string }[];
  createdAt: Date;
  updatedAt: Date;
}

export interface SafetyAppealDoc {
  _id: string;
  appealNo: string;
  tenantId: string;
  userId: string;
  caseNo: string | null;
  enforcement: SafetyAccountStatus;
  category?: SafetyCategory | null;
  message: string;
  status: SafetyAppealStatus;
  thread: { at: Date; from: 'person' | 'console'; by: string; text: string; files: string[] }[];
  updatedAt: Date;
  decisionNote: string;
  decidedBy: string | null;
  createdAt: Date;
  decidedAt: Date | null;
}

/** A screenshot or document sent with an appeal. Only the Console and its sender can open it. */
export interface SafetyAppealFileDoc {
  _id: string;
  tenantId: string;
  userId: string;
  /** null until the appeal or answer it belongs to is sent. */
  appealId: string | null;
  name: string;
  type: string;
  size: number;
  key: string;
  createdAt: Date;
}

/** Opens the appeal page of one account, nothing else. Only a hash is kept. */
export interface SafetyTokenDoc {
  _id: string;
  tenantId: string;
  userId: string;
  expiresAt: Date;
}

/** A held text the Console allowed for one person. */
export interface SafetyReleaseDoc {
  _id: string;
  expiresAt: Date;
}

/** A file a reviewer blocked; `_id` is its SHA-256. Nothing of the file itself is kept here. */
export interface SafetyMediaDoc {
  _id: string;
  prints: string[];
  category: SafetyCategory;
  severity: SafetySeverity;
  caseNo: string | null;
  at: Date;
}

export interface SafetyAuditDoc {
  _id: string;
  at: Date;
  action: string;
  actor: {
    kind: 'system' | 'console' | 'workspace' | 'user';
    tenantId: string | null;
    userId: string | null;
    name: string;
  };
  subject: { tenantId: string; userId: string; name: string } | null;
  workspaceId: string | null;
  caseNo: string | null;
  reportId: string | null;
  category: SafetyCategory | null;
  ruleId: string | null;
  prevStatus: string | null;
  newStatus: string | null;
  note: string;
  evidenceRef: string | null;
  appealStatus: string | null;
}

export interface SafetyVersionDoc {
  _id: number;
  at: Date;
  by: string;
  summary: string;
}

/**
 * Something that was hidden from the people it was meant for (docs/safety.md → Your Safety
 * Matters). Who, where and what kind; never the content, its name or a preview.
 */
export interface SafetyIncidentDoc {
  _id: string;
  /** SI-…, the same for everyone it was meant for. */
  reference: string;
  tenantId: string;
  senderId: string;
  conversationId: string | null;
  /** Meant for one person: a direct chat, or a comment on their post. */
  direct: boolean;
  surface: SafetySurface;
  category: SafetyCategory;
  severity: SafetySeverity;
  hidden: SafetyHiddenKind;
  violations: string[];
  caseNo: string | null;
  count: number;
  to: {
    userId: string;
    state: 'new' | 'seen';
    blocked: boolean;
    /** The case number of their report. */
    reported: string | null;
  }[];
  /** A reviewer took the violation back. */
  withdrawn: boolean;
  createdAt: Date;
  /** The last attempt that counted here. */
  at: Date;
}

export function safetyCollections(db: TenantDb) {
  const raw = db.raw;
  return {
    terms: raw.collection<SafetyTermDoc>('safety_terms') as Collection<SafetyTermDoc>,
    rules: raw.collection<SafetyRuleDoc>('safety_rules') as Collection<SafetyRuleDoc>,
    allow: raw.collection<SafetyAllowDoc>('safety_allow') as Collection<SafetyAllowDoc>,
    tombstones: raw.collection<SafetyTombstoneDoc>(
      'safety_tombstones',
    ) as Collection<SafetyTombstoneDoc>,
    accounts: raw.collection<SafetyAccountDoc>('safety_accounts') as Collection<SafetyAccountDoc>,
    violations: raw.collection<SafetyViolationDoc>(
      'safety_violations',
    ) as Collection<SafetyViolationDoc>,
    cases: raw.collection<SafetyCaseDoc>('safety_cases') as Collection<SafetyCaseDoc>,
    appeals: raw.collection<SafetyAppealDoc>('safety_appeals') as Collection<SafetyAppealDoc>,
    appealFiles: raw.collection<SafetyAppealFileDoc>(
      'safety_appeal_files',
    ) as Collection<SafetyAppealFileDoc>,
    tokens: raw.collection<SafetyTokenDoc>('safety_tokens') as Collection<SafetyTokenDoc>,
    releases: raw.collection<SafetyReleaseDoc>('safety_releases') as Collection<SafetyReleaseDoc>,
    media: raw.collection<SafetyMediaDoc>('safety_media') as Collection<SafetyMediaDoc>,
    incidents: raw.collection<SafetyIncidentDoc>(
      'safety_incidents',
    ) as Collection<SafetyIncidentDoc>,
    audit: raw.collection<SafetyAuditDoc>('safety_audit') as Collection<SafetyAuditDoc>,
    versions: raw.collection<SafetyVersionDoc>(
      'safety_policy_versions',
    ) as Collection<SafetyVersionDoc>,
  };
}
export type SafetyCollections = ReturnType<typeof safetyCollections>;

export const accountId = (tenantId: string, userId: string) => `${tenantId}:${userId}`;

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Short, readable reference such as SC-7K2M9Q (no 0/O or 1/I). */
export function caseRef(prefix: 'SC' | 'AP' | 'SI'): string {
  let out = '';
  const bytes = crypto.getRandomValues(new Uint8Array(7));
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return `${prefix}-${out}`;
}
