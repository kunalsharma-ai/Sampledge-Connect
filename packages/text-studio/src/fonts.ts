import { studioFont, studioFontFile, type StudioDesign } from '@sampledge/contracts';

/**
 * Fonts load only when a design (or the font picker) needs them, one file per weight/style,
 * from `${base}/fonts/studio/<file>.woff2`. Loaded faces are registered under the font's
 * prefixed family (sc-<id>) so they never replace the app's own fonts.
 */
let base = '';
const loading = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

/** Where /fonts/studio lives ('' = this origin). The phone WebView passes the server URL. */
export function setFontBase(url: string) {
  base = url.replace(/\/$/, '');
}

export function onFontsLoaded(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function loadFontFile(fontId: string, weight: number, italic: boolean): Promise<void> {
  const file = studioFontFile(fontId, weight, italic);
  const hit = loading.get(file);
  if (hit) return hit;
  const f = studioFont(fontId);
  const w = Number.parseInt(file.slice(f.id.length + 1), 10);
  const it = file.endsWith('i');
  const p = (async () => {
    if (typeof FontFace === 'undefined' || typeof document === 'undefined') return;
    try {
      const face = new FontFace(
        f.family,
        `url(${base}/fonts/studio/${file}.woff2) format("woff2")`,
        {
          weight: String(w),
          style: it ? 'italic' : 'normal',
          display: 'swap',
        },
      );
      await face.load();
      document.fonts.add(face);
      for (const fn of listeners) fn();
    } catch {
      // Offline or blocked: the fallback stack draws instead.
      loading.delete(file);
    }
  })();
  loading.set(file, p);
  return p;
}

/** Load every face a design uses (text layers and their coloured runs). */
export function loadDesignFonts(d: Pick<StudioDesign, 'layers'>): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const l of d.layers) {
    if (l.kind !== 'text') continue;
    jobs.push(loadFontFile(l.style.font, l.style.weight, l.style.italic));
    for (const r of l.runs)
      if (r.weight !== undefined || r.italic !== undefined)
        jobs.push(
          loadFontFile(l.style.font, r.weight ?? l.style.weight, r.italic ?? l.style.italic),
        );
  }
  return Promise.all(jobs).then(() => undefined);
}

/** CSS font shorthand for the canvas. */
export function fontCss(fontId: string, weight: number, italic: boolean, sizePx: number): string {
  const f = studioFont(fontId);
  const file = studioFontFile(fontId, weight, italic);
  const w = Number.parseInt(file.slice(f.id.length + 1), 10);
  return `${italic ? 'italic ' : ''}${w} ${sizePx}px "${f.family}", ${f.fallback}`;
}

/** CSS font-family for UI previews (font picker rows). */
export const fontFamilyCss = (fontId: string) => {
  const f = studioFont(fontId);
  return `"${f.family}", ${f.fallback}`;
};
