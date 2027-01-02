'use client';

/**
 * Pieces of a call recording that this browser made but the server doesn't have yet, kept in
 * IndexedDB (docs/call-records.md → Who records). Each piece is written here before it is sent
 * and removed once the server has it, so a tab that crashes, reloads or loses the network keeps
 * them: the next time the app opens they are sent and the file is finished.
 *
 * One store, keyed by [fileId, seq]. Values carry the record id and when the file started, so the
 * app can finish a file without anything else.
 */
export interface SpooledPiece {
  fileId: string;
  seq: number;
  recordId: string;
  blob: Blob;
  /** When the recorder started this file (ms), for the length of a file finished later. */
  startedAt: number;
  at: number;
}

const DB = 'sc-call-record-spool';
const STORE = 'pieces';

let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE))
          req.result.createObjectStore(STORE, { keyPath: ['fileId', 'seq'] });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbp;
}

function run<T>(
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | null> {
  return db().then(
    (d) =>
      new Promise<T | null>((resolve) => {
        if (!d) return resolve(null);
        try {
          const tx = d.transaction(STORE, mode);
          const r = fn(tx.objectStore(STORE));
          tx.oncomplete = () => resolve(r ? (r.result as T) : null);
          tx.onerror = () => resolve(null);
          tx.onabort = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
}

/** Keeps a piece until the server has it. Never throws (private mode, full disk: memory only). */
export function spoolPut(p: SpooledPiece): Promise<unknown> {
  return run('readwrite', (s) => s.put(p));
}

/** The server has every piece of this file below `nextSeq`. */
export function spoolAck(fileId: string, nextSeq: number): Promise<unknown> {
  return run('readwrite', (s) => {
    s.delete(IDBKeyRange.bound([fileId, 0], [fileId, nextSeq - 1]));
  });
}

export function spoolDrop(fileId: string): Promise<unknown> {
  return run('readwrite', (s) => {
    s.delete(IDBKeyRange.bound([fileId, 0], [fileId, Number.MAX_SAFE_INTEGER]));
  });
}

/** Everything waiting on this device (lib/forget-device.ts). */
export const spoolClear = (): Promise<unknown> => run('readwrite', (s) => s.clear());

/** Every piece left over from earlier runs, grouped by file, oldest piece first. */
export async function spoolLeftovers(): Promise<Map<string, SpooledPiece[]>> {
  const all = (await run<SpooledPiece[]>('readonly', (s) => s.getAll())) ?? [];
  const out = new Map<string, SpooledPiece[]>();
  for (const p of all) {
    const list = out.get(p.fileId) ?? [];
    list.push(p);
    out.set(p.fileId, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.seq - b.seq);
  return out;
}
