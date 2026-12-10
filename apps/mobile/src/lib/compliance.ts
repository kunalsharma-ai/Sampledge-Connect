import type {
  ComplianceMe,
  ComplianceOverview,
  CreateLegalHold,
  EvidenceExport,
  LegalHold,
} from '@sampledge/contracts';
/** What Security & Compliance needs from the engine (Engine.compliance). */
export interface ComplianceCaller {
  compliance<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T>;
}

const c = (p: string) => `/v1/compliance${p}`;
const enc = encodeURIComponent;

/**
 * Security & Compliance on the phone (docs/compliance.md): the same routes as the web.
 * The phone covers the day-to-day: the dashboard, legal holds and approving evidence
 * exports. Backups, restores, keys and downloads of evidence packs stay on the web.
 */
export function complianceApi(e: ComplianceCaller) {
  return {
    me: () => e.compliance<ComplianceMe>('GET', c('/me')),
    overview: () => e.compliance<ComplianceOverview>('GET', c('/overview')),
    holds: () => e.compliance<LegalHold[]>('GET', c('/holds')),
    createHold: (b: Pick<CreateLegalHold, 'name' | 'reason' | 'authorityReference' | 'scope'>) =>
      e.compliance<LegalHold>('POST', c('/holds'), b),
    releaseHold: (id: string, reason: string) =>
      e.compliance<LegalHold>('POST', c(`/holds/${enc(id)}/release`), { reason }),
    exports: () => e.compliance<EvidenceExport[]>('GET', c('/exports')),
    decide: (id: string, approve: boolean, note: string) =>
      e.compliance<EvidenceExport>('POST', c(`/exports/${enc(id)}/decision`), { approve, note }),
  };
}

export const EXPORT_STATUS_LABEL: Record<EvidenceExport['status'], string> = {
  pending_approval: 'Waiting for approval',
  approved: 'Approved',
  generating: 'Being prepared',
  ready: 'Ready',
  rejected: 'Declined',
  cancelled: 'Cancelled',
  failed: 'Failed',
  expired: 'Expired',
};
