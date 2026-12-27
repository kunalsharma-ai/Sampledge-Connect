import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Emitter } from '../lib/emitter';

type Handler = (...a: unknown[]) => void;
const sockets: FakeSocket[] = [];
class FakeSocket {
  connected = false;
  /** socket.io's own retry is running (a lost network, not a refusal). */
  active = false;
  tries = 0;
  io = { on: () => undefined };
  onAny() {}
  private handlers = new Map<string, Handler>();
  on(e: string, h: Handler) {
    this.handlers.set(e, h);
  }
  fire(e: string, ...a: unknown[]) {
    this.handlers.get(e)?.(...a);
  }
  connect() {
    this.tries++;
  }
  disconnect() {
    this.connected = false;
  }
  removeAllListeners() {
    this.handlers.clear();
  }
  emit() {}
}
vi.mock('socket.io-client', () => ({
  io: () => {
    const s = new FakeSocket();
    sockets.push(s);
    return s;
  },
}));
const { RealtimeClient } = await import('./realtime');

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  sockets.length = 0;
});
const open = () => {
  const rt = new RealtimeClient('http://server', {} as never, async () => 'token');
  expect(rt.events).toBeInstanceOf(Emitter);
  rt.connect();
  const s = sockets.at(-1)!;
  s.connected = true;
  s.fire('session:ready', {});
  return { rt, s };
};

it('connects again after the server closed the connection (restart), and keeps trying', async () => {
  const { s } = open();
  s.connected = false;
  s.fire('disconnect', 'io server disconnect');
  await vi.advanceTimersByTimeAsync(1500);
  expect(s.tries).toBe(1);
  s.fire('connect_error', new Error('busy'));
  await vi.advanceTimersByTimeAsync(3000);
  expect(s.tries).toBe(2);
});

it('leaves lost networks to socket.io, and stops for a closed app or an ended session', async () => {
  const { s } = open();
  s.connected = false;
  s.active = true;
  s.fire('disconnect', 'transport close');
  s.fire('connect_error', new Error('offline'));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(s.tries).toBe(0);

  s.active = false;
  s.fire('session:expired', {});
  s.fire('disconnect', 'io server disconnect');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(s.tries).toBe(0);

  const other = open();

  const t = other.s;

  t.fire('disconnect', 'io server disconnect');
  other.rt.disconnect();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(t.tries).toBe(0);
});
