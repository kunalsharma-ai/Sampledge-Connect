'use client';
import * as React from 'react';
import jsQR from 'jsqr';
import {
  QR_CHECK_SIZES,
  checkScannability,
  cropToCode,
  initialsOf,
  jpegToPdf,
  qrFileName,
  renderQrCard,
  shareLinks,
  type CardInsights,
  type InsightRange,
  type MyCard,
  type QrCardSvg,
  type QrDesign,
  type ScanCheck,
  type ScannedCard,
  type ShareChannel,
  type UpdateCardSettings,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine } from './engine';

/**
 * Scan Profile on the web: your card (cached so it opens instantly and offline), the cards you
 * scanned, insights, and the picture tools (PNG/JPG/PDF, copy, decode check). Everything
 * refetches when the server says it changed (`scan-profile:changed` on all your devices) and
 * after a reconnect.
 */

function readCache<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function writeCache(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full: memory still works */
  }
}

function useScanResource<T>(path: string, area: 'card' | 'scanned' | 'insights') {
  const { session, getAccessToken } = useAuth();
  const { engine } = useEngine();
  const key = `sampconnect.scan:${session!.tenant.tenantId}:${session!.user.userId}:${path}`;
  const [data, setData] = React.useState<T | null>(() => readCache<T>(key));
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    try {
      const v = await apiRequest<T>('GET', path, { token: await getAccessToken() });
      writeCache(key, v);
      setData(v);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [path, key, getAccessToken]);
  React.useEffect(() => {
    setData(readCache<T>(key));
    void load();
  }, [key, load]);
  React.useEffect(
    () =>
      engine.onChange((e) => {
        if (e.type === 'reconnected' || (e.type === 'scanProfile' && e.area === area)) void load();
        // Your profile changed: what the card shows may have changed too.
        if (area === 'card' && e.type === 'directory' && e.userId === session!.user.userId)
          void load();
      }),
    [engine, load, area, session],
  );
  const put = React.useCallback(
    (v: T) => {
      writeCache(key, v);
      setData(v);
    },
    [key],
  );
  return { data, error, reload: load, put };
}

export function useMyCard() {
  const { getAccessToken } = useAuth();
  const q = useScanResource<MyCard>('/v1/me/scan-card', 'card');
  const run = React.useCallback(
    async (method: string, path: string, body?: unknown) => {
      const v = await apiRequest<MyCard>(method, path, { token: await getAccessToken(), body });
      q.put(v);
      return v;
    },
    [getAccessToken, q],
  );
  return {
    ...q,
    update: (body: UpdateCardSettings) => run('PATCH', '/v1/me/scan-card', body),
    newLink: () => run('POST', '/v1/me/scan-card/link'),
    logShare: async (channel: ShareChannel) =>
      apiRequest('POST', '/v1/me/scan-card/shares', {
        token: await getAccessToken(),
        body: { channel },
      }).catch(() => undefined),
  };
}

export function useCardInsights(range: InsightRange) {
  const { getAccessToken } = useAuth();
  const q = useScanResource<CardInsights>(`/v1/me/scan-card/insights?range=${range}`, 'insights');
  React.useEffect(() => {
    // Live while open: the server pings on new visits; also refresh every minute.
    const t = setInterval(() => void q.reload(), 60_000);
    return () => clearInterval(t);
  }, [q.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    ...q,
    clear: async () => {
      await apiRequest('DELETE', '/v1/me/scan-card/insights', { token: await getAccessToken() });
      await q.reload();
    },
  };
}

export function useScannedCards() {
  const { getAccessToken } = useAuth();
  const q = useScanResource<{ items: ScannedCard[] }>('/v1/me/scanned', 'scanned');
  return {
    ...q,
    setSaved: async (code: string, saved: boolean) => {
      if (q.data)
        q.put({ items: q.data.items.map((i) => (i.code === code ? { ...i, saved } : i)) });
      q.put(
        await apiRequest<{ items: ScannedCard[] }>('PUT', `/v1/me/scanned/${code}`, {
          token: await getAccessToken(),
          body: { saved },
        }),
      );
    },
    forget: async (code: string) => {
      if (q.data) q.put({ items: q.data.items.filter((i) => i.code !== code) });
      await apiRequest('DELETE', `/v1/me/scanned/${code}`, { token: await getAccessToken() });
    },
  };
}

// ─── Pictures ────────────────────────────────────────────────────────────────

export function cardSvg(card: MyCard, design: QrDesign, name?: string): QrCardSvg {
  const n = name ?? card.preview.displayName;
  return renderQrCard({
    url: card.qrUrl,
    design,
    name: n,
    photo: card.photoDataUrl,
    initials: initialsOf(n),
  });
}

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not draw the QR code'));
    img.src = src;
  });
}

/** Draw an SVG to a canvas `width` pixels wide (white behind it for JPEG). */
export async function rasterize(svg: string, width: number, height: number, out: number) {
  const img = await loadImage(svgUrl(svg));
  const canvas = document.createElement('canvas');
  canvas.width = out;
  canvas.height = Math.round((out * height) / width);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function decodeCanvas(c: HTMLCanvasElement): string | null {
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const d = ctx.getImageData(0, 0, c.width, c.height);
  return jsQR(d.data, c.width, c.height, { inversionAttempts: 'attemptBoth' })?.data ?? null;
}

export interface FullCheck extends ScanCheck {
  /** The rendered code was read back at camera-like sizes. null = still checking. */
  decoded: boolean | null;
}

/** Design rules at once, then a real read of the drawn code (what a phone camera would see). */
export function useScanCheck(svg: QrCardSvg | null, design: QrDesign | null, url: string | null) {
  const rules = React.useMemo(() => (design ? checkScannability(design) : null), [design]);
  const [decoded, setDecoded] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    if (!svg || !url || !rules?.ok) {
      setDecoded(rules?.ok === false ? false : null);
      return;
    }
    let live = true;
    setDecoded(null);
    const t = setTimeout(() => {
      void (async () => {
        try {
          const crop = cropToCode(svg);
          const results = await Promise.all(
            QR_CHECK_SIZES.map(async (w) =>
              decodeCanvas(await rasterize(crop, svg.qr.size, svg.qr.size, w)),
            ),
          );
          if (live) setDecoded(results.every((r) => r === url));
        } catch {
          if (live) setDecoded(false);
        }
      })();
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [svg, url, rules]);
  if (!rules) return null;
  const check: FullCheck = {
    ...rules,
    ok: rules.ok && decoded === true,
    decoded,
    issues:
      decoded === false && rules.ok
        ? [
            ...rules.issues,
            {
              level: 'error',
              field: 'code',
              message:
                "We couldn't read this design back. Try a bolder module shape or more contrast.",
            },
          ]
        : rules.issues,
  };
  return check;
}

export type ExportFormat = 'png' | 'jpg' | 'pdf' | 'svg';

/** High-resolution files: PNG and JPEG at 2048 px wide, PDF with a 2048 px JPEG inside. */
export async function exportCard(svg: QrCardSvg, format: ExportFormat): Promise<Blob> {
  if (format === 'svg') return new Blob([svg.svg], { type: 'image/svg+xml' });
  const canvas = await rasterize(svg.svg, svg.width, svg.height, 2048);
  if (format === 'png')
    return new Promise((r, j) =>
      canvas.toBlob((b) => (b ? r(b) : j(new Error('PNG failed'))), 'image/png'),
    );
  const jpeg = await new Promise<Blob>((r, j) =>
    canvas.toBlob((b) => (b ? r(b) : j(new Error('JPEG failed'))), 'image/jpeg', 0.95),
  );
  if (format === 'jpg') return jpeg;
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  const pdf = jpegToPdf(bytes, canvas.width, canvas.height, 'SampConnect QR code');
  return new Blob([pdf as BlobPart], { type: 'application/pdf' });
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function downloadCard(svg: QrCardSvg, format: ExportFormat, name: string) {
  downloadBlob(await exportCard(svg, format), qrFileName(name, format));
}

/** Copy the picture (Chrome, Edge, Safari 13.1+). false when the browser can't. */
export async function copyCardImage(svg: QrCardSvg): Promise<boolean> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return false;
  try {
    // Safari wants the promise inside ClipboardItem, made during the click.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': exportCard(svg, 'png') })]);
    return true;
  } catch {
    return false;
  }
}

/** Native share sheet with the picture where the browser can (phones, Safari, Edge). */
export async function shareNative(
  svg: QrCardSvg,
  url: string,
  text: string,
  name: string,
  withImage = true,
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!navigator.share) return 'unsupported';
  try {
    if (withImage) {
      const file = new File([await exportCard(svg, 'png')], qrFileName(name, 'png'), {
        type: 'image/png',
      });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${text} ${url}`, title: name });
        return 'shared';
      }
    }
    await navigator.share({ url, text, title: name });
    return 'shared';
  } catch (e) {
    return (e as Error).name === 'AbortError' ? 'cancelled' : 'unsupported';
  }
}

export { shareLinks };

/** Anonymous visitor id for unique-visitor counts (never sent when Do Not Track is on). */
export function visitorId(): string | null {
  try {
    if (
      navigator.doNotTrack === '1' ||
      (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl
    )
      return null;
    let v = localStorage.getItem('sampconnect.visitor');
    if (!v) {
      v = crypto.randomUUID();
      localStorage.setItem('sampconnect.visitor', v);
    }
    return v;
  } catch {
    return null;
  }
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
