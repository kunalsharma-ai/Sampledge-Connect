'use client';
import * as React from 'react';
import {
  cropToRatio,
  uuidv7,
  type Attachment,
  type CompanySocialSettings,
  type ComposeSocialPostRequest,
  type ConnectedSocialAccount,
  type CreateSocialLibraryRequest,
  type SocialAccountOptions,
  type SocialAnalytics,
  type SocialCalendar,
  type SocialHistoryItem,
  type SocialIssue,
  type SocialLibrary,
  type SocialLibraryItem,
  type SocialListTab,
  type SocialMediaMeta,
  type SocialOverview,
  type SocialPlatformId,
  type SocialPostPage,
  type SocialPostView,
  type SocialReviewRequest,
  type SocialReviewer,
  type UpdateSocialLibraryRequest,
  type UploadTicket,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';
import { useEngineChange } from './engine';
import { imageSize, putBytes } from './uploads';
import { mediaDuration } from './posts';

/**
 * Whose accounts the publishing screens work with: the person's own (Social → Social Studio), or the
 * company's (Community Hub → Social media, docs/company-social.md). Same screens and requests.
 */
const SPACES = {
  me: { base: '/v1/social-publishing', back: '/app?s=publishing' },
  company: { base: '/v1/hub/social', back: '/app?s=channels' },
} as const;
const Space = React.createContext<keyof typeof SPACES>('me');
export const SocialSpaceProvider = Space.Provider;

/** Changes to the accounts and posts of the space on screen. */
export function useSocialChange(
  fn: (e: { accounts: boolean; library?: boolean; postId?: string }) => void,
) {
  const company = React.useContext(Space) === 'company';
  useEngineChange(['social'], (e) => {
    if (e.type !== 'social') return fn({ accounts: false });
    if (!!e.company === company)
      fn({
        accounts: e.scope === 'accounts',
        library: e.scope === 'library',
        postId: e.postId,
      });
  });
}

/** Social publishing client (docs/social-publishing.md). */
export function useSocialApi() {
  const { getAccessToken } = useAuth();
  const space = React.useContext(Space);
  return React.useMemo(() => {
    const { base: BASE, back } = SPACES[space];
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `${BASE}${path}`, { token: await getAccessToken(), body });
    return {
      overview: () => call<SocialOverview>('GET', ''),
      connect: (platform: SocialPlatformId, extra: { server?: string; brand?: string } = {}) =>
        call<{ authorizeUrl: string }>('POST', '/connect', {
          platform,
          returnTo: `${window.location.origin}${back}`,
          ...extra,
        }),
      connectDirect: (b: {
        platform: SocialPlatformId;
        secret?: string;
        target?: string;
        server?: string;
        brand?: string;
      }) =>
        call<{ accounts: ConnectedSocialAccount[]; signingSecret?: string }>(
          'POST',
          '/connect-direct',
          b,
        ),
      updateAccount: (id: string, b: { brand?: string | null; name?: string }) =>
        call<ConnectedSocialAccount>('PATCH', `/accounts/${id}`, b),
      disconnect: (id: string) => call<{ ok: true }>('DELETE', `/accounts/${id}`),
      options: (id: string) => call<SocialAccountOptions>('GET', `/accounts/${id}/options`),
      check: (b: Omit<ComposeSocialPostRequest, 'clientId'>) =>
        call<{
          targets: { accountId: string; platform: SocialPlatformId; issues: SocialIssue[] }[];
        }>('POST', '/check', {
          clientId: uuidv7(),
          ...b,
        }),
      compose: (b: Omit<ComposeSocialPostRequest, 'clientId'>, clientId = uuidv7()) =>
        call<SocialPostView>('POST', '/posts', { clientId, ...b }),
      update: (id: string, b: Omit<ComposeSocialPostRequest, 'clientId'>) =>
        call<SocialPostView>('PUT', `/posts/${id}`, b),
      list: (tab: SocialListTab, cursor?: string | null, find: SocialFind = {}) => {
        const p = new URLSearchParams({ tab });
        if (cursor) p.set('cursor', cursor);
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
        call<SocialPostView>('POST', `/posts/${id}/retry`, { deliveryId }),
      posted: (id: string, deliveryId: string, url?: string) =>
        call<SocialPostView>('POST', `/posts/${id}/deliveries/${deliveryId}/posted`, { url }),
      metrics: (id: string) => call<SocialPostView>('POST', `/posts/${id}/metrics`),
      analytics: (days: number) => call<SocialAnalytics>('GET', `/analytics?days=${days}`),
      /** Followers and name again, from the platform. */
      sync: (id: string) => call<ConnectedSocialAccount>('POST', `/accounts/${id}/sync`),
      review: (id: string, b: SocialReviewRequest) =>
        call<SocialPostView>('POST', `/posts/${id}/review`, b),
      calendar: (from: Date, to: Date) =>
        call<SocialCalendar>('GET', `/calendar?from=${from.toISOString()}&to=${to.toISOString()}`),
      // Company accounts only (docs/company-social.md).
      history: () => call<{ items: SocialHistoryItem[] }>('GET', '/history'),
      saveSettings: (b: CompanySocialSettings) =>
        call<CompanySocialSettings>('PUT', '/settings', b),
      /** Ticket, bytes (with progress), complete. */
      upload: async (
        file: File | Blob,
        name: string,
        onProgress: (f: number) => void,
        signal: AbortSignal,
      ) => {
        const f = file instanceof File ? file : new File([file], name, { type: file.type });
        const durationMs = f.type.startsWith('video/') ? await mediaDuration(f) : undefined;
        const size = await imageSize(f);
        const ticket = await call<UploadTicket>('POST', '/uploads', {
          fileName: name,
          mimeType: f.type || 'application/octet-stream',
          sizeBytes: f.size,
          ...size,
          ...(durationMs ? { durationMs } : {}),
        });
        const token = await getAccessToken();
        if (!token)
          throw new ApiFailure(401, { code: 'UNAUTHENTICATED', message: 'Sign in again' });
        await putBytes(ticket.uploadUrl, f, token, onProgress, signal);
        const a = await apiRequest<Attachment>('POST', `/v1/uploads/${ticket.uploadId}/complete`, {
          token: (await getAccessToken()) ?? token,
        });
        const meta: SocialMediaMeta = {
          attachmentId: a.attachmentId,
          mimeType: a.mimeType,
          sizeBytes: a.sizeBytes,
          width: size.width ?? a.width ?? null,
          height: size.height ?? a.height ?? null,
          durationMs: durationMs ?? a.durationMs ?? null,
          fileName: name,
        };
        return meta;
      },
    };
  }, [getAccessToken, space]);
}

export interface SocialFind {
  category?: string;
  q?: string;
}

export type SocialApi = ReturnType<typeof useSocialApi>;

/** The overview (platforms, accounts, counts), live. */
export function useSocialOverview() {
  const api = useSocialApi();
  const [data, setData] = React.useState<SocialOverview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const reload = React.useCallback(async () => {
    try {
      setData(await api.overview());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load');
    }
  }, [api]);
  React.useEffect(() => void reload(), [reload]);
  useSocialChange(() => void reload());
  return { data, error, reload };
}

/** What is kept to use again, live. */
export function useSocialLibrary() {
  const api = useSocialApi();
  const [items, setItems] = React.useState<SocialLibraryItem[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const reload = React.useCallback(async () => {
    try {
      setItems((await api.library()).items);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);
  React.useEffect(() => void reload(), [reload]);
  useSocialChange((e) => {
    if (e.library) void reload();
  });
  return { items, error, reload };
}

/** A tab of the publishing list, live. */
export function useSocialPosts(tab: SocialListTab, find: SocialFind = {}) {
  const api = useSocialApi();
  const [page, setPage] = React.useState<SocialPostPage | null>(null);
  const { category = '', q = '' } = find;
  const asked = React.useRef('');
  const reload = React.useCallback(async () => {
    const key = `${tab}|${category}|${q}`;
    asked.current = key;
    const got = await api.list(tab, null, { category, q }).catch(() => null);
    // A slower answer to an older question never replaces a newer one.
    if (asked.current === key) setPage((p) => got ?? p ?? { items: [], nextCursor: null });
  }, [api, tab, category, q]);
  React.useEffect(() => {
    setPage(null);
    void reload();
  }, [reload]);
  useSocialChange((e) => {
    if (!e.accounts) void reload();
  });
  const more = async () => {
    if (!page?.nextCursor) return;
    const next = await api.list(tab, page.nextCursor, { category, q });
    setPage({ items: [...page.items, ...next.items], nextCursor: next.nextCursor });
  };
  return { page, reload, more, setPage };
}

/** Crops a photo to a ratio in the browser ("Fit for Instagram"), returning a JPEG. */
export async function cropImage(
  src: Blob,
  ratio: number,
  maxSide = 2160,
): Promise<Blob> {
  const bmp = await createImageBitmap(src);
  // The picture's own size, whatever was written down when it was uploaded.
  const box = cropToRatio(bmp.width, bmp.height, ratio);
  const scale = Math.min(1, maxSide / Math.max(box.width, box.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(box.width * scale);
  canvas.height = Math.round(box.height * scale);
  canvas
    .getContext('2d')!
    .drawImage(bmp, box.x, box.y, box.width, box.height, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Crop failed'))), 'image/jpeg', 0.92),
  );
}

/** Compact numbers: 1.2K, 3.4M. */
export function compact(n: number | null | undefined): string {
  if (n == null) return '–';
  return Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}
