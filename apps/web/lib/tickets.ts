'use client';
import * as React from 'react';
import type {
  ApiError,
  HelpArticle,
  HelpArticleInput,
  SupportHome,
  SupportSettingsInput,
  Ticket,
  TicketEscalateInput,
  TicketFile,
  TicketInput,
  TicketList,
  TicketPatch,
  TicketReplyInput,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { API_URL } from './config';
import { useAuth } from './auth';

/** The bytes of one picture or PDF: from the team (with a token) or from the customer. */
export async function sendTicketFile(
  path: string,
  file: File,
  token: string | null,
): Promise<TicketFile> {
  const res = await fetch(`${API_URL}${path}?name=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: file,
  });
  const body = (await res.json().catch(() => null)) as (TicketFile & { error?: ApiError }) | null;
  if (!res.ok || !body)
    throw new ApiFailure(
      res.status,
      body?.error ?? { code: 'INTERNAL', message: `${file.name} was not added. Try again.` },
    );
  return body;
}

/** Business → Tickets & Help (docs/support-tickets.md). */
export function useTicketsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const S = '/v1/business/support';
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `${S}${path}`, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    return {
      home: () => req<SupportHome>('GET', '/home'),
      saveSettings: (b: SupportSettingsInput) => req<SupportHome>('PUT', '/settings', b),
      list: (q: Record<string, string | undefined>) =>
        req<TicketList>(
          'GET',
          `/tickets?${new URLSearchParams(Object.entries(q).filter((x): x is [string, string] => !!x[1]))}`,
        ),
      ticket: (id: string) => req<Ticket>('GET', `/tickets/${enc(id)}`),
      create: (b: TicketInput) => req<Ticket>('POST', '/tickets', b),
      patch: (id: string, b: TicketPatch) => req<Ticket>('PATCH', `/tickets/${enc(id)}`, b),
      remove: (id: string) => req('DELETE', `/tickets/${enc(id)}`),
      write: (id: string, kind: 'reply' | 'note', b: TicketReplyInput) =>
        req<Ticket>('POST', `/tickets/${enc(id)}/${kind}`, b),
      escalate: (id: string, b: TicketEscalateInput) =>
        req<Ticket>('POST', `/tickets/${enc(id)}/escalate`, b),
      file: async (id: string, file: File) =>
        sendTicketFile(`${S}/tickets/${enc(id)}/files`, file, await getAccessToken()),
      saveArticle: (id: string | null, b: HelpArticleInput) =>
        req<HelpArticle>(id ? 'PUT' : 'POST', id ? `/articles/${enc(id)}` : '/articles', b),
      removeArticle: (id: string) => req('DELETE', `/articles/${enc(id)}`),
    };
  }, [getAccessToken]);
}
export type TicketsApi = ReturnType<typeof useTicketsApi>;
