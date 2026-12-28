'use client';
import {
  CARD_H,
  CARD_W,
  cardTunePath,
  HTML_CARD_WIDTH,
  htmlCardDocument,
  htmlCardHeight,
  stickerArtText,
  type CreativeMessage,
} from '@sampledge/contracts';
import { cardPicture } from './cards';

/**
 * Pictures, GIFs and videos of studio cards (docs/creative-studio.md → Pictures and videos),
 * made on this device. The card is drawn in a frame that runs no scripts, its clock is moved
 * step by step, and every step is copied to a canvas, so movement and 3D come out as they look.
 */
export type CardFormat = 'png' | 'gif' | 'video';
export interface CardFile {
  blob: Blob;
  name: string;
}
interface Options {
  onProgress?: (done: number) => void;
  signal?: AbortSignal;
}

const dataUrls = new Map<string, Promise<string>>();
/** Pictures and fonts have to travel inside each step; the canvas may load nothing. */
function inline(url: string): Promise<string> {
  if (url.startsWith('data:')) return Promise.resolve(url);
  let p = dataUrls.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error('A picture on the card didn’t load. Try again.');
        return r.blob();
      })
      .then(
        (b) =>
          new Promise<string>((done, fail) => {
            const f = new FileReader();
            f.onload = () => done(f.result as string);
            f.onerror = () => fail(new Error('A picture on the card didn’t load. Try again.'));
            f.readAsDataURL(b);
          }),
      );
    p.catch(() => dataUrls.delete(url));
    dataUrls.set(url, p);
  }
  return p;
}
async function inlineCss(css: string): Promise<string> {
  const urls = [...new Set([...css.matchAll(/url\((["']?)([^"')]+)\1\)/g)].map((m) => m[2]!))];
  let out = css;
  for (const u of urls)
    if (!u.startsWith('data:') && !u.startsWith('#')) out = out.replaceAll(u, await inline(u));
  return out;
}

const NOT_STYLES = new Set(['offset', 'easing', 'composite', 'computedOffset']);
const dashed = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

interface Scene {
  w: number;
  h: number;
  /** When it opens by itself, and how long the whole show is, in ms. */
  opensAt: number | null;
  length: number;
  /** Draws the moment `t`; moments only go forwards. */
  draw: (ctx: CanvasRenderingContext2D, t: number, scale: number) => Promise<void>;
  close: () => void;
}

async function scene(c: CreativeMessage): Promise<Scene> {
  if (c.kind !== 'card' && c.kind !== 'html') throw new Error('Only cards can be saved like this');
  const site = window.location.origin;
  const media = (p: string) => new URL(cardPicture(p), site).href;
  let html: string;
  let [w, h] = [CARD_W, CARD_H];
  let opensAt: number | null = null;
  if (c.kind === 'card') {
    const lib = await import('@sampledge/contracts/card-studio');
    html = lib.cardDocument(c.card, { base: site, media, background: '#ffffff' });
    if (c.card.opening !== 'none') opensAt = 1100;
  } else {
    html = htmlCardDocument(c.card, { site, media });
    [w, h] = [HTML_CARD_WIDTH, htmlCardHeight(c.card.shape)];
  }
  const frame = document.createElement('iframe');
  // `allow-same-origin` lets this page read the frame. Scripts stay off: there is no
  // `allow-scripts`, and nothing is ever run in it.
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;border:0;opacity:0;pointer-events:none;z-index:-1`;
  const ready = new Promise<void>((r) => frame.addEventListener('load', () => r(), { once: true }));
  frame.srcdoc = html;
  document.body.append(frame);
  try {
    await ready;
    const doc = frame.contentDocument!;
    const win = frame.contentWindow!;
    await Promise.all(
      [...doc.images].map(async (img) => {
        const url = await inline(img.src);
        img.dataset.u = url;
      }),
    );
    await doc.fonts.ready;
    const css = (
      await Promise.all([...doc.querySelectorAll('style')].map((s) => inlineCss(s.textContent)))
    ).join('\n');
    const start = new Map<Animation, number>();
    let last = -1;
    const seek = (t: number) => {
      if (opensAt !== null && last < opensAt && t >= opensAt) {
        const box = doc.getElementById('open') as HTMLInputElement | null;
        if (box) box.checked = true;
      }
      for (const a of doc.getAnimations()) {
        // The first look holds everything at its own start; later ones began when it opened.
        if (!start.has(a)) start.set(a, last < 0 ? 0 : t);
        a.pause();
        a.currentTime = t - start.get(a)!;
      }
      last = t;
    };
    seek(0);
    const step = (scale: number): string => {
      const live = [doc.body, ...doc.body.querySelectorAll<HTMLElement>('*')];
      const copy = doc.body.cloneNode(true) as HTMLElement;
      const twins = [copy, ...copy.querySelectorAll<HTMLElement>('*')];
      const index = new Map<Element, number>(live.map((el, i) => [el, i]));
      let extra = '';
      for (const a of doc.getAnimations()) {
        const fx = a.effect as KeyframeEffect | null;
        const i = fx?.target ? index.get(fx.target) : undefined;
        if (!fx || i === undefined) continue;
        const now = win.getComputedStyle(fx.target!, fx.pseudoElement);
        const keys = new Set(fx.getKeyframes().flatMap((k) => Object.keys(k)));
        for (const k of keys) {
          if (NOT_STYLES.has(k)) continue;
          const value = now.getPropertyValue(dashed(k));
          if (!value) continue;
          if (fx.pseudoElement) {
            twins[i]!.setAttribute('data-x', String(i));
            extra += `[data-x="${i}"]${fx.pseudoElement}{${dashed(k)}:${value}!important}`;
          } else twins[i]!.style.setProperty(dashed(k), value, 'important');
        }
      }
      live.forEach((el, i) => {
        if (el.tagName === 'IMG') (twins[i] as HTMLImageElement).src = el.dataset.u!;
        if (el.tagName === 'INPUT' && (el as HTMLInputElement).checked)
          twins[i]!.setAttribute('checked', '');
      });
      for (const el of twins) {
        el.removeAttribute('data-u');
        if (el.tagName === 'STYLE') el.remove();
      }
      const body = new XMLSerializer()
        .serializeToString(copy)
        .replace(/^<body/, '<div class="sc-body"')
        .replace(/<\/body>$/, '</div>');
      const styles =
        css.replace(/(^|[\s,{}>+~])body(?=[\s{,.:>+~[])/g, '$1.sc-body') +
        `*,*::before,*::after{animation:none!important;transition:none!important}.sc-body{width:${w}px;height:${h}px;overflow:hidden}.sc-body>.fit{width:${w}px}.tap{display:none!important}${extra}`;
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}"><foreignObject width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml"><style>${styles.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style>${body}</div></foreignObject></svg>`;
    };
    return {
      w,
      h,
      opensAt,
      length: opensAt === null ? 5000 : 7000,
      draw: async (ctx, t, scale) => {
        seek(t);
        const img = new Image();
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(step(scale))}`;
        await img.decode();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w * scale, h * scale);
        ctx.drawImage(img, 0, 0, w * scale, h * scale);
      },
      close: () => frame.remove(),
    };
  } catch (e) {
    frame.remove();
    throw e;
  }
}

const stop = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
};
const blobOf = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((done, fail) =>
    c.toBlob(
      (b) => (b ? done(b) : fail(new Error('This browser couldn’t make the file'))),
      type,
      q,
    ),
  );
function canvasFor(s: Scene, scale: number) {
  const canvas = document.createElement('canvas');
  // Video needs even sides.
  canvas.width = Math.round((s.w * scale) / 2) * 2;
  canvas.height = Math.round((s.h * scale) / 2) * 2;
  return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: true })! };
}
const nameOf = (c: CreativeMessage) =>
  ('card' in c ? c.card.title : c.kind === 'sticker' ? stickerArtText(c.spec) : 'Card')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim() || 'Card';

/** The card as it looks when it is open (`cover`: before anyone touches it). */
export async function cardImage(
  c: CreativeMessage,
  o: { cover?: boolean; scale?: number; type?: 'image/png' | 'image/jpeg' } = {},
): Promise<CardFile> {
  const s = await scene(c);
  try {
    const scale = o.scale ?? 3;
    const { canvas, ctx } = canvasFor(s, scale);
    if (o.cover) await s.draw(ctx, 900, scale);
    else {
      if (s.opensAt !== null) await s.draw(ctx, s.opensAt, 0.2);
      await s.draw(ctx, s.length, scale);
    }
    const type = o.type ?? 'image/png';
    return {
      blob: await blobOf(canvas, type, 0.9),
      name: `${nameOf(c)}.${type === 'image/png' ? 'png' : 'jpg'}`,
    };
  } finally {
    s.close();
  }
}

export async function cardGif(c: CreativeMessage, o: Options = {}): Promise<CardFile> {
  const { GifWriter, medianCut, samplePixels } = await import('@sampledge/text-studio');
  const s = await scene(c);
  try {
    const { canvas, ctx } = canvasFor(s, 1);
    const every = 100;
    const count = Math.round(s.length / every);
    const shots: ImageData[] = [];
    const samples: number[] = [];
    const skip = Math.max(1, Math.floor((canvas.width * canvas.height) / 3000));
    for (let i = 0; i < count; i++) {
      stop(o.signal);
      await s.draw(ctx, i * every, 1);
      const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
      if (i % 7 === 3) samplePixels(px.data, skip, samples);
      shots.push(px);
      o.onProgress?.((i + 1) / count / 2);
    }
    const gif = new GifWriter(canvas.width, canvas.height, medianCut(samples, 256));
    for (const [i, px] of shots.entries()) {
      stop(o.signal);
      gif.frame(px.data, i === count - 1 ? 1500 : every);
      o.onProgress?.(0.5 + (i + 1) / count / 2);
      if (i % 3 === 2) await new Promise((r) => setTimeout(r, 0));
    }
    return { blob: gif.finish(), name: `${nameOf(c)}.gif` };
  } finally {
    s.close();
  }
}

/** 540 wide and 18 steps a second: smooth, and quick to make on a phone too. */
const VIDEO_SCALE = 1.5;
const VIDEO_FPS = 18;
/** Every step is drawn first and then played into the recorder, so the video never stutters. */
export async function cardVideo(c: CreativeMessage, o: Options = {}): Promise<CardFile> {
  const { videoType } = await import('@sampledge/text-studio');
  const type = videoType();
  if (!type) throw new Error('This browser can’t make videos. Choose a GIF instead.');
  const s = await scene(c);
  let audio: AudioContext | null = null;
  try {
    const { canvas, ctx } = canvasFor(s, VIDEO_SCALE);
    const every = 1000 / VIDEO_FPS;
    const count = Math.round(s.length / every);
    const shots: Blob[] = [];
    for (let i = 0; i < count; i++) {
      stop(o.signal);
      await s.draw(ctx, i * every, VIDEO_SCALE);
      shots.push(await blobOf(canvas, 'image/jpeg', 0.92));
      o.onProgress?.(((i + 1) / count) * 0.7);
    }
    const stream = canvas.captureStream(VIDEO_FPS);
    const tune = c.kind === 'card' ? c.card.tune : 'none';
    let music: AudioBufferSourceNode | null = null;
    if (tune !== 'none') {
      audio = new AudioContext();
      const to = audio.createMediaStreamDestination();
      music = audio.createBufferSource();
      music.buffer = await audio.decodeAudioData(
        await (await fetch(cardTunePath(tune))).arrayBuffer(),
      );
      music.connect(to);
      for (const track of to.stream.getAudioTracks()) stream.addTrack(track);
    }
    // The sound every phone plays, where this browser can make it.
    const withSound = [
      'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
      'video/mp4;codecs=avc1.42E01F,opus',
    ];
    const mimeType = music
      ? (withSound.find((m) => MediaRecorder.isTypeSupported(m)) ?? type.mime.split(';')[0]!)
      : type.mime;
    const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const done = new Promise<void>((r) => (rec.onstop = () => r()));
    const first = await createImageBitmap(shots[0]!);
    ctx.drawImage(first, 0, 0);
    rec.start(250);
    music?.start(audio!.currentTime + (s.opensAt ?? 0) / 1000);
    const began = performance.now();
    let shown = 0;
    while (performance.now() - began < s.length) {
      stop(o.signal);
      const i = Math.min(count - 1, Math.floor((performance.now() - began) / every));
      if (i !== shown) {
        const bmp = await createImageBitmap(shots[i]!);
        ctx.drawImage(bmp, 0, 0);
        bmp.close();
        shown = i;
        o.onProgress?.(0.7 + (i / count) * 0.3);
      }
      await new Promise((r) => setTimeout(r, 8));
    }
    rec.stop();
    await done;
    for (const track of stream.getTracks()) track.stop();
    o.onProgress?.(1);
    const mime = type.mime.split(';')[0]!;
    return { blob: new Blob(parts, { type: mime }), name: `${nameOf(c)}.${type.ext}` };
  } finally {
    s.close();
    void audio?.close();
  }
}

export const cardFile = (c: CreativeMessage, format: CardFormat, o: Options = {}) =>
  format === 'png' ? cardImage(c) : format === 'gif' ? cardGif(c, o) : cardVideo(c, o);
