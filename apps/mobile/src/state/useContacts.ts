import type { Contact, ContactsList, ContactsMatchResult } from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWorkspace } from './AppProvider';

/**
 * Contacts on the phone (docs/contacts.md): the cached list at once (offline too), then the
 * server's. Re-read on `contacts:changed`, `directory:updated`, network changes, after each
 * queued star is sent and after a reconnect. Stars waiting to be sent show at once.
 */
export function useContacts() {
  const { engine } = useWorkspace();
  const [data, setData] = useState<ContactsList | undefined>(undefined);
  const [pending, setPending] = useState<Record<string, boolean>>({});
  /** People removed on this phone whose removal hasn't reached the server yet. */
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const readPending = useCallback(async () => {
    const p = await engine.contactsPending();
    const out: Record<string, boolean> = {};
    const gone = new Set<string>();
    for (const a of p) {
      if (a.path === '/v1/contacts/remove') {
        for (const id of (a.body as { userIds: string[] }).userIds) gone.add(id);
        continue;
      }
      if (a.path === '/v1/contacts/restore') {
        for (const id of (a.body as { userIds: string[] }).userIds) gone.delete(id);
        continue;
      }
      const id = a.path.split('/').pop()!;
      out[id] = !!(a.body as { favourite?: boolean } | undefined)?.favourite;
    }
    setPending(out);
    setHidden(gone);
  }, [engine]);

  const reload = useCallback(async () => {
    const v = await engine.contactsLoad();
    setData(v);
    setLoading(false);
    void readPending();
  }, [engine, readPending]);

  useEffect(() => {
    let live = true;
    void engine.contactsCached().then((v) => {
      if (!live) return;
      if (v) {
        setData(v);
        setLoading(false);
      }
      void reload();
    });
    const off = engine.events.on('contacts', () => {
      void engine.contactsCached().then((v) => live && v && setData(v));
      void readPending();
    });
    const offWork = engine.store.work.events.on(
      'changed',
      (e) => e.kind === 'contacts' && void readPending(),
    );
    return () => {
      live = false;
      off();
      offWork();
    };
  }, [engine, reload, readPending]);

  const contacts = useMemo<Contact[] | null>(
    () =>
      data
        ? data.contacts
            .filter((c) => !hidden.has(c.userId))
            .map((c) => (c.userId in pending ? { ...c, favourite: pending[c.userId]! } : c))
        : null,
    [data, pending, hidden],
  );

  return {
    contacts,
    me: data?.me ?? null,
    network: data?.network ?? null,
    loading: loading && !data,
    reload,
    queued: Object.keys(pending).length,
    setFavourite: (c: Contact, favourite: boolean) =>
      engine.setContactFavourite(c.userId, c.displayName, favourite),
    remove: (people: Contact[]) => engine.removeContacts(people),
    restore: (userIds: string[]) => engine.restoreContacts(userIds),
    listRemoved: () => engine.removedContacts(),
  };
}

const BOOK_KEY = 'contacts:phonebook';
export interface PhonebookMatch {
  phone: string;
  /** The name saved in your phone's address book. */
  localName: string | null;
  contact: Contact;
}

/**
 * "Find friends from my contacts": opt-in and kept on this phone only. The matches (people who
 * are on SampConnect) are remembered so the section opens offline; the address book isn't.
 */
export function usePhonebookMatches() {
  const { engine } = useWorkspace();
  const [matches, setMatches] = useState<PhonebookMatch[] | null>(null);
  useEffect(() => {
    void engine.store.getSetting(BOOK_KEY).then((raw) => setMatches(raw ? JSON.parse(raw) : null));
  }, [engine]);
  const save = useCallback(
    async (r: ContactsMatchResult | null, names: Map<string, string>) => {
      const list = r
        ? r.matches.map((m) => ({
            phone: m.phone,
            localName: names.get(m.phone) ?? null,
            contact: m.contact,
          }))
        : null;
      if (list) await engine.store.setSetting(BOOK_KEY, JSON.stringify(list));
      else await engine.store.deleteSetting(BOOK_KEY);
      setMatches(list);
    },
    [engine],
  );
  return { matches, save };
}
