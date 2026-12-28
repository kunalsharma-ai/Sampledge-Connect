'use client';
import * as React from 'react';
import {
  CREATIVE_IMAGE_MAX_BYTES,
  CREATIVE_IMAGE_TYPES,
  EMPTY_CREATIVE_PREFS,
  creativeLibrary,
  onCreativeLibrary,
  setCreativeLibrary,
  pushCreativeRecent,
  toggleCreativeFavourite,
  type CardBrand,
  type CreativeBrandState,
  type CreativeItem,
  type CreativeItemInput,
  type CreativeLibrary,
  type CreativePrefs,
  type UploadTicket,
} from '@sampledge/contracts';
import type * as Library from '@sampledge/contracts/emoji-library';
import type * as Stickers from '@sampledge/contracts/sticker-library';
import { apiRequest } from './api';
import { useAppearance } from './appearance';
import { useAuth } from './auth';
import { toApiUrl } from './config';
import { useEngine, useEngineChange } from './engine';

export type EmojiLibraryModule = typeof Library;
let loaded: EmojiLibraryModule | null = null;
let loading: Promise<EmojiLibraryModule> | null = null;

/** The full emoji library, fetched the first time a picker opens and kept for the page. */
export function useEmojiLibrary(): EmojiLibraryModule | null {
  const [lib, setLib] = React.useState(loaded);
  React.useEffect(() => {
    if (lib) return;
    let on = true;
    loading ??= import('@sampledge/contracts/emoji-library');
    loading.then(
      (m) => {
        loaded = m;
        if (on) setLib(m);
      },
      () => {
        // Offline before it was ever loaded: try again at the next open.
        loading = null;
      },
    );
    return () => {
      on = false;
    };
  }, [lib]);
  return lib;
}

/**
 * Whether this device can draw an emoji itself. Checked only for recent ones. Those it can't
 * draw are left out of the plain emoji lists (their 3D pictures still show).
 */
const drawable = new Map<string, boolean>();
let probe: CanvasRenderingContext2D | null = null;
export function canDraw(x: { e: string; recent: boolean }): boolean {
  if (!x.recent || typeof document === 'undefined') return true;
  let ok = drawable.get(x.e);
  if (ok === undefined) {
    if (!probe) {
      const c = document.createElement('canvas');
      c.width = c.height = 24;
      probe = c.getContext('2d', { willReadFrequently: true });
      if (probe) {
        probe.textBaseline = 'top';
        probe.font = '18px sans-serif';
      }
    }
    // A device without the emoji draws a one-colour box; real emoji have colours.
    const colours = (s: string) => {
      if (!probe) return true;
      probe.clearRect(0, 0, 24, 24);
      probe.fillText(s, 0, 2);
      const d = probe.getImageData(0, 0, 24, 24).data;
      for (let i = 0; i < d.length; i += 4)
        if (
          d[i + 3]! > 40 &&
          (Math.abs(d[i]! - d[i + 1]!) > 12 || Math.abs(d[i + 1]! - d[i + 2]!) > 12)
        )
          return true;
      return false;
    };
    ok = colours(x.e);
    drawable.set(x.e, ok);
  }
  return ok;
}

/** Fetches the library while the page is idle, so the first picker opens at once. */
export function preloadEmojiLibrary(): void {
  if (loaded || loading) return;
  const go = () => {
    loading ??= import('@sampledge/contracts/emoji-library');
    loading.then(
      (m) => void (loaded = m),
      () => void (loading = null),
    );
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 8000 });
  else setTimeout(go, 3000);
}

/** Recents, favourites, collections and skin tone; saved with your appearance (syncs, offline). */
export function useCreativePrefs() {
  const { appearance, choose } = useAppearance();
  const prefs = appearance.creative ?? EMPTY_CREATIVE_PREFS;
  const live = React.useRef(prefs);
  live.current = prefs;
  const update = React.useCallback(
    (fn: (p: CreativePrefs) => CreativePrefs) => {
      live.current = fn(live.current);
      choose({ creative: live.current });
    },
    [choose],
  );
  return {
    prefs,
    update,
    used: React.useCallback((ref: string) => update((p) => pushCreativeRecent(p, ref)), [update]),
    favourite: React.useCallback(
      (ref: string) => update((p) => toggleCreativeFavourite(p, ref)),
      [update],
    ),
  };
}

export type StickerLibraryModule = typeof Stickers;
let stickers: StickerLibraryModule | null = null;
/** The sticker library, fetched the first time the Stickers tab opens. */
export function useStickerLibrary(on: boolean): StickerLibraryModule | null {
  const [lib, setLib] = React.useState(stickers);
  React.useEffect(() => {
    if (!on || lib) return;
    let here = true;
    import('@sampledge/contracts/sticker-library').then(
      (m) => {
        stickers = m;
        if (here) setLib(m);
      },
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, [on, lib]);
  return lib;
}

/** Stores a picture for the studio and returns its lasting link. */
export function useCreativeUpload() {
  const call = useCreativeCall();
  const { getAccessToken } = useAuth();
  return React.useCallback(
    async (file: Blob, fileName: string): Promise<string> => {
      const ticket = await call<UploadTicket>('POST', 'uploads', {
        fileName,
        mimeType: file.type,
        sizeBytes: file.size,
      });
      const r = await fetch(toApiUrl(ticket.uploadUrl), {
        method: 'PUT',
        headers: {
          authorization: `Bearer ${await getAccessToken()}`,
          'content-type': 'application/octet-stream',
        },
        body: file,
      });
      if (!r.ok) throw new Error('The picture didn’t upload. Try again.');
      return (await call<{ url: string }>('POST', `uploads/${ticket.uploadId}/done`, {})).url;
    },
    [call, getAccessToken],
  );
}

/** Calls the studio's own API as you. */
export function useCreativeCall() {
  const { getAccessToken } = useAuth();
  return React.useCallback(
    async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `/v1/creative/${path}`, {
        token: await getAccessToken(),
        ...(body === undefined ? {} : { body }),
      }),
    [getAccessToken],
  );
}

/** Changes when the Console adds to the library: draw lists of cards and stickers again. */
export const useLibraryVersion = (): string =>
  React.useSyncExternalStore(
    onCreativeLibrary,
    () => creativeLibrary().version,
    () => '',
  );

const LIBRARY_KEY = 'creative.library';
/** What the Console added to the library, live while `on`; the last list is there offline. */
export function useAddedLibrary(on: boolean): string {
  const { db, state } = useEngine();
  const call = useCreativeCall();
  const load = React.useCallback(async () => {
    const kept = creativeLibrary().version ? null : await db.meta.get(LIBRARY_KEY);
    if (kept?.value) setCreativeLibrary(kept.value as CreativeLibrary);
    try {
      const now = await call<CreativeLibrary>('GET', 'library');
      if (now.version === creativeLibrary().version) return;
      setCreativeLibrary(now);
      await db.meta.put({ key: LIBRARY_KEY, value: now });
    } catch {
      // Offline: what was there last time stays.
    }
  }, [call, db]);
  React.useEffect(() => {
    if (on) void load();
  }, [on, load, state.online]);
  useEngineChange(['creative'], (e) => {
    if (on && (e.type === 'reconnected' || ('scope' in e && e.scope === 'library'))) void load();
  });
  return useLibraryVersion();
}

/**
 * Stickers you made, live on every device. The last list is kept on this device, so your own
 * stickers can be sent offline; making or deleting one needs a connection.
 */
const ITEMS_KEY = 'creative.items';
export function useCreativeItems(on: boolean) {
  const { db, state } = useEngine();
  const { getAccessToken } = useAuth();
  const [items, setItems] = React.useState<CreativeItem[] | null>(null);
  const call = useCreativeCall();
  const load = React.useCallback(async () => {
    try {
      const r = await call<{ items: CreativeItem[] }>('GET', 'items');
      setItems(r.items);
      await db.meta.put({ key: ITEMS_KEY, value: r.items });
    } catch {
      const kept = await db.meta.get(ITEMS_KEY);
      setItems((now) => now ?? (Array.isArray(kept?.value) ? (kept.value as CreativeItem[]) : []));
    }
  }, [call, db]);
  React.useEffect(() => {
    if (on) void load();
  }, [on, load, state.online]);
  useEngineChange(['creative'], (e) => {
    if (on && !('scope' in e && e.scope === 'library')) void load();
  });

  return {
    items,
    save: async (item: CreativeItemInput, id?: string) => {
      const saved = await call<CreativeItem>(
        id ? 'PUT' : 'POST',
        id ? `items/${id}` : 'items',
        item,
      );
      await load();
      return saved;
    },
    remove: async (id: string) => {
      await call('DELETE', `items/${id}`);
      await load();
    },
    upload: useCreativeUpload(),
  };
}

const SIDE = 512;
/**
 * Gets a photo ready for a sticker, on this device: at most `side` pixels, no location or camera
 * details, and (if asked) a plain background made see-through from the edges inwards. GIFs
 * pass through untouched so they keep moving.
 */
export async function prepareStickerImage(file: File, cutOut: boolean, side = SIDE): Promise<Blob> {
  if (!(CREATIVE_IMAGE_TYPES as readonly string[]).includes(file.type))
    throw new Error('Choose a PNG, JPG, WebP or GIF picture.');
  if (file.type === 'image/gif') {
    if (file.size > CREATIVE_IMAGE_MAX_BYTES) throw new Error('GIF stickers can be up to 5 MB.');
    return file;
  }
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw new Error('That picture can’t be opened.');
  const k = Math.min(1, side / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  if (cutOut) {
    const px = g.getImageData(0, 0, c.width, c.height);
    clearBackground(px.data, c.width, c.height);
    g.putImageData(px, 0, 0);
  }
  const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', 0.9));
  if (!out) throw new Error('That picture can’t be opened.');
  return out;
}

/** Clears everything joined to the edge that looks like the corners' colour. */
export function clearBackground(d: Uint8ClampedArray, w: number, h: number): void {
  const corners = [0, w - 1, (h - 1) * w, h * w - 1];
  const bg = [0, 1, 2].map((i) => corners.reduce((n, p) => n + d[p * 4 + i]!, 0) / 4);
  const far = (p: number) =>
    Math.hypot(d[p * 4]! - bg[0]!, d[p * 4 + 1]! - bg[1]!, d[p * 4 + 2]! - bg[2]!);
  const seen = new Uint8Array(w * h);
  const todo: number[] = [];
  const add = (p: number) => {
    if (seen[p]) return;
    seen[p] = 1;
    const away = far(p);
    if (away > 72) return;
    // Soften the last bit, so edges aren't jagged.
    if (away > 48) {
      d[p * 4 + 3] = Math.round(d[p * 4 + 3]! * ((away - 48) / 24));
      return;
    }
    d[p * 4 + 3] = 0;
    todo.push(p);
  };
  for (let x = 0; x < w; x++) {
    add(x);
    add((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    add(y * w);
    add(y * w + w - 1);
  }
  while (todo.length) {
    const p = todo.pop()!;
    const x = p % w;
    if (x > 0) add(p - 1);
    if (x < w - 1) add(p + 1);
    if (p >= w) add(p - w);
    if (p < (h - 1) * w) add(p + w);
  }
}

/** Your company strip: the organization's when its rules let you, and the one you set yourself. */
export function useCardBrand(on: boolean): { org: CardBrand | null; own: boolean } {
  const call = useCreativeCall();
  const [state, setState] = React.useState<{ org: CardBrand | null; own: boolean }>({
    org: null,
    own: false,
  });
  React.useEffect(() => {
    if (!on) return;
    let here = true;
    call<CreativeBrandState>('GET', 'brand').then(
      (r) => here && setState({ org: r.brand, own: r.own }),
      () => undefined, // Offline: the strip is left out.
    );
    return () => {
      here = false;
    };
  }, [on, call]);
  return state;
}

/** One of the lists you keep on the server ("sent", "links"), live. */
export function useCreativeList<T>(path: 'sent' | 'links', on: boolean) {
  const call = useCreativeCall();
  const { state } = useEngine();
  const [data, setData] = React.useState<T | null>(null);
  const [failed, setFailed] = React.useState(false);
  const load = React.useCallback(
    () =>
      call<T>('GET', path).then(
        (r) => {
          setData(r);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [call, path],
  );
  React.useEffect(() => {
    if (on) void load();
  }, [on, load, state.online]);
  useEngineChange(['creative'], () => void (on && load()));
  return { data, failed, reload: load, call };
}
