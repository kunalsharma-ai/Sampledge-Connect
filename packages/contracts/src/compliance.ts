import { z } from 'zod';

/**
 * Security & Compliance (docs/compliance.md).
 *
 * Three separate capabilities that work together:
 *  1. Encryption: every workspace has its own data keys (AES-256-GCM), wrapped by a master
 *     key that is never stored with the data.
 *  2. Retention and recovery: an encrypted, hash-chained archive of every message version,
 *     encrypted backups, verified restore, retention limits and legal holds.
 *  3. Legal disclosure: evidence exports only through a documented request and two-person
 *     approval, with hashes, a signed manifest and a chain of custody.
 *
 * Access is separate from the ordinary workspace roles. The workspace owner has every
 * compliance permission; nobody else has any until the owner grants a compliance role.
 * Organization admins get nothing automatically.
 */

export const COMPLIANCE_PERMISSIONS = [
  /** See the Security & Compliance area (status only, never message content). */
  'compliance.view',
  /** Read and verify the tamper-evident audit log. */
  'compliance.audit',
  /** Place and release legal holds. */
  'compliance.holds',
  /** Change retention periods. */
  'compliance.retention',
  /** Ask for an evidence export (it still needs someone else's approval). */
  'compliance.export.request',
  /** Approve or reject someone else's evidence export. */
  'compliance.export.approve',
  /** Run backups, verify them and restore conversations. */
  'compliance.backups',
  /** Rotate the workspace's encryption keys. */
  'compliance.keys',
  /** Record and update security incidents. */
  'compliance.incidents',
] as const;
export type CompliancePermission = (typeof COMPLIANCE_PERMISSIONS)[number];

export const COMPLIANCE_ROLES = ['compliance_officer', 'legal_officer', 'security_admin'] as const;
export type ComplianceRole = (typeof COMPLIANCE_ROLES)[number];

export const COMPLIANCE_ROLE_GRANTS: Record<ComplianceRole, readonly CompliancePermission[]> = {
  compliance_officer: [
    'compliance.view',
    'compliance.audit',
    'compliance.holds',
    'compliance.retention',
    'compliance.export.request',
    'compliance.export.approve',
    'compliance.incidents',
  ],
  legal_officer: [
    'compliance.view',
    'compliance.holds',
    'compliance.export.request',
    'compliance.export.approve',
  ],
  security_admin: [
    'compliance.view',
    'compliance.audit',
    'compliance.backups',
    'compliance.keys',
    'compliance.incidents',
  ],
};

export const COMPLIANCE_ROLE_INFO: Record<ComplianceRole, { label: string; description: string }> =
  {
    compliance_officer: {
      label: 'Compliance officer',
      description:
        'Audit log, legal holds, retention, incidents, and asking for or approving evidence exports.',
    },
    legal_officer: {
      label: 'Legal officer',
      description: 'Legal holds, and asking for or approving evidence exports.',
    },
    security_admin: {
      label: 'Security administrator',
      description: 'Encryption keys, backups and restore, audit log and incidents.',
    },
  };

export const COMPLIANCE_PERMISSION_INFO: Record<CompliancePermission, string> = {
  'compliance.view': 'See the Security & Compliance area',
  'compliance.audit': 'Read and verify the audit log',
  'compliance.holds': 'Place and release legal holds',
  'compliance.retention': 'Change retention periods',
  'compliance.export.request': 'Ask for evidence exports',
  'compliance.export.approve': 'Approve other people’s evidence exports',
  'compliance.backups': 'Run backups and restore conversations',
  'compliance.keys': 'Rotate encryption keys',
  'compliance.incidents': 'Record security incidents',
};

/** Everything a person may do in the compliance area, given their role and grants. */
export function compliancePermissionsFor(
  tenantRole: string,
  roles: readonly ComplianceRole[] = [],
  extra: readonly CompliancePermission[] = [],
): CompliancePermission[] {
  if (tenantRole === 'owner') return [...COMPLIANCE_PERMISSIONS];
  const set = new Set<CompliancePermission>(extra);
  for (const r of roles) for (const p of COMPLIANCE_ROLE_GRANTS[r]) set.add(p);
  return COMPLIANCE_PERMISSIONS.filter((p) => set.has(p));
}

// ─── people & roles ─────────────────────────────────────────────────────────

export const SetComplianceGrantSchema = z.object({
  roles: z.array(z.enum(COMPLIANCE_ROLES)).max(COMPLIANCE_ROLES.length),
  permissions: z
    .array(z.enum(COMPLIANCE_PERMISSIONS))
    .max(COMPLIANCE_PERMISSIONS.length)
    .default([]),
  note: z.string().trim().max(500).default(''),
});
export type SetComplianceGrant = z.infer<typeof SetComplianceGrantSchema>;

export interface ComplianceGrant {
  userId: string;
  displayName: string;
  email: string;
  tenantRole: string;
  roles: ComplianceRole[];
  permissions: CompliancePermission[];
  /** roles + permissions, resolved. */
  effective: CompliancePermission[];
  grantedBy: string | null;
  grantedAt: string | null;
  note: string;
}

/** GET /v1/compliance/me */
export interface ComplianceMe {
  permissions: CompliancePermission[];
  roles: ComplianceRole[];
  owner: boolean;
}

// ─── scope (holds and exports) ──────────────────────────────────────────────

export const ComplianceScopeSchema = z
  .object({
    /** Whole workspace. */
    all: z.boolean().default(false),
    conversationIds: z.array(z.string().min(1).max(64)).max(500).default([]),
    /** Every conversation these people took part in (their own messages and what they received). */
    userIds: z.array(z.string().min(1).max(64)).max(200).default([]),
    from: z.iso.datetime().nullable().default(null),
    to: z.iso.datetime().nullable().default(null),
  })
  .refine((s) => s.all || s.conversationIds.length > 0 || s.userIds.length > 0, {
    message: 'Choose the whole workspace, conversations or people',
  })
  .refine((s) => !s.from || !s.to || s.from <= s.to, { message: '"From" must be before "to"' });
export type ComplianceScope = z.infer<typeof ComplianceScopeSchema>;

// ─── legal holds ────────────────────────────────────────────────────────────

export const CreateLegalHoldSchema = z.object({
  name: z.string().trim().min(2).max(120),
  /** Why the hold is needed. */
  reason: z.string().trim().min(5).max(2000),
  /** Court order, notice, case or internal matter number. */
  authorityReference: z.string().trim().min(2).max(200),
  scope: ComplianceScopeSchema,
  /** Optional review date; the hold does not end by itself. */
  reviewOn: z.iso.datetime().nullable().default(null),
});
export type CreateLegalHold = z.infer<typeof CreateLegalHoldSchema>;

export const ReleaseLegalHoldSchema = z.object({
  reason: z.string().trim().min(5).max(2000),
  authorityReference: z.string().trim().max(200).default(''),
});

export interface LegalHold {
  id: string;
  name: string;
  reason: string;
  authorityReference: string;
  scope: ComplianceScope;
  status: 'active' | 'released';
  origin: 'workspace' | 'platform';
  createdBy: { userId: string; name: string };
  createdAt: string;
  reviewOn: string | null;
  releasedBy: { userId: string; name: string } | null;
  releasedAt: string | null;
  releaseReason: string | null;
  /** Archived message versions this hold currently preserves. */
  preservedCount: number;
  history: { at: string; action: string; by: string; note: string }[];
}

// ─── retention ──────────────────────────────────────────────────────────────

/** Days, or null to keep until a person deletes it. */
const Days = z.number().int().min(1).max(36500);

export const RetentionPolicySchema = z.object({
  /** Copy every message version into the encrypted archive. */
  archiveEnabled: z.boolean(),
  /** Archived message versions are kept this long, then deleted unless a legal hold covers them. */
  archiveDays: Days,
  /** Encrypted backups are kept this long. */
  backupDays: Days,
  /** Generated evidence packs are deleted after this many days. */
  exportDays: z.number().int().min(1).max(3650),
  /** How often a full backup runs (days); incremental backups run in between. */
  fullBackupEveryDays: z.number().int().min(1).max(90),
  /** Hours between incremental backups (0 = no incremental backups). */
  incrementalEveryHours: z.number().int().min(0).max(168),
  /** Automatic backups on or off. */
  backupsEnabled: z.boolean(),
});
export type RetentionPolicy = z.infer<typeof RetentionPolicySchema>;

/** Not forever by default: data minimisation, with legal holds as the exception. */
export const DEFAULT_RETENTION_POLICY: RetentionPolicy = {
  archiveEnabled: true,
  archiveDays: 730,
  backupDays: 35,
  exportDays: 30,
  fullBackupEveryDays: 7,
  incrementalEveryHours: 24,
  backupsEnabled: true,
};

// ─── backups ────────────────────────────────────────────────────────────────

export const BACKUP_KINDS = ['full', 'incremental'] as const;
export type BackupKind = (typeof BACKUP_KINDS)[number];

export interface ComplianceBackup {
  id: string;
  kind: BackupKind;
  /** Incremental backups build on this one. */
  baseId: string | null;
  status: 'running' | 'ready' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  trigger: 'schedule' | 'manual';
  startedBy: string | null;
  keyVersion: number;
  sizeBytes: number;
  /** SHA-256 of the encrypted file. */
  sha256: string | null;
  counts: Record<string, number>;
  verifiedAt: string | null;
  verifyResult: 'ok' | 'failed' | null;
  verifyError: string | null;
  expiresAt: string;
  error: string | null;
}

export const RestoreRequestSchema = z.object({
  backupId: z.string().min(1).max(64),
  /** Restore only these conversations, or the whole workspace when empty. */
  conversationIds: z.array(z.string().min(1).max(64)).max(500).default([]),
  /** Only bring back what is missing; never overwrite anything that exists now. */
  mode: z.enum(['missing-only']).default('missing-only'),
  reason: z.string().trim().min(5).max(1000),
});
export type RestoreRequest = z.infer<typeof RestoreRequestSchema>;

export interface RestoreResult {
  id: string;
  backupId: string;
  chain: string[];
  restored: Record<string, number>;
  skippedExisting: Record<string, number>;
  conversationIds: string[];
  at: string;
}

// ─── evidence exports ───────────────────────────────────────────────────────

export const EVIDENCE_FORMATS = ['pdf', 'json', 'csv'] as const;
export type EvidenceFormat = (typeof EVIDENCE_FORMATS)[number];

export const LegalBasisSchema = z.object({
  /** Court, agency or body asking (e.g. "Cyber Crime Police Station, Pune"). */
  authority: z.string().trim().min(2).max(300),
  /** Order, notice or case number. */
  referenceNumber: z.string().trim().min(2).max(200),
  /** The legal provision cited (e.g. "BNSS 2023 s.94"). */
  provision: z.string().trim().max(300).default(''),
  /** Date on the order or notice. */
  documentDate: z.iso.date().nullable().default(null),
  /** What the document is and where the original is kept. */
  documentDescription: z.string().trim().max(2000).default(''),
});
export type LegalBasis = z.infer<typeof LegalBasisSchema>;

export const CreateEvidenceExportSchema = z.object({
  scope: ComplianceScopeSchema,
  formats: z.array(z.enum(EVIDENCE_FORMATS)).min(1).max(3).default(['pdf', 'json', 'csv']),
  includeAttachments: z.boolean().default(true),
  /** Include earlier versions of edited and deleted messages (from the archive). */
  includeHistory: z.boolean().default(true),
  legalBasis: LegalBasisSchema,
  reason: z.string().trim().min(5).max(2000),
});
export type CreateEvidenceExport = z.infer<typeof CreateEvidenceExportSchema>;

export const DecideSchema = z.object({
  approve: z.boolean(),
  note: z.string().trim().max(2000).default(''),
});

export const EVIDENCE_STATUSES = [
  'pending_approval',
  'approved',
  'generating',
  'ready',
  'rejected',
  'cancelled',
  'failed',
  'expired',
] as const;
export type EvidenceStatus = (typeof EVIDENCE_STATUSES)[number];

export interface CustodyEntry {
  at: string;
  action: string;
  actor: string;
  ip: string | null;
  detail: string;
}

export interface EvidenceExport {
  id: string;
  origin: 'workspace' | 'platform';
  legalRequestId: string | null;
  scope: ComplianceScope;
  formats: EvidenceFormat[];
  includeAttachments: boolean;
  includeHistory: boolean;
  legalBasis: LegalBasis;
  reason: string;
  status: EvidenceStatus;
  requestedBy: { userId: string; name: string };
  requestedAt: string;
  decisions: { by: string; name: string; approve: boolean; note: string; at: string }[];
  generatedAt: string | null;
  files: { name: string; sha256: string; sizeBytes: number }[];
  /** SHA-256 of manifest.json, and its Ed25519 signature (base64). */
  manifestSha256: string | null;
  signature: string | null;
  signingKeyFingerprint: string | null;
  packageSha256: string | null;
  packageBytes: number;
  counts: { conversations: number; messages: number; versions: number; attachments: number };
  custody: CustodyEntry[];
  expiresAt: string | null;
  error: string | null;
}

// ─── console: legal requests from authorities ───────────────────────────────

export const PLATFORM_LEGAL_ROLES = ['legal_intake', 'legal_approver'] as const;
export type PlatformLegalRole = (typeof PLATFORM_LEGAL_ROLES)[number];

export const CreateLegalRequestSchema = z.object({
  tenantId: z.string().min(1).max(64),
  legalBasis: LegalBasisSchema,
  /** Person who served the request, and how to reach them through official channels. */
  requesterName: z.string().trim().min(2).max(200),
  requesterDesignation: z.string().trim().max(200).default(''),
  requesterContact: z.string().trim().max(300).default(''),
  receivedVia: z.string().trim().max(200).default(''),
  receivedAt: z.iso.datetime(),
  scope: ComplianceScopeSchema,
  formats: z.array(z.enum(EVIDENCE_FORMATS)).min(1).max(3).default(['pdf', 'json', 'csv']),
  includeAttachments: z.boolean().default(true),
  /** Tell the workspace owner about the request (off only when an order forbids it). */
  notifyOwner: z.boolean().default(true),
  nonDisclosureNote: z.string().trim().max(1000).default(''),
  /** Also place a legal hold so nothing in scope is deleted while the request is reviewed. */
  preserve: z.boolean().default(true),
});
export type CreateLegalRequest = z.infer<typeof CreateLegalRequestSchema>;

export const ValidateLegalRequestSchema = z.object({
  /** The checks done: authority verified through official channels, scope is proportionate… */
  checks: z.array(z.string().trim().min(2).max(300)).min(1).max(20),
  valid: z.boolean(),
  note: z.string().trim().max(2000).default(''),
});

export const LEGAL_REQUEST_STATUSES = [
  'received',
  'validated',
  'approved',
  'exported',
  'rejected',
  'closed',
] as const;
export type LegalRequestStatus = (typeof LEGAL_REQUEST_STATUSES)[number];

export interface LegalRequest {
  id: string;
  tenantId: string;
  orgName: string;
  legalBasis: LegalBasis;
  requesterName: string;
  requesterDesignation: string;
  requesterContact: string;
  receivedVia: string;
  receivedAt: string;
  scope: ComplianceScope;
  formats: EvidenceFormat[];
  includeAttachments: boolean;
  notifyOwner: boolean;
  nonDisclosureNote: string;
  status: LegalRequestStatus;
  createdBy: { userId: string; name: string };
  createdAt: string;
  validation: {
    by: string;
    name: string;
    valid: boolean;
    checks: string[];
    note: string;
    at: string;
  } | null;
  decision: { by: string; name: string; approve: boolean; note: string; at: string } | null;
  holdId: string | null;
  exportId: string | null;
  history: { at: string; action: string; by: string; note: string }[];
}

// ─── incidents ──────────────────────────────────────────────────────────────

export const INCIDENT_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;

export const CreateIncidentSchema = z.object({
  title: z.string().trim().min(3).max(200),
  severity: z.enum(INCIDENT_SEVERITIES),
  detectedAt: z.iso.datetime(),
  description: z.string().trim().max(5000).default(''),
  /** Personal data may be affected (DPDP breach notice to the Board and the people affected). */
  personalDataAffected: z.boolean().default(false),
});
export type CreateIncident = z.input<typeof CreateIncidentSchema>;
export const UpdateIncidentSchema = z.object({
  status: z.enum(['open', 'contained', 'resolved']).optional(),
  note: z.string().trim().max(2000).default(''),
  certInReportedAt: z.iso.datetime().nullable().optional(),
  dpbNotifiedAt: z.iso.datetime().nullable().optional(),
});

export interface SecurityIncident {
  id: string;
  title: string;
  severity: (typeof INCIDENT_SEVERITIES)[number];
  status: 'open' | 'contained' | 'resolved';
  detectedAt: string;
  /** CERT-In expects reportable incidents within 6 hours of noticing them. */
  certInReportDue: string;
  certInReportedAt: string | null;
  personalDataAffected: boolean;
  dpbNotifiedAt: string | null;
  description: string;
  createdBy: string;
  notes: { at: string; by: string; note: string }[];
}

// ─── overview ───────────────────────────────────────────────────────────────

export interface ComplianceOverview {
  encryption: {
    algorithm: 'AES-256-GCM';
    masterKeySource: 'env' | 'derived' | 'development';
    keyStore: string;
    activeKeyVersion: number | null;
    keyCreatedAt: string | null;
    lastRotatedAt: string | null;
    retiredVersions: number;
    inTransit: string;
  };
  archive: {
    enabled: boolean;
    versions: number;
    conversationsCovered: number;
    conversationsTotal: number;
    lagConversations: number;
    oldest: string | null;
    newest: string | null;
  };
  backups: {
    enabled: boolean;
    lastFull: ComplianceBackup | null;
    lastIncremental: ComplianceBackup | null;
    nextDue: string | null;
    count: number;
  };
  recovery: { lastRestoreAt: string | null; lastRestoreBy: string | null; restores: number };
  retention: RetentionPolicy;
  holds: { active: number; released: number };
  exports: { pending: number; ready: number; total: number };
  audit: {
    entries: number;
    sealedThrough: number;
    lastVerifiedAt: string | null;
    lastVerifyOk: boolean | null;
  };
  incidents: { open: number; overdueCertIn: number };
  isolation: { checks: { label: string; ok: boolean; detail: string }[] };
  access: { at: string; actor: string; action: string }[];
}

export interface AuditVerifyResult {
  ok: boolean;
  checked: number;
  sealedThrough: number;
  unsealed: number;
  firstBrokenSeq: number | null;
  reason: string | null;
  anchorOk: boolean | null;
  verifiedAt: string;
}

/** Realtime: compliance screens refresh when something changes. */
export interface ComplianceChangedEvent {
  area: 'holds' | 'exports' | 'backups' | 'retention' | 'grants' | 'keys' | 'incidents' | 'audit';
}
