import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import type { ChatBackgroundAdjust } from '@sampledge/contracts';
import type { LocalConversation } from '../db/store';
import type { ChatImage } from './chatImage';

interface Loaded {
  uri: string;
  width: number;
  height: number;
  expires: number;
}
const cache = new Map<string, Loaded>();

/** A shared picture's edits in the shape the photo backdrop draws. */
export function withAdjust(
  base: Pick<ChatImage, 'uri' | 'width' | 'height'>,
  a: ChatBackgroundAdjust,
): ChatImage {
  return { ...base, ...a };
}

/**
 * The picture shared with everyone in a conversation (set from any device, issue #142), as a
 * signed link to the file, with the edits saved alongside it. Null when there is none or
 * while it loads.
 */
export function useSharedChatImage(
  conv: Pick<LocalConversation, 'background'> | undefined | null,
  attachmentUrl: (attachmentId: string) => Promise<string>,
): ChatImage | null {
  const bg = conv?.background ?? null;
  const id = bg?.attachmentId ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(() => (id ? (cache.get(id) ?? null) : null));
  useEffect(() => {
    if (!id) return setLoaded(null);
    const hit = cache.get(id);
    if (hit && hit.expires > Date.now() + 60_000) return setLoaded(hit);
    let live = true;
    void attachmentUrl(id)
      .then(
        (uri) =>
          new Promise<Loaded>((resolve) =>
            Image.getSize(
              uri,
              (width, height) => resolve({ uri, width, height, expires: Date.now() + 9 * 60_000 }),
              () => resolve({ uri, width: 0, height: 0, expires: Date.now() + 9 * 60_000 }),
            ),
          ),
      )
      .then((l) => {
        cache.set(id, l);
        if (live) setLoaded(l);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [id, attachmentUrl]);
  if (!bg || !loaded) return null;
  return withAdjust(loaded, bg.adjust);
}
