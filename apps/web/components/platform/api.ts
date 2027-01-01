'use client';
import * as React from 'react';
import {
  type AccountAction,
  type ManagedAccount,
  type ManagedAccounts,
  uuidv7,
  type AuditVerification,
  type ChatActionRequest,
  type ConsoleCreateAccountRequest,
  type ConsoleAccountDetail,
  type ConsoleSession,
  type ControlOverview,
  type InvitedMember,
  type LockdownResult,
  type OrgResetArea,
  type OrgRules,
  type OrgSecurity,
  type OrgStructure,
  type CopyProtection,
  type PasswordPolicy,
  type PersonActivity,
  type PreviewStarted,
  type SaveMemberGroupRequest,
  type SessionPolicy,
  type SubscriptionAction,
  type TenantPermission,
  type UpdateClientProfileRequest,
  type PlatformAssignPlanRequest,
  type BillingPlan,
  type CreatePlatformOrgRequest,
  type PlatformAccount,
  type PlatformAdmin,
  type PlatformAuditPage,
  type PlatformAuditQuery,
  type PlatformChangedEvent,
  type PlatformMe,
  type PlatformOrg,
  type PlatformOrgDetail,
  type PlatformOrgPage,
  type PlatformOrgQuery,
  type PlatformOverview,
  type PlatformRole,
  type PlatformSupportView,
  type Subscription,
  type ActivityRetention,
  type ContentPolicy,
  type ContentPolicyView,
  type ForcedPasswordReset,
  type PlatformActivityPage,
  type PlatformActivityQuery,
  type DirectoryPage,
  type DirectoryPersonDetail,
  type DirectoryQuery,
  type HealthAlertSettings,
  type AnnouncementInput,
  type ConsoleNotices,
  type HealthAlertsView,
  type MaintenanceSettings,
  type ConfigCompare,
  type ConfigDraft,
  type ConfigPreview,
  type ConfigPreviewQuery,
  type ConfigView,
  type PublishConfigRequest,
  type RestoreConfigRequest,
  type HealthRange,
  type PlatformDashboard,
  type PlatformHealthHistory,
  type CreateClientRequest,
  type CreatedClient,
  type ClientAppKey,
  type AppLayoutView,
  type ClientAppView,
  type SaveAppLayoutRequest,
  type ConnectClientAppRequest,
  type PartnerAppView,
  type UpdateClientAppRequest,
  type CreateConsoleAdminRequest,
  type CreatedConsoleAdmin,
  type OwnerInvite,
  type SignupPolicy,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { useAuth } from '@/lib/auth';
import { useEngineChange } from '@/lib/engine';

export const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;

const qs = (q: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q))
    if (v !== undefined && v !== '' && v !== null) p.set(k, String(v));
  return p.toString();
};

/** The SampConnect Console API (docs/console-admin.md). */
export function usePlatformApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    /** Saves a CSV answer as a file. */
    const download = async (path: string, name: string) => {
      const res = await fetch(`${API_URL}${path}`, {
        headers: { authorization: `Bearer ${await getAccessToken()}` },
      });
      if (!res.ok) throw new Error(`Export failed (HTTP ${res.status})`);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await res.blob());
      a.download =
        /filename="?([^";]+)/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    const u = encodeURIComponent;
    const o = (id: string) => `/v1/platform/orgs/${encodeURIComponent(id)}`;
    return {
      me: () => req<PlatformMe>('GET', '/v1/platform/me'),
      /** Your platform role or null, without a 403 for everyone who isn't a Console Admin. */
      standing: () => req<{ me: PlatformMe | null }>('GET', '/v1/platform/standing'),
      overview: () => req<PlatformOverview>('GET', '/v1/platform/overview'),
      healthHistory: (range: HealthRange) =>
        req<PlatformHealthHistory>('GET', `/v1/platform/health/history?range=${range}`),
      healthAlerts: () => req<HealthAlertsView>('GET', '/v1/platform/health/alerts'),
      setHealthAlerts: (s: HealthAlertSettings) =>
        req<HealthAlertsView>('PUT', '/v1/platform/health/alerts', s),
      takeHealthAlert: (id: string) =>
        req<HealthAlertsView>('POST', `/v1/platform/health/alerts/${encodeURIComponent(id)}/take`),
      notices: () => req<ConsoleNotices>('GET', '/v1/platform/notices'),
      setMaintenance: (m: MaintenanceSettings) =>
        req<ConsoleNotices>('PUT', '/v1/platform/notices/maintenance', m),
      saveAnnouncement: (id: string | null, a: AnnouncementInput) =>
        req<ConsoleNotices>(
          id ? 'PUT' : 'POST',
          `/v1/platform/notices/announcements${id ? `/${encodeURIComponent(id)}` : ''}`,
          a,
        ),
      deleteAnnouncement: (id: string) =>
        req<ConsoleNotices>(
          'DELETE',
          `/v1/platform/notices/announcements/${encodeURIComponent(id)}`,
        ),
      /** Drafts, preview, saved versions and rollback (docs/configuration.md). */
      config: () => req<ConfigView>('GET', '/v1/platform/config'),
      previewConfig: (q: ConfigPreviewQuery) =>
        req<ConfigPreview>('GET', `/v1/platform/config/preview?${qs(q)}`),
      publishDraft: (body: PublishConfigRequest) =>
        req<ConfigView>('POST', '/v1/platform/config/draft/publish', body),
      keepDraft: (id: string) =>
        req<ConfigDraft>('POST', `/v1/platform/config/draft/${encodeURIComponent(id)}/keep`),
      removeDraft: (id: string | null) =>
        req<ConfigDraft>(
          'DELETE',
          `/v1/platform/config/draft${id ? `/${encodeURIComponent(id)}` : ''}`,
        ),
      saveVersion: (name: string) =>
        req<ConfigView>('POST', '/v1/platform/config/versions', { name }),
      compareVersion: (id: string) =>
        req<ConfigCompare>('GET', `/v1/platform/config/versions/${encodeURIComponent(id)}`),
      restoreVersion: (id: string, body: RestoreConfigRequest) =>
        req<ConfigView>(
          'POST',
          `/v1/platform/config/versions/${encodeURIComponent(id)}/restore`,
          body,
        ),
      deleteVersion: (id: string) =>
        req<ConfigView>('DELETE', `/v1/platform/config/versions/${encodeURIComponent(id)}`),
      testHealthAlert: () => req<{ sentTo: string }>('POST', '/v1/platform/health/alerts/test'),
      dashboard: () => req<PlatformDashboard>('GET', '/v1/platform/dashboard'),
      people: (q: DirectoryQuery) => req<DirectoryPage>('GET', `/v1/platform/people?${qs(q)}`),
      person: (tenantId: string, userId: string) =>
        req<DirectoryPersonDetail>(
          'GET',
          `/v1/platform/people/${encodeURIComponent(tenantId)}/${encodeURIComponent(userId)}`,
        ),
      orgs: (q: PlatformOrgQuery) => req<PlatformOrgPage>('GET', `/v1/platform/orgs?${qs(q)}`),
      org: (id: string) => req<PlatformOrgDetail>('GET', o(id)),
      support: (id: string) => req<PlatformSupportView>('GET', `${o(id)}/support`),
      create: (body: CreatePlatformOrgRequest) =>
        req<PlatformOrg>('POST', '/v1/platform/orgs', body),
      orgAccounts: (id: string) => req<ManagedAccounts>('GET', `${o(id)}/accounts`),
      accountDetail: (id: string, userId: string) =>
        req<ConsoleAccountDetail>('GET', `${o(id)}/accounts/${encodeURIComponent(userId)}`),
      accountAction: (id: string, userId: string, body: AccountAction) =>
        req<ManagedAccount>(
          'POST',
          `${o(id)}/accounts/${encodeURIComponent(userId)}/actions`,
          body,
        ),
      deleteAccount: (id: string, userId: string, body: { confirm: string; reason: string }) =>
        req('DELETE', `${o(id)}/accounts/${encodeURIComponent(userId)}`, body),
      transferOwner: (id: string, userId: string, reason: string, lock: boolean) =>
        req<ManagedAccounts>('POST', `${o(id)}/owner`, { userId, reason, lock }),
      // Full control of one organization and its accounts (docs/console-control.md).
      createAccount: (id: string, body: ConsoleCreateAccountRequest) =>
        req<InvitedMember>('POST', `${o(id)}/accounts`, body),
      setPersonRules: (
        id: string,
        userId: string,
        body: { denied: TenantPermission[]; lockRole: boolean; reason: string },
      ) => req<ManagedAccount>('PUT', `${o(id)}/accounts/${u(userId)}/rules`, body),
      personActivity: (id: string, userId: string) =>
        req<PersonActivity>('GET', `${o(id)}/accounts/${u(userId)}/activity`),
      personSessions: (id: string, userId: string) =>
        req<ConsoleSession[]>('GET', `${o(id)}/accounts/${u(userId)}/sessions`),
      endSession: (id: string, sessionId: string, reason = '') =>
        req('POST', `${o(id)}/sessions/${u(sessionId)}/end`, { reason }),
      endAllSessions: (id: string, reason: string) =>
        req<{ ended: number }>('POST', `${o(id)}/sessions/end-all`, { reason }),
      terminate: (id: string, reason: string, confirmSlug: string) =>
        req<PlatformOrg>('POST', `${o(id)}/terminate`, { reason, confirmSlug }),
      reinstate: (id: string, reason: string) =>
        req<PlatformOrg>('POST', `${o(id)}/reinstate`, { reason }),
      lockdown: (id: string, reason: string, requireNewPasswords: boolean) =>
        req<LockdownResult>('POST', `${o(id)}/lockdown`, { reason, requireNewPasswords }),
      updateClient: (id: string, body: UpdateClientProfileRequest) =>
        req<PlatformOrgDetail>('PATCH', `${o(id)}/client`, body),
      resetSettings: (id: string, areas: OrgResetArea[], reason: string) =>
        req('POST', `${o(id)}/reset-settings`, { areas, reason }),
      orgRules: (id: string) => req<OrgRules>('GET', `${o(id)}/rules`),
      setOrgRules: (
        id: string,
        body: Pick<OrgRules, 'denied' | 'lockRolePermissions' | 'lockSignIn'> & { reason: string },
      ) => req<OrgRules>('PUT', `${o(id)}/rules`, body),
      orgSecurity: (id: string) => req<OrgSecurity>('GET', `${o(id)}/security`),
      setSignIn: (id: string, policy: SessionPolicy) =>
        req('PUT', `${o(id)}/sign-in`, {
          idleDays: policy.idleDays,
          maxAgeDays: policy.maxAgeDays,
          requireTwoStep: !!policy.requireTwoStep,
        }),
      structure: (id: string) => req<OrgStructure>('GET', `${o(id)}/structure`),
      saveTeam: (id: string, teamId: string | null, body: SaveMemberGroupRequest) =>
        req<OrgStructure>(
          teamId ? 'PUT' : 'POST',
          `${o(id)}/teams${teamId ? `/${u(teamId)}` : ''}`,
          body,
        ),
      removeTeam: (id: string, teamId: string) =>
        req<OrgStructure>('DELETE', `${o(id)}/teams/${u(teamId)}`),
      restoreTeam: (id: string, teamId: string) =>
        req<OrgStructure>('POST', `${o(id)}/teams/${u(teamId)}/restore`),
      chatAction: (id: string, chatId: string, body: ChatActionRequest) =>
        req<OrgStructure>('POST', `${o(id)}/chats/${u(chatId)}`, body),
      subscriptionAction: (id: string, body: SubscriptionAction) =>
        req<Subscription>('POST', `${o(id)}/subscription`, body),
      startPreview: (id: string, userId: string, reason: string) =>
        req<PreviewStarted>('POST', `${o(id)}/preview`, { userId, reason }),
      controlOverview: (days: number) =>
        req<ControlOverview>('GET', `/v1/platform/control-overview?days=${days}`),
      exportOrgs: () => download('/v1/platform/exports/organizations', 'organizations.csv'),
      exportUsers: (tenantId?: string) =>
        download(
          `/v1/platform/exports/users${tenantId ? `?tenantId=${u(tenantId)}` : ''}`,
          'users.csv',
        ),
      exportAudit: (q: PlatformAuditQuery) =>
        download(`/v1/platform/audit/export?${qs(q)}`, 'console-audit.csv'),
      verifyAudit: () => req<AuditVerification>('GET', '/v1/platform/audit/verify'),
      copyProtection: () => req<CopyProtection>('GET', '/v1/platform/copy-protection'),
      setCopyProtection: (c: CopyProtection) =>
        req<CopyProtection>('PUT', '/v1/platform/copy-protection', c),
      passwordPolicy: () => req<PasswordPolicy>('GET', '/v1/platform/password-policy'),
      setPasswordPolicy: (p: PasswordPolicy) =>
        req<PasswordPolicy>('PUT', '/v1/platform/password-policy', p),
      rename: (id: string, name: string) => req<PlatformOrg>('PATCH', o(id), { name }),
      suspend: (id: string, reason: string) =>
        req<PlatformOrg>('POST', `${o(id)}/suspend`, { clientActionId: uuidv7(), reason }),
      reactivate: (id: string, reason: string) =>
        req<PlatformOrg>('POST', `${o(id)}/reactivate`, { reason }),
      /** What Delete does: closed and kept, until restored. */
      archive: (id: string, reason: string) =>
        req<PlatformOrg>('POST', `${o(id)}/archive`, { clientActionId: uuidv7(), reason }),
      restore: (id: string) =>
        req<PlatformOrg>('POST', `${o(id)}/restore`, { clientActionId: uuidv7() }),
      /** Permanent, from the archive only: the address typed and your own password. */
      scheduleDeletion: (id: string, confirmSlug: string, password: string) =>
        req<PlatformOrg>('POST', `${o(id)}/deletion`, {
          clientActionId: uuidv7(),
          confirmSlug,
          password,
        }),
      cancelDeletion: (id: string) => req<PlatformOrg>('DELETE', `${o(id)}/deletion`),
      assignPlan: (id: string, body: PlatformAssignPlanRequest) =>
        req<Subscription>('PUT', `${o(id)}/plan`, body),
      plans: () => req<BillingPlan[]>('GET', '/v1/platform/billing/plans'),
      admins: () => req<PlatformAdmin[]>('GET', '/v1/platform/admins'),
      accounts: (q: string) =>
        req<PlatformAccount[]>('GET', `/v1/platform/accounts?q=${encodeURIComponent(q)}`),
      addAdmin: (a: { tenantId: string; userId: string; role: PlatformRole }) =>
        req<PlatformAdmin>('POST', '/v1/platform/admins', a),
      setRole: (adminId: string, role: PlatformRole) =>
        req<PlatformAdmin>('PATCH', `/v1/platform/admins/${adminId}`, { role }),
      removeAdmin: (adminId: string) => req('DELETE', `/v1/platform/admins/${adminId}`),
      createConsoleAdmin: (a: CreateConsoleAdminRequest) =>
        req<CreatedConsoleAdmin>('POST', '/v1/platform/admins/console', a),
      createClient: (body: CreateClientRequest) =>
        req<CreatedClient>('POST', '/v1/platform/clients', body),
      /** The apps this client uses the chat in (docs/client-apps.md). */
      clientApps: (id: string) => req<ClientAppView[]>('GET', `${o(id)}/apps`),
      connectApp: (id: string, body: ConnectClientAppRequest) =>
        req<ClientAppView>('POST', `${o(id)}/apps`, body),
      changeApp: (id: string, app: string, body: UpdateClientAppRequest) =>
        req<ClientAppView>('PATCH', `${o(id)}/apps/${app}`, body),
      removeApp: (id: string, app: string) => req<void>('DELETE', `${o(id)}/apps/${app}`),
      makeAppKey: (id: string, app: string) =>
        req<ClientAppKey>('POST', `${o(id)}/apps/${app}/key`),
      removeAppKey: (id: string, app: string) =>
        req<ClientAppView>('DELETE', `${o(id)}/apps/${app}/key`),
      emailApp: (id: string, app: string, to: string) =>
        req<void>('POST', `${o(id)}/apps/${app}/email`, { to }),
      appLayout: (app: string, tenantId?: string) =>
        req<AppLayoutView>(
          'GET',
          `/v1/platform/app-layouts/${encodeURIComponent(app)}${tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''}`,
        ),
      saveAppLayout: (app: string, body: SaveAppLayoutRequest) =>
        req<AppLayoutView>('PUT', `/v1/platform/app-layouts/${encodeURIComponent(app)}`, body),
      followAppLayout: (app: string, tenantId: string) =>
        req<AppLayoutView>(
          'DELETE',
          `/v1/platform/app-layouts/${encodeURIComponent(app)}/clients/${tenantId}`,
        ),
      sampApps: () => req<PartnerAppView[]>('GET', '/v1/platform/samp-apps'),
      ownerInvite: (id: string) => req<OwnerInvite>('POST', `${o(id)}/owner-invite`),
      signupPolicy: () => req<SignupPolicy>('GET', '/v1/platform/signup-policy'),
      setSignupPolicy: (workspaceSignup: boolean) =>
        req<SignupPolicy>('PUT', '/v1/platform/signup-policy', { workspaceSignup }),
      audit: (q: PlatformAuditQuery) =>
        req<PlatformAuditPage>('GET', `/v1/platform/audit?${qs(q)}`),
      forcePasswordReset: (id: string, userId: string) =>
        req<ForcedPasswordReset>(
          'POST',
          `${o(id)}/people/${encodeURIComponent(userId)}/password-reset`,
        ),
      activity: (q: PlatformActivityQuery) =>
        req<PlatformActivityPage>('GET', `/v1/platform/activity?${qs(q)}`),
      contentPolicy: () => req<ContentPolicyView>('GET', '/v1/platform/content-policy'),
      setContentPolicy: (policy: ContentPolicy) =>
        req<ContentPolicyView>('PUT', '/v1/platform/content-policy', policy),
      retention: () => req<ActivityRetention>('GET', '/v1/platform/activity/retention'),
      setRetention: (days: number | null) =>
        req<ActivityRetention>('PUT', '/v1/platform/activity/retention', { days }),
      exportActivity: (q: PlatformActivityQuery) =>
        download(`/v1/platform/activity/export?${qs(q)}`, 'sampconnect-activity.csv'),
    };
  }, [getAccessToken]);
}
export type PlatformApi = ReturnType<typeof usePlatformApi>;

/**
 * Refetch when another Console Admin (or you, on another device) changes this area of the
 * console, and after a reconnect.
 */
export function usePlatformChange(
  areas: PlatformChangedEvent['area'][],
  fn: (tenantId?: string) => void,
) {
  useEngineChange(['platform'], (e) => {
    if (e.type === 'reconnected') fn();
    else if (e.type === 'platform' && areas.includes(e.area)) fn(e.tenantId);
  });
}

/** Your platform role, or null. Kept live: being added or removed shows or hides the console. */
export function usePlatformRole(enabled: boolean): PlatformMe | null | undefined {
  const api = usePlatformApi();
  const [me, setMe] = React.useState<PlatformMe | null | undefined>(
    // undefined = still asking, so a refresh on this screen waits instead of leaving it.
    undefined,
  );
  const load = React.useCallback(() => {
    if (!enabled) return setMe(null);
    api
      .standing()
      .then((r) => setMe(r.me))
      .catch((e: unknown) => {
        if (e instanceof ApiFailure && (e.status === 403 || e.status === 401)) setMe(null);
      });
  }, [api, enabled]);
  React.useEffect(load, [load]);
  usePlatformChange(['me'], load);
  return me;
}
