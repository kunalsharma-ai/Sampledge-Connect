import {
  renderAvatarSvg,
  type AvatarLook,
  type AvatarPrivacy,
  type AvatarSpec,
  type AvatarStudioState,
  type PublicAvatar,
  type RenderAvatarOptions,
} from '@sampledge/contracts';
import { forwardRef, memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useWorkspace } from '../state/AppProvider';

/** Avatar Studio on the phone (docs/avatar-studio.md): same API and art as the web. */
export function useAvatarApi() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const call = <T,>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) =>
      engine.avatarStudio<T>(method, `/v1/avatar-studio${path}`, body);
    return {
      me: () => call<AvatarStudioState>('GET', '/me'),
      save: (spec: AvatarSpec, note?: string | null) =>
        call<AvatarStudioState>('PUT', '/me', { spec, note: note ?? null }),
      reset: () => call<AvatarStudioState>('DELETE', '/me'),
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
      /** Makes a PNG (from {@link avatarPngFrom}) this account's profile picture. */
      useAsPhoto: async (png: string) => {
        await engine.setAvatarNow(png);
        return call<AvatarStudioState>('PUT', '/me/photo', { used: true });
      },
    };
  }, [engine]);
}
export type AvatarApi = ReturnType<typeof useAvatarApi>;

/** Your studio, re-read when it changes on any device. */
export function useAvatarStudio() {
  const { engine } = useWorkspace();
  const api = useAvatarApi();
  const [data, setData] = useState<AvatarStudioState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api.me());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);
  useEffect(() => {
    void load();
    return engine.events.on('avatar', () => void load());
  }, [engine, load]);
  return { data, error, reload: load, setData };
}

type ArtProps = { spec: AvatarSpec; size: number; label?: string } & RenderAvatarOptions;

/** The avatar drawn with react-native-svg. Pass a ref to read it back as a PNG. */
export const AvatarArt = memo(
  forwardRef<unknown, ArtProps>(function AvatarArt({ spec, size, label, ...o }, ref) {
    const xml = useMemo(
      () => renderAvatarSvg(spec, o),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [spec, o.expression, o.pose, o.sticker?.id, o.nameplate, o.idPrefix],
    );
    return (
      <SvgXml
        xml={xml}
        width={size}
        height={size}
        // React 19 passes ref as a prop; SvgXml hands it on to the <Svg> it draws.
        {...({ ref } as object)}
        accessibilityLabel={label}
        accessible={!!label}
      />
    );
  }),
);

/**
 * Reads a drawn avatar back as a PNG data URL. Native: react-native-svg's toDataURL on the
 * rendered view. Web preview: the browser draws the SVG on a canvas.
 */
export async function avatarPngFrom(
  ref: { toDataURL?: (cb: (b64: string) => void, o?: object) => void } | null,
  spec: AvatarSpec,
  size = 320,
): Promise<string> {
  if (Platform.OS === 'web') {
    const svg = renderAvatarSvg(spec);
    const img = new (globalThis as unknown as { Image: new () => HTMLImageElement }).Image();
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Could not draw the avatar'));
      img.src = url;
    });
    const canvas = (globalThis as unknown as { document: Document }).document.createElement(
      'canvas',
    );
    canvas.width = size;
    canvas.height = size;
    canvas.getContext('2d')!.drawImage(img, 0, 0, size, size);
    return canvas.toDataURL('image/png');
  }
  if (!ref?.toDataURL) throw new Error('Could not draw the avatar');
  const b64 = await new Promise<string>((res) =>
    ref.toDataURL!(res, { width: size, height: size }),
  );
  return `data:image/png;base64,${b64}`;
}
