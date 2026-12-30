import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_KH_LAYOUT,
  khText,
  mergeKhDocs,
  sameKhNode,
  type KhDoc,
  type KhItem,
  type SaveKhItemRequest,
  type SaveKhItemResult,
} from '@sampledge/contracts';
import { KhSaver, type KhSaverDeps } from './knowledge-saver';

/** Saving Knowledge Hub notes (docs/knowledge-hub.md → Saving). */

const doc = (...lines: string[]): KhDoc => ({
  type: 'doc',
  content: lines.map((t) => ({
    type: 'paragraph',
    ...(t ? { content: [{ type: 'text', text: t }] } : {}),
  })),
});
const ID = 'a'.repeat(24);
class Refused extends Error {
  constructor(
    readonly status: number,
    readonly error: { code: string; message: string; details?: { reason?: string } },
  ) {
    super(error.message);
  }
}

/** The server's side of the rules, one note. */
class Server {
  item = {
    itemId: ID,
    kind: 'note',
    title: 'T',
    content: doc('start'),
    rev: 1,
    layout: DEFAULT_KH_LAYOUT,
    updatedAt: '2026-01-01T00:00:00.000Z',
  } as KhItem;
  saves: SaveKhItemRequest[] = [];
  down = false;
  /** The save lands but the answer is lost. */
  loseAnswer = false;
  refuse: Refused | null = null;
  send = async (_id: string, b: SaveKhItemRequest): Promise<SaveKhItemResult> => {
    await new Promise((r) => setTimeout(r, 20));
    if (this.down) throw new Refused(0, { code: 'UNAVAILABLE', message: 'no connection' });
    if (this.refuse) throw this.refuse;
    this.saves.push(b);
    let merged = false;
    const content = b.content as KhDoc | undefined;
    if (content && !sameKhNode(content, this.item.content)) {
      let next = content;
      if (b.baseRev! < this.item.rev) {
        if (!b.base)
          throw new Refused(409, { code: 'CONFLICT', message: 'x', details: { reason: 'stale' } });
        next = mergeKhDocs(b.base as KhDoc, next, this.item.content!);
        merged = true;
      }
      this.item = { ...this.item, content: next, rev: this.item.rev + 1 };
    }
    if (b.title !== undefined) this.item = { ...this.item, title: b.title, rev: this.item.rev + 1 };
    if (this.loseAnswer) {
      this.loseAnswer = false;
      throw new Refused(0, { code: 'UNAVAILABLE', message: 'cut off' });
    }
    return {
      item: { ...this.item, content: merged ? this.item.content : null },
      conflict: false,
      merged,
    };
  };
  someoneElse(content: KhDoc) {
    this.item = { ...this.item, content, rev: this.item.rev + 1 };
  }
}

const memory = () => {
  const m = new Map<string, unknown>();
  return {
    m,
    put: async (k: string, v: unknown) => void m.set(k, structuredClone(v)),
    get: async (k: string) => m.get(k),
    delete: async (ks: string[]) => ks.forEach((k) => m.delete(k)),
    keys: async (p: string) => [...m.keys()].filter((k) => k.startsWith(p)),
  };
};
const mirror = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
};

let server: Server;
let store: ReturnType<typeof memory>;
let local: ReturnType<typeof mirror>;
let online: boolean;
let openTabs: Set<string>;
const saver = (tab = 'one', over: Partial<KhSaverDeps> = {}) => {
  openTabs.add(tab);
  return new KhSaver({
    store,
    send: server.send,
    load: async () => structuredClone(server.item),
    online: () => online,
    mirror: local,
    tab,
    tabOpen: async (t) => openTabs.has(t),
    ...over,
  });
};
/** A page with the note open. */
const page = (s: KhSaver) => {
  const p = {
    doc: s.open(structuredClone(server.item)).content,
    type: (_d: KhDoc) => {},
    close: () => {},
  };
  p.close = s.attach(
    ID,
    () => p.doc,
    (d) => (p.doc = d),
  );
  p.type = (d) => {
    p.doc = d;
    s.touch(ID);
  };
  return p;
};
const text = () => khText(server.item.content);

beforeEach(() => {
  vi.useFakeTimers();
  server = new Server();
  store = memory();
  local = mirror();
  online = true;
  openTabs = new Set();
});
afterEach(() => vi.useRealTimers());

describe('KhSaver', () => {
  it('says saved only after the server confirmed, and drops the draft then', async () => {
    const s = saver();
    const p = page(s);
    p.type(doc('start', 'more'));
    expect(s.state(ID)!.status).toBe('saving');
    await vi.advanceTimersByTimeAsync(200);
    expect(store.m.size).toBe(2);
    await vi.advanceTimersByTimeAsync(810);
    expect(s.state(ID)!.status).toBe('saving');
    expect(server.saves).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(50);
    expect(s.state(ID)!.status).toBe('saved');
    expect(text()).toBe('start\nmore');
    expect(store.m.size).toBe(0);
  });

  it('saves while someone never stops typing', async () => {
    const s = saver();
    const p = page(s);
    for (let i = 0; i < 40; i++) {
      p.type(doc('start', 'x'.repeat(i + 1)));
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(server.saves.length).toBeGreaterThanOrEqual(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(text()).toBe('start\n' + 'x'.repeat(40));
  });

  it('keeps trying for as long as the server is away', async () => {
    // The waits differ at random: fixed here, or now and then a try is under way at 20 minutes.
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const s = saver();
    const p = page(s);
    server.down = true;
    p.type(doc('start', 'kept'));
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    expect(s.state(ID)).toMatchObject({ status: 'retrying', message: 'no connection' });
    expect(s.unsent()).toHaveLength(1);
    server.down = false;
    await vi.advanceTimersByTimeAsync(90_000);
    expect(s.state(ID)!.status).toBe('saved');
    expect(text()).toBe('start\nkept');
    random.mockRestore();
  });

  it('offline: kept here, sent on reconnect', async () => {
    const s = saver();
    const p = page(s);
    online = false;
    p.type(doc('start', 'on the train'));
    await vi.advanceTimersByTimeAsync(3000);
    expect(s.state(ID)!.status).toBe('local');
    expect(server.saves).toHaveLength(0);
    online = true;
    s.resume();
    await vi.advanceTimersByTimeAsync(100);
    expect(text()).toBe('start\non the train');
  });

  it('a crashed tab: the next one sends its draft', async () => {
    const s = saver('one');
    const p = page(s);
    p.type(doc('start', 'before the crash'));
    await vi.advanceTimersByTimeAsync(200);
    s.stop();
    const t = saver('two');
    await t.adopt();
    expect(server.saves).toHaveLength(0); // "one" is still open
    openTabs.delete('one');
    await t.adopt();
    const shown = t.open(structuredClone(server.item));
    expect(shown.recovered).toBe(true);
    expect(khText(shown.content)).toBe('start\nbefore the crash');
    await vi.advanceTimersByTimeAsync(100);
    expect(text()).toBe('start\nbefore the crash');
    expect(store.m.size).toBe(0);
  });

  it('a reload right after a keystroke loses nothing', async () => {
    const s = saver('one');
    const p = page(s);
    p.type(doc('start', 'last words'));
    s.closing();
    s.stop();
    store.m.clear(); // IndexedDB did not finish
    openTabs.delete('one');
    const t = saver('two');
    await t.adopt();
    await vi.advanceTimersByTimeAsync(100);
    expect(text()).toContain('last words');
    expect(local.length).toBe(0);
  });

  it('merges what someone else saved, both while idle and while writing', async () => {
    const s = saver();
    const p = page(s);
    server.someoneElse(doc('start', 'theirs'));
    s.receive(structuredClone(server.item));
    expect(khText(p.doc)).toBe('start\ntheirs');
    p.type(doc('mine start', 'theirs'));
    server.someoneElse(doc('start', 'theirs again'));
    await vi.advanceTimersByTimeAsync(1200);
    expect(text()).toBe('mine start\ntheirs again');
    expect(khText(p.doc)).toBe('mine start\ntheirs again');
    expect(s.state(ID)!.status).toBe('saved');
  });

  it('keeps what is typed while a merging save is on its way', async () => {
    const s = saver();
    const p = page(s);
    p.type(doc('start', 'one'));
    server.someoneElse(doc('hello start'));
    await vi.advanceTimersByTimeAsync(1025);
    p.type(doc('start', 'one two'));
    await vi.advanceTimersByTimeAsync(3000);
    expect(text()).toBe('hello start\none two');
    expect(khText(p.doc)).toBe(text());
  });

  it('a save whose answer was lost is not written twice', async () => {
    const s = saver();
    const p = page(s);
    server.loseAnswer = true;
    p.type(doc('start', 'once'));
    await vi.advanceTimersByTimeAsync(1100);
    expect(s.state(ID)!.status).toBe('retrying');
    p.type(doc('start', 'once more'));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(text()).toBe('start\nonce more');
    expect(s.state(ID)!.status).toBe('saved');
  });

  it('a refusal keeps the draft and says why', async () => {
    const s = saver();
    const p = page(s);
    server.refuse = new Refused(403, {
      code: 'FORBIDDEN',
      message: 'You can only read this now.',
      details: { reason: 'role' },
    });
    p.type(doc('start', 'mine'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(s.state(ID)).toMatchObject({ status: 'refused', reason: 'role' });
    expect(khText(s.draft(ID)!.content)).toBe('start\nmine');
    expect(store.m.size).toBe(2);
    server.refuse = null;
    s.retry(ID);
    await vi.advanceTimersByTimeAsync(100);
    expect(text()).toBe('start\nmine');
  });

  it('signing out sends what is left and says how many could not go', async () => {
    const s = saver();
    const p = page(s);
    p.type(doc('start', 'bye'));
    const done = s.flushAll(3000);
    await vi.advanceTimersByTimeAsync(100);
    expect(await done).toBe(0);
    expect(text()).toBe('start\nbye');
    server.down = true;
    p.type(doc('start', 'bye bye'));
    const left = s.flushAll(3000);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await left).toBe(1);
  });

  it('a page closed before its save still saves', async () => {
    const s = saver();
    const p = page(s);
    p.type(doc('start', 'closed'));
    p.close();
    p.doc = doc('gone');
    await vi.advanceTimersByTimeAsync(100);
    expect(text()).toBe('start\nclosed');
  });
});
