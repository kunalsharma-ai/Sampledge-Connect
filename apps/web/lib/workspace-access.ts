'use client';
import * as React from 'react';
import type {
  CalendarApiKeyIssued,
  IntegrationActivity,
  IntegrationHub,
  MemberGroup,
  MyIntegrationKeyIssued,
  MyIntegrations,
  SaveIntegrationAccessRequest,
  SaveMemberGroupRequest,
  SetSuperAdminRequest,
  SuperAdminsOverview,
  TenantPermission,
  WorkspaceAccess,
  WorkspaceLimits,
  WorkspaceUsage,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';
import { useTenantChange } from './engine';

/** Admin hierarchy, integrations hub, groups and My integrations (docs/workspace-admins.md). */
export function useWorkspaceAdminApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    return {
      access: () => req<WorkspaceAccess>('GET', '/v1/workspace/access'),
      superAdmins: () => req<SuperAdminsOverview>('GET', '/v1/admin/super-admins'),
      setSuperAdmin: (userId: string, body: SetSuperAdminRequest) =>
        req<SuperAdminsOverview>('PUT', `/v1/admin/super-admins/${enc(userId)}`, body),
      removeSuperAdmin: (userId: string) =>
        req<SuperAdminsOverview>('DELETE', `/v1/admin/super-admins/${enc(userId)}`),
      makePrimary: (userId: string) =>
        req<SuperAdminsOverview>('POST', `/v1/admin/super-admins/${enc(userId)}/primary`),
      hub: () => req<IntegrationHub>('GET', '/v1/admin/integration-hub'),
      saveAccess: (id: string, body: SaveIntegrationAccessRequest) =>
        req<IntegrationHub>('PUT', `/v1/admin/integration-hub/${enc(id)}/access`, body),
      activity: (id: string) =>
        req<IntegrationActivity[]>('GET', `/v1/admin/integration-hub/${enc(id)}/activity`),
      groups: () => req<MemberGroup[]>('GET', '/v1/admin/groups'),
      createGroup: (body: SaveMemberGroupRequest) =>
        req<MemberGroup>('POST', '/v1/admin/groups', body),
      updateGroup: (id: string, body: SaveMemberGroupRequest) =>
        req<MemberGroup>('PATCH', `/v1/admin/groups/${enc(id)}`, body),
      deleteGroup: (id: string) => req<{ deleted: true }>('DELETE', `/v1/admin/groups/${enc(id)}`),
      mine: () => req<MyIntegrations>('GET', '/v1/me/integrations'),
      issueMyKey: () => req<MyIntegrationKeyIssued>('POST', '/v1/me/integrations/sampforce/keys'),
      revokeMyKey: (id: string) =>
        req<{ revoked: true }>('DELETE', `/v1/me/integrations/sampforce/keys/${enc(id)}`),
      issueWorkspaceKey: (name: string) =>
        req<CalendarApiKeyIssued>('POST', '/v1/admin/calendar/keys', { name }),
      orgLimits: (tenantId: string) =>
        req<{ limits: WorkspaceLimits; usage: WorkspaceUsage }>(
          'GET',
          `/v1/platform/orgs/${enc(tenantId)}/limits`,
        ),
      setOrgLimits: (tenantId: string, limits: WorkspaceLimits) =>
        req<{ limits: WorkspaceLimits; usage: WorkspaceUsage }>(
          'PUT',
          `/v1/platform/orgs/${enc(tenantId)}/limits`,
          limits,
        ),
    };
  }, [getAccessToken]);
}

const AccessContext = React.createContext<WorkspaceAccess | null>(null);

/**
 * What I may do in this workspace. Menus follow it; the API checks every action anyway.
 * Refetched live when someone changes super admins, groups or limits.
 */
export function useLoadWorkspaceAccess(enabled: boolean): WorkspaceAccess | null {
  const api = useWorkspaceAdminApi();
  const [access, setAccess] = React.useState<WorkspaceAccess | null>(null);
  const load = React.useCallback(() => {
    if (!enabled) return setAccess(null);
    api
      .access()
      .then(setAccess)
      .catch((e: unknown) => {
        if (e instanceof ApiFailure && (e.status === 403 || e.status === 401)) setAccess(null);
      });
  }, [api, enabled]);
  React.useEffect(load, [load]);
  useTenantChange('access', load);
  return access;
}

export const WorkspaceAccessProvider = AccessContext.Provider;
export const useWorkspaceAccess = () => React.useContext(AccessContext);

/** Can I do any of these (owner always can)? */
export function canAny(
  access: WorkspaceAccess | null,
  role: string | undefined,
  needs: readonly TenantPermission[] | undefined,
): boolean {
  if (role === 'owner') return true;
  if (!access || !needs?.length) return false;
  return needs.some((p) => access.permissions.includes(p));
}
