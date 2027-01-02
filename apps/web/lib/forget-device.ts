import { Dexie } from 'dexie';
import { dbNameFor } from '@sampledge/offline';
import { clearCallNotes } from './call-notepad';
import { clearAllDrafts } from './drafts';
import { spoolClear } from './record-spool';
import { ownName } from './workplace';

/** How long the open screens take to let go of their database (lib/engine.tsx closes it after a second). */
const SCREENS_GONE_MS = 2_000;

type Account = { tenant: { tenantId: string }; user: { userId: string } };

/** The databases that hold one account's messages, files and waiting work on this device. */
export const localDatabases = (s: Account) => [
  ownName(dbNameFor(s.tenant.tenantId, s.user.userId)),
  `sampledge-connect:network:${s.tenant.tenantId}:${s.user.userId}`,
];

/** Half-written components in chats (lib/loop.ts). */
function clearLoopDrafts() {
  try {
    for (const k of Object.keys(localStorage))
      if (k.startsWith('sc.loopDraft.')) localStorage.removeItem(k);
  } catch {
    /* storage blocked: nothing was kept */
  }
}

/**
 * Removes everything these accounts wrote or read on this device, unsent work included: the next person at
 * this computer must not find it (docs/sampledge-account.md). `signedIn` says who is signed in by now: their
 * own databases stay.
 */
export async function forgetDevice(gone: Account[], signedIn: () => Promise<Account[]>) {
  const drop = async () => {
    const here = await signedIn();
    const kept = new Set(here.flatMap(localDatabases));
    const names = [...new Set(gone.flatMap(localDatabases))].filter((n) => !kept.has(n));
    if (!here.length) {
      clearAllDrafts();
      clearLoopDrafts();
      clearCallNotes();
      await spoolClear();
    }
    await Promise.all(names.map((n) => Dexie.delete(n).catch(() => undefined)));
  };
  await drop();
  // A screen that was still writing may have opened its database again. Once more when all are closed.
  setTimeout(() => void drop(), SCREENS_GONE_MS);
}
