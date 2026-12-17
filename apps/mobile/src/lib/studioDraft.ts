import type { StudioDesign } from '@sampledge/contracts';
import { useSyncExternalStore } from 'react';

/**
 * The design being made for a new status: the studio screen writes it, the New status screen
 * reads it (a screen-to-screen hand-over, not stored anywhere; drafts go to /v1/studio).
 */
let current: StudioDesign | null = null;
const listeners = new Set<() => void>();

export function setStudioDraft(d: StudioDesign | null): void {
  current = d;
  for (const l of listeners) l();
}

export function getStudioDraft(): StudioDesign | null {
  return current;
}

export function useStudioDraft(): StudioDesign | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
