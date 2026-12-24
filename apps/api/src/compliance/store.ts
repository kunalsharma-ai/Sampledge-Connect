import type { Binary } from 'mongodb';
import type {
  BackupKind,
  ComplianceRole,
  ComplianceScope,
  CompliancePermission,
  CustodyEntry,
  EvidenceFormat,
  EvidenceStatus,
  LegalBasis,
  LegalRequestStatus,
  PlatformLegalRole,
  RetentionPolicy,
} from '@sampledge/contracts';
import { TenantCollection, type TenantDb } from '../database/tenant-db.js';

/**
 * Compliance collections (docs/compliance.md). Tenant-owned ones go through TenantCollection,
 * so every read is scoped and every write stamped with tenantId, exactly like TenantDb.for().
 */

type Owned = { _id: string; tenantId: string };

/** One archived version of a message, or a membership snapshot of a conversation. */
export interface ArchiveEntryDoc extends Owned {
  conversationId: string;
  /** Position in this conversation's hash chain, from 1. */
  seq: number;
  kind: 'message' | 'members' | 'conversation';
  messageId: string | null;
  senderId: string | null;
  /** The message's own sequence numbers (order in the conversation, version). */
  serverSequence: number | null;
  changeSequence: number | null;
  /** When the message was sent (or the snapshot taken). */
  occurredAt: Date;
  capturedAt: Date;
  deleted: boolean;
  edited: boolean;
  /** AES-256-GCM sealed JSON of the full record, with the tenant's data key. */
  keyVersion: number;
  iv: Binary;
  tag: Binary;
  ct: Binary;
  /** SHA-256 of the plaintext JSON. */
  contentHash: string;
  prevHash: string;
  hash: string;
}

export interface ArchiveStateDoc extends Owned {
  conversationId: string;
  upTo: number;
  seq: number;
  lastHash: string;
  membersHash: string | null;
  conversationHash: string | null;
  /** Retention removed the chain up to here: the first kept entry links to this hash. */
  prunedThroughSeq: number;
  prunedThroughHash: string | null;
  updatedAt: Date;
}

export interface ComplianceGrantDoc extends Owned {
  userId: string;
  roles: ComplianceRole[];
  permissions: CompliancePermission[];
  grantedBy: string;
  grantedAt: Date;
  note: string;
}

export interface CompliancePolicyDoc extends Owned {
  policy: RetentionPolicy;
  updatedAt: Date;
  updatedBy: string | null;
}

export interface LegalHoldDoc extends Owned {
  name: string;
  reason: string;
  authorityReference: string;
  scope: ComplianceScope;
  status: 'active' | 'released';
  origin: 'workspace' | 'platform';
  legalRequestId: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: Date;
  reviewOn: Date | null;
  releasedBy: string | null;
  releasedByName: string | null;
  releasedAt: Date | null;
  releaseReason: string | null;
  history: { at: Date; action: string; by: string; note: string }[];
}

export interface BackupDoc extends Owned {
  kind: BackupKind;
  baseId: string | null;
  status: 'running' | 'ready' | 'failed';
  trigger: 'schedule' | 'manual';
  startedBy: string | null;
  startedAt: Date;
  finishedAt: Date | null;
  keyVersion: number;
  /** GridFS file name in `compliance_backups`. */
  fileKey: string | null;
  sizeBytes: number;
  sha256: string | null;
  plainSha256: string | null;
  counts: Record<string, number>;
  /** Incremental cursor: message changeSequence per conversation reached by this backup. */
  cursors: Record<string, number>;
  /** Documents created after this point are in the next incremental backup. */
  since: Date | null;
  verifiedAt: Date | null;
  verifyResult: 'ok' | 'failed' | null;
  verifyError: string | null;
  expiresAt: Date;
  error: string | null;
}

export interface RestoreDoc extends Owned {
  backupId: string;
  chain: string[];
  conversationIds: string[];
  reason: string;
  by: string;
  at: Date;
  restored: Record<string, number>;
  skippedExisting: Record<string, number>;
}

export interface EvidenceExportDoc extends Owned {
  origin: 'workspace' | 'platform';
  legalRequestId: string | null;
  scope: ComplianceScope;
  formats: EvidenceFormat[];
  includeAttachments: boolean;
  includeHistory: boolean;
  legalBasis: LegalBasis;
  reason: string;
  status: EvidenceStatus;
  requestedBy: string;
  requestedByName: string;
  requestedAt: Date;
  decisions: { by: string; name: string; approve: boolean; note: string; at: Date }[];
  /** Hidden from the workspace while a non-disclosure order applies (console exports only). */
  hiddenFromWorkspace: boolean;
  generatedAt: Date | null;
  files: { name: string; sha256: string; sizeBytes: number }[];
  manifestSha256: string | null;
  signature: string | null;
  signingKeyFingerprint: string | null;
  packageKey: string | null;
  packageSha256: string | null;
  packageBytes: number;
  keyVersion: number | null;
  counts: { conversations: number; messages: number; versions: number; attachments: number };
  custody: (Omit<CustodyEntry, 'at'> & { at: Date })[];
  expiresAt: Date | null;
  error: string | null;
}

export interface IncidentDoc extends Owned {
  title: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'contained' | 'resolved';
  detectedAt: Date;
  certInReportedAt: Date | null;
  personalDataAffected: boolean;
  dpbNotifiedAt: Date | null;
  description: string;
  createdBy: string;
  createdAt: Date;
  notes: { at: Date; by: string; note: string }[];
}

/** Global (console) legal requests from authorities. */
export interface LegalRequestDoc {
  _id: string;
  tenantId: string;
  legalBasis: LegalBasis;
  requesterName: string;
  requesterDesignation: string;
  requesterContact: string;
  receivedVia: string;
  receivedAt: Date;
  scope: ComplianceScope;
  formats: EvidenceFormat[];
  includeAttachments: boolean;
  notifyOwner: boolean;
  nonDisclosureNote: string;
  status: LegalRequestStatus;
  createdBy: { tenantId: string; userId: string; name: string };
  createdAt: Date;
  validation: {
    by: string;
    name: string;
    valid: boolean;
    checks: string[];
    note: string;
    at: Date;
  } | null;
  decision: { by: string; name: string; approve: boolean; note: string; at: Date } | null;
  holdId: string | null;
  exportId: string | null;
  history: { at: Date; action: string; by: string; note: string }[];
}

/** Global: which Console Admins may take in or approve legal requests. Granted by the Console Admin. */
export interface PlatformLegalGrantDoc {
  _id: string;
  tenantId: string;
  userId: string;
  roles: PlatformLegalRole[];
  grantedBy: string;
  grantedAt: Date;
}

/** Global: periodic signed copies of each workspace's audit chain head. */
export interface AuditAnchorDoc {
  _id: string;
  tenantId: string;
  seq: number;
  hash: string;
  at: Date;
  mac: string;
}

export function complianceStore(db: TenantDb, tenantId: string) {
  const c = <T extends Owned>(name: string) =>
    new TenantCollection<T>(db.raw.collection<T>(name), tenantId);
  return {
    archive: c<ArchiveEntryDoc>('compliance_archive'),
    archiveState: c<ArchiveStateDoc>('compliance_archive_state'),
    grants: c<ComplianceGrantDoc>('compliance_grants'),
    policy: c<CompliancePolicyDoc>('compliance_policies'),
    holds: c<LegalHoldDoc>('legal_holds'),
    backups: c<BackupDoc>('compliance_backup_runs'),
    restores: c<RestoreDoc>('compliance_restores'),
    exports: c<EvidenceExportDoc>('evidence_exports'),
    incidents: c<IncidentDoc>('security_incidents'),
  };
}
export type ComplianceStore = ReturnType<typeof complianceStore>;

export function complianceGlobal(db: TenantDb) {
  return {
    archiveAll: db.raw.collection<ArchiveEntryDoc>('compliance_archive'),
    archiveStateAll: db.raw.collection<ArchiveStateDoc>('compliance_archive_state'),
    policiesAll: db.raw.collection<CompliancePolicyDoc>('compliance_policies'),
    backupsAll: db.raw.collection<BackupDoc>('compliance_backup_runs'),
    exportsAll: db.raw.collection<EvidenceExportDoc>('evidence_exports'),
    holdsAll: db.raw.collection<LegalHoldDoc>('legal_holds'),
    legalRequests: db.raw.collection<LegalRequestDoc>('legal_requests'),
    legalGrants: db.raw.collection<PlatformLegalGrantDoc>('platform_legal_grants'),
  };
}
