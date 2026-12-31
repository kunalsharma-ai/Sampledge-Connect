'use client';
import * as React from 'react';
import type {
  AudienceInput,
  AudienceMember,
  AudienceRules,
  Broadcast,
  BroadcastEstimate,
  BroadcastInput,
  BroadcastRecipient,
  ChannelStatus,
  ContactImportInput,
  ContactImportResult,
  MarketingAudience,
  MarketingOverview,
  MarketingSettings,
  MarketingSettingsView,
  MarketingTemplate,
  MarketingTemplateInput,
  NetworkAudienceRules,
  NetworkReachOptions,
  Suppression,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';

const B = '/v1/business/broadcasts';

/** Business → Broadcasts (docs/broadcasts.md). */
export function useBroadcastsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `${B}${path}`, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    return {
      overview: () => req<MarketingOverview>('GET', '/overview'),
      channels: () => req<ChannelStatus[]>('GET', '/channels'),
      settings: () => req<MarketingSettingsView>('GET', '/settings'),
      saveSettings: (s: MarketingSettings) => req<MarketingSettingsView>('PUT', '/settings', s),
      network: () => req<NetworkReachOptions>('GET', '/network'),
      audiences: () => req<MarketingAudience[]>('GET', '/audiences'),
      audience: (id: string) =>
        req<{ audience: MarketingAudience; members: AudienceMember[]; more: number }>(
          'GET',
          `/audiences/${enc(id)}`,
        ),
      createAudience: (b: AudienceInput) => req<MarketingAudience>('POST', '/audiences', b),
      updateAudience: (
        id: string,
        b: {
          name?: string;
          description?: string | null;
          rules?: AudienceRules;
          network?: NetworkAudienceRules;
        },
      ) => req<unknown>('PATCH', `/audiences/${enc(id)}`, b),
      setMembers: (id: string, b: { add?: string[]; remove?: string[] }) =>
        req<unknown>('PUT', `/audiences/${enc(id)}/members`, b),
      deleteAudience: (id: string) => req<unknown>('DELETE', `/audiences/${enc(id)}`),
      importContacts: (b: ContactImportInput) =>
        req<ContactImportResult>('POST', '/audiences/import', b),
      suppressions: (q = '') => req<Suppression[]>('GET', `/suppressions?q=${enc(q)}`),
      suppress: (b: { channel: string; address: string; note?: string }) =>
        req<unknown>('POST', '/suppressions', b),
      unsuppress: (id: string) => req<unknown>('DELETE', `/suppressions/${enc(id)}`),
      templates: () => req<MarketingTemplate[]>('GET', '/templates'),
      createTemplate: (b: MarketingTemplateInput) =>
        req<MarketingTemplate>('POST', '/templates', b),
      updateTemplate: (id: string, b: Partial<MarketingTemplateInput>) =>
        req<MarketingTemplate>('PATCH', `/templates/${enc(id)}`, b),
      deleteTemplate: (id: string) => req<unknown>('DELETE', `/templates/${enc(id)}`),
      submitTemplate: (id: string) =>
        req<MarketingTemplate>('POST', `/templates/${enc(id)}/submit`),
      syncTemplates: () => req<MarketingTemplate[]>('POST', '/templates/sync'),
      testTemplate: (id: string, b: { channel: string; to: string[] }) =>
        req<{ results: { to: string; ok: boolean; error: string | null }[] }>(
          'POST',
          `/templates/${enc(id)}/test`,
          b,
        ),
      list: (status = '') => req<Broadcast[]>('GET', `?status=${enc(status)}`),
      get: (id: string) => req<Broadcast>('GET', `/${enc(id)}`),
      create: (b: BroadcastInput) => req<Broadcast>('POST', '', b),
      update: (id: string, b: Partial<BroadcastInput>) => req<Broadcast>('PATCH', `/${enc(id)}`, b),
      remove: (id: string) => req<unknown>('DELETE', `/${enc(id)}`),
      estimate: (id: string) => req<BroadcastEstimate>('GET', `/${enc(id)}/estimate`),
      recipients: (id: string, status = '', page = 0) =>
        req<{ items: BroadcastRecipient[]; total: number }>(
          'GET',
          `/${enc(id)}/recipients?status=${enc(status)}&page=${page}`,
        ),
      duplicate: (id: string) => req<Broadcast>('POST', `/${enc(id)}/duplicate`),
      submit: (id: string) => req<Broadcast>('POST', `/${enc(id)}/submit`),
      review: (id: string, approve: boolean, note = '') =>
        req<Broadcast>('POST', `/${enc(id)}/review`, { approve, note }),
      control: (id: string, action: 'pause' | 'resume' | 'cancel') =>
        req<Broadcast>('POST', `/${enc(id)}/${action}`),
    };
  }, [getAccessToken]);
}

export type BroadcastsApi = ReturnType<typeof useBroadcastsApi>;
