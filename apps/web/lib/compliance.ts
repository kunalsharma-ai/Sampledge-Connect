'use client';
import * as React from 'react';
import type {
  AuditVerifyResult,
  ComplianceBackup,
  ComplianceChangedEvent,
  ComplianceGrant,
  ComplianceMe,
  ComplianceOverview,
  CreateEvidenceExport,
  CreateIncident,
  CreateLegalHold,
  EvidenceExport,
  LegalHold,
  LegalRequest,
  RestoreRequest,
  RestoreResult,
  RetentionPolicy,
  SecurityIncident,
  SetComplianceGrant,
  CreateLegalRequest,
  PlatformLegalRole,
} from '@sampledge/contracts';
import { apiRequest, ApiFailure } from './api';
import { API_URL } from './config';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

export interface ComplianceAuditRow {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: { type: string; id: string } | null;
  ip: string | null;
  metadata: Record<string, unknown>;
  chainSeq: number | null;
  hash: string | null;
  sealed: boolean;
}

export type LegalRequestView = LegalRequest & { export: EvidenceExport | null };
export interface LegalPerson {
  tenantId: string;
  userId: string;
  name: string;
  email: string;
  platformRole: string;
  legalRoles: PlatformLegalRole[];
}

async function saveDownload(res: Response, fallback: string) {
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? `Download failed (HTTP ${res.status})`);
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await res.blob());
  a.download =
    /filename="?([^";]+)/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallback;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Security & Compliance API (docs/compliance.md). */
export function useComplianceApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const c = (p: string) => `/v1/compliance${p}`;
    const dl = async (path: string, fallback: string) =>
      saveDownload(
        await fetch(API_URL + path, {
          headers: { authorization: `Bearer ${await getAccessToken()}` },
        }),
        fallback,
      );
    return {
      me: () => req<ComplianceMe>('GET', c('/me')),
      overview: () => req<ComplianceOverview>('GET', c('/overview')),
      grants: () => req<ComplianceGrant[]>('GET', c('/grants')),
      setGrant: (userId: string, g: Partial<SetComplianceGrant>) =>
        req<ComplianceGrant[]>('PUT', c(`/grants/${encodeURIComponent(userId)}`), g),
      retention: () => req<RetentionPolicy>('GET', c('/retention')),
      setRetention: (p: Partial<RetentionPolicy>) =>
        req<RetentionPolicy>('PUT', c('/retention'), p),
      holds: () => req<LegalHold[]>('GET', c('/holds')),
      createHold: (b: Partial<CreateLegalHold>) => req<LegalHold>('POST', c('/holds'), b),
      releaseHold: (id: string, reason: string) =>
        req<LegalHold>('POST', c(`/holds/${id}/release`), { reason }),
      keys: () =>
        req<{
          active: { version: number; createdAt: string } | null;
          versions: { version: number; status: string; createdAt: string }[];
        }>('GET', c('/keys')),
      rotate: () => req('POST', c('/keys/rotate')),
      backups: () => req<ComplianceBackup[]>('GET', c('/backups')),
      runBackup: (kind: 'full' | 'incremental') =>
        req<ComplianceBackup>('POST', c('/backups'), { kind }),
      verifyBackup: (id: string) => req<ComplianceBackup>('POST', c(`/backups/${id}/verify`)),
      restore: (b: Partial<RestoreRequest>) => req<RestoreResult>('POST', c('/restore'), b),
      exports: () => req<EvidenceExport[]>('GET', c('/exports')),
      createExport: (b: Partial<CreateEvidenceExport>) =>
        req<EvidenceExport>('POST', c('/exports'), b),
      decide: (id: string, approve: boolean, note: string) =>
        req<EvidenceExport>('POST', c(`/exports/${id}/decision`), { approve, note }),
      cancel: (id: string) => req<EvidenceExport>('POST', c(`/exports/${id}/cancel`)),
      download: (id: string) => dl(c(`/exports/${id}/download`), `sampconnect-evidence-${id}.zip`),
      audit: (q = '', before?: string) =>
        req<ComplianceAuditRow[]>(
          'GET',
          c(
            `/audit?q=${encodeURIComponent(q)}${before ? `&before=${encodeURIComponent(before)}` : ''}`,
          ),
        ),
      verifyAudit: () => req<AuditVerifyResult>('POST', c('/audit/verify')),
      incidents: () => req<SecurityIncident[]>('GET', c('/incidents')),
      createIncident: (b: Partial<CreateIncident>) =>
        req<SecurityIncident>('POST', c('/incidents'), b),
      updateIncident: (id: string, b: Record<string, unknown>) =>
        req<SecurityIncident>('PUT', c(`/incidents/${id}`), b),
      // Console (SampConnect staff with legal roles)
      legalMe: () => req<{ roles: PlatformLegalRole[] }>('GET', '/v1/platform/legal/me'),
      legalPeople: () => req<LegalPerson[]>('GET', '/v1/platform/legal/people'),
      setLegalPerson: (tenantId: string, userId: string, roles: PlatformLegalRole[]) =>
        req<LegalPerson[]>('PUT', `/v1/platform/legal/people/${tenantId}/${userId}`, { roles }),
      legalRequests: () => req<LegalRequestView[]>('GET', '/v1/platform/legal/requests'),
      createLegalRequest: (b: Partial<CreateLegalRequest>) =>
        req<LegalRequestView>('POST', '/v1/platform/legal/requests', b),
      validateLegalRequest: (id: string, b: { checks: string[]; valid: boolean; note: string }) =>
        req<LegalRequestView>('POST', `/v1/platform/legal/requests/${id}/validate`, b),
      decideLegalRequest: (id: string, approve: boolean, note: string) =>
        req<LegalRequestView>('POST', `/v1/platform/legal/requests/${id}/decision`, {
          approve,
          note,
        }),
      closeLegalRequest: (id: string, note: string) =>
        req<LegalRequestView>('POST', `/v1/platform/legal/requests/${id}/close`, { note }),
      downloadLegal: (id: string) =>
        dl(`/v1/platform/legal/requests/${id}/download`, `sampconnect-evidence-${id}.zip`),
    };
  }, [getAccessToken]);
}
export type ComplianceApi = ReturnType<typeof useComplianceApi>;

/** Refetch when another person (or you elsewhere) changes this area, and after a reconnect. */
export function useComplianceChange(areas: ComplianceChangedEvent['area'][], fn: () => void) {
  useEngineChange(['compliance'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'compliance' && areas.includes(e.area))) fn();
  });
}

/** Your compliance access in this workspace, or null when you have none (the menu entry hides). */
export function useComplianceMe(enabled: boolean): ComplianceMe | null | undefined {
  const api = useComplianceApi();
  const [me, setMe] = React.useState<ComplianceMe | null | undefined>(
    // undefined = still asking, so a refresh on this screen waits instead of leaving it.
    undefined,
  );
  const load = React.useCallback(() => {
    if (!enabled) return setMe(null);
    api
      .me()
      .then((m) => setMe(m.permissions.length ? m : null))
      .catch((e: unknown) => {
        if (e instanceof ApiFailure && (e.status === 403 || e.status === 401)) setMe(null);
      });
  }, [api, enabled]);
  React.useEffect(load, [load]);
  useComplianceChange(['grants'], load);
  return me;
}

/** Plain-language names for audit actions shown in the compliance area. */
export const COMPLIANCE_ACTION_LABELS: Record<string, string> = {
  'compliance.dashboard_viewed': 'Opened Security & Compliance',
  'compliance.role_changed': 'Changed compliance roles',
  'compliance.retention_changed': 'Changed retention',
  'compliance.hold_placed': 'Placed a legal hold',
  'compliance.hold_released': 'Released a legal hold',
  'compliance.export_requested': 'Asked for an evidence export',
  'compliance.export_approved': 'Approved an evidence export',
  'compliance.export_rejected': 'Rejected an evidence export',
  'compliance.export_cancelled': 'Cancelled an evidence export',
  'compliance.export_generated': 'Evidence pack generated',
  'compliance.export_downloaded': 'Downloaded an evidence pack',
  'compliance.backup_run': 'Ran a backup',
  'compliance.backup_verified': 'Verified a backup',
  'compliance.restore': 'Restored from a backup',
  'compliance.key_rotated': 'Rotated the encryption key',
  'compliance.audit_verified': 'Verified the audit log',
  'compliance.incident_recorded': 'Recorded a security incident',
  'compliance.incident_updated': 'Updated a security incident',
  'compliance.retention_pruned': 'Retention removed old archive copies',
  'compliance.legal_request_received': 'SampConnect received a legal request',
  'compliance.legal_request_approved': 'SampConnect approved a legal request',
  'compliance.legal_request_declined': 'SampConnect declined a legal request',
  'compliance.legal_request_closed': 'SampConnect closed a legal request',
};
