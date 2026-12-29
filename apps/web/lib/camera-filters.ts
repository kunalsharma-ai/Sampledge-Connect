'use client';
import * as React from 'react';
import { createLocalVideoTrack, type LocalVideoTrack } from 'livekit-client';
import {
  NO_FILTERS,
  toggleFilter,
  wearsFilters,
  type FaceFilterId,
  type WornFilters,
} from '@sampledge/contracts';
import { loadDevicePrefs, saveDevicePrefs } from './call-devices';
import {
  NO_STATUS,
  applyLookAndBackground,
  applyEffects,
  useEffectsStatus,
  type BackgroundController,
  type CameraTarget,
  type EffectsStatus,
} from './call-backgrounds';

/**
 * The face filters worn right now (docs/camera-filters.md). One set for whatever camera is open:
 * filters tried before a call are still on when it starts. Nothing is saved, and they come off
 * when the call or broadcast ends, so no call ever starts with a mask on.
 */
type FilterState = {
  worn: WornFilters;
  /** Do less, to save the battery (remembered on this device). */
  saver: boolean;
};
const NOTHING: FilterState = { worn: NO_FILTERS, saver: false };
let state: FilterState | null = null;
const listeners = new Set<() => void>();
const get = () => (state ??= { worn: NO_FILTERS, saver: !!loadDevicePrefs().filterSaver });
function set(patch: Partial<FilterState>) {
  state = { ...get(), ...patch };
  for (const fn of listeners) fn();
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export const wearFilters = (worn: WornFilters) => set({ worn });
export const tapFilter = (id: FaceFilterId) => set({ worn: toggleFilter(get().worn, id) });
export function setFilterSaver(saver: boolean) {
  saveDevicePrefs({ ...loadDevicePrefs(), filterSaver: saver });
  set({ saver });
}
export const useFilters = () => React.useSyncExternalStore(subscribe, get, () => NOTHING);

/** From a check of the camera to the call it was for; longer and the filters come off. */
const CARRY_MS = 20_000;
let holders = 0;
let off: ReturnType<typeof setTimeout> | null = null;

/**
 * Keeps the filters on while a camera is open; call the answer to let go. After a preview they
 * stay a moment, for the call that follows; after a call or broadcast they come off at once.
 */
export function holdFilters(kind: 'preview' | 'call'): () => void {
  holders++;
  if (off) clearTimeout(off);
  off = null;
  return () => {
    if (--holders) return;
    off = setTimeout(
      () => wearsFilters(get().worn) && set({ worn: NO_FILTERS }),
      kind === 'call' ? 0 : CARRY_MS,
    );
  };
}
export function useHoldFilters(on: boolean, kind: 'preview' | 'call') {
  React.useEffect(() => (on ? holdFilters(kind) : undefined), [on, kind]);
}
/** Outside React: runs now and whenever the filters change; call the answer to stop. */
export function followFilters(fn: (s: FilterState) => void): () => void {
  fn(get());
  return subscribe(() => fn(get()));
}

/**
 * My own camera with everything on it, only for me: the check before a call, and trying filters
 * while the camera is off.
 */
export function usePreviewCamera(
  on: boolean,
  backgrounds: BackgroundController,
): { track: LocalVideoTrack | null; blocked: boolean; status: EffectsStatus } {
  const [track, setTrack] = React.useState<LocalVideoTrack | null>(null);
  const [blocked, setBlocked] = React.useState(false);
  const { worn, saver } = useFilters();
  useHoldFilters(on, 'preview');

  React.useEffect(() => {
    if (!on) return;
    let mine: LocalVideoTrack | null = null;
    let alive = true;
    const { videoinput } = loadDevicePrefs();
    createLocalVideoTrack({
      resolution: { width: 1280, height: 720 },
      ...(videoinput ? { deviceId: videoinput } : {}),
    })
      .then((t) => {
        if (!alive) return t.stop();
        mine = t;
        setTrack(t);
        setBlocked(false);
      })
      .catch(() => alive && setBlocked(true));
    return () => {
      alive = false;
      mine?.stop();
      setTrack(null);
    };
  }, [on]);

  const camera = React.useMemo<CameraTarget | null>(
    () => (track ? { track: () => track } : null),
    [track],
  );
  React.useEffect(() => {
    if (camera) void applyEffects(camera, { worn, saver }).catch(() => undefined);
  }, [camera, worn, saver]);
  const { appearance, effective, customImageUrl, uploads, brand } = backgrounds;
  const key = JSON.stringify([appearance, effective, customImageUrl, uploads, brand]);
  const latest = React.useRef(backgrounds);
  latest.current = backgrounds;
  React.useEffect(() => {
    if (camera) void applyLookAndBackground(camera, latest.current).catch(() => undefined);
  }, [camera, key]);

  const status = useEffectsStatus(camera, !!camera);
  return { track, blocked, status: camera ? status : NO_STATUS };
}
