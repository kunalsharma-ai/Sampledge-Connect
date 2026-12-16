'use client';
import type {
  Conversation,
  GroupInvitePreview,
  GroupSettings,
  MessageSeenBy,
  SetGroupIconRequest,
} from '@sampledge/contracts';
import { apiRequest } from './api';

type Token = () => Promise<string | null>;

/** Group chats (docs/groups.md). Every change comes back to all devices as conversation:upsert. */
export const groupsApi = {
  setIcon: async (t: Token, id: string, icon: SetGroupIconRequest | null) =>
    icon
      ? apiRequest<Conversation>('PUT', `/v1/conversations/${id}/icon`, {
          token: await t(),
          body: icon,
        })
      : apiRequest<Conversation>('DELETE', `/v1/conversations/${id}/icon`, { token: await t() }),
  update: async (t: Token, id: string, patch: { name?: string; topic?: string | null }) =>
    apiRequest<Conversation>('PATCH', `/v1/conversations/${id}`, { token: await t(), body: patch }),
  addMembers: async (t: Token, id: string, userIds: string[]) =>
    apiRequest<Conversation>('POST', `/v1/conversations/${id}/members`, {
      token: await t(),
      body: { userIds },
    }),
  removeMember: async (t: Token, id: string, userId: string) =>
    apiRequest<void>('DELETE', `/v1/conversations/${id}/members/${userId}`, { token: await t() }),
  setRole: async (t: Token, id: string, userId: string, admin: boolean) =>
    apiRequest<Conversation>('PUT', `/v1/conversations/${id}/members/${userId}/role`, {
      token: await t(),
      body: { role: admin ? 'moderator' : 'member' },
    }),
  setSettings: async (t: Token, id: string, settings: Partial<GroupSettings>) =>
    apiRequest<Conversation>('PUT', `/v1/conversations/${id}/group-settings`, {
      token: await t(),
      body: settings,
    }),
  createInvite: async (t: Token, id: string, reset = false) =>
    apiRequest<Conversation>('POST', `/v1/conversations/${id}/invite`, {
      token: await t(),
      body: { reset },
    }),
  revokeInvite: async (t: Token, id: string) =>
    apiRequest<Conversation>('DELETE', `/v1/conversations/${id}/invite`, { token: await t() }),
  previewInvite: async (t: Token, code: string) =>
    apiRequest<GroupInvitePreview>('GET', `/v1/group-invites/${encodeURIComponent(code)}`, {
      token: await t(),
    }),
  join: async (t: Token, code: string) =>
    apiRequest<Conversation>('POST', `/v1/group-invites/${encodeURIComponent(code)}/join`, {
      token: await t(),
    }),
  seenBy: async (t: Token, messageId: string) =>
    apiRequest<MessageSeenBy>('GET', `/v1/messages/${messageId}/seen`, { token: await t() }),
};

/** The full invite URL to share (opens the app and asks to join). */
export const inviteUrl = (code: string) =>
  `${typeof window === 'undefined' ? '' : window.location.origin}/app?join=${encodeURIComponent(code)}`;
