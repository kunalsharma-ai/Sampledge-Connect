'use client';
import * as React from 'react';
import {
  choiceAllowed,
  featureUsable,
  type SavedStudioDesign,
  type StudioDesign,
  type StudioDesignKind,
  type StudioPrefs,
} from '@sampledge/contracts';
import { useMyEntitlements } from '@/components/plans/usage';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

/** Text & Status Studio client (docs/text-studio.md): drafts, own templates, saved colours. */
export function useStudioApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `/v1/studio${path}`, { token: await getAccessToken(), body });
    return {
      designs: (kind?: StudioDesignKind) =>
        call<SavedStudioDesign[]>('GET', `/designs${kind ? `?kind=${kind}` : ''}`),
      save: (kind: StudioDesignKind, name: string, design: StudioDesign) =>
        call<SavedStudioDesign>('POST', '/designs', { kind, name, design }),
      update: (id: string, patch: { name?: string; design?: StudioDesign }) =>
        call<SavedStudioDesign>('PUT', `/designs/${id}`, patch),
      duplicate: (id: string) => call<SavedStudioDesign>('POST', `/designs/${id}/duplicate`),
      remove: (id: string) => call<void>('DELETE', `/designs/${id}`),
      prefs: () => call<StudioPrefs>('GET', '/prefs'),
      savePrefs: (p: StudioPrefs) => call<StudioPrefs>('PUT', '/prefs', p),
    };
  }, [getAccessToken]);
}

/** Your drafts and templates, live across devices (`studio:changed`). */
export function useStudioDesigns(enabled: boolean) {
  const api = useStudioApi();
  const [list, setList] = React.useState<SavedStudioDesign[]>([]);
  const load = React.useCallback(() => {
    if (!enabled) return;
    api
      .designs()
      .then(setList)
      .catch(() => undefined);
  }, [api, enabled]);
  React.useEffect(load, [load]);
  useEngineChange(['studio'], (e) => {
    if (e.type === 'studio' && e.scope === 'designs') load();
  });
  return { list, reload: load };
}

export function useStudioPrefs(enabled: boolean) {
  const api = useStudioApi();
  const [prefs, setPrefs] = React.useState<StudioPrefs>({
    favouriteFonts: [],
    recentColors: [],
    savedFills: [],
  });
  const load = React.useCallback(() => {
    if (!enabled) return;
    api
      .prefs()
      .then(setPrefs)
      .catch(() => undefined);
  }, [api, enabled]);
  React.useEffect(load, [load]);
  useEngineChange(['studio'], (e) => {
    if (e.type === 'studio' && e.scope === 'prefs') load();
  });
  const save = React.useCallback(
    (next: StudioPrefs) => {
      setPrefs(next);
      api.savePrefs(next).catch(() => undefined);
    },
    [api],
  );
  return { prefs, save };
}

/**
 * What this person's plan allows in the studio (console → plan/workspace → person). The server
 * refuses the rest; the studio shows those items locked rather than hiding them silently.
 */
export function useStudioRights() {
  const e = useMyEntitlements();
  return React.useMemo(
    () => ({
      studio: featureUsable(e, 'creative.studio'),
      exportOk: featureUsable(e, 'creative.export'),
      font: (id: string) => choiceAllowed(e, 'creative.fonts', id),
      anim: (id: string) => choiceAllowed(e, 'creative.animations', id),
    }),
    [e],
  );
}
export type StudioRights = ReturnType<typeof useStudioRights>;
