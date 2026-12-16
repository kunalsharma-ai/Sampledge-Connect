import {
  uuidv7,
  type ComposeSocialPostRequest,
  type ConnectDirectRequest,
  type ConnectedSocialAccount,
  type ConnectStartResponse,
  type SocialAccountOptions,
  type SocialAnalytics,
  type SocialListTab,
  type SocialMediaMeta,
  type SocialOverview,
  type SocialPostPage,
  type SocialPostView,
  type StartConnectRequest,
} from '@sampledge/contracts';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '../state/AppProvider';

/** Social publishing calls on the phone (docs/social-publishing.md). Online only. */
export function useSocialApi() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const call = <T>(
      method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      path: string,
      body?: unknown,
    ) => engine.social<T>(method, `/v1/social-publishing${path}`, body);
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
      upload: async (
        meta: Omit<SocialMediaMeta, 'attachmentId'> & { fileName: string },
        localUri: string,
      ): Promise<SocialMediaMeta> => ({
        ...meta,
        attachmentId: await engine.uploadSocialMedia(meta, localUri),
      }),
    };
  }, [engine]);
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
function useLive<T>(load: () => Promise<T>, scopes: ('accounts' | 'posts')[]) {
  const { engine } = useWorkspace();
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
      if (e.scope && !scopes.includes(e.scope)) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void run(), 300);
    });
    return () => {
      off();
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, run]);
  return { data, error, reload: run };
}

export function useSocialOverview() {
  const api = useSocialApi();
  const load = useCallback(() => api.overview(), [api]);
  return useLive(load, ['accounts', 'posts']);
}

export function useSocialPosts(tab: SocialListTab) {
  const api = useSocialApi();
  const load = useCallback(() => api.list(tab), [api, tab]);
  return useLive(load, ['posts']);
}

export const compact = (n: number | null | undefined) =>
  n == null
    ? '–'
    : n >= 1e6
      ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`
      : n >= 1e3
        ? `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`
        : String(n);
