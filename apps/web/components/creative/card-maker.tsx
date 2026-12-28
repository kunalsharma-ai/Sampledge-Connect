'use client';
import * as React from 'react';
import { CreativeMessageSchema } from '@sampledge/contracts';
import { cardFile, cardImage } from '@/lib/card-export';

type AppWindow = Window & { ReactNativeWebView?: { postMessage: (s: string) => void } };

const dataUrl = (b: Blob) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(r.result as string);
    r.onerror = () => fail(new Error('The file couldn’t be read'));
    r.readAsDataURL(b);
  });

/**
 * The phone app keeps this page open out of sight and asks it for files: the phone has no way
 * of its own to draw a moving card into one. It only listens to the app around it, holds no
 * account, and gives back nothing but the card it was handed.
 */
export function CardMaker() {
  React.useEffect(() => {
    const app = (window as AppWindow).ReactNativeWebView;
    if (!app) return;
    const say = (m: object) => app.postMessage(JSON.stringify(m));
    const on = async (e: MessageEvent) => {
      if (e.source !== window || typeof e.data !== 'string' || !e.data.startsWith('{"make"'))
        return;
      const { id, make, creative } = JSON.parse(e.data) as {
        id: string;
        make: string;
        creative: unknown;
      };
      try {
        const c = CreativeMessageSchema.parse(creative);
        const f =
          make === 'cover'
            ? await cardImage(c, { cover: true, scale: 2, type: 'image/jpeg' })
            : await cardFile(c, make === 'gif' || make === 'video' ? make : 'png', {
                onProgress: (progress) => say({ id, progress }),
              });
        say({ id, name: f.name, type: f.blob.type, data: await dataUrl(f.blob) });
      } catch (err) {
        say({ id, error: (err as Error).message });
      }
    };
    window.addEventListener('message', on);
    say({ ready: true });
    return () => window.removeEventListener('message', on);
  }, []);
  return null;
}
