'use client';
import * as React from 'react';
import { isNeutralAppearance, wearsFilters } from '@sampledge/contracts';
import {
  NO_STATUS,
  backgroundImageFor,
  type BackgroundController,
  type EffectsStatus,
} from './call-backgrounds';
import { useFilters, useHoldFilters } from './camera-filters';

export interface JitsiCamera {
  /** False: this Jitsi server doesn't have SampConnect's camera script. */
  ready: boolean;
  /** My camera is on in the call. */
  on: boolean;
  status: EffectsStatus;
  error: string | null;
}
const WAITING: JitsiCamera = { ready: false, on: false, status: NO_STATUS, error: null };

/**
 * Face filters, my look and my background on a Jitsi call. The camera is inside Jitsi's own
 * page, so SampConnect tells the script it ships with its Jitsi server
 * (deploy/jitsi/sampconnect-camera.js) what to put on it; that page runs the same effects.
 */
export function useJitsiCamera(
  frame: React.RefObject<HTMLIFrameElement | null>,
  url: string | null,
  ctl: BackgroundController,
): JitsiCamera {
  const [camera, setCamera] = React.useState(WAITING);
  const { worn, saver } = useFilters();
  useHoldFilters(!!url, 'call');

  React.useEffect(() => {
    setCamera(WAITING);
    if (!url) return;
    const origin = new URL(url).origin;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as
        | ({ sampconnect?: string; on?: boolean; error?: string | null } & Partial<EffectsStatus>)
        | null;
      if (m?.sampconnect === 'camera-ready') setCamera((c) => ({ ...c, ready: true }));
      else if (m?.sampconnect === 'camera-state')
        setCamera({
          ready: true,
          on: !!m.on,
          status: { face: m.face ?? 'off', level: m.level ?? 'full' },
          error: m.error ? 'Camera effects couldn’t start in this call.' : null,
        });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [url, frame]);

  const { appearance, effective, customImageUrl, uploads, brand } = ctl;
  const key = JSON.stringify([worn, saver, appearance, effective, customImageUrl, uploads, brand]);
  const latest = React.useRef(ctl);
  latest.current = ctl;
  const { ready } = camera;
  React.useEffect(() => {
    if (!ready || !url) return;
    let alive = true;
    void (async () => {
      const { effective: c } = latest.current;
      const src = await backgroundImageFor(c, latest.current);
      // The picture itself goes over: Jitsi's page may not read files from this address.
      const image = src ? await fetch(src).then((r) => (r.ok ? r.blob() : null)) : null;
      if (!alive) return;
      const mode = c.kind === 'blur' ? 'blur' : image ? 'image' : 'off';
      const any = mode !== 'off' || wearsFilters(worn) || !isNeutralAppearance(appearance);
      frame.current?.contentWindow?.postMessage(
        {
          sampconnect: 'camera',
          effects: any ? { worn, saver, appearance, background: { mode, image } } : null,
        },
        new URL(url).origin,
      );
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
    // key covers every input that changes the picture.
  }, [ready, url, frame, key]);

  return camera;
}

/** What the filter panel says about a Jitsi call. */
export const jitsiCameraNote = (c: JitsiCamera, loaded: boolean): string | null =>
  c.ready
    ? c.error
    : loaded
      ? 'This Jitsi server doesn’t have SampConnect’s camera tools yet. Your administrator can update the jitsi-web image.'
      : 'Filters start when the call has connected.';
