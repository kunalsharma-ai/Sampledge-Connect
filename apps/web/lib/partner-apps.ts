'use client';
import * as React from 'react';
import {
  partnerApps,
  setPartnerApps,
  subscribePartnerApps,
  type PartnerAppInfo,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { toApiUrl } from './config';
import { ownName } from './workplace';

/**
 * The Samp apps people can chat in, as the SampConnect Console set them up (docs/app-chats.md → Adding an app): their
 * names, logos, colours and sounds. The last list is kept in this browser, so an app added later also has its name and
 * colour before the server answers and while offline.
 */
const KEY = 'sampconnect.partnerApps';
let started = false;

function restore() {
  if (started || typeof window === 'undefined') return;
  started = true;
  try {
    const v = JSON.parse(localStorage.getItem(ownName(KEY)) ?? 'null') as PartnerAppInfo[] | null;
    if (Array.isArray(v) && v.every((a) => a.key && a.name && a.colors?.length === 2))
      setPartnerApps(v);
  } catch {
    /* nothing kept: the built-in apps show until the server answers */
  }
}

/** Logo addresses from the API are relative to it. */
export const withLogoUrls = <T extends PartnerAppInfo>(apps: readonly T[]): T[] =>
  apps.map((a) => ({ ...a, logo: a.logo ? toApiUrl(a.logo) : null }));

export async function loadPartnerApps(getToken: () => Promise<string | null>): Promise<void> {
  restore();
  try {
    const apps = withLogoUrls(
      await apiRequest<PartnerAppInfo[]>('GET', '/v1/me/samp-apps', { token: await getToken() }),
    );
    setPartnerApps(apps);
    localStorage.setItem(ownName(KEY), JSON.stringify(apps));
  } catch {
    // Offline or an older server: the last list stays.
  }
}

/** The list, and a new render whenever it changes (a new app, logo, name or colour). */
export function usePartnerApps(): readonly PartnerAppInfo[] {
  return React.useSyncExternalStore(subscribePartnerApps, partnerApps, partnerApps);
}

/* The server said the list changed: whoever loads it (lib/embed.ts) asks again. */
const askers = new Set<() => void>();
export const partnerAppsChanged = () => askers.forEach((fn) => fn());
export function onPartnerAppsChanged(fn: () => void): () => void {
  askers.add(fn);
  return () => void askers.delete(fn);
}
