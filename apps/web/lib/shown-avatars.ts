'use client';
import * as React from 'react';
import {
  avatarFile,
  fullShot,
  type AvatarParts,
  type GalleryPage,
  type MyShownAvatar,
  type ShownAvatar,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { backdrop, characterPicture } from './look/character-draw';
import { loadImage, paintPalette } from './look/render';

/** Avatars people show to others (docs/avatar-cover-studio.md → Showing your avatars). */
export type ShowChoices = Pick<
  MyShownAvatar,
  'name' | 'showcase' | 'gallery' | 'credit' | 'remix' | 'sound'
> & { link: boolean };

/** Every open list of them hears about a change. */
const CHANGED = 'sc:shown-avatars';

export function useShownAvatarApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path = '', body?: unknown) =>
      apiRequest<T>(method, `/v1/shown-avatars${path}`, { token: await getAccessToken(), body });
    const mine = async (method: string, path = '', body?: unknown) => {
      const { items } = await call<{ items: MyShownAvatar[] }>(method, path, body);
      if (method !== 'GET') window.dispatchEvent(new CustomEvent(CHANGED));
      return items;
    };
    return {
      mine: () => mine('GET'),
      /** The new one comes first. */
      show: async (parts: AvatarParts, c: ShowChoices) =>
        (await mine('POST', '', { ...parts, ...c }))[0]!,
      change: async (id: string, c: Partial<ShowChoices>) =>
        (await mine('PATCH', `/${id}`, c)).find((x) => x.id === id)!,
      remove: (id: string) => mine('DELETE', `/${id}`),
      gallery: (q: Record<string, string>) =>
        call<GalleryPage>('GET', `/gallery?${new URLSearchParams(q)}`),
      of: (userId: string) => call<{ items: ShownAvatar[] }>('GET', `/of/${userId}`),
      like: (id: string, on: boolean) =>
        call<{ likes: number }>(on ? 'PUT' : 'DELETE', `/${id}/like`),
    };
  }, [getAccessToken]);
}

/** Loads now and again after a change made here. */
export function useShownList<T>(load: () => Promise<T>) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let on = true;
    const go = () =>
      void load().then(
        (d) => on && (setData(d), setError(null)),
        (e: Error) => on && setError(e.message),
      );
    setData(null);
    go();
    window.addEventListener(CHANGED, go);
    return () => {
      on = false;
      window.removeEventListener(CHANGED, go);
    };
  }, [load]);
  return { data, error, setData };
}

// ─── the picture ─────────────────────────────────────────────────────────────

const W = 1080;
const H = 1440;
const canvas = () => {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  return [c, g] as const;
};

/** The whole 3D person as a see-through picture. */
export async function figure3d(parts: AvatarParts & { kind: '3d' }): Promise<string> {
  const { can3d, shoot } = await import('./avatar3d/snapshot');
  if (!can3d()) throw new Error('This device can’t draw 3D avatars.');
  return (await shoot(fullShot(parts.spec))).href;
}

const places = new Map<string, Promise<string>>();
/** The place behind a 3D avatar, painted once. */
export function placeUrl(stage: string): Promise<string> {
  let p = places.get(stage);
  if (!p) {
    p = (async () => {
      const { drawPlace } = await import('./avatar3d/stage');
      const c = document.createElement('canvas');
      c.width = c.height = 480;
      await drawPlace(c.getContext('2d')!, stage, 480);
      return c.toDataURL('image/webp', 0.85);
    })();
    places.set(stage, p);
    p.catch(() => places.delete(stage));
  }
  return p;
}

export type PictureType = 'png' | 'jpeg' | 'webp';
/** A picture to keep or send. `card` puts the name under it. */
export async function shownPicture(
  parts: AvatarParts,
  o: { type?: PictureType; clear?: boolean; card?: { name: string; by: string | null } } = {},
): Promise<Blob> {
  const { type = 'png', clear = false, card } = o;
  const [c, g] = canvas();
  if (type === 'jpeg') {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, W, H);
  }
  // The name stands under the feet, not on them.
  const [k, x] = card ? [0.87, (W - W * 0.87) / 2] : [1, 0];
  if (parts.kind === '2d') {
    if (!clear) await backdrop(g, parts.look, W, H);
    const url = URL.createObjectURL(await characterPicture(parts.look, true));
    try {
      g.drawImage(await loadImage(url), x, 0, W * k, H * k);
    } finally {
      URL.revokeObjectURL(url);
    }
  } else {
    if (!clear) {
      const stage = parts.spec.body3d!.stage;
      if (stage === 'studio') paintPalette(g, 'violet', H);
      else {
        const { drawPlace } = await import('./avatar3d/stage');
        const [square, s] = canvas();
        s.translate((W - H) / 2, 0);
        await drawPlace(s, stage, H);
        g.drawImage(square, 0, 0);
      }
    }
    g.drawImage(await loadImage(await figure3d(parts)), x + 60 * k, 60 * k, 960 * k, 1280 * k);
  }
  if (card) {
    const fade = g.createLinearGradient(0, H - 420, 0, H);
    fade.addColorStop(0, 'rgba(8,10,28,0)');
    fade.addColorStop(1, 'rgba(8,10,28,.86)');
    g.fillStyle = fade;
    g.fillRect(0, H - 420, W, 420);
    g.fillStyle = '#ffffff';
    g.textBaseline = 'alphabetic';
    let size = 84;
    const font = (px: number, weight: number) =>
      `${weight} ${px}px ${getComputedStyle(document.body).fontFamily}`;
    do g.font = font(size, 800);
    while (g.measureText(card.name).width > W - 140 && (size -= 4) > 36);
    g.fillText(card.name, 70, H - 130);
    g.font = font(38, 600);
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.fillText([card.by && `by ${card.by}`, 'SampConnect'].filter(Boolean).join('  ·  '), 70, H - 66, W - 140); // prettier-ignore
  }
  return new Promise((ok, no) =>
    c.toBlob(
      (b) => (b ? ok(b) : no(new Error('The picture could not be made.'))),
      `image/${type}`,
      0.92,
    ),
  );
}

export function saveBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
/** What a file is called: letters and numbers of the name only. */
export const fileName = (name: string) =>
  name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'my-avatar';
export const saveFile = (name: string, parts: AvatarParts) =>
  saveBlob(
    `${fileName(name)}.avatar.json`,
    new Blob([JSON.stringify(avatarFile(name, parts))], { type: 'application/json' }),
  );
