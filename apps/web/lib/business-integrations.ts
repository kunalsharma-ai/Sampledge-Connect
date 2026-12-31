'use client';
import * as React from 'react';
import type {
  ApiKeyInput,
  EnquiryFormInput,
  FormAnswerList,
  HookDelivery,
  HookInput,
  IntegrationsHome,
  LinksPageInput,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';

/** Business → Integrations (docs/business-integrations.md). */
export function useIntegrationsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `/v1/business/integrations${path}`, {
        token: await getAccessToken(),
        body,
      });
    const enc = encodeURIComponent;
    type Home = IntegrationsHome;
    return {
      home: () => req<Home>('GET', '/home'),
      addKey: (b: ApiKeyInput) => req<{ key: string; home: Home }>('POST', '/keys', b),
      removeKey: (id: string) => req<Home>('DELETE', `/keys/${enc(id)}`),
      saveHook: (id: string | null, b: HookInput) =>
        req<Home>(id ? 'PUT' : 'POST', id ? `/hooks/${enc(id)}` : '/hooks', b),
      removeHook: (id: string) => req<Home>('DELETE', `/hooks/${enc(id)}`),
      deliveries: (id: string) =>
        req<{ deliveries: HookDelivery[] }>('GET', `/hooks/${enc(id)}/deliveries`),
      test: (id: string) =>
        req<{ deliveries: HookDelivery[] }>('POST', `/hooks/${enc(id)}/test`, {}),
      again: (id: string, d: string) =>
        req<{ deliveries: HookDelivery[] }>('POST', `/hooks/${enc(id)}/deliveries/${enc(d)}`, {}),
      saveForm: (id: string | null, b: EnquiryFormInput) =>
        req<Home>(id ? 'PUT' : 'POST', id ? `/forms/${enc(id)}` : '/forms', b),
      removeForm: (id: string) => req<Home>('DELETE', `/forms/${enc(id)}`),
      answers: (open: boolean) => req<FormAnswerList>('GET', `/enquiries${open ? '?open=1' : ''}`),
      done: (id: string, done: boolean) =>
        req<{ done: boolean }>('POST', `/enquiries/${enc(id)}/done`, { done }),
      savePage: (b: LinksPageInput) => req<Home>('PUT', '/page', b),
    };
  }, [getAccessToken]);
}
export type IntegrationsApi = ReturnType<typeof useIntegrationsApi>;
