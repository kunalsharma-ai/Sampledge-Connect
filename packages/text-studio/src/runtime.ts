import { StudioDesignSchema, type StudioDesign } from '@sampledge/contracts';
import { exportGif, exportImage, exportVideo } from './export.js';
import { setFontBase } from './fonts.js';
import { createSurface, type Surface } from './surface.js';

/**
 * The studio inside the phone app's WebView: the same canvas, animations, gestures and exports
 * as the web. React Native talks to it with `window.__studio.receive(msg)` and hears back
 * through `ReactNativeWebView.postMessage`.
 */
type In =
  | {
      type: 'init';
      design: unknown;
      base: string;
      edit?: boolean;
      still?: boolean;
      loop?: boolean;
      autoplay?: boolean;
      selectedId?: string | null;
      imageUrls?: Record<string, string>;
    }
  | { type: 'design'; design: unknown }
  | { type: 'select'; id: string | null }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'replay' }
  | { type: 'seek'; ms: number }
  | { type: 'export'; format: 'png' | 'jpg' | 'gif' | 'video'; width?: number };

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage(s: string): void };
    __studio?: { receive(msg: In | string): void };
  }
}

const send = (m: object) => window.ReactNativeWebView?.postMessage(JSON.stringify(m));
let surface: Surface | null = null;
let design: StudioDesign | null = null;

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

async function receive(raw: In | string) {
  const msg: In = typeof raw === 'string' ? JSON.parse(raw) : raw;
  try {
    switch (msg.type) {
      case 'init': {
        setFontBase(msg.base);
        design = StudioDesignSchema.parse(msg.design);
        surface?.destroy();
        const host = document.getElementById('studio')!;
        surface = createSurface(host, design, {
          still: msg.still,
          loop: msg.loop ?? true,
          autoplay: msg.autoplay ?? true,
          imageUrls: msg.imageUrls,
          selectedId: msg.selectedId ?? null,
          onSelect: msg.edit ? (id) => send({ type: 'select', id }) : undefined,
          onTransform: msg.edit
            ? (id, patch, done) => done && send({ type: 'transform', id, patch })
            : undefined,
          onEditText: msg.edit ? (id) => send({ type: 'editText', id }) : undefined,
          onEnd: () => send({ type: 'end' }),
        });
        if (!msg.edit) host.style.pointerEvents = 'none';
        send({ type: 'ready' });
        break;
      }
      case 'design':
        design = StudioDesignSchema.parse(msg.design);
        surface?.setDesign(design);
        break;
      case 'select':
        surface?.select(msg.id);
        break;
      case 'play':
        surface?.player.play();
        break;
      case 'pause':
        surface?.player.pause();
        break;
      case 'replay':
        surface?.player.replay();
        break;
      case 'seek':
        surface?.player.seek(msg.ms);
        break;
      case 'export': {
        if (!design) return;
        const onProgress = (p: number) => send({ type: 'progress', p });
        const blob =
          msg.format === 'gif'
            ? await exportGif(design, { width: msg.width, onProgress })
            : msg.format === 'video'
              ? (await exportVideo(design, { width: msg.width ?? 720, onProgress })).blob
              : await exportImage(design, msg.format, { width: msg.width });
        send({
          type: 'exported',
          format: msg.format,
          mime: blob.type,
          dataUrl: await blobToDataUrl(blob),
        });
        break;
      }
    }
  } catch (e) {
    send({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
}

window.__studio = { receive: (m) => void receive(m) };
send({ type: 'loaded' });
