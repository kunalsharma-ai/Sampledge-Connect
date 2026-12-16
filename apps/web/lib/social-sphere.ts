'use client';
import * as React from 'react';
import type {
  Highlight,
  HighlightInput,
  SocialActivityKind,
  SocialActivityPage,
  SocialSphere,
  UploadTicket,
} from '@sampledge/contracts';
import { apiRequest, apiUpload } from './api';
import { useAuth } from './auth';
import { useEngine } from './engine';

/**
 * SocialSphere data on the web (docs/identity.md → SocialSphere). `preview` loads your own side
 * as a visitor with no tie to you sees it.
 */
export function useSocialSphere(userId: string | null, preview = false) {
  const { getAccessToken } = useAuth();
  const { engine } = useEngine();
  const [data, setData] = React.useState<SocialSphere | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    if (!userId) return;
    try {
      const v = await apiRequest<SocialSphere>(
        'GET',
        `/v1/profiles/${userId}/social${preview ? '?preview=1' : ''}`,
        { token: await getAccessToken() },
      );
      setData(v);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [userId, preview, getAccessToken]);
  React.useEffect(() => {
    void load();
  }, [load]);
  React.useEffect(
    () =>
      engine.onChange((e) => {
        if (e.type === 'reconnected' || (e.type === 'directory' && e.userId === userId))
          void load();
      }),
    [engine, load],
  );
  return { data, error, reload: load, setData };
}

export function useSocialActivity(
  userId: string,
  filter: { kind: SocialActivityKind | null; since: string | null },
  preview = false,
) {
  const { getAccessToken } = useAuth();
  const [items, setItems] = React.useState<SocialActivityPage['items']>([]);
  const [next, setNext] = React.useState<string | null>(null);
  const [state, setState] = React.useState<'loading' | 'ready' | 'private' | 'error'>('loading');
  const fetchPage = React.useCallback(
    async (before: string | null) => {
      const q = new URLSearchParams();
      if (filter.kind) q.set('kind', filter.kind);
      if (filter.since) q.set('since', filter.since);
      if (before) q.set('before', before);
      if (preview) q.set('preview', '1');
      return apiRequest<SocialActivityPage>('GET', `/v1/profiles/${userId}/social/activity?${q}`, {
        token: await getAccessToken(),
      });
    },
    [userId, filter.kind, filter.since, preview, getAccessToken],
  );
  React.useEffect(() => {
    let live = true;
    setState('loading');
    fetchPage(null)
      .then((p) => {
        if (!live) return;
        setItems(p.items);
        setNext(p.next);
        setState('ready');
      })
      .catch((e: { status?: number }) => live && setState(e?.status === 403 ? 'private' : 'error'));
    return () => {
      live = false;
    };
  }, [fetchPage]);
  const more = async () => {
    if (!next) return;
    const p = await fetchPage(next);
    setItems((x) => [...x, ...p.items]);
    setNext(p.next);
  };
  return { items, next, state, more };
}

/** Owner writes: privacy, interests, highlights (files go up as your post uploads). */
export function useSocialSphereApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      update: (
        body: Partial<Pick<SocialSphere, 'interests' | 'hobbies' | 'topics'>> & {
          privacy?: Partial<NonNullable<SocialSphere['privacy']>>;
        },
      ) => call<SocialSphere>('PATCH', '/v1/me/social', body),
      create: (body: HighlightInput) => call<Highlight>('POST', '/v1/me/social/highlights', body),
      edit: (id: string, body: Partial<HighlightInput>) =>
        call<Highlight>('PATCH', `/v1/me/social/highlights/${id}`, body),
      remove: (id: string) => call<{ ok: true }>('DELETE', `/v1/me/social/highlights/${id}`),
      order: (ids: string[]) =>
        call<SocialSphere>('PUT', '/v1/me/social/highlights/order', { ids }),
      upload: async (file: File) => {
        const token = await getAccessToken();
        const t = await apiRequest<UploadTicket>('POST', '/v1/network/posts/uploads', {
          token,
          body: { fileName: file.name || 'media', mimeType: file.type, sizeBytes: file.size },
        });
        await apiUpload('PUT', t.uploadUrl, file, token);
        await apiRequest('POST', `/v1/network/posts/uploads/${t.uploadId}/complete`, { token });
        return t.uploadId;
      },
    };
  }, [getAccessToken]);
}
