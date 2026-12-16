'use client';
import * as React from 'react';
import {
  avatarDataUrl,
  renderAvatarSvg,
  type AvatarLook,
  type AvatarPrivacy,
  type AvatarSpec,
  type AvatarStudioState,
  type PublicAvatar,
  type RenderAvatarOptions,
} from '@sampledge/contracts';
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
      reset: () => call<AvatarStudioState>('DELETE', '/me'),
      markPhoto: (used: boolean) => call<AvatarStudioState>('PUT', '/me/photo', { used }),
      exportJson: () => call<Record<string, unknown>>('GET', '/me/export'),
      setPrivacy: (p: Partial<AvatarPrivacy>) => call<AvatarStudioState>('PUT', '/privacy', p),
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
  return { data, error, reload: load, setData };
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
export function AvatarImage({
  spec,
  size = 160,
  className,
  alt,
  ...o
}: { spec: AvatarSpec; size?: number; className?: string; alt: string } & RenderAvatarOptions) {
  const src = React.useMemo(
    () => avatarDataUrl(spec, o),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spec, o.expression, o.pose, o.sticker?.id, o.nameplate],
  );
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img src={src} width={size} height={size} alt={alt} className={className} draggable={false} />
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
