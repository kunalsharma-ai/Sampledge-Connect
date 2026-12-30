import { createHmac } from 'node:crypto';
import { mailboxOf } from '@sampledge/contracts';

/** What is kept of a mailbox: a keyed hash, never the address. MADP makes the same one. */
export function mailboxKey(salt: string, email: string): string | null {
  const box = mailboxOf(email);
  return box ? createHmac('sha256', salt).update(box).digest('hex') : null;
}
