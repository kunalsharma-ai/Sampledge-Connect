'use client';
import * as React from 'react';
import type {
  Contact,
  ContactsList,
  ContactsSearchResult,
  ProfileAudience,
  RemovedContactsList,
} from '@sampledge/contracts';
import { apiRequest, ApiFailure } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/** The last list this device saw, so Contacts opens at once and offline. */
const CACHE_KEY = 'contacts.list';
/** Favourite stars made offline, sent in order when back online. */
const PENDING_KEY = 'contacts.pendingFavourites';

type Pending = Record<string, boolean>;

/**
 * Contacts (docs/contacts.md): the cached list at once, then the server's. It re-reads when a
 * favourite changes on another device (`contacts:changed`), someone edits their profile or
 * privacy (`directory:updated`), your connections, follows or blocks change (`network:changed`),
 * and after a reconnect. Stars are applied here first and queued while offline.
 */
export function useContacts() {
  const { getAccessToken } = useAuth();
  const { engine, db, state } = useEngine();
  const online = state.online;
  const [data, setData] = React.useState<ContactsList | null>(null);
  const [pending, setPending] = React.useState<Pending>({});
  const [error, setError] = React.useState<string | null>(null);

  const req = React.useCallback(
    async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body }),
    [getAccessToken],
  );

  const load = React.useCallback(async () => {
    try {
      const v = await req<ContactsList>('GET', '/v1/contacts');
      setData(v);
      setError(null);
      void db.meta.put({ key: CACHE_KEY, value: v });
    } catch (e) {
      setError((e as Error).message);
    }
  }, [req, db]);

  const flush = React.useCallback(async () => {
    const row = await db.meta.get(PENDING_KEY);
    const queue = { ...((row?.value as Pending | undefined) ?? {}) };
    for (const [userId, favourite] of Object.entries(queue)) {
      try {
        await req('PUT', `/v1/contacts/favourites/${userId}`, { favourite });
      } catch (e) {
        // Offline or the server is busy: keep it for the next reconnect.
        if (!(e instanceof ApiFailure) || e.transient) return;
      }
      delete queue[userId];
      await db.meta.put({ key: PENDING_KEY, value: queue });
      setPending({ ...queue });
    }
  }, [db, req]);

  React.useEffect(() => {
    let stale = false;
    void Promise.all([db.meta.get(CACHE_KEY), db.meta.get(PENDING_KEY)]).then(([c, p]) => {
      if (stale) return;
      if (c) setData((cur) => cur ?? (c.value as ContactsList));
      setPending((p?.value as Pending | undefined) ?? {});
    });
    if (online) void flush().then(load);
    return () => {
      stale = true;
    };
  }, [db, online, load, flush]);

  useEngineChange(['contacts', 'directory'], () => void flush().then(load));
  React.useEffect(
    () =>
      engine.onNetwork((e) => {
        if (['connections', 'follows', 'blocks', 'profile', 'requests'].includes(e.scope))
          void load();
      }),
    [engine, load],
  );

  const setFavourite = React.useCallback(
    async (userId: string, favourite: boolean) => {
      const row = await db.meta.get(PENDING_KEY);
      const queue = { ...((row?.value as Pending | undefined) ?? {}), [userId]: favourite };
      await db.meta.put({ key: PENDING_KEY, value: queue });
      setPending(queue);
      if (online) await flush();
    },
    [db, online, flush],
  );

  const contacts = React.useMemo<Contact[] | null>(
    () =>
      data
        ? data.contacts.map((c) =>
            c.userId in pending ? { ...c, favourite: pending[c.userId]! } : c,
          )
        : null,
    [data, pending],
  );

  /** Who sees your number (profile privacy → Phone number). Needs a connection. */
  const setPhoneAudience = React.useCallback(
    async (phone: ProfileAudience) => {
      await req('PATCH', '/v1/me/profile/full', { privacy: { phone } });
      await load();
    },
    [req, load],
  );
  /** Network: let people who type your exact number find you. Needs a connection. */
  const setFindableByPhone = React.useCallback(
    async (findableByPhone: boolean) => {
      await req('PATCH', '/v1/network/me', { privacy: { findableByPhone } });
      await load();
    },
    [req, load],
  );

  /**
   * Remove people from your Contacts, or put them back (docs/delete-controls.md). Only your own
   * list changes; your other devices update through `contacts:changed`. Needs a connection.
   */
  const remove = React.useCallback(
    async (userIds: string[]) => {
      setData((cur) =>
        cur ? { ...cur, contacts: cur.contacts.filter((x) => !userIds.includes(x.userId)) } : cur,
      );
      try {
        return await req<{ removed: number }>('POST', '/v1/contacts/remove', { userIds });
      } finally {
        await load();
      }
    },
    [req, load],
  );
  const restore = React.useCallback(
    async (userIds: string[]) => {
      const r = await req<{ restored: number }>('POST', '/v1/contacts/restore', { userIds });
      await load();
      return r;
    },
    [req, load],
  );
  const listRemoved = React.useCallback(
    () => req<RemovedContactsList>('GET', '/v1/contacts/removed'),
    [req],
  );

  return {
    contacts,
    remove,
    restore,
    listRemoved,
    me: data?.me ?? null,
    network: data?.network ?? null,
    online,
    error,
    reload: load,
    setFavourite,
    queued: Object.keys(pending).length,
    setPhoneAudience,
    setFindableByPhone,
  };
}

/**
 * Server search for people outside your Contacts (by name, Connect ID, or an exact full number
 * when they allow it). Your own contacts are filtered on the device, instantly and offline.
 */
export function useContactSearch(query: string, enabled: boolean) {
  const { getAccessToken } = useAuth();
  const [result, setResult] = React.useState<ContactsSearchResult | null>(null);
  const [busy, setBusy] = React.useState(false);
  const q = query.trim();
  React.useEffect(() => {
    if (!enabled || q.replace(/^@/, '').length < 2) {
      setResult(null);
      return;
    }
    let live = true;
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const r = await apiRequest<ContactsSearchResult>(
          'GET',
          `/v1/contacts/search?q=${encodeURIComponent(q)}`,
          { token: await getAccessToken() },
        );
        if (live) setResult(r);
      } catch {
        if (live) setResult(null);
      } finally {
        if (live) setBusy(false);
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, enabled, getAccessToken]);
  return { result, busy };
}

/**
 * Contacts of your other account (docs/unified-app.md): the work account's Contacts lists your
 * external contacts too (connections, friends, followers), and the other way round. Empty when
 * only one account is loaded.
 */
export function useOtherContacts(): Contact[] {
  const { tokenFor, otherSlot } = useAuth();
  const [items, setItems] = React.useState<Contact[]>([]);
  React.useEffect(() => {
    if (!otherSlot) return setItems([]);
    let gone = false;
    const load = async () => {
      try {
        const v = await apiRequest<ContactsList>('GET', '/v1/contacts', {
          token: await tokenFor(otherSlot),
        });
        if (!gone) setItems(v.contacts);
      } catch {
        /* offline: keep what we have */
      }
    };
    void load();
    const t = setInterval(() => void load(), 2 * 60_000);
    return () => {
      gone = true;
      clearInterval(t);
    };
  }, [otherSlot, tokenFor]);
  return items;
}
