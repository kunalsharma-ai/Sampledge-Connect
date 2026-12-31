'use client';
import * as React from 'react';
import type {
  FeedbackFilter,
  FeedbackList,
  FeedbackSettingsInput,
  LoyaltyHome,
  LoyaltyMember,
  LoyaltyMemberList,
  LoyaltyMemberRow,
  LoyaltySettingsInput,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';

/** Business → Loyalty & Feedback (docs/loyalty.md). */
export function useLoyaltyApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `/v1/business/loyalty${path}`, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    return {
      home: () => req<LoyaltyHome>('GET', '/home'),
      save: (b: LoyaltySettingsInput) => req<LoyaltyHome>('PUT', '/settings', b),
      saveFeedback: (b: FeedbackSettingsInput) => req<LoyaltyHome>('PUT', '/feedback-settings', b),
      members: (q: string, level: string) =>
        req<LoyaltyMemberList>('GET', `/members?q=${enc(q)}&level=${enc(level)}`),
      member: (id: string) => req<LoyaltyMember>('GET', `/members/${enc(id)}`),
      join: (contactId: string) => req<LoyaltyMember>('POST', '/members', { contactId }),
      give: (id: string, b: { points: number; reason: string; key: string }) =>
        req<LoyaltyMember>('POST', `/members/${enc(id)}/points`, b),
      take: (id: string, b: { rewardId: string; key: string }) =>
        req<LoyaltyMember>('POST', `/members/${enc(id)}/rewards`, b),
      claim: (id: string, act: 'given' | 'cancel') =>
        req<LoyaltyHome>('POST', `/rewards/${enc(id)}/${act}`, {}),
      ofContact: (id: string) =>
        req<{ on: boolean; pointsName: string; member: LoyaltyMemberRow | null }>(
          'GET',
          `/contacts/${enc(id)}`,
        ),
      feedback: (f: FeedbackFilter) => req<FeedbackList>('GET', `/feedback?filter=${f}`),
      done: (id: string, done: boolean, note: string) =>
        req<{ done: boolean }>('POST', `/feedback/${enc(id)}/done`, { done, note }),
    };
  }, [getAccessToken]);
}
export type LoyaltyApi = ReturnType<typeof useLoyaltyApi>;

/**
 * The friend who sent somebody (`?ref=`), kept until the browser closes: the address changes while
 * they look around the shop.
 */
export function useReferral(place: string): () => string {
  const key = `sc-ref:${place}`;
  React.useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref && /^[a-z0-9]{4,12}$/i.test(ref))
      try {
        sessionStorage.setItem(key, ref.toUpperCase());
      } catch {
        // Private browsing without storage: the friend is simply not thanked.
      }
  }, [key]);
  return React.useCallback(() => {
    try {
      return sessionStorage.getItem(key) ?? '';
    } catch {
      return '';
    }
  }, [key]);
}
