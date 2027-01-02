import {
  closedBySwitch,
  isMaintenanceError,
  maintenancePhase,
  type MaintenancePhase,
  type SystemNotices,
} from '@sampledge/contracts';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Emitter } from './emitter';

/**
 * Maintenance and announcements on this phone (docs/maintenance.md): <SystemNoticesSync> keeps
 * them up to date and the screens read them here.
 */
let notices: SystemNotices | null = null;
let hidden: ReadonlySet<string> = new Set();
const events = new Emitter<{ change: undefined; refused: undefined }>();

export const setNotices = (n: SystemNotices | null) => {
  notices = n;
  events.emit('change', undefined);
};
export const getNotices = () => notices;
/** Closed here: gone at once, in the work and the personal account. */
export const hideNotice = (id: string) => {
  hidden = new Set(hidden).add(id);
  events.emit('change', undefined);
};

/** The transport was refused because of maintenance: read what it is about. */
export function reportMaintenance(details: unknown, message = ''): boolean {
  if (!isMaintenanceError({ details })) return false;
  // Switched off as a whole (docs/master-console.md → Switches): even the notices are refused, so
  // this answer carries the words. They go once the notices can be read again.
  if (closedBySwitch(details)) {
    if (notices?.maintenance?.message !== message)
      setNotices({
        exempt: false,
        announcements: [],
        ...notices,
        maintenance: { startsAt: null, endsAt: null, autoEnd: false, message },
      });
    return true;
  }
  events.emit('refused', undefined);
  return true;
}
export const onMaintenanceRefused = (fn: () => void) => events.on('refused', fn);

const subscribe = (l: () => void) => events.on('change', l);
export const useNotices = () => useSyncExternalStore(subscribe, getNotices, getNotices);
/**
 * Whether page text may be selected and copied (docs/copy-protection.md). Messages and values shown
 * to be copied (links, keys, codes) always may. Protected until the server says otherwise.
 */
const copyOpen = () => notices?.copyProtection === false;
export const useCopyOpen = () => useSyncExternalStore(subscribe, copyOpen, copyOpen);
export const useHiddenNotices = () =>
  useSyncExternalStore(
    subscribe,
    () => hidden,
    () => hidden,
  );

/** Moves on by itself, so things start and end on time. */
export function useNoticeClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export function useMaintenance(): { phase: MaintenancePhase; notices: SystemNotices | null } {
  const n = useNotices();
  const now = useNoticeClock(!!n?.maintenance);
  return { phase: maintenancePhase(n?.maintenance, now), notices: n };
}
