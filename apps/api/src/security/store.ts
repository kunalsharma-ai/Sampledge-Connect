import type { Collection } from 'mongodb';
import type {
  LinkReportReason,
  SecurityFindingCode,
  SecurityIncidentStatus,
  SecurityLevel,
  SecurityPolicy,
  ThreatCategory,
  WorkspaceSecurityPolicy,
} from '@sampledge/contracts';
import type { TenantDb } from '../database/tenant-db.js';

/** Security collections (docs/security.md → Data). Platform-wide: the gate is one for everyone. */
export interface IncidentDoc {
  _id: string;
  ref: string;
  at: Date;
  subject: 'file' | 'link';
  level: SecurityLevel;
  status: SecurityIncidentStatus;
  category: ThreatCategory;
  findings: SecurityFindingCode[];
  tenantId: string | null;
  userId: string | null;
  /** What was decided about, so the same thing sent again joins this record. */
  key: string;
  destination: string;
  conversationId: string | null;
  file: {
    name: string;
    sizeBytes: number;
    /** What it really is, e.g. "pdf". */
    format: string;
    mimeType: string;
    sha256: string;
  } | null;
  /** The full address is encrypted; only security admins read it. */
  link: { sealed: string; host: string; endsAt: string | null } | null;
  scanner: { name: string; result: string } | null;
  quarantine: { file: string; tenantId: string; until: Date } | null;
  reportedBy: string | null;
  /** Missing on records from before links had reports. */
  reports?: { at: Date; by: string; reason: LinkReportReason; note: string }[];
  messageRef?: string | null;
  attachmentId: string | null;
  history: { at: Date; by: string; action: string; note: string }[];
}

/** What a file's bytes were found to be. The rules that apply are read each time. */
export interface FileVerdictDoc {
  /** `<sha256>:<extension>` */
  _id: string;
  sha256: string;
  findings: SecurityFindingCode[];
  format: string;
  signature: string | null;
  /** Rules of the file inspector, and the scanner with its signatures (null = not scanned). */
  rules: number;
  engine: string | null;
  at: Date;
  /** The last check with new signatures that failed: such a file goes to the back of the queue. */
  triedAt?: Date;
}
export interface LinkVerdictDoc {
  _id: string;
  findings: SecurityFindingCode[];
  /** Encrypted: where it ends, when that is somewhere else. */
  endsAt: string | null;
  at: Date;
  expiresAt: Date;
}
/** Decided by a person: this exact file or address may pass, or never again. */
export interface RulingDoc {
  /** `<tenant or *>:<key>` */
  _id: string;
  key: string;
  tenantId: string | null;
  ruling: 'allow' | 'deny';
  /** `allow` covers what was looked at, not something worse found later (a web page that changed). */
  upTo?: SecurityLevel;
  by: string;
  at: Date;
  expiresAt: Date | null;
}
export interface SecurityDayDoc {
  _id: string;
  day: string;
  tenantId: string;
  files: number;
  links: number;
  threats: number;
  failed: number;
}
export interface PendingScanDoc {
  _id: string;
  tenantId: string;
  userId: string;
  tries: number;
  nextAt: Date;
  at: Date;
}
export interface SecuritySettingsDoc {
  /** 'platform' or a workspace id. */
  _id: string;
  policy: Partial<SecurityPolicy> | WorkspaceSecurityPolicy;
  updatedAt: Date;
  updatedBy: string;
}
export interface AntivirusDoc {
  _id: 'antivirus';
  /** Set by the scanner's first answer; from then on every file needs its scan. */
  required: boolean;
  since: Date | null;
}

export function securityStore(db: TenantDb) {
  const c = <T extends object>(name: string): Collection<T> => db.raw.collection<T>(name);
  return {
    incidents: c<IncidentDoc>('security_threats'),
    files: c<FileVerdictDoc>('security_files'),
    links: c<LinkVerdictDoc>('security_links'),
    rulings: c<RulingDoc>('security_rulings'),
    days: c<SecurityDayDoc>('security_days'),
    pending: c<PendingScanDoc>('security_pending'),
    settings: c<SecuritySettingsDoc>('security_settings'),
    state: c<AntivirusDoc>('security_state'),
  };
}
export type SecurityStore = ReturnType<typeof securityStore>;
