import {
  NO_FILTERS,
  toggleFilter,
  type CallBackgroundChoice,
  type FaceFilterId,
  type WornFilters,
} from '@sampledge/contracts';
import Storage from 'expo-sqlite/kv-store';
import { useEffect, useSyncExternalStore } from 'react';

/**
 * The face filters worn right now (docs/camera-filters.md): one set for whatever camera is open.
 * Nothing is saved, and they come off when the call or broadcast ends, so none ever starts with
 * a mask on.
 */
export interface Worn {
  worn: WornFilters;
  /** Do less, to save the battery (remembered on this phone). */
  saver: boolean;
  /** Behind me in this broadcast; calls use the background saved on my account. */
  liveBackground: CallBackgroundChoice;
}
const SAVER_KEY = 'filters.saver';
const PLAIN = { worn: NO_FILTERS, liveBackground: { kind: 'none' } } as const;
let state: Worn | null = null;
const listeners = new Set<() => void>();
const get = (): Worn => (state ??= { ...PLAIN, saver: Storage.getItemSync(SAVER_KEY) === '1' });
function set(patch: Partial<Worn>) {
  state = { ...get(), ...patch };
  for (const fn of listeners) fn();
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export const useWorn = () => useSyncExternalStore(subscribe, get, get);
export const wearFilters = (worn: WornFilters) => set({ worn });
export const tapFilter = (id: FaceFilterId) => set({ worn: toggleFilter(get().worn, id) });
export const setLiveBackground = (liveBackground: CallBackgroundChoice) => set({ liveBackground });
export function setFilterSaver(saver: boolean) {
  Storage.setItemSync(SAVER_KEY, saver ? '1' : '0');
  set({ saver });
}

let cameras = 0;
/** Filters stay on while a call or broadcast that uses them is there, and then come off. */
export function useWornWhile(on = true) {
  useEffect(() => {
    if (!on) return;
    cameras++;
    return () => {
      if (!--cameras) set(PLAIN);
    };
  }, [on]);
}
