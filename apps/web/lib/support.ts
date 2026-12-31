'use client';
import * as React from 'react';
import type {
  BotFlow,
  ChatbotDetail,
  ChatbotHome,
  InboxAgents,
  InboxConversationDetail,
  WebchatHome,
  WebchatSettingsInput,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';

/** Business → Chatbot, Website Chat and live support (docs/chatbot.md, docs/website-chat.md). */
export function useSupportApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    const B = '/v1/business/chatbots';
    const W = '/v1/business/webchat';
    const I = '/v1/inbox';
    return {
      bots: () => req<ChatbotHome>('GET', B),
      createBot: (b: { name: string; template: string }) => req<ChatbotDetail>('POST', B, b),
      bot: (id: string) => req<ChatbotDetail>('GET', `${B}/${enc(id)}`),
      saveBot: (id: string, b: { name?: string; flow?: BotFlow; basedOn?: string }) =>
        req<ChatbotDetail>('PATCH', `${B}/${enc(id)}`, b),
      deleteBot: (id: string) => req<ChatbotHome>('DELETE', `${B}/${enc(id)}`),
      copyBot: (id: string) => req<ChatbotDetail>('POST', `${B}/${enc(id)}/copy`),
      publishBot: (id: string) => req<ChatbotDetail>('POST', `${B}/${enc(id)}/publish`),
      setBotLive: (id: string, on: boolean) =>
        req<ChatbotDetail>('PUT', `${B}/${enc(id)}/live`, { on }),
      setBotOnSampConnect: (id: string, on: boolean) =>
        req<ChatbotDetail>('PUT', `${B}/${enc(id)}/sampconnect`, { on }),
      restoreBot: (id: string, version: number) =>
        req<ChatbotDetail>('POST', `${B}/${enc(id)}/versions/${version}/restore`),

      websites: () => req<WebchatHome>('GET', W),
      createWebsite: (b: WebchatSettingsInput) => req<WebchatHome>('POST', W, b),
      updateWebsite: (id: string, b: Partial<WebchatSettingsInput>) =>
        req<WebchatHome>('PATCH', `${W}/${enc(id)}`, b),
      deleteWebsite: (id: string) => req<WebchatHome>('DELETE', `${W}/${enc(id)}`),

      agents: () => req<InboxAgents>('GET', `${I}/agents`),
      setAvailable: (available: boolean) =>
        req<InboxAgents>('PUT', `${I}/agents/me`, { available }),
      takeOver: (id: string) =>
        req<InboxConversationDetail>('POST', `${I}/conversations/${enc(id)}/take-over`),
      handBack: (id: string) =>
        req<InboxConversationDetail>('POST', `${I}/conversations/${enc(id)}/hand-back`),
    };
  }, [getAccessToken]);
}
export type SupportApi = ReturnType<typeof useSupportApi>;

export const supportError = (e: unknown) =>
  e instanceof ApiFailure ? e.message : 'Something went wrong. Try again.';
