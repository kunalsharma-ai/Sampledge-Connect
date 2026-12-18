'use client';
import * as React from 'react';
import {
  brainPackOf,
  brainVariantOf,
  parsePackVariant,
  registerBrainPack,
  type PackDetail,
  type PackSummary,
  type PublishedPack,
  type SavePackRequest,
} from '@sampledge/contracts';
import { useAuth } from './auth';
import { apiRequest } from './api';

/** Brain Arena content packs (docs/brain-arena.md → Content packs). */
export function usePacksApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(
      method: 'GET' | 'POST' | 'PUT' | 'DELETE',
      path: string,
      body?: unknown,
    ) => apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      list: () => call<PackSummary[]>('GET', '/v1/brain/packs'),
      get: (id: string) => call<PackDetail>('GET', `/v1/brain/packs/${id}`),
      create: (b: SavePackRequest) => call<PackDetail>('POST', '/v1/brain/packs', b),
      save: (id: string, b: SavePackRequest) => call<PackDetail>('PUT', `/v1/brain/packs/${id}`, b),
      publish: (id: string) => call<PackDetail>('POST', `/v1/brain/packs/${id}/publish`),
      unpublish: (id: string) => call<PackDetail>('POST', `/v1/brain/packs/${id}/unpublish`),
      remove: (id: string) => call<{ ok: true }>('DELETE', `/v1/brain/packs/${id}`),
      version: (id: string, v: number) =>
        call<PublishedPack>('GET', `/v1/brain/packs/${id}/v/${v}`),
    };
  }, [getAccessToken]);
}

/**
 * Makes sure the pack version a rules id (or variant) names is loaded on this device before a
 * board starts (the rules need its questions). True straight away for every other game.
 */
export function usePackLoaded(rulesOrVariant: string | null): boolean {
  const api = usePacksApi();
  const variant = rulesOrVariant?.includes('/') ? brainVariantOf(rulesOrVariant) : rulesOrVariant;
  const pv = parsePackVariant(variant);
  const [ready, setReady] = React.useState(() => !pv || !!brainPackOf(variant));
  React.useEffect(() => {
    if (!pv || brainPackOf(variant)) {
      setReady(true);
      return;
    }
    setReady(false);
    let live = true;
    void api
      .version(pv.id, pv.version)
      .then((p) => {
        registerBrainPack(p);
        if (live) setReady(true);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, variant]);
  return ready;
}
