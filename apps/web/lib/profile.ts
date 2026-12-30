'use client';
import * as React from 'react';
import {
  COVER_MAX_EDGE,
  COVER_UPLOAD_MAX_BYTES,
  coverFramingQuery,
  type CoverFraming,
  type CoverLook,
  type PhotoLook,
  type MyRichProfile,
  type RichProfile,
  type UpdateRichProfile,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest, apiUpload } from './api';
import { useAuth } from './auth';
import { useEngine } from './engine';

/**
 * Rich profiles on the web. Each profile is cached in memory and in localStorage (so it opens
 * instantly and offline), then refreshed from the server; it refetches when the server says
 * that person changed (`directory:updated`, sent to every device of everyone who can see it)
 * and after a reconnect.
 */
const memory = new Map<string, RichProfile>();
const cacheKey = (tenantId: string, viewer: string, id: string) =>
  `sampconnect.profile:${tenantId}:${viewer}:${id}`;

function readCache<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

/** Your own profile was loaded or saved here: what is worked out from it looks again. */
export const MY_PROFILE_EVENT = 'sc:my-profile';
const tellMine = (self: boolean) => {
  if (self) window.dispatchEvent(new Event(MY_PROFILE_EVENT));
};

export function useRichProfile<T extends RichProfile = RichProfile>(userId: string | null) {
  const { session, getAccessToken } = useAuth();
  const { engine } = useEngine();
  const tenantId = session!.tenant.tenantId;
  const viewer = session!.user.userId;
  const self = userId === viewer;
  const path = !userId ? null : self ? '/v1/me/profile/full' : `/v1/profiles/${userId}`;
  const key = userId ? cacheKey(tenantId, viewer, self ? 'me' : userId) : null;
  const [data, setData] = React.useState<T | null>(() =>
    key ? ((memory.get(key) as T | undefined) ?? readCache<T>(key)) : null,
  );
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!path || !key) return;
    try {
      const v = await apiRequest<T>('GET', path, { token: await getAccessToken() });
      memory.set(key, v);
      try {
        localStorage.setItem(key, JSON.stringify(v));
      } catch {
        /* storage full: memory cache still works */
      }
      setData(v);
      setError(null);
      tellMine(self);
    } catch (e) {
      // Gone (left, suspended, or they blocked you): forget the cached copy too.
      if (e instanceof ApiFailure && e.status === 404) {
        memory.delete(key);
        try {
          localStorage.removeItem(key);
        } catch {
          /* ignore */
        }
        setData(null);
        setError('This profile isn’t available.');
        return;
      }
      setError((e as Error).message);
    }
  }, [path, key, self, getAccessToken]);

  React.useEffect(() => {
    setData(key ? ((memory.get(key) as T | undefined) ?? readCache<T>(key)) : null);
    setError(null);
    void load();
  }, [key, load]);

  React.useEffect(
    () =>
      engine.onChange((e) => {
        if (e.type === 'reconnected' || (e.type === 'directory' && e.userId === userId))
          void load();
      }),
    [engine, load, userId],
  );

  const put = React.useCallback(
    (v: T) => {
      if (!key) return;
      memory.set(key, v);
      try {
        localStorage.setItem(key, JSON.stringify(v));
      } catch {
        /* ignore */
      }
      setData(v);
      tellMine(self);
    },
    [key, self],
  );

  return { data, error, reload: load, put };
}

/** Your own profile with save helpers. Each save returns the server's copy. */
export function useMyProfile() {
  const { session, getAccessToken } = useAuth();
  const { refreshDirectory } = useEngine();
  const q = useRichProfile<MyRichProfile>(session!.user.userId);
  const run = React.useCallback(
    async (method: string, path: string, body?: unknown) => {
      const v = await apiRequest<MyRichProfile>(method, path, {
        token: await getAccessToken(),
        body,
      });
      q.put(v);
      void refreshDirectory();
      return v;
    },
    [getAccessToken, q, refreshDirectory],
  );
  return {
    ...q,
    update: (body: UpdateRichProfile) => run('PATCH', '/v1/me/profile/full', body),
    setBanner: (image: string) => run('PUT', '/v1/me/banner', { image }),
    /** A whole cover picture (already shrunk) with its framing. */
    uploadBanner: async (image: Blob, framing: CoverFraming, look?: CoverLook) => {
      const v = await apiUpload<MyRichProfile>(
        'PUT',
        `/v1/me/banner/image?${coverFramingQuery(framing)}${look ? `&look=${encodeURIComponent(JSON.stringify(look))}` : ''}`,
        image,
        await getAccessToken(),
      );
      q.put(v);
      void refreshDirectory();
      return v;
    },
    /** Reframe the current cover. */
    frameBanner: (bannerFraming: CoverFraming) =>
      run('PATCH', '/v1/me/profile/full', { bannerFraming }),
    removeBanner: () => run('DELETE', '/v1/me/banner'),
    changeEmail: (email: string, currentPassword: string) =>
      run('PUT', '/v1/me/email', { email, currentPassword }),
    setAvatar: async (image: string, look?: PhotoLook) => {
      await apiRequest('PUT', '/v1/me/avatar', {
        token: await getAccessToken(),
        body: { image, look },
      });
      return q.reload();
    },
    removeAvatar: async () => {
      await apiRequest('DELETE', '/v1/me/avatar', { token: await getAccessToken() });
      return q.reload();
    },
  };
}

/** "14 March" or "14 March 1994". */
export function birthdayText(b: { day: number; month: number; year: number | null }) {
  const d = new Date(Date.UTC(b.year ?? 2000, b.month - 1, b.day));
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    ...(b.year ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

/**
 * Shrinks a picked cover picture to COVER_MAX_EDGE on its longest side and compresses it under
 * COVER_UPLOAD_MAX_BYTES, keeping the whole picture (framing happens on screen, not by cropping).
 */
export async function prepareCover(
  file: Blob,
): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, COVER_MAX_EDGE / Math.max(bmp.width, bmp.height));
  const width = Math.max(1, Math.round(bmp.width * scale));
  const height = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, width, height);
  bmp.close();
  for (const q of [0.9, 0.82, 0.72, 0.6, 0.5]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q));
    // Panels take up to 1 MB (docs/panel-network.md → Routes); it looks the same.
    if (blob && blob.size <= Math.min(COVER_UPLOAD_MAX_BYTES, 1_000_000))
      return { blob, width, height };
  }
  throw new Error('That picture is too detailed to use as a cover photo. Try another one.');
}
