'use client';
import * as React from 'react';
import {
  avatarDataUrl,
  renderAvatarSvg,
  type AvatarLook,
  type AvatarPrivacy,
  type AvatarSpec,
  type AvatarStatusId,
  type AvatarStudioState,
  type PublicAvatar,
  type RenderAvatarOptions,
  featureUsable,
} from '@sampledge/contracts';
import { useMyEntitlements } from '@/components/plans/usage';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

/** Avatar Studio client (docs/avatar-studio.md). */
export function useAvatarApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T,>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `/v1/avatar-studio${path}`, { token: await getAccessToken(), body });
    return {
      me: () => call<AvatarStudioState>('GET', '/me'),
      save: (spec: AvatarSpec, note?: string | null) =>
        call<AvatarStudioState>('PUT', '/me', { spec, note: note ?? null }),
      /** `removeSent`: your avatar also leaves the stickers you sent (they keep their words). */
      reset: (removeSent = false) =>
        call<AvatarStudioState & { stickersRemoved?: number; stickersKept?: number }>(
          'DELETE',
          removeSent ? '/me?stickers=remove' : '/me',
        ),
      markPhoto: (used: boolean) => call<AvatarStudioState>('PUT', '/me/photo', { used }),
      exportJson: () => call<Record<string, unknown>>('GET', '/me/export'),
      setPrivacy: (p: Partial<AvatarPrivacy>) => call<AvatarStudioState>('PUT', '/privacy', p),
      /** Status avatar (In a meeting, On leave…); null clears it. */
      setStatus: (status: AvatarStatusId | null, until: string | null = null) =>
        call<AvatarStudioState>('PUT', '/me/status', { status, until }),
      addLook: (name: string, spec: AvatarSpec) =>
        call<AvatarStudioState>('POST', '/looks', { name, spec }),
      updateLook: (id: string, patch: Partial<Pick<AvatarLook, 'name' | 'spec'>>) =>
        call<AvatarStudioState>('PUT', `/looks/${id}`, patch),
      deleteLook: (id: string) => call<AvatarStudioState>('DELETE', `/looks/${id}`),
      wearLook: (id: string) => call<AvatarStudioState>('POST', `/looks/${id}/wear`),
      restoreVersion: (id: string) => call<AvatarStudioState>('POST', `/versions/${id}/restore`),
      deleteVersion: (id: string) => call<AvatarStudioState>('DELETE', `/versions/${id}`),
      clearVersions: () => call<AvatarStudioState>('DELETE', '/versions'),
      user: (id: string) => call<PublicAvatar>('GET', `/users/${id}`),
      lookup: (userIds: string[]) => call<PublicAvatar[]>('POST', '/users/lookup', { userIds }),
      trending: () => call<{ stickers: string[] }>('GET', '/trending'),
      /** Draws the avatar and makes it this account's profile picture. */
      useAsPhoto: async (spec: AvatarSpec) => {
        const image = await avatarPng(spec, 384);
        await apiRequest('PUT', '/v1/me/avatar', {
          token: await getAccessToken(),
          body: { image },
        });
        return call<AvatarStudioState>('PUT', '/me/photo', { used: true });
      },
    };
  }, [getAccessToken]);
}
export type AvatarApi = ReturnType<typeof useAvatarApi>;

/** Your studio, kept live across devices (`avatar:changed`). */
export function useAvatarStudio() {
  const api = useAvatarApi();
  const [data, setData] = React.useState<AvatarStudioState | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    try {
      setData(await api.me());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);
  React.useEffect(() => void load(), [load]);
  useEngineChange(['avatar'], () => void load());
  React.useEffect(() => {
    if (data) setMotionPref(data.privacy.animate !== false);
  }, [data]);
  return { data, error, reload: load, setData };
}

// Your "Play avatar animations" choice, shared by every avatar on the page. The CSS inside each
// animated avatar also stops for the device's reduced-motion setting.
let motionPref: boolean | null = null;
let motionLoad: Promise<void> | null = null;
const motionSubs = new Set<() => void>();
function setMotionPref(on: boolean) {
  if (motionPref === on) return;
  motionPref = on;
  motionSubs.forEach((f) => f());
}

/** Whether avatars and stickers should move for you (and the workspace allows animation). */
export function useAvatarMotion() {
  const api = useAvatarApi();
  const animated = featureUsable(useMyEntitlements({ skipUsage: true }), 'avatar.animated');
  const on = React.useSyncExternalStore(
    (f) => {
      motionSubs.add(f);
      return () => motionSubs.delete(f);
    },
    () => motionPref,
    () => null,
  );
  React.useEffect(() => {
    if (motionPref !== null || motionLoad) return;
    motionLoad = api
      .me()
      .then((s) => setMotionPref(s.privacy.animate !== false))
      .catch(() => setMotionPref(true));
  }, [api]);
  return animated && (on ?? false);
}

// Avatars of many people (leaderboards, lists, reaction chips), fetched in batches and shared on
// the page. Many components ask at once (every message's reactions), so asks made in the same tick
// go out as one request, and nobody is asked for twice while a request is on its way.
const lookupCache = new Map<string, PublicAvatar>();
// People change their status avatar during the day: entries older than this are asked again
// the next time a list shows them.
const LOOKUP_FRESH_MS = 5 * 60_000;
const lookupAt = new Map<string, number>();
const fresh = (id: string) =>
  lookupCache.has(id) && Date.now() - (lookupAt.get(id) ?? 0) < LOOKUP_FRESH_MS;
const noAvatar = (userId: string): PublicAvatar => ({
  userId,
  avatar: null,
  moodExpression: null,
  status: null,
  statusFromPresence: false,
  inLists: false,
});
const lookupSubs = new Set<() => void>();
let lookupVersion = 0;
const lookupQueue = new Set<string>();
const lookupInFlight = new Set<string>();
let lookupTimer: ReturnType<typeof setTimeout> | null = null;

function queueLookup(api: AvatarApi, ids: string[]) {
  for (const id of ids) if (!lookupInFlight.has(id)) lookupQueue.add(id);
  if (lookupTimer || !lookupQueue.size) return;
  lookupTimer = setTimeout(() => {
    lookupTimer = null;
    const want = [...lookupQueue];
    lookupQueue.clear();
    want.forEach((id) => lookupInFlight.add(id));
    void (async () => {
      for (let i = 0; i < want.length; i += 100) {
        const part = want.slice(i, i + 100);
        const rows = await api.lookup(part).catch(() => null);
        if (rows) {
          for (const r of rows) lookupCache.set(r.userId, r);
          for (const id of part) lookupAt.set(id, Date.now());
          // Hidden or no avatar: remembered as none, so they are not asked for again.
          for (const id of part)
            if (!rows.some((r) => r.userId === id)) lookupCache.set(id, noAvatar(id));
        }
        part.forEach((id) => lookupInFlight.delete(id));
      }
      lookupVersion++;
      lookupSubs.forEach((f) => f());
    })();
  }, 0);
}

/** Avatars for these people as each one's privacy allows (missing = hidden or none). */
export function useAvatarLookup(userIds: string[]) {
  const get = usePublicAvatarLookup(userIds);
  return React.useCallback((id: string) => get(id)?.avatar ?? null, [get]);
}

/** Like useAvatarLookup, with each person's status and list choice too. */
export function usePublicAvatarLookup(userIds: string[]) {
  const api = useAvatarApi();
  const key = [...new Set(userIds)].sort().join(',');
  React.useSyncExternalStore(
    (f) => {
      lookupSubs.add(f);
      return () => lookupSubs.delete(f);
    },
    () => lookupVersion,
    () => 0,
  );
  const fetchMissing = React.useCallback(
    (force: boolean) => {
      const ids = key ? key.split(',') : [];
      queueLookup(api, force ? ids : ids.filter((id) => !fresh(id)));
    },
    [api, key],
  );
  React.useEffect(() => fetchMissing(false), [fetchMissing]);
  useEngineChange(['avatar'], () => fetchMissing(true));
  // The version changes the getter, so lists drawn with it update when answers arrive.
  const version = lookupVersion;
  return React.useCallback(
    (id: string) => (version >= 0 ? (lookupCache.get(id) ?? null) : null),
    [version],
  );
}

/** Someone's avatar card as you may see it (null while loading or when hidden). */
export function usePublicAvatar(userId: string | null) {
  const api = useAvatarApi();
  const [data, setData] = React.useState<PublicAvatar | null>(null);
  const load = React.useCallback(() => {
    if (!userId) return;
    api
      .user(userId)
      .then(setData)
      .catch(() => setData(null));
  }, [api, userId]);
  React.useEffect(load, [load]);
  useEngineChange(['avatar'], load);
  return data;
}

/** The avatar as an <img>: isolated from the page (no ids clash, no scripts). */
// Pickers draw the same avatar many times; keep recent drawings (data URLs) for reuse.
const drawn = new Map<string, string>();
function cachedDataUrl(spec: AvatarSpec, o: RenderAvatarOptions) {
  const key = JSON.stringify([
    spec,
    o.expression,
    o.pose,
    o.sticker?.id,
    o.caption,
    o.nameplate,
    o.animate,
    o.idPrefix,
  ]);
  let url = drawn.get(key);
  if (!url) {
    url = avatarDataUrl(spec, o);
    if (drawn.size > 400) drawn.delete(drawn.keys().next().value!);
    drawn.set(key, url);
  }
  return url;
}

export function AvatarImage({
  spec,
  size = 160,
  className,
  alt,
  lazy,
  ...o
}: {
  spec: AvatarSpec;
  size?: number;
  className?: string;
  alt: string;
  /** Load when scrolled into view (long picker grids). */
  lazy?: boolean;
} & RenderAvatarOptions) {
  const src = React.useMemo(
    () => cachedDataUrl(spec, o),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spec, o.expression, o.pose, o.sticker?.id, o.caption, o.nameplate, o.animate, o.idPrefix],
  );
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      src={src}
      width={size}
      height={size}
      alt={alt}
      className={className}
      draggable={false}
      loading={lazy ? 'lazy' : undefined}
      decoding="async"
    />
  );
}

/** Rasterises the avatar to a PNG data URL (profile pictures, downloads). */
export async function avatarPng(
  spec: AvatarSpec,
  size = 512,
  o: RenderAvatarOptions = {},
): Promise<string> {
  const svg = renderAvatarSvg(spec, o);
  const img = new Image();
  img.decoding = 'async';
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Could not draw the avatar'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('Could not draw the avatar');
    g.drawImage(img, 0, 0, size, size);
    const png = canvas.toDataURL('image/png');
    // The profile photo limit is 160 KB; WebP keeps detailed scenes under it.
    if (png.length * 0.75 < 150_000) return png;
    return canvas.toDataURL('image/webp', 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Starts a file download in the browser. */
export function downloadFile(name: string, href: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
