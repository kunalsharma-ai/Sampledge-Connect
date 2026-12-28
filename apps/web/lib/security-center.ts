'use client';
import * as React from 'react';
import type {
  AntivirusState,
  SecurityIncidentPage,
  SecurityIncidentQuery,
  SecurityOverview,
  SecurityPolicy,
  ThreatIncident,
  WorkspaceSecurityPolicy,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';

export interface PlatformSecurityPolicy {
  policy: SecurityPolicy;
  canManage: boolean;
  feeds: { name: string; entries: number; at: string; error: string | null }[];
  antivirus: AntivirusState;
}
export interface WorkspaceSecurityRules {
  platformRules: SecurityPolicy['rules'];
  policy: WorkspaceSecurityPolicy;
  canManage: boolean;
}
export type Decision = 'release' | 'confirm' | 'escalate' | 'rescan';

/** The Security Command Center of the Console, or of the own workspace (docs/security.md). */
export function useSecurityCenter(where: 'platform' | 'workspace') {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const root = where === 'platform' ? '/v1/platform/security' : '/v1/security';
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      where,
      overview: (days: number) => req<SecurityOverview>('GET', `${root}/overview?days=${days}`),
      incidents: (q: SecurityIncidentQuery) => {
        const p = new URLSearchParams();
        for (const [k, v] of Object.entries(q)) if (v) p.set(k, String(v));
        return req<SecurityIncidentPage>('GET', `${root}/incidents?${p}`);
      },
      incident: (id: string) => req<ThreatIncident>('GET', `${root}/incidents/${id}`),
      decide: (id: string, action: Decision, note: string) =>
        req<ThreatIncident>('POST', `${root}/incidents/${id}/decision`, { action, note }),
      mine: () => req<{ items: ThreatIncident[] }>('GET', '/v1/security/mine'),
      policy: () => req<PlatformSecurityPolicy>('GET', `${root}/policy`),
      savePolicy: (p: SecurityPolicy) => req<PlatformSecurityPolicy>('PUT', `${root}/policy`, p),
      rules: () => req<WorkspaceSecurityRules>('GET', '/v1/security/policy'),
      saveRules: (p: WorkspaceSecurityPolicy) =>
        req<WorkspaceSecurityRules>('PUT', '/v1/security/policy', p),
      checkAntivirus: () => req<AntivirusState>('POST', `${root}/antivirus/check`, {}),
      requireAntivirus: (required: boolean) =>
        req<AntivirusState>('PUT', `${root}/antivirus`, { required }),
    };
  }, [getAccessToken, where]);
}
export type SecurityCenterApi = ReturnType<typeof useSecurityCenter>;
