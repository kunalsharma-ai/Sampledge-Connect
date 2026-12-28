import {
  cropToRatio,
  uuidv7,
  type CompanySocialSettings,
  type ComposeSocialPostRequest,
  type ConnectDirectRequest,
  type ConnectedSocialAccount,
  type ConnectStartResponse,
  type CreateSocialLibraryRequest,
  type SocialAccountOptions,
  type SocialAnalytics,
  type SocialCalendar,
  type SocialHistoryItem,
  type SocialLibrary,
  type SocialLibraryItem,
  type SocialListTab,
  type SocialMediaMeta,
  type SocialOverview,
  type SocialPostPage,
  type SocialPostView,
  type SocialReviewRequest,
  type SocialReviewer,
  type StartConnectRequest,
  type UpdateSocialLibraryRequest,
} from '@sampledge/contracts';
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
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
import { Platform } from 'react-native';
import { useWorkspace } from '../state/AppProvider';

/**
 * Whose accounts the publishing screens work with: my own (Social Studio), or the company's
 * (Community Hub → Social media, docs/company-social.md). The screens and requests are the same.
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
      list: (tab: SocialListTab, find: SocialFind = {}) => {
        const p = new URLSearchParams({ tab });
        for (const [k, v] of Object.entries(find)) if (v) p.set(k, v);
        return call<SocialPostPage>('GET', `/posts?${p.toString()}`);
      },
      /** Another day or time for a draft or a post that hasn't gone out. */
      move: (id: string, at: Date) =>
        call<SocialPostView>('POST', `/posts/${id}/schedule`, { at: at.toISOString() }),
      library: () => call<SocialLibrary>('GET', '/library'),
      keep: (b: Omit<CreateSocialLibraryRequest, 'clientId'>) =>
        call<SocialLibraryItem>('POST', '/library', { clientId: uuidv7(), ...b }),
      changeKept: (id: string, b: UpdateSocialLibraryRequest) =>
        call<SocialLibraryItem>('PATCH', `/library/${id}`, b),
      dropKept: (id: string) => call<{ ok: true }>('DELETE', `/library/${id}`),
      /** Personal posts: people I may ask to look at one first, and what others asked me. */
      reviewers: (q: string) =>
        call<{ items: SocialReviewer[] }>('GET', `/reviewers?q=${encodeURIComponent(q)}`),
      reviews: () => call<{ items: SocialPostView[] }>('GET', '/reviews'),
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
      ): Promise<SocialMediaMeta> => {
        // A cropped picture, and some library picks, come without a size; the server needs one.
        const sizeBytes = meta.sizeBytes || (await bytesOf(localUri));
        const sent = { ...meta, sizeBytes };
        return { ...sent, attachmentId: await engine.uploadSocialMedia(sent, localUri, base) };
      },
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

/** Photos and videos from the phone's library, ready for `upload`. */
export async function pickSocialMedia() {
  const r = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    quality: 1,
    selectionLimit: 10,
  });
  return (r.assets ?? []).map((a) => {
    const mimeType = a.mimeType ?? (a.type === 'video' ? 'video/mp4' : 'image/jpeg');
    return {
      uri: a.uri,
      meta: {
        fileName: a.fileName ?? `media.${mimeType.split('/')[1]}`,
        mimeType,
        sizeBytes: a.fileSize ?? 0,
        width: a.width || null,
        height: a.height || null,
        durationMs: a.duration ? Math.round(a.duration) : null,
      },
    };
  });
}

const bytesOf = async (uri: string) =>
  Platform.OS === 'web' ? (await (await fetch(uri)).blob()).size : new File(uri).size;

/** The middle of a picture in another shape, as a new JPEG on the phone. */
export async function cropSocialPhoto(uri: string, ratio: number) {
  let from = uri;
  // The editor works on files; one from the library is still on the server.
  if (Platform.OS !== 'web' && /^https?:/.test(uri))
    from = (
      await File.downloadFileAsync(uri, new File(Paths.cache, `social-${uuidv7()}`), {
        idempotent: true,
      })
    ).uri;
  const whole = await ImageManipulator.manipulate(from).renderAsync();
  const box = cropToRatio(whole.width, whole.height, ratio);
  const cut = await ImageManipulator.manipulate(from)
    .crop({ originX: box.x, originY: box.y, width: box.width, height: box.height })
    .renderAsync();
  const f = await cut.saveAsync({ compress: 0.92, format: SaveFormat.JPEG });
  return { uri: f.uri, width: f.width, height: f.height };
}

/** Re-reads on every change from another device, and after a reconnect. */
export function useSocialLive<T>(
  load: () => Promise<T>,
  scopes: ('accounts' | 'posts' | 'library')[],
) {
  const { engine } = useWorkspace();
  const company = useSocialSpace() === SPACES.company;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A slower answer to an older question never replaces a newer one.
  const latest = useRef(load);
  latest.current = load;
  const run = useCallback(async () => {
    try {
      const got = await load();
      if (latest.current !== load) return;
      setData(got);
      setError(null);
    } catch (e) {
      if (latest.current === load) setError((e as Error).message);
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

export interface SocialFind {
  category?: string;
  q?: string;
}
export function useSocialPosts(tab: SocialListTab, { category = '', q = '' }: SocialFind = {}) {
  const api = useSocialApi();
  const load = useCallback(() => api.list(tab, { category, q }), [api, tab, category, q]);
  return useSocialLive(load, ['posts']);
}

/** What is kept to use again. */
export function useSocialLibrary() {
  const api = useSocialApi();
  const load = useCallback(() => api.library(), [api]);
  return useSocialLive(load, ['library']);
}

export const compact = (n: number | null | undefined) =>
  n == null
    ? '–'
    : n >= 1e6
      ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`
      : n >= 1e3
        ? `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`
        : String(n);
