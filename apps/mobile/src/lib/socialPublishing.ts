import {
  uuidv7,
  type CompanySocialSettings,
  type ComposeSocialPostRequest,
  type ConnectDirectRequest,
  type ConnectedSocialAccount,
  type ConnectStartResponse,
  type SocialAccountOptions,
  type SocialAnalytics,
  type SocialCalendar,
  type SocialHistoryItem,
  type SocialListTab,
  type SocialMediaMeta,
  type SocialOverview,
  type SocialPostPage,
  type SocialPostView,
  type SocialReviewRequest,
  type StartConnectRequest,
} from '@sampledge/contracts';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useWorkspace } from '../state/AppProvider';

/**
 * Whose accounts the publishing screens work with: my own (Publishing), or the company's (Teams &
 * Channels → Social media, docs/company-social.md). The screens and requests are the same.
 */
const SPACES = {
  me: { base: '/v1/social-publishing', home: '/publishing', compose: '/publishing/compose' },
  company: { base: '/v1/hub/social', home: '/channels/social', compose: '/channels/social-write' },
} as const;
const Space = createContext<keyof typeof SPACES>('me');
export const SocialSpaceProvider = Space.Provider;
export const useSocialSpace = () => SPACES[useContext(Space)];

/** Social publishing calls on the phone (docs/social-publishing.md). Online only. */
export function useSocialApi() {
  const { engine } = useWorkspace();
  const { base } = useSocialSpace();
  return useMemo(() => {
    const call = <T>(
      method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      path: string,
      body?: unknown,
    ) => engine.social<T>(method, `${base}${path}`, body);
    return {
      overview: () => call<SocialOverview>('GET', ''),
      connect: (r: Omit<StartConnectRequest, 'returnTo'>) =>
        call<ConnectStartResponse>('POST', '/connect', { ...r, returnTo: publishingReturnUrl() }),
      connectDirect: (r: ConnectDirectRequest) =>
        call<{ accounts: ConnectedSocialAccount[]; signingSecret?: string }>(
          'POST',
          '/connect-direct',
          r,
        ),
      updateAccount: (id: string, b: { brand?: string | null; name?: string }) =>
        call<ConnectedSocialAccount>('PATCH', `/accounts/${id}`, b),
      disconnect: (id: string) => call<{ ok: true }>('DELETE', `/accounts/${id}`),
      options: (id: string) => call<SocialAccountOptions>('GET', `/accounts/${id}/options`),
      compose: (b: Omit<ComposeSocialPostRequest, 'clientId'>) =>
        call<SocialPostView>('POST', '/posts', { clientId: uuidv7(), ...b }),
      update: (id: string, b: Omit<ComposeSocialPostRequest, 'clientId'>) =>
        call<SocialPostView>('PUT', `/posts/${id}`, b),
      list: (tab: SocialListTab) => call<SocialPostPage>('GET', `/posts?tab=${tab}`),
      get: (id: string) => call<SocialPostView>('GET', `/posts/${id}`),
      remove: (id: string) => call<{ ok: true }>('DELETE', `/posts/${id}`),
      cancel: (id: string) => call<SocialPostView>('POST', `/posts/${id}/cancel`),
      retry: (id: string, deliveryId?: string) =>
        call<SocialPostView>('POST', `/posts/${id}/retry`, deliveryId ? { deliveryId } : {}),
      posted: (id: string, deliveryId: string, url?: string) =>
        call<SocialPostView>('POST', `/posts/${id}/deliveries/${deliveryId}/posted`, { url }),
      metrics: (id: string) => call<SocialPostView>('POST', `/posts/${id}/metrics`),
      analytics: (days: number) => call<SocialAnalytics>('GET', `/analytics?days=${days}`),
      // Company accounts only (docs/company-social.md).
      sync: (id: string) => call<ConnectedSocialAccount>('POST', `/accounts/${id}/sync`),
      review: (id: string, b: SocialReviewRequest) =>
        call<SocialPostView>('POST', `/posts/${id}/review`, b),
      calendar: (from: Date, to: Date) =>
        call<SocialCalendar>('GET', `/calendar?from=${from.toISOString()}&to=${to.toISOString()}`),
      history: () => call<{ items: SocialHistoryItem[] }>('GET', '/history'),
      saveSettings: (b: CompanySocialSettings) =>
        call<CompanySocialSettings>('PUT', '/settings', b),
      upload: async (
        meta: Omit<SocialMediaMeta, 'attachmentId'> & { fileName: string },
        localUri: string,
      ): Promise<SocialMediaMeta> => ({
        ...meta,
        attachmentId: await engine.uploadSocialMedia(meta, localUri, base),
      }),
    };
  }, [engine, base]);
}

/** sampledge://publishing in a build, exp://…/--/publishing in Expo Go. */
export const publishingReturnUrl = () => Linking.createURL('publishing');

/**
 * Opens the platform's own sign-in page in the system browser. SampConnect never sees the
 * password: the platform sends back a token, which the server stores encrypted.
 */
export async function runPublishingConnect(
  authorizeUrl: string,
): Promise<{ connected: string; count: number } | { error: string } | null> {
  const r = await WebBrowser.openAuthSessionAsync(authorizeUrl, publishingReturnUrl(), {
    preferEphemeralSession: false,
  });
  if (r.type !== 'success') return null;
  const q = Linking.parse(r.url).queryParams ?? {};
  if (typeof q.social_error === 'string') return { error: q.social_error };
  if (typeof q.social_connected === 'string')
    return { connected: q.social_connected, count: Number(q.social_count ?? 1) };
  return null;
}

/** Re-reads on every change from another device, and after a reconnect. */
export function useSocialLive<T>(load: () => Promise<T>, scopes: ('accounts' | 'posts')[]) {
  const { engine } = useWorkspace();
  const company = useSocialSpace() === SPACES.company;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async () => {
    try {
      setData(await load());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [load]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    void run();
    const off = engine.events.on('social', (e) => {
      if (e.scope && (!scopes.includes(e.scope) || !!e.company !== company)) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void run(), 300);
    });
    return () => {
      off();
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, run, company]);
  return { data, error, reload: run };
}

export function useSocialOverview() {
  const api = useSocialApi();
  const load = useCallback(() => api.overview(), [api]);
  return useSocialLive(load, ['accounts', 'posts']);
}

export function useSocialPosts(tab: SocialListTab) {
  const api = useSocialApi();
  const load = useCallback(() => api.list(tab), [api, tab]);
  return useSocialLive(load, ['posts']);
}

export const compact = (n: number | null | undefined) =>
  n == null
    ? '–'
    : n >= 1e6
      ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`
      : n >= 1e3
        ? `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`
        : String(n);
