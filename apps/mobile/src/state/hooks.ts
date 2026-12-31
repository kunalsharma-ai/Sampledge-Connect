import { partnerAppName } from '@sampledge/contracts';
import { usePresenceFrom } from './presence';
import {
  DEFAULT_PRESENCE_SETTINGS,
  type PresenceSettings,
  type PresenceView,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { keepSame, oneAtATime } from '../lib/liveList';
import { sharedLoad } from '../lib/sharedLoad';
import type { CallsState } from './calls';
import type {
  LocalConversation,
  LocalMeeting,
  LocalMessage,
  LocalNotification,
  LocalStore,
} from '../db/store';
import type { DirectoryUser } from '../sync/transport';
import type { RichProfile, TenantRole } from '@sampledge/contracts';
import type { LocalBookingPage, LocalScheduled } from '../db/work';
import { useApp, useWorkspace } from './AppProvider';

/** Your chats on this phone: one read for everything that shows them. */
const chatList = sharedLoad<LocalStore, LocalConversation[]>({
  load: (store) => store.listConversations(),
  watch: (store, reload) => {
    reload();
    const offs = [
      store.events.on('conversations', reload),
      store.events.on('messages', reload),
      store.events.on('outbox', reload),
    ];
    return () => offs.forEach((off) => off());
  },
  bursts: true,
  merge: (before, next) => keepSame(before, next, (c) => c.conversationId),
});
const NO_CHATS: LocalConversation[] = [];

/**
 * What was last read from this phone's database. A screen that opens starts from it, so switching between a person's
 * chats never shows a moment without the app switch, their name line or the app's background.
 */
const lastProfiles = new WeakMap<object, Map<string, DirectoryUser>>();
export const knownConversation = (store: LocalStore, id: string): LocalConversation | undefined =>
  chatList.get(store)?.find((c) => c.conversationId === id);

/** Re-reads from the local store whenever it reports a change. The UI never reads the network directly. */
export function useConversations(): { conversations: LocalConversation[]; loading: boolean } {
  const { store } = useWorkspace();
  const list = useSyncExternalStore(
    useCallback((f) => chatList.subscribe(store, f), [store]),
    () => chatList.get(store),
  );
  return useMemo(() => ({ conversations: list ?? NO_CHATS, loading: list === null }), [list]);
}

export function useMessages(conversationId: string): {
  messages: LocalMessage[];
  loading: boolean;
} {
  const { store } = useWorkspace();
  const [state, setState] = useState<{ messages: LocalMessage[]; loading: boolean }>({
    messages: [],
    loading: true,
  });
  useEffect(() => {
    let alive = true;
    const load = oneAtATime(async () => {
      const next = await store.listMessages(conversationId);
      if (!alive) return;
      setState((was) => {
        const messages = keepSame(was.messages, next, (m) => m.clientId);
        return messages === was.messages && !was.loading ? was : { messages, loading: false };
      });
    });
    load();
    const off = store.events.on('messages', (e) => e.conversationId === conversationId && load());
    return () => {
      alive = false;
      off();
    };
  }, [store, conversationId]);
  return state;
}

type Names = Record<string, string>;
/** One shared copy of the names per workspace, so a screen opens with names instead of ids. */
const nameMaps = new WeakMap<LocalStore, { names: Names | null; subs: Set<(n: Names) => void> }>();
function nameMap(store: LocalStore) {
  let entry = nameMaps.get(store);
  if (!entry) {
    const e = { names: null as Names | null, subs: new Set<(n: Names) => void>() };
    const load = () =>
      void store.getSetting('people').then((raw) => {
        const names = raw ? (JSON.parse(raw) as Names) : {};
        e.names = names;
        e.subs.forEach((f) => f(names));
      });
    load();
    // Sync rewrites the directory after each successful pass.
    store.events.on('settings', ({ key }) => key === 'people' && load());
    nameMaps.set(store, e);
    entry = e;
  }
  return entry;
}

/**
 * Display names by user id, cached from GET /v1/users after each sync.
 * Falls back to a short id when the directory is unavailable (e.g. guest accounts).
 */
export function usePeople(): (userId: string, opts?: { asWritten?: boolean }) => string {
  const { store, selfId } = useWorkspace();
  const [people, setPeople] = useState<Names | null>(() => nameMap(store).names);
  useEffect(() => {
    const e = nameMap(store);
    setPeople(e.names);
    e.subs.add(setPeople);
    return () => void e.subs.delete(setPeople);
  }, [store]);
  return useCallback(
    // asWritten: your own directory name (as others type it in @mentions) instead of "You".
    (id: string, opts?: { asWritten?: boolean }) =>
      id === selfId && !opts?.asWritten
        ? 'You'
        : (people?.[id] ?? (people ? `Member ${id.slice(-4)}` : '…')),
    [people, selfId],
  );
}

export function conversationTitle(
  c: LocalConversation,
  nameOf: (id: string) => string,
  selfId: string,
): string {
  // Rename for me: your own name for the chat wins everywhere you see it.
  if (c.myView?.myNickname) return c.myView.myNickname;
  if (c.group?.business) return c.group.business.name;
  if (c.name) return c.kind.startsWith('channel') ? `# ${c.name}` : c.name;
  const others = c.memberIds.filter((m) => m !== selfId);
  return others.map(nameOf).join(', ') || 'Just you';
}

/**
 * The chat's title with the Samp app it belongs to ("Meera Shah · SampForce"), for places that list or name chats one
 * by one: the same person has a separate chat in each app (docs/app-chats.md).
 */
export function chatLabel(
  c: LocalConversation,
  nameOf: (id: string) => string,
  selfId: string,
): string {
  const title = conversationTitle(c, nameOf, selfId);
  if (c.group?.app) return `${title} · ${partnerAppName(c.group.app)}`;
  return c.kind === 'dm' && c.group?.sharedApps?.length ? `${title} · SampConnect` : title;
}

interface NotificationList {
  items: LocalNotification[];
  unread: number;
  loading: boolean;
}
const NO_NOTIFICATIONS: NotificationList = { items: [], unread: 0, loading: true };
const notificationList = sharedLoad<LocalStore, NotificationList>({
  load: async (store) => {
    const [items, unread] = await Promise.all([
      store.listNotifications(),
      store.notificationUnread(),
    ]);
    return { items, unread, loading: false };
  },
  watch: (store, reload) => {
    reload();
    return store.events.on('notifications', reload);
  },
  bursts: true,
  merge: (before, next) => {
    const items = keepSame(before.items, next.items, (n) => n.notificationId);
    return items === before.items && next.unread === before.unread ? before : { ...next, items };
  },
});

/** The cached notification feed and unread count; both update live and work offline. */
export function useNotifications(): NotificationList {
  const { store } = useWorkspace();
  return (
    useSyncExternalStore(
      useCallback((f) => notificationList.subscribe(store, f), [store]),
      () => notificationList.get(store),
    ) ?? NO_NOTIFICATIONS
  );
}

/** Live calls, the ringing call and the call you are in. */
export function useCalls(): CallsState {
  const { engine } = useWorkspace();
  const [state, setState] = useState<CallsState>(engine.calls.state);
  useEffect(() => {
    setState(engine.calls.state);
    return engine.calls.events.on('change', setState);
  }, [engine]);
  return state;
}

export interface DirectoryEntry {
  userId: string;
  displayName: string;
  email: string;
  role: string;
  title: string | null;
  avatarUrl?: string | null;
  department?: string | null;
  phone?: string | null;
  bio?: string | null;
  timeZone?: string | null;
  /** Network only: Connect ID (told apart from someone with the same name). */
  handle?: string | null;
}

/** One shared copy of the photo map per workspace, so a long list does not read it per row. */
const avatarMaps = new WeakMap<
  LocalStore,
  { map: Record<string, string>; subs: Set<(m: Record<string, string>) => void> }
>();
function avatarMap(store: LocalStore) {
  let entry = avatarMaps.get(store);
  if (!entry) {
    const e = {
      map: {} as Record<string, string>,
      subs: new Set<(m: Record<string, string>) => void>(),
    };
    const load = () =>
      void store.getSetting('avatars').then((raw) => {
        e.map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        e.subs.forEach((f) => f(e.map));
      });
    load();
    store.events.on('settings', ({ key }) => key === 'avatars' && load());
    avatarMaps.set(store, e);
    entry = e;
  }
  return entry;
}

/**
 * Someone's profile photo (a full URL, or a data URL for your own photo not sent yet), or null
 * to show initials. Follows changes made anywhere (directory:updated) and on this phone.
 */
export function useAvatarUri(userId?: string | null): string | null {
  const { store } = useWorkspace();
  const [map, setMap] = useState<Record<string, string>>(() => avatarMap(store).map);
  useEffect(() => {
    const e = avatarMap(store);
    setMap(e.map);
    e.subs.add(setMap);
    return () => void e.subs.delete(setMap);
  }, [store]);
  return userId ? (map[userId] ?? null) : null;
}

/** One person's profile card from the copy on this phone (kept current). */
export function useProfile(userId: string): DirectoryUser | null {
  const { store, engine, selfId } = useWorkspace();
  const known = lastProfiles.get(store)?.get(userId) ?? null;
  const [u, setU] = useState<DirectoryUser | null>(known);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void (
        userId === selfId
          ? engine.myProfile()
          : store
              .getSetting('directory')
              .then((raw) =>
                raw
                  ? ((JSON.parse(raw) as DirectoryUser[]).find((x) => x.userId === userId) ?? null)
                  : null,
              )
      ).then((x) => {
        if (!alive) return;
        const seen = lastProfiles.get(store) ?? new Map<string, DirectoryUser>();
        if (x) seen.set(userId, x);
        else seen.delete(userId);
        lastProfiles.set(store, seen);
        setU(x);
      });
    load();
    const offs = [
      store.events.on('settings', ({ key }) => key === 'directory' && load()),
      engine.events.on('profile', () => load()),
    ];
    return () => {
      alive = false;
      offs.forEach((o) => o());
    };
  }, [store, engine, selfId, userId]);
  // While the chat itself is still loading, its person is asked for a moment later than the first draw.
  return u?.userId === userId ? u : known;
}

/**
 * Someone's rich profile (cover, mood, birthday, socials…), cached copy first, then the server's.
 * Refreshes when their directory entry changes (live `directory:updated`) or you edit yours.
 */
export function useRichProfile(userId: string | null): RichProfile | null {
  return useRichProfileState(userId).profile;
}

/** The same, and whether the answer is that there is none (blocked, gone, or not saved offline). */
export function useRichProfileState(userId: string | null): {
  profile: RichProfile | null;
  missing: boolean;
} {
  const { store, engine } = useWorkspace();
  const [p, setP] = useState<RichProfile | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    setP(null);
    setMissing(false);
    void engine.richProfile(userId, { cachedOnly: true }).then((x) => alive && x && setP(x));
    const load = () =>
      void engine.richProfile(userId).then((x) => {
        if (!alive) return;
        setP(x);
        setMissing(!x);
      });
    load();
    const offs = [
      store.events.on('settings', ({ key }) => key === 'directory' && load()),
      engine.events.on('profile', () => load()),
    ];
    return () => {
      alive = false;
      offs.forEach((o) => o());
    };
  }, [store, engine, userId]);
  return { profile: p, missing };
}

/**
 * Active people in your workspace, cached after each sync so the picker works offline.
 * Falls back to the cached names (no email or title) when the full directory has not loaded yet.
 */
export function useDirectory(): DirectoryEntry[] {
  const { store, selfId } = useWorkspace();
  const [list, setList] = useState<DirectoryEntry[]>([]);
  useEffect(() => {
    const load = () =>
      void Promise.all([store.getSetting('directory'), store.getSetting('people')]).then(
        ([dir, people]) => {
          const rows: DirectoryEntry[] = dir
            ? (JSON.parse(dir) as DirectoryEntry[])
            : Object.entries(people ? (JSON.parse(people) as Record<string, string>) : {}).map(
                ([userId, displayName]) => ({
                  userId,
                  displayName,
                  email: '',
                  role: 'member',
                  title: null,
                }),
              );
          setList(
            rows
              .filter((u) => u.userId !== selfId)
              .sort((a, b) => a.displayName.localeCompare(b.displayName)),
          );
        },
      );
    load();
    return store.events.on(
      'settings',
      ({ key }) => (key === 'directory' || key === 'people') && load(),
    );
  }, [store, selfId]);
  return list;
}

/** Your workspace role (the demo workspace acts as a regular member). */
export function useTenantRole(): TenantRole {
  const { session, sessionState } = useApp();
  return sessionState === 'demo' ? 'member' : (session?.user.role ?? 'member');
}

/** One conversation from the local store, kept current. */
export function useConversation(id: string): LocalConversation | undefined {
  const { store } = useWorkspace();
  const [conv, setConv] = useState<LocalConversation | undefined>();
  useEffect(() => {
    let alive = true;
    const load = () => void store.getConversation(id).then((c) => alive && setConv(c));
    load();
    const off = store.events.on('conversations', load);
    return () => {
      alive = false;
      off();
    };
  }, [store, id]);
  return conv;
}

/** Cached meetings overlapping [from, to), soonest first; updates live and works offline. */
export function useMeetings(
  from: string,
  to: string,
): { meetings: LocalMeeting[]; loading: boolean } {
  const { store } = useWorkspace();
  const [state, setState] = useState<{ meetings: LocalMeeting[]; loading: boolean }>({
    meetings: [],
    loading: true,
  });
  useEffect(() => {
    let alive = true;
    const load = () =>
      void store
        .listMeetings(from, to)
        .then((meetings) => alive && setState({ meetings, loading: false }));
    load();
    const off = store.events.on('meetings', load);
    return () => {
      alive = false;
      off();
    };
  }, [store, from, to]);
  return state;
}

export function useMeeting(id: string): { meeting: LocalMeeting | undefined; loading: boolean } {
  const { store } = useWorkspace();
  const [state, setState] = useState<{ meeting: LocalMeeting | undefined; loading: boolean }>({
    meeting: undefined,
    loading: true,
  });
  useEffect(() => {
    let alive = true;
    const load = () =>
      void store.getMeeting(id).then((meeting) => alive && setState({ meeting, loading: false }));
    load();
    const off = store.events.on('meetings', load);
    return () => {
      alive = false;
      off();
    };
  }, [store, id]);
  return state;
}

/** Re-renders every `ms` so "in 5 min" labels and Join buttons stay current. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Pinned messages of a conversation from the local cache, most recently pinned first. */
export function usePinned(conversationId: string): LocalMessage[] {
  const { store } = useWorkspace();
  const [pins, setPins] = useState<LocalMessage[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => void store.listPinned(conversationId).then((p) => alive && setPins(p));
    load();
    const off = store.events.on('messages', (e) => e.conversationId === conversationId && load());
    return () => {
      alive = false;
      off();
    };
  }, [store, conversationId]);
  return pins;
}

/** Ids of messages you saved (queued saves included); refreshed from the server when online. */
export function useSavedIds(): ReadonlySet<string> {
  const { engine } = useWorkspace();
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    let alive = true;
    const off = engine.events.on('bookmarks', (s) => alive && setIds(s));
    void engine.savedIds().then((s) => alive && setIds(s));
    void engine.listBookmarks().catch(() => undefined);
    return () => {
      alive = false;
      off();
    };
  }, [engine]);
  return ids;
}

/**
 * Your scheduled messages (optionally for one conversation): the copy on this device at once,
 * then the server's when online. Changes made offline show straight away.
 */
export function useScheduled(conversationId?: string): {
  items: LocalScheduled[] | null;
  error: string | null;
  reload: () => void;
} {
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const [items, setItems] = useState<LocalScheduled[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = (fresh = false) => {
      void engine
        .listScheduled(conversationId, { fresh })
        .then((l) => {
          if (!alive) return;
          setItems(l);
          setError(null);
        })
        .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    };
    load(true);
    const offs = [
      engine.events.on('scheduled', () => load()),
      engine.store.work.events.on('changed', (e) => e.kind === 'scheduled' && load()),
    ];
    return () => {
      alive = false;
      offs.forEach((o) => o());
    };
  }, [engine, conversationId, engineState?.networkUp, tick]);
  return { items, error, reload: () => setTick((t) => t + 1) };
}

/**
 * A list of tasks or approvals: the copy on this device at once (with changes made offline),
 * refreshed from the server when online, and reloaded when one changes here or live.
 */
export function useWorkList<T>(
  /** `fresh`: also ask the server (when online); otherwise read the copy on this device. */
  load: (fresh: boolean) => Promise<T[]>,
  deps: readonly unknown[],
): { items: T[] | null; error: string | null; loading: boolean; reload: () => void } {
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const run = (fresh = false) => {
      setLoading(fresh);
      load(fresh)
        .then((l) => {
          if (!alive) return;
          setItems(l);
          setError(null);
        })
        .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
        .finally(() => alive && setLoading(false));
    };
    run(true);
    const offs = [
      engine.events.on('work', () => run()),
      engine.store.work.events.on(
        'changed',
        (e) => (e.kind === 'task' || e.kind === 'approval') && run(),
      ),
    ];
    return () => {
      alive = false;
      offs.forEach((o) => o());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, engineState?.networkUp, tick, ...deps]);
  return { items, error, loading, reload: () => setTick((t) => t + 1) };
}

/**
 * Booking pages you host: the copy on this phone at once (with changes made offline), refreshed
 * when online, and reloaded when one changes here, on another device or by a co-host.
 */
export function useBookingPages(): {
  items: LocalBookingPage[] | null;
  error: string | null;
  reload: () => void;
} {
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const [items, setItems] = useState<LocalBookingPage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = (fresh = false) => {
      void engine
        .listBookingPages({ fresh })
        .then((l) => {
          if (!alive) return;
          setItems(l);
          setError(null);
        })
        .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    };
    load(true);
    const offs = [
      engine.events.on('booking', () => load()),
      engine.store.work.events.on('changed', (e) => e.kind === 'booking' && load()),
    ];
    return () => {
      alive = false;
      offs.forEach((o) => o());
    };
  }, [engine, engineState?.networkUp, tick]);
  return { items, error, reload: () => setTick((t) => t + 1) };
}

/**
 * People you can assign work to or ask for approval: the conversation's members when there is
 * one, else everyone in the workspace. You come first, as "Me".
 */
export function usePeopleChoices(conversationId?: string): { key: string; label: string }[] {
  const { selfId } = useWorkspace();
  const conv = useConversation(conversationId ?? '');
  const directory = useDirectory();
  const nameOf = usePeople();
  const ids = conversationId
    ? (conv?.memberIds ?? []).filter((u) => u !== selfId)
    : directory.map((u) => u.userId);
  return [
    { key: selfId, label: 'Me' },
    ...ids
      .map((u) => ({ key: u, label: nameOf(u) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  ];
}

/** Your recent searches, newest first; follows changes here and on your other devices. */
export function useRecentSearches(): string[] {
  const { engine } = useWorkspace();
  const [items, setItems] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => void engine.recentSearches().then((r) => alive && setItems(r));
    load();
    const offs = [
      engine.events.on('recentSearches', (r) => alive && setItems(r)),
      engine.store.work.events.on('changed', (e) => e.kind === 'search' && load()),
    ];
    return () => {
      alive = false;
      offs.forEach((o) => o());
    };
  }, [engine]);
  return items;
}

/** Whether new searches are remembered (yours to turn off, on every device). */
export function useSearchSaving(): boolean {
  const { engine } = useWorkspace();
  const [on, setOn] = useState(true);
  useEffect(() => {
    let alive = true;
    void engine.searchSaving().then((v) => alive && setOn(v));
    const off = engine.events.on('searchSaving', (v) => alive && setOn(v));
    return () => {
      alive = false;
      off();
    };
  }, [engine]);
  return on;
}

/** Someone's live presence as you may see it (docs/presence.md); undefined = not known yet. */
export function usePresence(userId: string | null | undefined): PresenceView | undefined {
  const app = useApp();
  return usePresenceFrom(app.workspace?.engine.presence, userId);
}

/** Your presence privacy and Away delay (kept current from your other devices). */
export function usePresenceSettings(): PresenceSettings {
  const app = useApp();
  const store = app.workspace?.engine.presence;
  return useSyncExternalStore(
    store?.subscribe ?? (() => () => undefined),
    () => store?.settings ?? DEFAULT_PRESENCE_SETTINGS,
  );
}
