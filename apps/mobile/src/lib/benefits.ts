import {
  uuidv7,
  type BenefitOrder,
  type BenefitOrders,
  type BenefitPlay,
  type BenefitSecret,
  type BenefitTaken,
  type BenefitsHome,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '../state/AppProvider';
import { TransportError } from '../sync/transport';

/** Rewards & Benefits client (docs/rewards-benefits.md), the same calls as on the web. */
export type OrdersView =
  'all' | 'ready' | 'gift_cards' | 'vouchers' | 'waiting' | 'used' | 'expired' | 'failed';
export function useBenefitsApi() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const call = <T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) =>
      engine.gamesHub<T>(method, `/v1/benefits${path}`, body);
    return {
      home: () => call<BenefitsHome>('GET', ''),
      agree: (version: string) => call<unknown>('POST', '/agree', { version, adult: true }),
      take: (rewardId: string, clientId: string, points: number) =>
        call<BenefitTaken>('POST', `/rewards/${rewardId}/take`, { clientId, points }),
      play: (gameId: string, clientId: string, notClosedPlace: boolean) =>
        call<BenefitPlay>('POST', `/games/${gameId}/play`, { clientId, notClosedPlace }),
      scratch: (playId: string) => call<BenefitPlay>('POST', `/plays/${playId}/scratch`, {}),
      mine: (view: OrdersView, before?: string) =>
        call<BenefitOrders>('GET', `/mine?view=${view}${before ? `&before=${before}` : ''}`),
      open: (orderId: string) => call<BenefitSecret>('POST', `/mine/${orderId}/open`, {}),
      used: (orderId: string, used: boolean) =>
        call<BenefitOrder>('PUT', `/mine/${orderId}/used`, { used }),
      /** Only noted; nobody waits for it. */
      copied: (orderId: string) => call<unknown>('POST', `/mine/${orderId}/copied`, {}),
      help: (orderId: string, text: string) =>
        call<BenefitOrder>('POST', `/mine/${orderId}/help`, { text }),
    };
  }, [engine]);
}
export type BenefitsApi = ReturnType<typeof useBenefitsApi>;

/** Address of a picture MADP put up, on the server this app talks to. */
export function useBenefitPicture() {
  const { engine } = useWorkspace();
  return useCallback(
    (id: string | null) => (id ? engine.absoluteUrl(`/v1/benefits/pictures/${id}`) : null),
    [engine],
  );
}

/** Why the server said no, as its short word ("points", "stock", "terms"…). */
export const benefitReason = (e: unknown): string | null => {
  const r =
    e instanceof TransportError ? (e.details as { reason?: unknown } | undefined)?.reason : null;
  return typeof r === 'string' ? r : null;
};

/**
 * One number for one wish, kept while an answer is missing: a second try after a lost connection
 * can't take the points twice.
 */
export function useOnce() {
  const id = useRef<string | null>(null);
  return useMemo(
    () => ({
      id: () => (id.current ??= uuidv7()),
      settle: (e?: unknown) => {
        if (!e || (e instanceof TransportError && !e.retryable)) id.current = null;
      },
    }),
    [],
  );
}

/** Everything the section shows, asked again when points come in or a turn was played. */
export function useBenefits() {
  const api = useBenefitsApi();
  const { engine } = useWorkspace();
  const [state, setState] = useState<{ home?: BenefitsHome; error?: unknown }>({});
  const reload = useCallback(async () => {
    try {
      const home = await api.home();
      setState({ home });
    } catch (error) {
      setState((s) => (s.home && !benefitReason(error) ? s : { error }));
    }
  }, [api]);
  useEffect(() => void reload(), [reload]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const again = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void reload(), 1500);
    };
    const off = [engine.events.on('games', again), engine.events.on('streaks', again)];
    return () => {
      if (timer) clearTimeout(timer);
      off.forEach((f) => f());
    };
  }, [engine, reload]);
  return { ...state, reload, api };
}
