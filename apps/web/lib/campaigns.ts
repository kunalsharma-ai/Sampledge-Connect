'use client';
import * as React from 'react';
import type {
  Campaign,
  CampaignCalendar,
  CampaignControlResult,
  CampaignInput,
  CampaignItemKind,
  CampaignOptions,
  TrackedLink,
  TrackedLinkInput,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';

const C = '/v1/business/campaigns';

/** Business → Campaigns (docs/campaigns.md). */
export function useCampaignsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `${C}${path}`, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    return {
      options: () => req<CampaignOptions>('GET', '/options'),
      list: (view: '' | 'archived' | 'templates' = '') =>
        req<Campaign[]>('GET', view ? `?view=${view}` : ''),
      get: (id: string) => req<Campaign>('GET', `/${enc(id)}`),
      create: (b: CampaignInput) => req<Campaign>('POST', '', b),
      update: (id: string, b: Partial<CampaignInput> & { archived?: boolean }) =>
        req<Campaign>('PATCH', `/${enc(id)}`, b),
      remove: (id: string) => req<unknown>('DELETE', `/${enc(id)}`),
      addItem: (id: string, kind: CampaignItemKind, itemId: string) =>
        req<Campaign>('POST', `/${enc(id)}/items`, { kind, id: itemId }),
      removeItem: (id: string, kind: CampaignItemKind, itemId: string) =>
        req<Campaign>('DELETE', `/${enc(id)}/items/${kind}/${enc(itemId)}`),
      duplicate: (id: string, b: { withItems?: boolean; template?: boolean; name?: string }) =>
        req<Campaign>('POST', `/${enc(id)}/duplicate`, b),
      control: (id: string, action: 'pause' | 'resume') =>
        req<CampaignControlResult>('POST', `/${enc(id)}/${action}`),
      calendar: (from: string, to: string) =>
        req<CampaignCalendar>('GET', `/calendar?from=${from}&to=${to}`),
      links: (campaignId = '') =>
        req<TrackedLink[]>('GET', `/links${campaignId ? `?campaignId=${enc(campaignId)}` : ''}`),
      createLink: (b: TrackedLinkInput) => req<TrackedLink>('POST', '/links', b),
      updateLink: (id: string, b: Partial<TrackedLinkInput>) =>
        req<TrackedLink>('PATCH', `/links/${enc(id)}`, b),
      removeLink: (id: string) => req<unknown>('DELETE', `/links/${enc(id)}`),
    };
  }, [getAccessToken]);
}
export type CampaignsApi = ReturnType<typeof useCampaignsApi>;

/** Today as YYYY-MM-DD in this device's time zone. */
export function todayYmd(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
