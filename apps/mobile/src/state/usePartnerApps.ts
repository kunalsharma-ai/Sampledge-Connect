import {
  apiBaseFor,
  apiUrl,
  partnerApps,
  setPartnerApps,
  subscribePartnerApps,
  type PartnerAppInfo,
} from '@sampledge/contracts';
import Storage from 'expo-sqlite/kv-store';
import { useEffect, useSyncExternalStore } from 'react';
import type { SessionManager } from '../auth/session';
import type { ConnectEngine } from './engine';
import { workRead } from './useOtherAccount';

/**
 * The Samp apps people can chat in, as the SampConnect Console set them up (docs/app-chats.md → Adding an app): their
 * names, logos, colours and sounds, the same as on the web. The last list is kept on this phone, so an app added later
 * also has its name and colour before the server answers and while offline.
 */
const KEY = 'sampconnect.partnerApps';
const EVERY_MS = 5 * 60_000;

function restore() {
  try {
    const v = JSON.parse(Storage.getItemSync(KEY) ?? 'null') as PartnerAppInfo[] | null;
    if (Array.isArray(v) && v.every((a) => a.key && a.name && a.colors?.length === 2))
      setPartnerApps(v);
  } catch {
    // Nothing kept: the built-in apps show until the server answers.
  }
}
restore();

async function load(sessions: SessionManager) {
  try {
    const list = await workRead<PartnerAppInfo[]>(sessions, '/v1/me/samp-apps');
    const base = apiBaseFor(sessions.serverUrl!);
    const apps = list.map((a) => ({ ...a, logo: a.logo ? apiUrl(base, a.logo) : null }));
    setPartnerApps(apps);
    await Storage.setItem(KEY, JSON.stringify(apps));
  } catch {
    // Offline, no organization account here, or an older server: the last list stays.
  }
}

/** Keeps the list fresh while signed in: at the start, when the Console changes it, and every few minutes. */
export function useLoadPartnerApps(sessions: SessionManager, engine: ConnectEngine | null) {
  useEffect(() => {
    if (!engine || sessions.isPersonal || !sessions.current) return;
    const ask = () => void load(sessions);
    ask();
    const timer = setInterval(ask, EVERY_MS);
    const off = engine.events.on('sampApps', ask);
    return () => {
      clearInterval(timer);
      off();
    };
  }, [sessions, engine]);
}

/** The list, and a new render whenever it changes (a new app, logo, name or colour). */
export function usePartnerApps(): readonly PartnerAppInfo[] {
  return useSyncExternalStore(subscribePartnerApps, partnerApps, partnerApps);
}
