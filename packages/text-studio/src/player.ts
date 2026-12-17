import { studioSize, type StudioDesign } from '@sampledge/contracts';
import { drawDesign, invalidateLayouts } from './draw.js';
import { loadDesignFonts, onFontsLoaded } from './fonts.js';

export interface PlayerOptions {
  /** Draw the settled frame only (prefers-reduced-motion, thumbnails). */
  still?: boolean;
  /** Start again at the end (editor preview, status viewer while held open). */
  loop?: boolean;
  autoplay?: boolean;
  /** Background pictures: imageId or imageUrl → loadable URL. */
  imageUrls?: Record<string, string>;
  onTime?: (ms: number) => void;
  onEnd?: () => void;
  /** Layer ids not drawn (the editor's live text box covers them). */
  skip?: ReadonlySet<string>;
}

export interface Player {
  setDesign(d: StudioDesign): void;
  setOptions(o: Partial<PlayerOptions>): void;
  play(): void;
  pause(): void;
  seek(ms: number): void;
  replay(): void;
  readonly time: number;
  readonly playing: boolean;
  /** Logical px per CSS px (for the editor's handles). */
  readonly cssScale: number;
  render(): void;
  destroy(): void;
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();
export function loadImage(url: string): Promise<HTMLImageElement | null> {
  let p = imageCache.get(url);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => {
        imageCache.delete(url);
        resolve(null);
      };
      img.src = url;
    });
    imageCache.set(url, p);
  }
  return p;
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Plays a design on a canvas. The canvas's CSS size decides the drawing size (sharp on high-DPI
 * screens); drawing runs on requestAnimationFrame only while playing and visible.
 */
export function createPlayer(
  canvas: HTMLCanvasElement,
  design: StudioDesign,
  options: PlayerOptions = {},
): Player {
  let d = design;
  let o: PlayerOptions = { loop: true, autoplay: true, ...options };
  let t = 0;
  let playing = false;
  let raf = 0;
  let last = 0;
  let scale = 1;
  let cssScale = 1;
  let destroyed = false;
  const images = new Map<string, CanvasImageSource>();
  const ctx = canvas.getContext('2d')!;

  const size = () => {
    const { w } = studioSize(d);
    const cssW = canvas.clientWidth || canvas.width || 300;
    const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
    const { h } = studioSize(d);
    const pw = Math.max(1, Math.round(cssW * dpr));
    const ph = Math.max(1, Math.round((cssW * h * dpr) / w));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    scale = pw / w;
    cssScale = cssW / w;
  };

  const render = () => {
    if (destroyed) return;
    size();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawDesign(ctx, d, { t, still: !!o.still, px: scale, images, skip: o.skip });
  };

  const tick = (now: number) => {
    raf = 0;
    if (!playing || destroyed) return;
    const dt = last ? Math.min(100, now - last) : 16;
    last = now;
    t += dt;
    if (t >= d.duration) {
      if (o.loop) t %= d.duration;
      else {
        t = d.duration;
        playing = false;
        render();
        o.onTime?.(t);
        o.onEnd?.();
        return;
      }
    }
    render();
    o.onTime?.(t);
    raf = requestAnimationFrame(tick);
  };
  const start = () => {
    if (!raf && playing && !document.hidden) {
      last = 0;
      raf = requestAnimationFrame(tick);
    }
  };
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
  const onVis = () => (document.hidden ? stop() : start());
  document.addEventListener('visibilitychange', onVis);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => render()) : null;
  ro?.observe(canvas);
  const offFonts = onFontsLoaded(() => {
    invalidateLayouts();
    render();
  });

  const loadAssets = () => {
    void loadDesignFonts(d).then(render);
    for (const [key, url] of Object.entries(o.imageUrls ?? {}))
      if (!images.has(key))
        void loadImage(url).then((img) => {
          if (img) {
            images.set(key, img);
            render();
          }
        });
    const bgUrl = d.background.imageUrl;
    if (bgUrl && !images.has(bgUrl) && !o.imageUrls?.[bgUrl])
      void loadImage(bgUrl).then((img) => {
        if (img) {
          images.set(bgUrl, img);
          render();
        }
      });
  };
  loadAssets();

  const api: Player = {
    setDesign(next) {
      d = next;
      if (t > d.duration) t = 0;
      loadAssets();
      render();
    },
    setOptions(next) {
      o = { ...o, ...next };
      loadAssets();
      render();
    },
    play() {
      if (o.still) return render();
      if (t >= d.duration) t = 0;
      playing = true;
      start();
    },
    pause() {
      playing = false;
      stop();
      render();
    },
    seek(ms) {
      t = Math.max(0, Math.min(d.duration, ms));
      render();
      o.onTime?.(t);
    },
    replay() {
      t = 0;
      api.play();
      render();
    },
    get time() {
      return t;
    },
    get playing() {
      return playing;
    },
    get cssScale() {
      return cssScale;
    },
    render,
    destroy() {
      destroyed = true;
      stop();
      ro?.disconnect();
      offFonts();
      document.removeEventListener('visibilitychange', onVis);
    },
  };
  render();
  if (o.autoplay && !o.still) api.play();
  return api;
}
