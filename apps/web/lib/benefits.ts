'use client';
import * as React from 'react';
import {
  uuidv7,
  type BenefitOrder,
  type BenefitOrders,
  type BenefitPlay,
  type BenefitSecret,
  type BenefitTaken,
  type BenefitsHome,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';
import { toApiUrl } from './config';
import { useEngineChange } from './engine';

/** Rewards & Benefits client (docs/rewards-benefits.md). */
export type OrdersView =
  'all' | 'ready' | 'gift_cards' | 'vouchers' | 'waiting' | 'used' | 'expired' | 'failed';
export function useBenefitsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `/v1/benefits${path}`, { token: await getAccessToken(), body });
    return {
      home: () => call<BenefitsHome>('GET', ''),
      agree: (version: string) => call<unknown>('POST', '/agree', { version, adult: true }),
      take: (rewardId: string, clientId: string, points: number) =>
        call<BenefitTaken>('POST', `/rewards/${rewardId}/take`, { clientId, points }),
      play: (gameId: string, clientId: string, notClosedPlace: boolean) =>
        call<BenefitPlay>('POST', `/games/${gameId}/play`, { clientId, notClosedPlace }),
      scratch: (playId: string) => call<BenefitPlay>('POST', `/plays/${playId}/scratch`),
      mine: (view: OrdersView, before?: string) =>
        call<BenefitOrders>('GET', `/mine?view=${view}${before ? `&before=${before}` : ''}`),
      open: (orderId: string) => call<BenefitSecret>('POST', `/mine/${orderId}/open`),
      used: (orderId: string, used: boolean) =>
        call<BenefitOrder>('PUT', `/mine/${orderId}/used`, { used }),
      /** Only noted; nobody waits for it. */
      copied: (orderId: string) => call<unknown>('POST', `/mine/${orderId}/copied`),
      help: (orderId: string, text: string) =>
        call<BenefitOrder>('POST', `/mine/${orderId}/help`, { text }),
    };
  }, [getAccessToken]);
}
export type BenefitsApi = ReturnType<typeof useBenefitsApi>;

export const benefitPicture = (id: string | null) =>
  id ? toApiUrl(`/v1/benefits/pictures/${id}`) : null;

/** Why the server said no, as its short word ("points", "stock", "terms"…). */
export const benefitReason = (e: unknown): string | null => {
  const r = e instanceof ApiFailure ? (e.error.details as { reason?: unknown })?.reason : null;
  return typeof r === 'string' ? r : null;
};

/**
 * One number for one wish, kept while an answer is missing: a second try after a lost connection
 * can't take the points twice. `done` starts the next wish.
 */
export function useOnce() {
  const id = React.useRef<string | null>(null);
  return React.useMemo(
    () => ({
      id: () => (id.current ??= uuidv7()),
      /** After an answer: the next press is a new wish. No answer at all: the same one again. */
      settle: (e?: unknown) => {
        if (!e || (e instanceof ApiFailure && !e.transient)) id.current = null;
      },
    }),
    [],
  );
}

/** Everything the section shows, asked again when points come in or a turn was played. */
export function useBenefits() {
  const api = useBenefitsApi();
  const [state, setState] = React.useState<{ home?: BenefitsHome; error?: unknown }>({});
  const load = React.useCallback(async () => {
    try {
      const home = await api.home();
      setState({ home });
    } catch (error) {
      setState((s) => (s.home && !benefitReason(error) ? s : { error }));
    }
  }, [api]);
  React.useEffect(() => void load(), [load]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useEngineChange(['streaks', 'games'], () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), 1500);
  });
  return { ...state, reload: load, api };
}

/** What a notice or a link opens: an order in My Rewards, else the rewards. */
export type BenefitFocus = { orderId?: string } | null;
export const benefitFocusOf = (messageId: string | null | undefined): BenefitFocus => {
  const m = /^benefit:([a-f0-9]{24})/.exec(messageId ?? '');
  return m ? { orderId: m[1] } : null;
};
