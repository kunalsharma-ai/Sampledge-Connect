/**
 * Staying live without a reload (docs/sync-coverage.md → Staying live):
 * - `online` stays true through a sync pass (it used to read `syncing` as offline, so every
 *   screen refetched on each incoming message and greyed its buttons out meanwhile);
 * - coming back on screen reconnects at once instead of waiting out a long backoff, finds a
 *   dead link left by sleep, and asks screens to refetch after a long absence.
 */
import { describe, expect, it, vi } from 'vitest';
import { openConnectDb } from './db.js';
import {
  SyncEngine,
  WAKE_CHECK_AFTER_MS,
  WAKE_RESYNC_AFTER_MS,
  type EngineState,
} from './engine.js';
import type { ChangeEvent, RealtimeHandlers, Transport } from './transport.js';
import { FakeServer } from './fake-server.js';

/** A socket-like transport over the fake server: connect/disconnect are driven by the test. */
class FakeSocket {
  handlers: RealtimeHandlers | null = null;
  connected = false;
  connectCalls = 0;
  /** Whether the next connect succeeds. */
  reachable = true;
  /** Whether the open link still answers (false = dead after sleep). */
  alive = true;
  constructor(readonly base: Transport) {}
  transport(): Transport {
    const sock = this;
    return {
      send: (r) => this.base.send(r),
      sync: (r) => this.base.sync(r),
      ackReceipt: (r) => this.base.ackReceipt(r),
      connect: (h) => {
        this.handlers = h;
        this.connectCalls++;
        if (!this.reachable) return void setTimeout(() => h.onConnectionChange(false), 0);
        setTimeout(() => {
          this.connected = true;
          this.alive = true;
          h.onConnectionChange(true);
        }, 0);
      },
      disconnect: () => this.drop(),
      checkLink: async () => {
        if (this.alive) return true;
        this.drop();
        return false;
      },
      get connected() {
        return sock.connected;
      },
    } as Transport;
  }
  drop() {
    if (!this.connected) return;
    this.connected = false;
    this.handlers?.onConnectionChange(false);
  }
}
let n = 0;
async function setup() {
  const server = new FakeServer();
  server.addConversation('c1', ['me', 'b']);
  const sock = new FakeSocket(server.transportFor('me'));
  const { db } = await openConnectDb(`rt-${n++}`);
  const engine = new SyncEngine({
    db,
    transport: sock.transport(),
    tenantId: 't1',
    userId: 'me',
    // A reconnect backoff that has grown long (as after a night asleep).
    backoff: { baseMs: 60_000, capMs: 60_000, floorMs: 60_000 },
    syncDebounceMs: 5,
  });
  await engine.start();
  const states: EngineState[] = [];
  engine.subscribe((s) => states.push(s));
  const changes: ChangeEvent[] = [];
  engine.onChange((e) => changes.push(e));
  return { server, engine, sock, states, changes };
}

const waitFor = async (fn: () => boolean, ms = 2000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error('waitFor timed out');
};

describe('online flag', () => {
  it('stays true while a sync pass runs', async () => {
    const { server, engine, states } = await setup();
    engine.setNetworkAvailable(true);
    await waitFor(() => engine.getState().connectivity === 'online');
    states.length = 0;
    server.injectFrom('b', 'c1', 'hi');
    await engine.syncNow();
    expect(states.some((s) => s.connectivity === 'syncing')).toBe(true);
    expect(states.every((s) => s.online)).toBe(true);
  });

  it('is false offline and while connecting', async () => {
    const { engine, sock } = await setup();
    expect(engine.getState().online).toBe(false);
    sock.reachable = false;
    engine.setNetworkAvailable(true);
    await waitFor(() => engine.getState().connectivity === 'connecting');
    expect(engine.getState().online).toBe(false);
  });

  it("doesn't notify when nothing changed", async () => {
    const { engine, states } = await setup();
    engine.setNetworkAvailable(false);
    const before = states.length;
    engine.setNetworkAvailable(false);
    expect(states.length).toBe(before);
  });
});

describe('wake', () => {
  it('reconnects at once instead of waiting out the backoff', async () => {
    const { engine, sock, changes } = await setup();
    engine.setNetworkAvailable(true);
    await waitFor(() => sock.connected);
    sock.reachable = false;
    sock.drop(); // link lost; the next try is a minute away
    await waitFor(() => sock.connectCalls === 1 && engine.getState().connectivity === 'connecting');
    sock.reachable = true;
    engine.wake({ awayMs: 10 * 60_000 });
    await waitFor(() => sock.connected);
    expect(sock.connectCalls).toBe(2);
    await waitFor(() => changes.some((c) => c.type === 'reconnected'));
  });

  it('finds a dead link after sleep and reconnects straight away', async () => {
    const { engine, sock, changes } = await setup();
    engine.setNetworkAvailable(true);
    await waitFor(() => sock.connected);
    sock.alive = false; // looks connected, answers nothing
    engine.wake({ awayMs: WAKE_CHECK_AFTER_MS + 1 });
    await waitFor(() => sock.connectCalls === 2 && sock.connected);
    await waitFor(() => changes.some((c) => c.type === 'reconnected'));
  });

  it('asks screens to refetch after a long absence, not after a short one', async () => {
    const { engine, sock, changes } = await setup();
    engine.setNetworkAvailable(true);
    await waitFor(() => sock.connected);
    const sync = vi.spyOn(engine, 'syncNow');
    engine.wake({ awayMs: 1000 });
    await new Promise((r) => setTimeout(r, 20));
    expect(sync).toHaveBeenCalled();
    expect(changes.filter((c) => c.type === 'reconnected')).toHaveLength(0);
    engine.wake({ awayMs: WAKE_RESYNC_AFTER_MS });
    await waitFor(() => changes.some((c) => c.type === 'reconnected'));
    expect(sock.connectCalls).toBe(1); // the live link was kept
  });
});
