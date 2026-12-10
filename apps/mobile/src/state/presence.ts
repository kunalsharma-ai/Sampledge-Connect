import { useEffect, useSyncExternalStore } from 'react';
import {
  DEFAULT_PRESENCE_SETTINGS,
  PRESENCE_LOOKUP_MAX,
  type PresenceSettings,
  type PresenceView,
} from '@sampledge/contracts';

/**
 * Live presence on this phone (docs/presence.md): seeded from the directory, kept current by
 * `presence:update` pushes, and filled in on demand for people outside the directory. All of it
 * is already filtered by the server for you.
 */
export class PresenceStore {
  private views = new Map<string, PresenceView>();
  private pushedAt = new Map<string, number>();
  private listeners = new Set<() => void>();
  private pending = new Set<string>();
  private asked = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  settings: PresenceSettings = DEFAULT_PRESENCE_SETTINGS;

  constructor(private readonly fetchMany: (ids: string[]) => Promise<PresenceView[]>) {}

  get = (id: string) => this.views.get(id);
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  want(id: string) {
    if (this.views.has(id) || this.asked.has(id)) return;
    this.asked.add(id);
    this.pending.add(id);
    this.timer ??= setTimeout(() => void this.flush(), 60);
  }
  private async flush() {
    this.timer = null;
    const ids = [...this.pending].slice(0, PRESENCE_LOOKUP_MAX);
    for (const id of ids) this.pending.delete(id);
    if (this.pending.size) this.timer = setTimeout(() => void this.flush(), 60);
    try {
      this.setMany(await this.fetchMany(ids));
    } catch {
      for (const id of ids) this.asked.delete(id);
    }
  }
  /** A live push: always wins. */
  set(v: PresenceView) {
    this.pushedAt.set(v.userId, Date.now());
    if (JSON.stringify(this.views.get(v.userId)) === JSON.stringify(v)) return;
    this.views.set(v.userId, v);
    this.emit();
  }
  /** A REST snapshot: never overrides a push that may be newer than the request. */
  setMany(vs: (PresenceView | null | undefined)[]) {
    const fresh = Date.now() - 10_000;
    let changed = false;
    for (const v of vs) {
      if (!v || (this.pushedAt.get(v.userId) ?? 0) > fresh) continue;
      if (JSON.stringify(this.views.get(v.userId)) === JSON.stringify(v)) continue;
      this.views.set(v.userId, v);
      changed = true;
    }
    if (changed) this.emit();
  }
  setSettings(s: PresenceSettings) {
    this.settings = s;
    this.emit();
  }
  /** After a reconnect: ask again for everyone shown (pushes may have been missed). */
  refetchKnown() {
    for (const id of this.views.keys()) {
      this.asked.delete(id);
      this.want(id);
    }
  }
  private emit() {
    for (const l of this.listeners) l();
  }
}

const noop = () => () => undefined;

/** Someone's presence as you may see it, live; undefined = not known (yet). */
export function usePresenceFrom(
  store: PresenceStore | null | undefined,
  userId: string | null | undefined,
): PresenceView | undefined {
  useEffect(() => {
    if (store && userId) store.want(userId);
  }, [store, userId]);
  return useSyncExternalStore(store?.subscribe ?? noop, () =>
    store && userId ? store.get(userId) : undefined,
  );
}
