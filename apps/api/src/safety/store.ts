import type { Collection } from 'mongodb';
import type {
  SafetyAccountStatus,
  SafetyCaseStatus,
  SafetyCategory,
  SafetyContext,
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

/** One person's standing, per account (a linked work + network pair gets the same values). */
export interface SafetyAccountDoc {
  _id: string; // `${tenantId}:${userId}`
  tenantId: string;
  userId: string;
  name: string;
  email: string;
  points: number;
  /** Highest ladder level applied in the current points window (0 = none). */
  level: number;
  restrictions: SafetyRestrictionDoc;
  banned: { at: Date; by: string; caseNo: string | null; reason: string } | null;
  underReview: boolean;
  appealPending: boolean;
  reactivatedAt: Date | null;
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
  decision: 'block' | 'block_review' | 'allow_flag' | 'support' | 'report' | 'manual';
  category: SafetyCategory;
  severity: SafetySeverity;
  points: number;
  ruleIds: string[];
  excused: SafetyContext | null;
  caseNo: string | null;
  action: string;
}

export interface SafetyCaseDoc {
  _id: string;
  caseNo: string;
  source: 'auto' | 'report' | 'escalation' | 'ban_review' | 'support';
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
  message: string;
  status: 'pending' | 'accepted' | 'rejected';
  decisionNote: string;
  decidedBy: string | null;
  createdAt: Date;
  decidedAt: Date | null;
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
export function caseRef(prefix: 'SC' | 'AP'): string {
  let out = '';
  const bytes = crypto.getRandomValues(new Uint8Array(7));
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return `${prefix}-${out}`;
}
