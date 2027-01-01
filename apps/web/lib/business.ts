'use client';
import * as React from 'react';
import type {
  BusinessAccessView,
  BusinessChangedEvent,
  BusinessMe,
  BusinessModuleKey,
  BusinessProfile,
  BusinessProfileInput,
  ConsoleBusinessInput,
  ConsoleBusinessView,
  CrmActivity,
  CrmActivityInput,
  CrmContact,
  CrmContactDetail,
  CrmContactInput,
  CrmContactList,
  CrmContactPatch,
  CrmDeal,
  CrmDealInput,
  CrmDealPatch,
  CrmDuplicateGroup,
  CrmFollowUps,
  CrmPersonRef,
  CrmReport,
  CrmStage,
  PipelineView,
  SetBusinessPersonRequest,
  BusinessActivityPage,
  BusinessRoleInput,
  SetPipelineRequest,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { API_URL } from './config';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

/** SampConnect Business (docs/business.md): access, profile and CRM calls. */
export function useBusinessApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    const qs = (q: Record<string, string | number | undefined | null>) =>
      new URLSearchParams(
        Object.entries(q)
          .filter(([, v]) => v !== undefined && v !== null && v !== '')
          .map(([k, v]) => [k, String(v)]),
      ).toString();
    return {
      me: () => req<BusinessMe>('GET', '/v1/business/me'),
      access: () => req<BusinessAccessView>('GET', '/v1/business/access'),
      activity: (q: Record<string, string | undefined>) =>
        req<BusinessActivityPage>('GET', `/v1/business/activity?${qs(q)}`),
      saveRole: (id: string | null, body: BusinessRoleInput) =>
        req<BusinessAccessView>(
          id ? 'PUT' : 'POST',
          `/v1/business/access/roles${id ? `/${enc(id)}` : ''}`,
          body,
        ),
      deleteRole: (id: string) =>
        req<BusinessAccessView>('DELETE', `/v1/business/access/roles/${enc(id)}`),
      setPerson: (userId: string, body: SetBusinessPersonRequest) =>
        req<BusinessAccessView>('PUT', `/v1/business/access/${enc(userId)}`, body),
      profile: () => req<BusinessProfile & { canEdit: boolean }>('GET', '/v1/business/profile'),
      saveProfile: (body: BusinessProfileInput) =>
        req<BusinessProfile & { canEdit: boolean }>('PUT', '/v1/business/profile', body),
      team: () => req<CrmPersonRef[]>('GET', '/v1/business/crm/team'),
      contacts: (q: Record<string, string | number | undefined>) =>
        req<CrmContactList>('GET', `/v1/business/crm/contacts?${qs(q)}`),
      contact: (id: string) => req<CrmContactDetail>('GET', `/v1/business/crm/contacts/${enc(id)}`),
      createContact: (body: CrmContactInput) =>
        req<CrmContactDetail>('POST', '/v1/business/crm/contacts', body),
      updateContact: (id: string, body: CrmContactPatch) =>
        req<CrmContactDetail>('PATCH', `/v1/business/crm/contacts/${enc(id)}`, body),
      deleteContact: (id: string) =>
        req<{ deleted: true }>('DELETE', `/v1/business/crm/contacts/${enc(id)}`),
      forInboxClient: (clientId: string) =>
        req<{ contact: CrmContact | null }>(
          'GET',
          `/v1/business/crm/inbox-clients/${enc(clientId)}`,
        ),
      pipeline: (q: { owner?: 'me' } = {}) =>
        req<PipelineView>('GET', `/v1/business/crm/pipeline?${qs(q)}`),
      setStages: (body: SetPipelineRequest) =>
        req<CrmStage[]>('PUT', '/v1/business/crm/pipeline/stages', body),
      reports: (days: number) => req<CrmReport>('GET', `/v1/business/crm/reports?days=${days}`),
      duplicates: () => req<CrmDuplicateGroup[]>('GET', '/v1/business/crm/duplicates'),
      merge: (keepId: string, mergeId: string) =>
        req<CrmContactDetail>('POST', '/v1/business/crm/contacts/merge', { keepId, mergeId }),
      /** The list as filtered, as a file. Business managers only. */
      exportContacts: async (q: Record<string, string | undefined>) => {
        const res = await fetch(`${API_URL}/v1/business/crm/contacts/export?${qs(q)}`, {
          headers: { authorization: `Bearer ${await getAccessToken()}` },
        });
        if (!res.ok) throw new Error(`Export failed (${res.status})`);
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement('a');
        a.href = url;
        a.download = 'contacts.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      createDeal: (body: CrmDealInput) => req<CrmDeal>('POST', '/v1/business/crm/deals', body),
      deal: (id: string) =>
        req<CrmDeal & { activities: CrmActivity[] }>('GET', `/v1/business/crm/deals/${enc(id)}`),
      updateDeal: (id: string, body: CrmDealPatch) =>
        req<CrmDeal>('PATCH', `/v1/business/crm/deals/${enc(id)}`, body),
      deleteDeal: (id: string) =>
        req<{ deleted: true }>('DELETE', `/v1/business/crm/deals/${enc(id)}`),
      addActivity: (body: CrmActivityInput) =>
        req<CrmActivity>('POST', '/v1/business/crm/activities', body),
      setDone: (id: string, done: boolean) =>
        req<CrmActivity>('PUT', `/v1/business/crm/activities/${enc(id)}/done`, { done }),
      deleteActivity: (id: string) =>
        req<{ deleted: true }>('DELETE', `/v1/business/crm/activities/${enc(id)}`),
      followUps: () =>
        req<CrmFollowUps & { names: Record<string, string> }>('GET', '/v1/business/crm/follow-ups'),
      // Console (docs/business.md → Console)
      consoleGet: (tenantId: string) =>
        req<ConsoleBusinessView>('GET', `/v1/platform/orgs/${enc(tenantId)}/business`),
      consoleSet: (tenantId: string, body: ConsoleBusinessInput) =>
        req<ConsoleBusinessView>('PUT', `/v1/platform/orgs/${enc(tenantId)}/business`, body),
    };
  }, [getAccessToken]);
}

export type BusinessApi = ReturnType<typeof useBusinessApi>;

const OFF: BusinessMe = { enabled: false, seat: false, modules: [], levels: {}, canManage: false };
export type LoadedBusinessMe = BusinessMe & { loaded: boolean };

/**
 * Whether this person sees the Business switch, and which entries. Refetched live when the
 * console, the owner or a plan changes it. Anyone without a seat gets "off" and never sees it.
 */
export function useLoadBusinessMe(enabled: boolean): LoadedBusinessMe {
  const api = useBusinessApi();
  const [me, setMe] = React.useState<LoadedBusinessMe>({ ...OFF, loaded: !enabled });
  const load = React.useCallback(() => {
    if (!enabled) return setMe({ ...OFF, loaded: true });
    api
      .me()
      .then((r) => {
        // OFF first: a server from before roles sends no levels.
        const next = { ...OFF, ...r, loaded: true };
        setMe((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
      })
      .catch((e: unknown) => {
        if (e instanceof ApiFailure && (e.status === 403 || e.status === 401))
          setMe({ ...OFF, loaded: true });
        // Offline: keep what we had; the menu stays as it was.
      });
  }, [api, enabled]);
  React.useEffect(load, [load]);
  useEngineChange(['business', 'entitlements'], (e) => {
    if (e.type === 'reconnected' || e.type === 'entitlements') return load();
    if (e.type === 'business' && e.area === 'access') load();
  });
  return me;
}

export interface MissingSections {
  /** Not given to this person. */
  notGiven: BusinessModuleKey[];
  /** Not on for the workspace (managers only). */
  notOn: BusinessModuleKey[];
  /** Given, but the console hid them in Sections & menus (managers only). */
  hidden: BusinessModuleKey[];
  count: number;
}
/** Business sections this person's menu leaves out, by who can change it. */
export function missingSections(
  me: BusinessMe,
  inMenu: (key: BusinessModuleKey) => boolean,
): MissingSections {
  const notGiven = me.more?.notGiven ?? [];
  const notOn = me.more?.notOn ?? [];
  const hidden = me.canManage ? me.modules.filter((k) => !inMenu(k)) : [];
  return { notGiven, notOn, hidden, count: notGiven.length + notOn.length + hidden.length };
}

/** Calls `fn` when Business data in these areas changes on any device (or after reconnecting). */
export function useBusinessChange(areas: BusinessChangedEvent['area'][], fn: () => void) {
  const key = areas.join(',');
  useEngineChange(['business'], (e) => {
    if (e.type === 'reconnected') return fn();
    if (e.type === 'business' && key.split(',').includes(e.area)) fn();
  });
}

/** Money helpers live in contracts so the phone shows the same. */
export { dealMoney as money, dealTotals as totals } from '@sampledge/contracts';
